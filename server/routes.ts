import crypto from 'crypto';
import { access } from 'node:fs/promises';
import express, { type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import type {
  Appointment,
  BusinessRule,
  Device,
  Job,
  JobPhoto,
  KnowledgeItem,
  PlanningRun,
  ResultSourceType,
  Team,
  Technician,
  Warehouse,
} from '../src/types.ts';
import { db, DEFAULT_WORKING_HOURS, nowIso, seedDefaultCompanyConfig, uid, type QueryRunner } from './db.ts';
import { DEFAULT_TECHNICIAN_CALENDAR_COLOR, isTechnicianCalendarColor, technicianCalendarColorAt } from './technician-color.ts';
import { getAdapterStatusSummary } from './adapters.ts';
import {
  analyzeJobWithCodexCLI,
  extractDeviceSpecsWithCodexCLI,
  getCodexServerAuthStatus,
  interpretWhatsAppMessageWithCodex,
  suggestImportColumnMappingWithCodex,
} from './codex.ts';
import { resolveAIProviderConfig } from './ai-provider-manager.ts';
import { defaultScheduler } from './scheduler.ts';
import { authRoutes, requestOriginIsSame, requirePasswordChangeComplete, requireSameOrigin, requireSession } from './auth.ts';
import { hashPassword } from './auth-crypto.ts';
import { isAllowedWhatsAppCustomerNumber, normalizeWhatsAppE164, resolveWhatsAppRecipient, whatsappManager, WHATSAPP_PLANNER_NUMBER, WHATSAPP_CUSTOMER_CONTACT_NUMBER, WHATSAPP_TEST_NUMBER, type WhatsAppSendMode } from './whatsapp.ts';
import { isExplicitAppointmentAgreement } from './whatsapp-conversation.ts';
import { validatedPhotoQuestionHash } from './photo-question-cache.ts';
import { enqueueWhatsAppInbound, enqueueWhatsAppOutbound, startWhatsAppQueueWorkers } from './whatsapp-queue.ts';
import { isWhatsAppSlotExpired, whatsappSlotExpiresAt, WHATSAPP_PRECONSENT_APPOINTMENT_STATUS, WHATSAPP_PRECONSENT_JOB_STATUS } from './whatsapp-reservation.ts';
import { isWhatsAppCustomerAnswerComplete } from './whatsapp-answer.ts';
import { extractOfferFields } from './offer-extract.ts';
import { dataUrl as bloxDataUrl, detectImageMime, findBloxOfferLocation, findBloxScalar, findBloxStringList, listCompleteBloxOffers, readCompleteBloxOffer } from './blox-offer-store.ts';
import { approvedTeamMatches, canTransitionWorkflow, deriveBookingToken, hashBookingToken, idempotencyRequestMatches, isBookingLinkExpired, isValidWorkflowState, workflowStates } from './workflow-security.ts';

export const apiRouter = express.Router();
const activePlannerCompanyLocks = new Set<string>();

async function acquirePersistentPlannerLock(companyId: string, jobId: string): Promise<string | null> {
  const token = crypto.randomBytes(24).toString('hex');
  return db.transaction(async (tx) => {
    await tx.prepare(`INSERT IGNORE INTO planner_company_locks (company_id, active_job_id, lock_token, locked_at, paused) VALUES (?, NULL, NULL, NULL, 0)`).run(companyId);
    const row = await tx.prepare(`SELECT lock_token, paused FROM planner_company_locks WHERE company_id = ? FOR UPDATE`).get<any>(companyId);
    if (!row || row.lock_token || Boolean(row.paused)) return null;
    await tx.prepare(`UPDATE planner_company_locks SET active_job_id = ?, lock_token = ?, locked_at = ? WHERE company_id = ?`).run(jobId, token, nowIso(), companyId);
    return token;
  });
}

async function releasePersistentPlannerLock(companyId: string, token: string | null): Promise<void> {
  if (!token) return;
  await db.prepare(`UPDATE planner_company_locks SET active_job_id = NULL, lock_token = NULL, locked_at = NULL WHERE company_id = ? AND lock_token = ?`).run(companyId, token);
}

export async function recoverInterruptedPlanningRuns(): Promise<void> {
  const completedAt = nowIso();
  await db.prepare(`UPDATE planning_runs SET status = 'mislukt', summary_text = ?, completed_at = ? WHERE status = 'actief'`)
    .run('De server is herstart voordat deze synchrone planningrun was afgerond.', completedAt);
  await db.prepare(`UPDATE planner_company_locks SET active_job_id = NULL, lock_token = NULL, locked_at = NULL`).run();
}

const publicBookingRate = new Map<string, { count: number; resetAt: number }>();
const publicBookingRateWindowMs = 15 * 60_000;
function allowPublicBookingRequest(req: Request, res: Response): boolean {
  const key = `${req.ip || 'unknown'}:${req.method}`;
  const now = Date.now();
  const current = publicBookingRate.get(key);
  if (!current || current.resetAt <= now) {
    publicBookingRate.set(key, { count: 1, resetAt: now + publicBookingRateWindowMs });
    return true;
  }
  current.count++;
  if (current.count > 90) {
    res.setHeader('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
    res.status(429).json({ error: 'Te veel verzoeken. Probeer het later opnieuw.', code: 'RATE_LIMITED' });
    return false;
  }
  return true;
}

function bookingTokenHash(token: string): string { return hashBookingToken(token); }
function adviceDuration(raw: string | null | undefined, fallback: number | null): number | null {
  const value = safeJsonParse<any>(raw, {}).duration_minutes;
  if (value === null || value === undefined || value === '') return fallback;
  return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
}
function bookingSlotMatchesApprovedTeams(slot: Appointment, teams: any[]): boolean {
  return approvedTeamMatches(slot, teams.filter((team) => Array.isArray(team.technician_ids)));
}

async function resolveBookingToken(token: string): Promise<{ link: any; job: any; advice: any } | null> {
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const row = await db.prepare(`
    SELECT bl.*, j.reference_code, j.city, j.description, j.products_json, j.indoor_unit_count,
      j.customer_name, j.customer_email, j.company_id AS job_company_id, j.workflow_status,
      wa.version AS advice_version, wa.status AS advice_status, wa.summary_text, wa.advice_json
    FROM booking_links bl
    JOIN jobs j ON j.company_id = bl.company_id AND j.id = bl.job_id
    JOIN workflow_advice wa ON wa.id = bl.advice_id AND wa.company_id = bl.company_id AND wa.job_id = bl.job_id
    WHERE bl.token_hash = ? LIMIT 1
  `).get<any>(bookingTokenHash(token));
  if (!row) return null;
  return { link: row, job: row, advice: row };
}

function publicBookingError(res: Response, found: any): boolean {
  if (!found) { res.status(404).json({ error: 'Deze boekingslink is ongeldig.', code: 'BOOKING_LINK_INVALID' }); return true; }
  if (found.link.revoked_at) { res.status(404).json({ error: 'Deze boekingslink is ingetrokken.', code: 'BOOKING_LINK_REVOKED' }); return true; }
  if (isBookingLinkExpired(found.link.expires_at)) { res.status(410).json({ error: 'Deze boekingslink is verlopen.', code: 'BOOKING_LINK_EXPIRED' }); return true; }
  if (found.advice.advice_status !== 'approved' || found.job.workflow_status !== 'in_afwachting') {
    res.status(409).json({ error: 'De goedgekeurde boeking is niet meer actief.', code: 'BOOKING_NOT_CURRENT' }); return true;
  }
  return false;
}

// Public customer-link endpoints are registered before the authenticated API middleware.
apiRouter.get('/public/booking/:token', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!allowPublicBookingRequest(req, res)) return;
  const found = await resolveBookingToken(String(req.params.token || ''));
  if (found && found.link.used_at) {
    const appointment = await db.prepare(`SELECT id, start_iso, end_iso, status FROM appointments WHERE company_id = ? AND job_id = ? AND status = 'bevestigd' ORDER BY created_at DESC LIMIT 1`).get<any>(found.link.company_id, found.link.job_id);
    if (appointment) return res.json({ confirmed: true, appointment: { id: appointment.id, start_iso: appointment.start_iso, end_iso: appointment.end_iso, status: appointment.status } });
  }
  if (publicBookingError(res, found)) return;
  const advice = safeJsonParse<any>(found!.advice.advice_json, {});
  res.json({
    job: {
      reference_code: found!.job.reference_code,
      city: found!.job.city,
      service_type: 'Airco-installatie',
      indoor_unit_count: found!.job.indoor_unit_count,
    },
    advice: { duration_minutes: advice.duration_minutes ?? null },
    expires_at: found!.link.expires_at,
  });
});

apiRouter.get('/public/booking/:token/slots', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!allowPublicBookingRequest(req, res)) return;
  const found = await resolveBookingToken(String(req.params.token || ''));
  if (publicBookingError(res, found)) return;
  if (found!.link.used_at) return res.status(409).json({ error: 'Deze werkbon is al geboekt.', code: 'BOOKING_ALREADY_CONFIRMED' });
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? String(req.query.from) : new Date().toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || '')) ? String(req.query.to) : nextDateYmd(from, 7);
  if (to <= from || nextDateYmd(from, 15) < to) return res.status(400).json({ error: 'Datumperiode moet maximaal 14 dagen omvatten.', code: 'INVALID_DATE_RANGE' });
  const input = await loadWorkflowPlanningInput(found!.link.company_id, found!.link.job_id);
  input.job.estimated_duration_minutes = adviceDuration(found!.advice.advice_json, input.job.estimated_duration_minutes);
  if (input.photos.length === 0) return res.status(409).json({ error: 'Een werffoto is nodig om de installatieroute te documenteren voordat een tijdslot kan worden getoond.', code: 'SITE_PHOTO_REQUIRED' });
  if (input.openQuestionsCount > 0) return res.json({ slots: [] });
  const slots = await publicSlotsForToken(String(req.params.token), from, to);
  res.json({ slots });
});

apiRouter.post('/public/booking/:token/confirm', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!allowPublicBookingRequest(req, res)) return;
  if (req.get('origin') && !requestOriginIsSame(req)) return res.status(403).json({ error: 'Cross-origin boeking geweigerd.', code: 'CROSS_ORIGIN_DENIED' });
  const token = String(req.params.token || '');
  const idempotencyKey = String(req.body?.idempotency_key || '');
  const startIso = String(req.body?.start_iso || '');
  const endIso = String(req.body?.end_iso || '');
  if (!/^[\w-]{16,191}$/.test(idempotencyKey) || !Number.isFinite(Date.parse(startIso)) || !Number.isFinite(Date.parse(endIso)) || Date.parse(endIso) <= Date.parse(startIso)) {
    return res.status(400).json({ error: 'Ongeldige boekingsgegevens.', code: 'INVALID_BOOKING_REQUEST' });
  }
  const found = await resolveBookingToken(token);
  if (!found) return publicBookingError(res, found);
  const prior = await db.prepare(`SELECT id, job_id, start_iso, end_iso, status FROM appointments WHERE company_id = ? AND idempotency_key = ?`).get<any>(found.link.company_id, idempotencyKey);
  if (prior) {
    if (!idempotencyRequestMatches(prior, { job_id: found.link.job_id, start_iso: startIso, end_iso: endIso })) return res.status(409).json({ error: 'Deze idempotentiesleutel is al voor een andere boeking gebruikt.', code: 'IDEMPOTENCY_KEY_REUSED' });
    return res.json({ confirmed: true, appointment: { id: prior.id, start_iso: prior.start_iso, end_iso: prior.end_iso, status: prior.status } });
  }
  if (publicBookingError(res, found)) return;
  try {
    const result = await confirmCustomerBooking(found!, token, idempotencyKey, startIso, endIso);
    let confirmationStatus: 'queued' | 'simulation' | 'failed' = 'simulation';
    let confirmationError: string | null = null;
    try {
      const slotLabel = `${new Intl.DateTimeFormat('nl-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' }).format(new Date(startIso))} (${new Intl.DateTimeFormat('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }).format(new Date(startIso))})`;
      const queuedId = await sendWhatsAppConversationMessage(found!.link.company_id, found!.link.job_id, `FavorCool bevestigt uw installatieafspraak op ${slotLabel}.`);
      confirmationStatus = queuedId ? 'queued' : 'simulation';
    } catch (error) {
      confirmationStatus = 'failed';
      confirmationError = error instanceof Error ? error.message : 'Afspraakbevestiging kon niet in de outbox.';
      await logActivity(found!.link.company_id, 'OptiGrid', 'Afspraak vastgelegd; WhatsApp-bevestiging mislukt', 'job', found!.link.job_id, confirmationError, 'handmatige_invoer');
    }
    res.status(201).json({ ...result, confirmation_status: confirmationStatus, confirmation_error: confirmationError });
  } catch (error: any) {
    if (error?.code === 'BOOKING_ALREADY_CONFIRMED') return res.status(409).json({ error: 'Deze werkbon is al geboekt.', code: 'BOOKING_ALREADY_CONFIRMED' });
    if (error?.code === 'BOOKING_SLOT_UNAVAILABLE') {
      const current = await publicSlotsForToken(token, startIso.slice(0, 10), nextDateYmd(startIso.slice(0, 10), 7));
      return res.status(409).json({ error: 'Dit tijdslot is intussen niet meer beschikbaar. Kies een nieuw moment.', code: 'BOOKING_SLOT_UNAVAILABLE', slots: current });
    }
    if (error?.code === 'SITE_PHOTO_REQUIRED') return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
    if (error?.code === 'BOOKING_NOT_CURRENT') return res.status(409).json({ error: 'De goedgekeurde planningsvoorwaarden zijn gewijzigd.', code: 'BOOKING_NOT_CURRENT' });
    if (error?.code === 'IDEMPOTENCY_KEY_REUSED') return res.status(409).json({ error: 'Deze idempotentiesleutel is al voor een andere boeking gebruikt.', code: 'IDEMPOTENCY_KEY_REUSED' });
    if (error?.code === 'BOOKING_LINK_INVALID') return res.status(404).json({ error: 'Deze boekingslink is niet meer geldig.', code: 'BOOKING_LINK_INVALID' });
    if (error?.code === 'BOOKING_LINK_EXPIRED') return res.status(410).json({ error: 'Deze boekingslink is verlopen.', code: 'BOOKING_LINK_EXPIRED' });
    return res.status(500).json({ error: 'De boeking kon niet definitief worden vastgelegd.', code: 'BOOKING_CONFIRMATION_FAILED' });
  }
});

async function handleIncomingWhatsAppMessage(message: { id: string; sender: string; text: string; timestamp: string }): Promise<{ companyId: string; jobId: string } | void> {
  const sender = normalizeWhatsAppE164(message.sender);
  if (!sender) return;
  let target: { companyId: string; jobId: string } | null = null;
  if (isAllowedWhatsAppCustomerNumber(sender)) {
    target = await resolveActiveWhatsAppTarget();
  } else {
    const activeJobs = (await db.prepare(`SELECT id, company_id, customer_phone FROM jobs WHERE archived = 0 AND whatsapp_consent = 1 AND workflow_status IN ('in_afwachting', 'ingepland')`).all() as any[])
      .filter((job) => normalizeWhatsAppE164(job.customer_phone || '') === sender);
    if (activeJobs.length === 1) target = { companyId: activeJobs[0].company_id, jobId: activeJobs[0].id };
    else if (activeJobs.length > 1) {
      for (const companyId of new Set(activeJobs.map((job) => job.company_id))) {
        await logActivity(companyId, 'OptiGrid WhatsApp', 'Inkomend gesprek ambigu', 'whatsapp_conversation', 'unresolved', 'Er zijn meerdere actieve werkbonnen met toestemming voor hetzelfde afzendernummer; bericht is niet gekoppeld.', 'handmatige_invoer');
      }
      return;
    }
  }
  if (!target) return;
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%')`).get(target.jobId, target.companyId);
  if (!job) return;
  const communicationId = await recordWhatsAppMessage(target.companyId, target.jobId, 'inkomend', message.sender, message.text, message.timestamp, message.id);
  if (!communicationId) return target;
  try {
    await processWhatsAppCustomerMessage(target.companyId, target.jobId, message.text, message.sender);
  } catch (error: any) {
    const detail = String(error?.message || 'Automatische verwerking is mislukt.');
    await placeWhatsAppInHandoff(target.companyId, target.jobId, detail, message.text);
  }
  return target;
}

whatsappManager.onMessage(async (message) => { await enqueueWhatsAppInbound(message); });
let stopWhatsAppWorkers: (() => void) | null = null;
let proposalCleanupTimer: ReturnType<typeof setInterval> | null = null;
export async function cleanupExpiredWhatsAppProposals() {
  await cleanupExpiredWhatsAppProposalsForCompany();
}
export function startWhatsAppProposalCleanup() {
  if (proposalCleanupTimer) return;
  proposalCleanupTimer = setInterval(() => { void cleanupExpiredWhatsAppProposals().catch((error) => console.error('WhatsApp-voorstelcleanup mislukt:', error)); }, 60_000);
  proposalCleanupTimer.unref?.();
}
export function startWhatsAppBackgroundWorkers() {
  startWhatsAppProposalCleanup();
  if (stopWhatsAppWorkers) return;
  stopWhatsAppWorkers = startWhatsAppQueueWorkers({
    handleInbound: handleIncomingWhatsAppMessage,
    sendOutbound: async (item) => {
      const sent = await whatsappManager.sendToRecipient(item.recipient, item.text, item.mode === 'PRODUCTIE' && item.consent);
      if (item.companyId && item.jobId) {
        await recordWhatsAppMessage(item.companyId, item.jobId, 'uitgaand', WHATSAPP_PLANNER_NUMBER, item.text);
      }
      return sent;
    },
  });
}

const ensureWhatsAppWorkers = startWhatsAppBackgroundWorkers;

// Express 4 does not forward rejected async route handlers automatically.
// Wrap each registered handler so MySQL failures reach the existing API error middleware.
for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
  const register = (apiRouter[method] as (...args: any[]) => unknown).bind(apiRouter);
  (apiRouter as any)[method] = (...args: any[]) => register(...args.map((arg) =>
    typeof arg === 'function'
      ? (req: Request, res: Response, next: express.NextFunction) => Promise.resolve(arg(req, res, next)).catch(next)
      : arg
  ));
}

apiRouter.use('/auth', authRoutes);

const tenantResourceTables: Record<string, string> = {
  warehouses: 'warehouses', technicians: 'technicians', teams: 'teams', devices: 'devices',
  vehicles: 'vehicles', tools: 'tools', knowledge: 'knowledge_items', jobs: 'jobs',
  'ai-questions': 'ai_questions', appointments: 'appointments', exceptions: 'exceptions', 'job-photos': 'job_photos',
  'business-rules': 'business_rules', integrations: 'integrations',
};

const tenantReferenceTables: Record<string, string> = {
  job_id: 'jobs', team_id: 'teams', knowledge_id: 'knowledge_items', warehouse_id: 'warehouses', main_warehouse_id: 'warehouses',
  base_warehouse_id: 'warehouses', home_warehouse_id: 'warehouses', assigned_technician_id: 'technicians',
  lead_technician_id: 'technicians',
};
const tenantReferenceArrays: Record<string, string> = {
  technician_ids: 'technicians', member_ids: 'technicians', alternative_warehouse_ids: 'warehouses',
  photo_ids: 'job_photos',
};

async function belongsToTenant(table: string, id: unknown, companyId: string): Promise<boolean> {
  if (id === null || id === undefined || id === '') return true;
  if (typeof id !== 'string') return false;
  const row = await db.prepare(`SELECT id FROM ${table} WHERE id = ? AND company_id = ?`).get(id, companyId);
  return Boolean(row);
}

async function enforceTenantScope(req: Request, res: Response, next: express.NextFunction): Promise<void> {
  const user = req.authUser;
  if (!user) { res.status(401).json({ error: 'Meld je aan.', code: 'AUTH_REQUIRED' }); return; }
  if (user.role === 'platform_admin') { next(); return; }
  const companyId = user.companyId;
  if (!companyId) { res.status(403).json({ error: 'Geen bedrijfsomgeving gekoppeld.' }); return; }
  if (req.path === '/adapters/status' || req.path === '/admin' || req.path.startsWith('/admin/') || req.path === '/companies' || req.path.startsWith('/companies/')) {
    res.status(403).json({ error: 'Alleen Fourth Grid-beheerders hebben toegang.' }); return;
  }
  const suppliedCompany = req.query.companyId ?? req.query.company_id ?? req.body?.company_id ?? req.body?.companyId;
  if (suppliedCompany !== undefined && String(suppliedCompany) !== companyId) {
    res.status(403).json({ error: 'Geen toegang tot deze bedrijfsomgeving.' }); return;
  }
  req.query.companyId = companyId;
  req.body = req.body && typeof req.body === 'object' ? req.body : {};
  if (req.method !== 'GET' && req.method !== 'HEAD') req.body.company_id = companyId;

  const [root, resourceId] = req.path.split('/').filter(Boolean);
  const table = root ? tenantResourceTables[root] : undefined;
  if (table && resourceId && !['extract', 'won-offer'].includes(resourceId)) {
    if (!(await belongsToTenant(table, resourceId, companyId))) {
      res.status(404).json({ error: 'Gegeven niet gevonden.' }); return;
    }
  }
  for (const [key, refTable] of Object.entries(tenantReferenceTables)) {
    if (req.body[key] && !(await belongsToTenant(refTable, req.body[key], companyId))) {
      res.status(403).json({ error: 'Een gekoppeld gegeven hoort bij een andere bedrijfsomgeving.' }); return;
    }
  }
  for (const [key, refTable] of Object.entries(tenantReferenceArrays)) {
    let ids = req.body[key];
    if (typeof ids === 'string') {
      try { ids = JSON.parse(ids); } catch { ids = []; }
    }
    if (ids !== undefined && !Array.isArray(ids)) {
      res.status(400).json({ error: `Ongeldige lijst voor ${key}.` }); return;
    }
    for (const id of ids || []) {
      if (!(await belongsToTenant(refTable, id, companyId))) {
        res.status(403).json({ error: 'Een gekoppeld gegeven hoort bij een andere bedrijfsomgeving.' }); return;
      }
    }
  }
  next();
}

apiRouter.use(requireSession, requireSameOrigin, requirePasswordChangeComplete, (req, res, next) => {
  enforceTenantScope(req, res, next).catch(next);
});

const WORKFLOW_STATES = workflowStates;
const WORKFLOW_TRANSITIONS: Record<string, string[]> = {
  nieuw_binnengekomen: ['in_voorbereiding'],
  in_voorbereiding: ['nieuw_binnengekomen', 'ai_planner'],
  ai_planner: ['in_voorbereiding'],
  in_afwachting: ['in_voorbereiding'],
  ingepland: [],
};

async function saveWorkflowEvent(companyId: string, jobId: string, eventType: string, status: string, summary: string, evidence: unknown = {}, runId: string | null = null, runner: QueryRunner = db) {
  const id = uid('wfe');
  const ts = nowIso();
  await runner.prepare(`INSERT INTO workflow_events (id, company_id, job_id, run_id, event_type, status, summary_text, evidence_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, companyId, jobId, runId, eventType, status, summary, JSON.stringify(evidence), ts);
  return { id, timestamp: ts, step_id: eventType, status, message: summary, source_type: 'deterministische_regels' };
}

function createBookingToken(): string { return crypto.randomBytes(32).toString('hex'); }
function bookingLinkExpiry(): Date {
  const configured = Number(process.env.BOOKING_LINK_TTL_HOURS || 120);
  const hours = Number.isFinite(configured) ? Math.max(1, Math.min(120, Math.floor(configured))) : 120;
  return new Date(Date.now() + hours * 3_600_000);
}

const AUTO_BOOKING_LINK_ACTOR = 'OptiGrid automatische offerteflow';

async function prepareWonOfferBookingLink(input: {
  companyId: string;
  job: Job;
  run: PlanningRun;
  photos: JobPhoto[];
  proposal: Appointment;
  publicOrigin: string;
}): Promise<{ url: string; expires_at: string } | null> {
  const secret = process.env.SESSION_SECRET || '';
  if (input.job.source !== 'won_offer' || !secret || secret.length < 32) return null;
  const approvedTeams = input.run.team_combinations
    .filter((team) => team.feasible)
    .map((team) => ({
      team_id: team.team_id || null,
      technician_ids: team.technician_ids,
      label: team.label,
      warehouse_id: team.warehouse_id,
    }));
  if (!approvedTeams.length || input.run.status !== 'voltooid') return null;

  const durationMinutes = input.job.estimated_duration_minutes
    ?? Math.round((Date.parse(input.proposal.end_iso) - Date.parse(input.proposal.start_iso)) / 60_000);
  const durationSource = input.job.estimated_duration_minutes != null
    ? 'duurwaarde op de werkbon'
    : 'deterministische schedulerinschatting; geen gevalideerde historische duur gekoppeld';
  const adviceId = uid('advice');
  const linkId = uid('link');
  const token = deriveBookingToken(linkId, secret);
  const timestamp = nowIso();
  const expiresAt = bookingLinkExpiry().toISOString();
  const advice = {
    duration_minutes: durationMinutes,
    duration_source: durationSource,
    duration_uncertainty: input.job.estimated_duration_minutes == null
      ? 'voorlopige schedulerinschatting; toetsbaar aan historische uitvoering'
      : 'bronwaarde aanwezig',
    run_status: input.run.status,
    approved_teams: approvedTeams,
    approved_team_ids: approvedTeams.flatMap((team) => team.team_id ? [team.team_id] : []),
    assumptions: [...input.run.events.map((event) => event.message), ...input.proposal.assumptions],
    uncertainty: [],
    candidate_rejections: input.run.candidates.filter((candidate) => !candidate.eligible)
      .map((candidate) => ({ technician_id: candidate.technician_id, reasons: candidate.rejection_reasons })),
    photo_count: input.photos.length,
    photo_content_verified: Boolean(input.job.ai_analysis_validated),
  };

  const saved = await db.transaction(async (tx) => {
    const job = await tx.prepare(`SELECT workflow_version FROM jobs WHERE company_id = ? AND id = ? FOR UPDATE`)
      .get<any>(input.companyId, input.job.id);
    if (!job) return null;
    const existing = await tx.prepare(`SELECT id, expires_at FROM booking_links WHERE company_id = ? AND job_id = ? AND revoked_at IS NULL AND used_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`)
      .get<any>(input.companyId, input.job.id);
    if (existing && !isBookingLinkExpired(existing.expires_at)) {
      const owner = await tx.prepare(`SELECT created_by FROM booking_links WHERE id = ? AND company_id = ?`).get<any>(existing.id, input.companyId);
      if (owner?.created_by === AUTO_BOOKING_LINK_ACTOR) return { id: existing.id, expiresAt: existing.expires_at };
      return null;
    }
    const previous = await tx.prepare(`SELECT MAX(version) AS version FROM workflow_advice WHERE company_id = ? AND job_id = ?`)
      .get<any>(input.companyId, input.job.id);
    const version = Number(previous?.version || 0) + 1;
    await tx.prepare(`INSERT INTO workflow_advice (id, company_id, job_id, version, run_id, status, summary_text, advice_json, decided_by, decided_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?)`)
      .run(adviceId, input.companyId, input.job.id, version, input.run.id, input.run.summary_text, JSON.stringify(advice), AUTO_BOOKING_LINK_ACTOR, timestamp, timestamp);
    await tx.prepare(`UPDATE booking_links SET revoked_at = ? WHERE company_id = ? AND job_id = ? AND used_at IS NULL AND revoked_at IS NULL`)
      .run(timestamp, input.companyId, input.job.id);
    await tx.prepare(`INSERT INTO booking_links (id, company_id, job_id, advice_id, token_hash, expires_at, revoked_at, used_at, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`)
      .run(linkId, input.companyId, input.job.id, adviceId, bookingTokenHash(token), expiresAt, AUTO_BOOKING_LINK_ACTOR, timestamp);
    await tx.prepare(`UPDATE jobs SET workflow_status = 'in_afwachting', workflow_version = workflow_version + 1, updated_at = ? WHERE company_id = ? AND id = ?`)
      .run(timestamp, input.companyId, input.job.id);
    await saveWorkflowEvent(input.companyId, input.job.id, 'customer_booking_link_prepared', 'voltooid',
      'Deterministische planning voltooid; beveiligde klantboekingslink is beschikbaar voor de gecontroleerde teststroom.',
      { run_id: input.run.id, advice_id: adviceId, advice_version: version, expires_at: expiresAt, outbound_message_sent: false }, input.run.id, tx);
    return { id: linkId, expiresAt };
  });
  if (!saved) return null;
  return {
    url: `${input.publicOrigin.replace(/\/$/, '')}/boeken/${deriveBookingToken(saved.id, secret)}`,
    expires_at: saved.expiresAt,
  };
}

apiRouter.get('/workflow/jobs', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`
    SELECT j.*, (SELECT MAX(al.created_at) FROM activity_logs al WHERE al.entity_id = j.id) AS latest_activity_at,
      wa.id AS latest_advice_id, wa.status AS latest_advice_status, wa.summary_text AS latest_advice_summary,
      (SELECT e.reasons_json FROM exceptions e WHERE e.company_id = j.company_id AND e.job_id = j.id AND e.status = 'open' ORDER BY e.created_at DESC LIMIT 1) AS open_exception_reasons_json,
      COALESCE(photo_counts.photo_count, 0) AS photo_count,
      COALESCE(question_counts.open_question_count, 0) AS open_question_count,
      active_auto_link.id AS active_auto_link_id,
      active_auto_link.expires_at AS active_auto_link_expires_at,
      JSON_UNQUOTE(JSON_EXTRACT(wa.advice_json, '$.approved_teams[0].team_id')) AS proposed_team_id, t.name AS proposed_team_name
    FROM jobs j
    LEFT JOIN workflow_advice wa ON wa.id = (SELECT wa2.id FROM workflow_advice wa2 WHERE wa2.company_id = j.company_id AND wa2.job_id = j.id ORDER BY wa2.version DESC LIMIT 1)
    LEFT JOIN teams t ON t.company_id = j.company_id AND t.id = JSON_UNQUOTE(JSON_EXTRACT(wa.advice_json, '$.approved_teams[0].team_id'))
    LEFT JOIN (SELECT company_id, job_id, COUNT(*) AS photo_count FROM job_photos GROUP BY company_id, job_id) photo_counts
      ON photo_counts.company_id = j.company_id AND photo_counts.job_id = j.id
    LEFT JOIN (SELECT company_id, job_id, COUNT(*) AS open_question_count FROM ai_questions WHERE status = 'open' GROUP BY company_id, job_id) question_counts
      ON question_counts.company_id = j.company_id AND question_counts.job_id = j.id
    LEFT JOIN booking_links active_auto_link ON active_auto_link.id = (
      SELECT bl2.id FROM booking_links bl2
      WHERE bl2.company_id = j.company_id AND bl2.job_id = j.id AND bl2.created_by = ?
        AND bl2.revoked_at IS NULL AND bl2.used_at IS NULL
      ORDER BY bl2.created_at DESC LIMIT 1
    )
    WHERE j.company_id = ? AND j.archived = 0 ORDER BY j.updated_at DESC
  `).all(AUTO_BOOKING_LINK_ACTOR, companyId) as any[];
  const jobs = [];
  for (const row of rows) {
    if (!WORKFLOW_STATES.includes(row.workflow_status)) row.workflow_status = 'nieuw_binnengekomen';
    const activeAutoLink = row.active_auto_link_id
      ? { id: row.active_auto_link_id, expires_at: row.active_auto_link_expires_at }
      : null;
    const tokenSecret = process.env.SESSION_SECRET || '';
    const baseOrigin = String(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const bookingUrl = activeAutoLink && !isBookingLinkExpired(activeAutoLink.expires_at) && tokenSecret.length >= 32
      ? `${baseOrigin}/boeken/${deriveBookingToken(activeAutoLink.id, tokenSecret)}`
      : null;
    const missing: string[] = [];
    if (!Number(row.photo_count)) missing.push('Werffoto ontbreekt');
    if (!row.installation_address && !row.city) missing.push('Installatielocatie ontbreekt');
    if (Number(row.open_question_count)) missing.push(`${row.open_question_count} open technische vraag/vragen`);
    missing.push(...safeJsonParse<string[]>(row.open_exception_reasons_json, []));
    jobs.push({
      id: row.id, company_id: row.company_id, reference_code: row.reference_code, customer_name: row.customer_name,
      city: row.city, advisor_name: row.advisor_name || '', outdoor_unit_count: row.outdoor_unit_count, description: row.description, products: safeJsonParse(row.products_json, []),
      indoor_unit_count: row.indoor_unit_count, estimated_duration_minutes: row.estimated_duration_minutes,
      workflow_status: row.workflow_status, workflow_version: Number(row.workflow_version || 1),
      latest_advice_id: row.latest_advice_id || null, latest_advice_status: row.latest_advice_status || null,
      booking_url: bookingUrl, booking_link_expires_at: bookingUrl && activeAutoLink ? activeAutoLink.expires_at : null,
      proposed_team_name: row.proposed_team_name || null, missing_information: [...new Set(missing)],
      next_action: row.planning_status === 'wacht_op_info'
        ? 'Beantwoord de open technische vraag'
        : row.planning_status === 'uitzondering'
          ? 'Controleer de planningsblokkade'
          : ({ nieuw_binnengekomen: 'Neem in voorbereiding', in_voorbereiding: 'Controleer dossier en start AI-planner', ai_planner: row.latest_advice_status === 'pending' ? 'Beoordeel planningsadvies' : 'Genereer planningsadvies', in_afwachting: bookingUrl ? 'Klant kiest via persoonlijke boekingslink' : 'Wacht op klantbevestiging', ingepland: 'Installatie uitvoeren' } as Record<string,string>)[row.workflow_status],
      last_activity_at: row.latest_activity_at || row.updated_at,
      updated_at: row.updated_at,
    });
  }
  res.json({ jobs });
});

apiRouter.get('/workflow/jobs/:id/events', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const runId = String(req.query.run_id || '');
  const rows = await db.prepare(`SELECT id, event_type, status, summary_text, evidence_json, created_at, run_id FROM workflow_events WHERE company_id = ? AND job_id = ? AND (? = '' OR run_id = ?) ORDER BY created_at ASC`)
    .all(companyId, req.params.id, runId, runId) as any[];
  const events = rows.map((row) => ({ id: row.id, timestamp: row.created_at, step_id: row.event_type, status: row.status, message: row.summary_text, source_type: 'deterministische_regels', evidence: safeJsonParse(row.evidence_json, {}) }));
  const runs = runId
    ? await db.prepare(`SELECT id, events_json FROM planning_runs WHERE id = ? AND company_id = ? AND job_id = ?`).all(runId, companyId, req.params.id) as any[]
    : await db.prepare(`SELECT id, events_json FROM planning_runs WHERE company_id = ? AND job_id = ? ORDER BY started_at DESC LIMIT 1`).all(companyId, req.params.id) as any[];
  for (const run of runs) events.push(...safeJsonParse<any[]>(run.events_json, []));
  events.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  res.json({ events });
});

apiRouter.post('/jobs/:id/workflow', async (req: Request, res: Response) => {
  const { company_id: companyId, to_status: next, expected_version: expectedVersion } = req.body || {};
  if (!companyId || !isValidWorkflowState(next)) return res.status(400).json({ error: 'Ongeldige workflowstatus.', code: 'INVALID_WORKFLOW_STATUS' });
  const changed = await db.transaction(async (tx) => {
    const job = await tx.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(req.params.id, companyId);
    if (!job) return { status: 'missing' as const };
    if (Number(job.workflow_version || 1) !== Number(expectedVersion)) return { status: 'stale' as const, current: job };
    const current = job.workflow_status || 'nieuw_binnengekomen';
    if (!canTransitionWorkflow(current, next)) return { status: 'invalid' as const, current };
    if (next === 'ai_planner') {
      const photo = await tx.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? LIMIT 1`).get(companyId, req.params.id);
      if (!photo) return { status: 'photo' as const };
    }
    const ts = nowIso();
    await tx.prepare(`UPDATE jobs SET workflow_status = ?, workflow_version = workflow_version + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(next, ts, req.params.id, companyId);
    if (next === 'in_voorbereiding' && current === 'in_afwachting') await tx.prepare(`UPDATE booking_links SET revoked_at = ? WHERE company_id = ? AND job_id = ? AND used_at IS NULL AND revoked_at IS NULL`).run(ts, companyId, req.params.id);
    await saveWorkflowEvent(companyId, req.params.id, 'workflow_transition', 'voltooid', `Workflowstatus gewijzigd van ${current} naar ${next}.`, { from: current, to: next, actor: req.authUser?.displayName || req.authUser?.username || 'Gebruiker' }, null, tx);
    return { status: 'ok' as const, job: await tx.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get<any>(req.params.id, companyId) };
  });
  if (changed.status === 'missing') return res.status(404).json({ error: 'Werkbon niet gevonden.' });
  if (changed.status === 'stale') return res.status(409).json({ error: 'De werkbon is gewijzigd. Vernieuw het bord.', code: 'WORKFLOW_VERSION_CONFLICT', workflow_version: changed.current.workflow_version });
  if (changed.status === 'invalid') return res.status(409).json({ error: `Overgang van ${changed.current} naar ${next} is niet toegestaan.`, code: 'INVALID_WORKFLOW_TRANSITION' });
  if (changed.status === 'photo') return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
  res.json({ job: mapJob(changed.job), workflow_status: changed.job.workflow_status, workflow_version: Number(changed.job.workflow_version) });
});

apiRouter.post('/jobs/:id/planning-advice', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  if (!companyId) return res.status(400).json({ error: 'company_id ontbreekt.' });
  if (activePlannerCompanyLocks.has(companyId)) return res.status(409).json({ error: 'Er wordt al één werkbon verwerkt voor dit bedrijf.', code: 'PLANNER_BUSY' });
  activePlannerCompanyLocks.add(companyId);
  let persistentLockToken: string | null;
  try { persistentLockToken = await acquirePersistentPlannerLock(companyId, req.params.id); }
  catch (error) { activePlannerCompanyLocks.delete(companyId); throw error; }
  if (!persistentLockToken) {
    activePlannerCompanyLocks.delete(companyId);
    return res.status(409).json({ error: 'Er wordt al één werkbon verwerkt voor dit bedrijf.', code: 'PLANNER_BUSY' });
  }
  try {
  const started = await db.transaction(async (tx) => {
    const current = await tx.prepare(`SELECT * FROM jobs WHERE company_id = ? AND id = ? FOR UPDATE`).get<any>(companyId, req.params.id);
    if (!current) return { status: 'missing' as const };
    if (!['in_voorbereiding', 'ai_planner'].includes(current.workflow_status)) return { status: 'state' as const };
    const photo = await tx.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? LIMIT 1`).get(companyId, req.params.id);
    if (!photo) return { status: 'photo' as const };
    if (current.workflow_status === 'in_voorbereiding') {
      await tx.prepare(`UPDATE jobs SET workflow_status = 'ai_planner', workflow_version = workflow_version + 1, updated_at = ? WHERE company_id = ? AND id = ?`).run(nowIso(), companyId, req.params.id);
      await saveWorkflowEvent(companyId, req.params.id, 'planner_started', 'actief', 'Werkbon naar AI-planner verplaatst; bestaande planningsengine gestart.', {}, null, tx);
    }
    return { status: 'ok' as const };
  });
  if (started.status === 'missing') return res.status(404).json({ error: 'Werkbon niet gevonden.' });
  if (started.status === 'state') return res.status(409).json({ error: 'Werkbon moet eerst in voorbereiding staan.', code: 'INVALID_WORKFLOW_STATE' });
  if (started.status === 'photo') return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
  const input = await loadWorkflowPlanningInput(companyId, req.params.id);
  if (!input.photos.length) return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
  const runId = uid('run');
  const runStartedAt = nowIso();
  await db.transaction(async (tx) => {
    await tx.prepare(`INSERT INTO planning_runs (id, company_id, job_id, trigger_source, status, workflow_steps_json, candidates_json, team_combinations_json, events_json, proposals_json, summary_text, started_at, completed_at) VALUES (?, ?, ?, ?, 'actief', '[]', '[]', '[]', '[]', '[]', ?, ?, NULL)`)
      .run(runId, companyId, req.params.id, 'Planning Workflow advies', 'De planningrun is aangemaakt en wacht op de deterministische berekening.', runStartedAt);
    await saveWorkflowEvent(companyId, req.params.id, 'planning_run_started', 'actief', 'Persistente planningrun aangemaakt; deterministische berekening gestart.', { run_id: runId }, runId, tx);
  });
  let result;
  try {
    result = defaultScheduler.solveJobPlanning({ ...input, simulationMode: false, triggerSource: 'Planning Workflow advies', runId, startedAt: runStartedAt });
  } catch (error) {
    const failedAt = nowIso();
    await db.transaction(async (tx) => {
      await tx.prepare(`UPDATE planning_runs SET status = 'mislukt', summary_text = ?, completed_at = ? WHERE id = ? AND company_id = ?`).run('De planningrun is mislukt tijdens de berekening.', failedAt, runId, companyId);
      await saveWorkflowEvent(companyId, req.params.id, 'planning_run_failed', 'mislukt', 'De deterministische planning kon niet worden afgerond.', { run_id: runId }, runId, tx);
    });
    console.error('[OptiGrid planning] run mislukt', { run_id: runId, code: error instanceof Error ? error.name : 'UnknownError' });
    return res.status(500).json({ error: 'De planningsberekening is mislukt.', code: 'PLANNING_RUN_FAILED', run_id: runId });
  }
  const adviceId = uid('advice');
  const latest = await db.prepare(`SELECT MAX(version) AS version FROM workflow_advice WHERE company_id = ? AND job_id = ?`).get<any>(companyId, req.params.id);
  const version = Number(latest?.version || 0) + 1;
  const plannerProposal = result.createdAppointments[0];
  const duration = input.job.estimated_duration_minutes || (plannerProposal ? Math.round((Date.parse(plannerProposal.end_iso) - Date.parse(plannerProposal.start_iso)) / 60000) : null);
  const durationSource = input.job.estimated_duration_minutes != null
    ? 'duurwaarde op de werkbon'
    : plannerProposal?.assumptions.find((value) => value.toLowerCase().includes('duurprovenance')) || 'Voorlopige schedulerinschatting; bron moet door medewerker gevalideerd worden.';
  const approvedTeams = result.run.status === 'voltooid' ? result.run.team_combinations.filter((combo) => combo.feasible).map((combo) => ({ team_id: combo.team_id || null, technician_ids: combo.technician_ids, label: combo.label, warehouse_id: combo.warehouse_id })) : [];
  const advice = { duration_minutes: duration, duration_source: durationSource, duration_uncertainty: input.job.estimated_duration_minutes == null ? 'voorlopig; geen gevalideerde historische duur gekoppeld' : 'bronwaarde aanwezig; inhoudelijke validatie vereist', run_status: result.run.status, approved_teams: approvedTeams, approved_team_ids: approvedTeams.flatMap((t) => t.team_id ? [t.team_id] : []), assumptions: [...result.run.events.map((event) => event.message), ...(plannerProposal?.assumptions || [])], uncertainty: result.exceptionReasons, candidate_rejections: result.run.candidates.filter((c) => !c.eligible).map((c) => ({ technician_id: c.technician_id, reasons: c.rejection_reasons })), photo_count: input.photos.length, photo_content_verified: false };
  const summary = result.run.summary_text;
  const ts = nowIso();
  await db.transaction(async (tx) => {
    await tx.prepare(`UPDATE planning_runs SET status = ?, workflow_steps_json = ?, candidates_json = ?, team_combinations_json = ?, events_json = ?, proposals_json = ?, summary_text = ?, completed_at = ? WHERE id = ? AND company_id = ?`)
      .run(result.run.status, JSON.stringify(result.run.workflow_steps), JSON.stringify(result.run.candidates), JSON.stringify(result.run.team_combinations), JSON.stringify(result.run.events), JSON.stringify(result.run.proposals), result.run.summary_text, result.run.completed_at, runId, companyId);
    await tx.prepare(`INSERT INTO workflow_advice (id, company_id, job_id, version, run_id, status, summary_text, advice_json, decided_by, decided_at, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, NULL, NULL, ?)`)
      .run(adviceId, companyId, req.params.id, version, result.run.id, summary, JSON.stringify(advice), ts);
    await saveWorkflowEvent(companyId, req.params.id, 'planning_advice_generated', result.run.status, 'De deterministische planningsengine controleerde het dossier, de aanwezigheid van een werffoto, kennis, ploegvoorwaarden en beschikbaarheid. De foto-inhoud of route is niet visueel geverifieerd.', { run_id: result.run.id, advice_id: adviceId, advice_version: version, duration_minutes: duration, duration_source: durationSource, approved_teams: approvedTeams, assumptions: advice.assumptions, rejected_candidates: advice.candidate_rejections, photo_count: input.photos.length, photo_content_verified: false }, result.run.id, tx);
  });
  res.status(201).json({ advice: { id: adviceId, version, status: 'pending', summary, ...advice }, run_id: result.run.id, workflow_steps: result.run.workflow_steps, events: result.run.events });
  } finally {
    activePlannerCompanyLocks.delete(companyId);
    await releasePersistentPlannerLock(companyId, persistentLockToken);
  }
});

apiRouter.post('/jobs/:id/planning-advice/:adviceId/decision', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const decision = String(req.body?.decision || '');
  const expectedVersion = Number(req.body?.expected_version);
  if (!['approve', 'reject', 'return', 'adjust'].includes(decision)) return res.status(400).json({ error: 'Ongeldige beslissing.' });
  const job = await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get<any>(req.params.id, companyId);
  if (!job) return res.status(404).json({ error: 'Werkbon niet gevonden.' });
  if (job.workflow_status !== 'ai_planner' || Number(job.workflow_version || 1) !== expectedVersion) return res.status(409).json({ error: 'Werkbonstatus is gewijzigd; vernieuw het dossier.', code: 'WORKFLOW_VERSION_CONFLICT' });
  const adviceRow = await db.prepare(`SELECT * FROM workflow_advice WHERE id = ? AND company_id = ? AND job_id = ?`).get<any>(req.params.adviceId, companyId, req.params.id);
  if (!adviceRow || adviceRow.status !== 'pending') return res.status(404).json({ error: 'Actueel planningsadvies niet gevonden.' });
  if (decision === 'adjust') {
    const currentAdvice = safeJsonParse<any>(adviceRow.advice_json, {});
    const changes = req.body?.adjustments || {};
    if (changes.duration_minutes !== undefined && (!Number.isInteger(Number(changes.duration_minutes)) || Number(changes.duration_minutes) < 60 || Number(changes.duration_minutes) > 1440)) {
      return res.status(400).json({ error: 'Duur moet tussen 60 en 1440 minuten liggen.', code: 'INVALID_ADJUSTMENT' });
    }
    if (changes.approved_teams !== undefined) {
      if (!Array.isArray(changes.approved_teams) || changes.approved_teams.length === 0) return res.status(400).json({ error: 'Selecteer minstens één geschikte ploeg.', code: 'INVALID_ADJUSTMENT' });
      const canonical = new Set((currentAdvice.approved_teams || []).map((team: any) => `${team.team_id || ''}|${[...(team.technician_ids || [])].sort().join(',')}`));
      if (changes.approved_teams.some((team: any) => !canonical.has(`${team.team_id || ''}|${[...(team.technician_ids || [])].sort().join(',')}`))) return res.status(400).json({ error: 'Aanpassing bevat een ploeg die niet door de planner geschikt is bevonden.', code: 'INVALID_ADJUSTMENT' });
    }
    const input = await loadWorkflowPlanningInput(companyId, req.params.id);
    if (!input.photos.length) return res.status(409).json({ error: 'Voeg eerst een werffoto toe.', code: 'SITE_PHOTO_REQUIRED' });
    if (changes.duration_minutes !== undefined) input.job.estimated_duration_minutes = Number(changes.duration_minutes);
    const rerun = changes.duration_minutes !== undefined
      ? defaultScheduler.solveJobPlanning({ ...input, simulationMode: false, triggerSource: 'Medewerker past planningsadvies aan' })
      : null;
    const allowedTeams = rerun
      ? rerun.run.team_combinations.filter((combo) => combo.feasible).map((combo) => ({ team_id: combo.team_id || null, technician_ids: combo.technician_ids, label: combo.label, warehouse_id: combo.warehouse_id }))
      : currentAdvice.approved_teams;
    const selectedTeams = changes.approved_teams === undefined
      ? allowedTeams
      : allowedTeams.filter((team: any) => changes.approved_teams.some((selected: any) => `${selected.team_id || ''}|${[...(selected.technician_ids || [])].sort().join(',')}` === `${team.team_id || ''}|${[...(team.technician_ids || [])].sort().join(',')}`));
    if (!selectedTeams?.length) return res.status(409).json({ error: 'De aangepaste voorwaarden leveren geen geschikte ploeg op.', code: 'NO_APPROVED_TEAMS' });
    const nextAdvice = { ...currentAdvice, approved_teams: selectedTeams, approved_team_ids: selectedTeams.flatMap((team: any) => team.team_id ? [team.team_id] : []) };
    if (rerun) {
      const proposedDuration = rerun.run.proposals[0] ? Math.round((Date.parse(rerun.run.proposals[0].end_iso) - Date.parse(rerun.run.proposals[0].start_iso)) / 60000) : Number(changes.duration_minutes);
      nextAdvice.duration_minutes = proposedDuration;
      nextAdvice.duration_source = 'door bevoegde medewerker aangepast; opnieuw door deterministische planner gevalideerd';
      nextAdvice.run_status = rerun.run.status;
    }
    nextAdvice.human_adjustments = [...(currentAdvice.human_adjustments || []), { at: nowIso(), by: req.authUser?.displayName || req.authUser?.username || 'Gebruiker', notes: String(req.body?.notes || '').slice(0, 1000), adjustments: changes }];
    const versionRow = await db.prepare(`SELECT MAX(version) AS version FROM workflow_advice WHERE company_id = ? AND job_id = ?`).get<any>(companyId, req.params.id);
    const nextAdviceId = uid('advice');
    const nextVersion = Number(versionRow?.version || adviceRow.version) + 1;
    const runId = rerun?.run.id || adviceRow.run_id;
    const nextSummary = rerun?.run.summary_text || adviceRow.summary_text;
    const saved = await db.transaction(async (tx) => {
      const locked = await tx.prepare(`SELECT workflow_status, workflow_version FROM jobs WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(req.params.id, companyId);
      const lockedAdvice = await tx.prepare(`SELECT status FROM workflow_advice WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(req.params.adviceId, companyId);
      if (!locked || !lockedAdvice || locked.workflow_status !== 'ai_planner' || Number(locked.workflow_version) !== expectedVersion || lockedAdvice.status !== 'pending') return false;
      if (rerun) await tx.prepare(`INSERT INTO planning_runs (id, company_id, job_id, trigger_source, status, workflow_steps_json, candidates_json, team_combinations_json, events_json, proposals_json, summary_text, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(rerun.run.id, companyId, req.params.id, rerun.run.trigger_source, rerun.run.status, JSON.stringify(rerun.run.workflow_steps), JSON.stringify(rerun.run.candidates), JSON.stringify(rerun.run.team_combinations), JSON.stringify(rerun.run.events), JSON.stringify(rerun.run.proposals), rerun.run.summary_text, rerun.run.started_at, rerun.run.completed_at);
      await tx.prepare(`UPDATE workflow_advice SET status = 'adjusted', decided_by = ?, decided_at = ? WHERE id = ? AND company_id = ?`).run(req.authUser?.displayName || req.authUser?.username || 'Gebruiker', nowIso(), req.params.adviceId, companyId);
      await tx.prepare(`INSERT INTO workflow_advice (id, company_id, job_id, version, run_id, status, summary_text, advice_json, decided_by, decided_at, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, NULL, NULL, ?)`)
        .run(nextAdviceId, companyId, req.params.id, nextVersion, runId, nextSummary, JSON.stringify(nextAdvice), nowIso());
      await saveWorkflowEvent(companyId, req.params.id, 'planning_advice_adjusted', 'voltooid', 'Medewerker wijzigde uitvoeringsvoorwaarden; nieuwe adviesversie opgeslagen voor expliciete goedkeuring.', { prior_advice_id: req.params.adviceId, advice_id: nextAdviceId, advice_version: nextVersion, adjustments: changes, notes: String(req.body?.notes || '').slice(0, 1000) }, runId, tx);
      return true;
    });
    if (!saved) return res.status(409).json({ error: 'Werkbonstatus is gewijzigd; vernieuw het dossier.', code: 'WORKFLOW_VERSION_CONFLICT' });
    return res.json({ advice: { id: nextAdviceId, version: nextVersion, status: 'pending', summary: nextSummary, ...nextAdvice }, run_id: runId, workflow_status: 'ai_planner' });
  }
  if (decision === 'approve') {
    const advice = safeJsonParse<any>(adviceRow.advice_json, {});
    if (!advice.approved_teams?.length) return res.status(409).json({ error: 'Er zijn geen geschikte ploegen in dit advies.', code: 'NO_APPROVED_TEAMS' });
    if (advice.run_status && advice.run_status !== 'voltooid') return res.status(409).json({ error: 'Alleen een strikt voltooid advies kan worden goedgekeurd.', code: 'PLANNING_NOT_EXECUTABLE' });
    const input = await loadWorkflowPlanningInput(companyId, req.params.id);
    input.job.estimated_duration_minutes = adviceDuration(adviceRow.advice_json, input.job.estimated_duration_minutes);
    if (!input.photos.length) return res.status(409).json({ error: 'Voeg eerst een werffoto toe.', code: 'SITE_PHOTO_REQUIRED' });
    if (input.openQuestionsCount > 0) return res.status(409).json({ error: 'Beantwoord de open technische vragen voordat het advies wordt goedgekeurd.', code: 'OPEN_TECHNICAL_QUESTIONS' });
    const maxIndoorUnits = Math.max(1, Math.min(50, Number(input.rules.find((rule: any) => rule.rule_key === 'max_indoor_units' && rule.enabled)?.value ?? 2) || 2));
    if (!input.job.indoor_unit_count || input.job.indoor_unit_count < 1 || input.job.indoor_unit_count > maxIndoorUnits) return res.status(409).json({ error: `Het aantal binnenunits moet binnen de ingestelde scope van 1 tot ${maxIndoorUnits} bevestigd zijn.`, code: 'INDOOR_UNIT_COUNT_REQUIRED' });
    if (!input.job.installation_address && !input.job.city) return res.status(409).json({ error: 'Vul eerst de installatielocatie in.', code: 'INSTALLATION_LOCATION_REQUIRED' });
  }
  const result = await db.transaction(async (tx) => {
    const locked = await tx.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(req.params.id, companyId);
    const lockedAdvice = await tx.prepare(`SELECT * FROM workflow_advice WHERE id = ? AND company_id = ? AND job_id = ? FOR UPDATE`).get<any>(req.params.adviceId, companyId, req.params.id);
    if (!locked || !lockedAdvice || locked.workflow_status !== 'ai_planner' || Number(locked.workflow_version) !== expectedVersion || lockedAdvice.status !== 'pending') return { status: 'stale' as const };
    const ts = nowIso();
    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
    const nextWorkflow = decision === 'approve' ? 'in_afwachting' : 'in_voorbereiding';
    await tx.prepare(`UPDATE workflow_advice SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?`).run(nextStatus, req.authUser?.displayName || req.authUser?.username || 'Gebruiker', ts, req.params.adviceId);
    await tx.prepare(`UPDATE jobs SET workflow_status = ?, workflow_version = workflow_version + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(nextWorkflow, ts, req.params.id, companyId);
    let rawToken: string | null = null;
    let expiresAt: string | null = null;
    if (decision === 'approve') {
      rawToken = createBookingToken(); expiresAt = bookingLinkExpiry().toISOString();
      await tx.prepare(`UPDATE booking_links SET revoked_at = ? WHERE company_id = ? AND job_id = ? AND used_at IS NULL AND revoked_at IS NULL`).run(ts, companyId, req.params.id);
      await tx.prepare(`INSERT INTO booking_links (id, company_id, job_id, advice_id, token_hash, expires_at, revoked_at, used_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`)
        .run(uid('link'), companyId, req.params.id, req.params.adviceId, bookingTokenHash(rawToken), expiresAt, req.authUser?.displayName || req.authUser?.username || 'Gebruiker', ts);
    }
    await saveWorkflowEvent(companyId, req.params.id, decision === 'approve' ? 'planning_advice_approved' : 'planning_advice_rejected', 'voltooid', decision === 'approve' ? 'Planningsadvies goedgekeurd; klant mag actuele slots bekijken.' : `Planningsadvies ${decision === 'return' ? 'teruggestuurd naar voorbereiding' : 'afgewezen'}.`, { advice_id: req.params.adviceId, advice_version: adviceRow.version, decision, notes: String(req.body?.notes || '').slice(0, 1000) }, adviceRow.run_id, tx);
    return { status: 'ok' as const, rawToken, expiresAt, nextWorkflow };
  });
  if (result.status !== 'ok') return res.status(409).json({ error: 'Werkbon of advies is gewijzigd. Vernieuw het dossier.', code: 'WORKFLOW_VERSION_CONFLICT' });
  const origin = String(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const bookingUrl = result.rawToken ? `${origin}/boeken/${result.rawToken}` : null;
  let invitationStatus: 'not_applicable' | 'simulation' | 'queued' | 'failed' = 'not_applicable';
  let invitationError: string | null = null;
  if (decision === 'approve' && bookingUrl) {
    try {
      const queuedId = await sendWhatsAppConversationMessage(companyId, req.params.id,
        `FavorCool: kies uw beschikbare installatiemoment via uw persoonlijke boekingslink: ${bookingUrl}`);
      invitationStatus = queuedId ? 'queued' : 'simulation';
    } catch (error) {
      invitationStatus = 'failed';
      invitationError = error instanceof Error ? error.message : 'Communicatie niet ingepland.';
      await logActivity(companyId, 'OptiGrid', 'Boekingsuitnodiging niet verzonden', 'job', req.params.id, invitationError, 'handmatige_invoer');
    }
  }
  res.json({ advice: { id: req.params.adviceId, version: adviceRow.version, status: decision === 'approve' ? 'approved' : 'rejected' }, workflow_status: result.nextWorkflow, booking_url: bookingUrl, expires_at: result.expiresAt, invitation_status: invitationStatus, invitation_error: invitationError });
});

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function logActivity(
  companyId: string,
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  sourceType: ResultSourceType = 'handmatige_invoer'
): Promise<void> {
  await db.prepare(`
    INSERT INTO activity_logs (id, company_id, actor, action, entity_type, entity_id, details, source_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(uid('act'), companyId, actor, action, entityType, entityId, details, sourceType, nowIso());
}

async function loadWorkflowPlanningInput(companyId: string, jobId: string, runner: QueryRunner = db): Promise<import('./scheduler.ts').SchedulingInput> {
  const jobRow = await runner.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? AND archived = 0`).get<any>(jobId, companyId);
  if (!jobRow) throw new Error('Werkbon niet gevonden.');
  const [technicianRows, teamRows, deviceRows, warehouseRows, knowledgeRows, ruleRows, appointmentRows, photoRows, questionRow] = await Promise.all([
    runner.prepare(`SELECT * FROM technicians WHERE company_id = ? AND archived = 0`).all(companyId),
    runner.prepare(`SELECT * FROM teams WHERE company_id = ? AND archived = 0`).all(companyId),
    runner.prepare(`SELECT * FROM devices WHERE company_id = ? AND archived = 0`).all(companyId),
    runner.prepare(`SELECT * FROM warehouses WHERE company_id = ? AND archived = 0`).all(companyId),
    runner.prepare(`SELECT * FROM knowledge_items WHERE company_id = ? AND status = 'actief'`).all(companyId),
    runner.prepare(`SELECT * FROM business_rules WHERE company_id = ?`).all(companyId),
    runner.prepare(`SELECT * FROM appointments WHERE company_id = ?`).all(companyId),
    runner.prepare(`SELECT * FROM job_photos WHERE company_id = ? AND job_id = ?`).all(companyId, jobId),
    runner.prepare(`SELECT COUNT(*) AS c FROM ai_questions WHERE company_id = ? AND job_id = ? AND status = 'open'`).get<any>(companyId, jobId),
  ]);
  return {
    companyId, job: mapJob(jobRow),
    technicians: (technicianRows as any[]).map(mapTechnician), teams: (teamRows as any[]).map(mapTeam),
    devices: (deviceRows as any[]).map(mapDevice), warehouses: (warehouseRows as any[]).map(mapWarehouse),
    knowledgeItems: (knowledgeRows as any[]).map(mapKnowledge), rules: (ruleRows as any[]).map(mapRule),
    existingAppointments: (appointmentRows as any[]).map(mapAppointment), photos: (photoRows as any[]).map(mapPhoto),
    openQuestionsCount: Number(questionRow?.c || 0), simulationMode: true,
    triggerSource: 'Klantboekingslink',
  };
}

async function publicSlotsForToken(token: string, dateFrom = new Date().toISOString().slice(0, 10), dateTo = nextDateYmd(dateFrom, 7)) {
  const current = await resolveBookingToken(token);
  if (!current || current.link.revoked_at || isBookingLinkExpired(current.link.expires_at) || current.link.used_at) return [];
  const input = await loadWorkflowPlanningInput(current.link.company_id, current.link.job_id);
  input.job.estimated_duration_minutes = adviceDuration(current.advice.advice_json, input.job.estimated_duration_minutes);
  if (!input.photos.length || input.openQuestionsCount > 0) return [];
  const approvedTeams: any[] = safeJsonParse<any>(current.advice.advice_json, {}).approved_teams || [];
  const resultSlots: { start_iso: string; end_iso: string; label: string }[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo) || dateTo <= dateFrom || nextDateYmd(dateFrom, 15) < dateTo) return [];
  for (let day = dateFrom; day < dateTo; day = nextDateYmd(day, 1)) {
    const basePreferences = input.job.customer_preferences || '';
    const solveForPeriod = (period?: 'voormiddag' | 'namiddag') => {
      input.job.customer_preferences = period ? `${basePreferences}\nWhatsApp-test: ${period}` : basePreferences;
      return defaultScheduler.solveJobPlanning({ ...input, simulationMode: false, triggerSource: 'Klantboekingslink', targetStartDate: day });
    };
    const first = solveForPeriod();
    const firstSlot = first.createdAppointments.find((item) => bookingSlotMatchesApprovedTeams(item, approvedTeams));
    const fullDay = firstSlot && Date.parse(firstSlot.end_iso) - Date.parse(firstSlot.start_iso) > 6 * 60 * 60_000;
    const candidates = fullDay
      ? [firstSlot]
      : (['voormiddag', 'namiddag'] as const).flatMap((period) => {
          const result = solveForPeriod(period);
          return result.run.status === 'voltooid'
            ? result.createdAppointments.filter((item) => bookingSlotMatchesApprovedTeams(item, approvedTeams))
            : [];
        });
    for (const candidate of candidates) {
      if (!candidate || !fullDay && candidate.start_iso.slice(0, 10) !== day) continue;
      const startHour = Number(candidate.start_iso.slice(11, 13));
      const duration = Date.parse(candidate.end_iso) - Date.parse(candidate.start_iso);
      const label = duration > 6 * 60 * 60_000 ? 'Volledige dag' : startHour < 12 ? 'Voormiddag' : 'Namiddag';
      resultSlots.push({
        start_iso: candidate.start_iso,
        end_iso: candidate.end_iso,
        label: `${new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(candidate.start_iso))} · ${label}`,
      });
    }
    input.job.customer_preferences = basePreferences;
  }
  return [...new Map(resultSlots.map((slot) => [`${slot.start_iso}|${slot.end_iso}`, slot])).values()];
}

async function confirmCustomerBooking(found: any, token: string, idempotencyKey: string, startIso: string, endIso: string) {
  return db.transaction(async (tx) => {
    // Same serialization point used by legacy WhatsApp confirmation, then lock capacity rows.
    await tx.prepare(`SELECT id FROM companies WHERE id = ? FOR UPDATE`).get(found.link.company_id);
    const lockedLink = await tx.prepare(`SELECT * FROM booking_links WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(found.link.id, found.link.company_id);
    const prior = await tx.prepare(`SELECT id, job_id, start_iso, end_iso, status FROM appointments WHERE company_id = ? AND idempotency_key = ?`).get<any>(found.link.company_id, idempotencyKey);
    if (prior) {
      if (!idempotencyRequestMatches(prior, { job_id: found.link.job_id, start_iso: startIso, end_iso: endIso })) throw Object.assign(new Error('Idempotency conflict'), { code: 'IDEMPOTENCY_KEY_REUSED' });
      return { confirmed: true, appointment: { id: prior.id, start_iso: prior.start_iso, end_iso: prior.end_iso, status: prior.status } };
    }
    if (lockedLink?.used_at) throw Object.assign(new Error('Already booked'), { code: 'BOOKING_ALREADY_CONFIRMED' });
    if (!lockedLink || lockedLink.token_hash !== bookingTokenHash(token) || lockedLink.revoked_at) throw Object.assign(new Error('Link niet meer geldig'), { code: 'BOOKING_LINK_INVALID' });
    if (isBookingLinkExpired(lockedLink.expires_at)) throw Object.assign(new Error('Link verlopen'), { code: 'BOOKING_LINK_EXPIRED' });
    const lockedJob = await tx.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(lockedLink.job_id, lockedLink.company_id);
    if (!lockedJob || lockedJob.workflow_status !== 'in_afwachting') throw Object.assign(new Error('Werkbon niet meer boekbaar'), { code: 'BOOKING_NOT_CURRENT' });
    const confirmed = await tx.prepare(`SELECT id FROM appointments WHERE company_id = ? AND job_id = ? AND status = 'bevestigd' LIMIT 1 FOR UPDATE`).get(found.link.company_id, found.link.job_id);
    if (confirmed) throw Object.assign(new Error('Al bevestigd'), { code: 'BOOKING_ALREADY_CONFIRMED' });
    await tx.prepare(`SELECT id FROM appointments WHERE company_id = ? FOR UPDATE`).all(found.link.company_id);
    const input = await loadWorkflowPlanningInput(found.link.company_id, found.link.job_id, tx);
    const storedAdvice = await tx.prepare(`SELECT * FROM workflow_advice WHERE id = ? AND company_id = ? AND job_id = ? AND status = 'approved' FOR UPDATE`).get<any>(lockedLink.advice_id, found.link.company_id, found.link.job_id);
    if (!storedAdvice) throw Object.assign(new Error('Advies niet meer goedgekeurd'), { code: 'BOOKING_NOT_CURRENT' });
    const advice = safeJsonParse<any>(storedAdvice.advice_json, {});
    input.job.estimated_duration_minutes = adviceDuration(storedAdvice.advice_json, input.job.estimated_duration_minutes);
    if (!input.photos.length) throw Object.assign(new Error('Werffoto ontbreekt'), { code: 'SITE_PHOTO_REQUIRED' });
    if (input.openQuestionsCount > 0) throw Object.assign(new Error('Open technische vragen'), { code: 'BOOKING_NOT_CURRENT' });
    const requestedDuration = Date.parse(endIso) - Date.parse(startIso);
    if (requestedDuration <= 6 * 60 * 60_000) {
      const requestedHour = Number(startIso.slice(11, 13));
      const requestedPeriod = requestedHour < 12 ? 'voormiddag' : 'namiddag';
      input.job.customer_preferences = `${input.job.customer_preferences || ''}\nWhatsApp-test: ${requestedPeriod}`;
    }
    const solverResult = defaultScheduler.solveJobPlanning({ ...input, simulationMode: false, triggerSource: 'Klantboeking bevestigen', targetStartDate: startIso.slice(0, 10) });
    const candidate = solverResult.createdAppointments.find((item) => item.start_iso === startIso && item.end_iso === endIso && bookingSlotMatchesApprovedTeams(item, advice.approved_teams || []));
    if (!candidate || solverResult.run.status !== 'voltooid') throw Object.assign(new Error('Slot niet meer haalbaar'), { code: 'BOOKING_SLOT_UNAVAILABLE' });
    const ts = nowIso();
    const appointmentId = uid('appt');
    await tx.prepare(`
      INSERT INTO appointments (id, company_id, job_id, title, start_iso, end_iso, technician_ids_json, team_id, warehouse_id, status, is_simulation, assumptions_json, notes, created_by, idempotency_key, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'bevestigd', 0, ?, ?, 'Klantboekingslink', ?, ?, ?)
    `).run(appointmentId, found.link.company_id, found.link.job_id, candidate.title, candidate.start_iso, candidate.end_iso, JSON.stringify(candidate.technician_ids), candidate.team_id, candidate.warehouse_id, JSON.stringify(candidate.assumptions), candidate.notes, idempotencyKey, ts, ts);
    await tx.prepare(`UPDATE jobs SET workflow_status = 'ingepland', workflow_version = workflow_version + 1, planning_status = 'bevestigd', updated_at = ? WHERE id = ? AND company_id = ?`).run(ts, found.link.job_id, found.link.company_id);
    await tx.prepare(`UPDATE booking_links SET used_at = ? WHERE id = ? AND used_at IS NULL`).run(ts, lockedLink.id);
    await tx.prepare(`INSERT INTO workflow_events (id, company_id, job_id, run_id, event_type, status, summary_text, evidence_json, created_at) VALUES (?, ?, ?, ?, 'customer_booking_confirmed', 'voltooid', ?, ?, ?)`)
      .run(uid('wfe'), found.link.company_id, found.link.job_id, storedAdvice.run_id, 'Klant boekte een door de actuele planningsengine gevalideerd tijdslot.', JSON.stringify({ appointment_id: appointmentId, start_iso: startIso, end_iso: endIso, advice_version: storedAdvice.version }), ts);
    await tx.prepare(`INSERT INTO activity_logs (id, company_id, actor, action, entity_type, entity_id, details, source_type, created_at) VALUES (?, ?, ?, ?, 'appointment', ?, ?, 'deterministische_regels', ?)`)
      .run(uid('act'), found.link.company_id, 'Klant via boekingslink', 'Installatie definitief ingepland', appointmentId, `Adviesversie ${storedAdvice.version}; tijdslot ${startIso}–${endIso}.`, ts);
    return { confirmed: true, appointment: { id: appointmentId, start_iso: startIso, end_iso: endIso, status: 'bevestigd' } };
  });
}

async function resolveKnowledgeTargetRef(companyId: string, jobRow: any, scope: string): Promise<string> {
  if (scope === 'bedrijf') return '';
  if (scope === 'opdracht') return String(jobRow?.id || '');
  if (!jobRow) return '';
  const products = safeJsonParse<Array<{ name?: string; device_id?: string }>>(jobRow.products_json, []);
  const devices = await db.prepare(`SELECT id, model, split_type FROM devices WHERE company_id = ? AND archived = 0`).all(companyId) as any[];
  const matched = products.flatMap((product) => {
    const name = String(product.name || '').trim().toLowerCase();
    const device = devices.find((item) => item.id === product.device_id)
      || (name ? devices.find((item) => String(item.model || '').trim().toLowerCase() === name) : null);
    return device ? [device] : [];
  });
  const text = [jobRow.description || '', ...products.map((product) => product.name || '')].join(' ').toLowerCase();
  if (scope === 'toestelmodel') {
    const models = [...new Set(matched.map((device) => String(device.model || '').trim()).filter(Boolean))];
    return models.length === 1 ? models[0] : '';
  }
  if (scope === 'installatietype') {
    if (/multi[\s-]*split/.test(text) || matched.some((device) => /multi/i.test(device.split_type || ''))) return 'multi-split';
    if (/single[\s-]*split/.test(text) || matched.some((device) => /single/i.test(device.split_type || ''))) return 'single-split';
  }
  return '';
}

function mapWarehouse(r: any): Warehouse {
  return {
    ...r,
    available_materials: safeJsonParse(r.available_materials_json, []),
    archived: Boolean(r.archived),
  };
}

function mapTechnician(r: any): Technician {
  return {
    id: r.id,
    company_id: r.company_id,
    name: r.name,
    calendar_color: r.calendar_color || DEFAULT_TECHNICIAN_CALENDAR_COLOR,
    employment_type: r.employment_type,
    main_warehouse_id: r.main_warehouse_id,
    alternative_warehouse_ids: safeJsonParse(r.alternative_warehouse_ids_json, []),
    start_location: r.start_location,
    working_hours: safeJsonParse(r.working_hours_json, DEFAULT_WORKING_HOURS),
    availability_notes: r.availability_notes,
    unavailable_dates: safeJsonParse(r.unavailable_dates_json, []),
    skills: safeJsonParse(r.skills_json, []),
    supported_brands: safeJsonParse(r.supported_brands_json, []),
    supported_install_types: safeJsonParse(r.supported_install_types_json, []),
    has_driving_license: r.has_driving_license === null ? null : Boolean(r.has_driving_license),
    can_work_independently: r.can_work_independently === null ? null : Boolean(r.can_work_independently),
    can_work_at_height: r.can_work_at_height === null ? null : Boolean(r.can_work_at_height),
    can_act_as_helper: r.can_act_as_helper === null ? null : Boolean(r.can_act_as_helper),
    can_lead_team: r.can_lead_team === null ? null : Boolean(r.can_lead_team),
    can_join_dynamic_teams: r.can_join_dynamic_teams === null ? null : Boolean(r.can_join_dynamic_teams),
    daily_capacity_hours: r.daily_capacity_hours,
    experience_years: r.experience_years,
    operational_restrictions: r.operational_restrictions,
    notes: r.notes,
    validation_status: r.validation_status,
    source: r.source,
    archived: Boolean(r.archived),
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function mapTeam(r: any): Team {
  return {
    ...r,
    member_ids: safeJsonParse(r.member_ids_json, []),
    archived: Boolean(r.archived),
  };
}

function mapDevice(r: any): Device {
  return {
    ...r,
    compatible_devices: safeJsonParse(r.compatible_devices_json, []),
    installation_requirements: safeJsonParse(r.installation_requirements_json, []),
    required_skills: safeJsonParse(r.required_skills_json, []),
    technical_docs: safeJsonParse(r.technical_docs_json, []),
    archived: Boolean(r.archived),
  };
}

function mapJob(r: any): Job {
  return {
    ...r,
    whatsapp_consent: Boolean(r.whatsapp_consent),
    products: safeJsonParse(r.products_json, []),
    technical_requirements: safeJsonParse(r.technical_requirements_json, []),
    required_skills: safeJsonParse(r.required_skills_json, []),
    required_resources: safeJsonParse(r.required_resources_json, []),
    ai_analysis: safeJsonParse(r.ai_analysis_json, null),
    ai_analysis_validated: Boolean(r.ai_analysis_validated),
    archived: Boolean(r.archived),
  };
}

function mapPhoto(r: any): JobPhoto {
  return {
    ...r,
    analysis: safeJsonParse(r.analysis_json, null),
    validated: Boolean(r.validated),
  };
}

function mapAppointment(r: any): Appointment {
  return {
    ...r,
    technician_ids: safeJsonParse(r.technician_ids_json, []),
    is_simulation: Boolean(r.is_simulation),
    assumptions: safeJsonParse(r.assumptions_json, []),
  };
}

function mapKnowledge(r: any): KnowledgeItem {
  return {
    ...r,
    structured_rule: safeJsonParse(r.structured_rule_json, {}),
  };
}

function mapRule(r: any): BusinessRule {
  return {
    ...r,
    value: safeJsonParse(r.value_json, null),
    enabled: Boolean(r.enabled),
  };
}

type WhatsAppTestOption = { appointment_id: string; start_iso: string; end_iso: string; expires_at?: string };
type WhatsAppDossier = {
  facts: Record<string, string>;
  history: { role: 'customer' | 'assistant'; text: string; timestamp?: string }[];
};
type WhatsAppConversationState = {
  selected_job_id: string | null;
  automatic: boolean;
  manual_handoff: boolean;
  phase: 'idle' | 'awaiting_information' | 'awaiting_date' | 'awaiting_confirmation' | 'confirmed' | 'handoff';
  resume_phase: 'awaiting_information' | 'awaiting_date' | 'awaiting_confirmation' | 'confirmed' | null;
  options: WhatsAppTestOption[];
  selected_option_id: string | null;
  current_question_id: string | null;
  processed_message_ids: string[];
  customer_preference: string;
  dossier: WhatsAppDossier;
};

const emptyWhatsAppConversation: WhatsAppConversationState = {
  selected_job_id: null,
  automatic: false,
  manual_handoff: true,
  phase: 'idle',
  resume_phase: null,
  options: [],
  selected_option_id: null,
  current_question_id: null,
  processed_message_ids: [],
  customer_preference: '',
  dossier: { facts: {}, history: [] },
};

async function resolveActiveWhatsAppTarget(): Promise<{ companyId: string; jobId: string } | null> {
  const rows = await db.prepare(`
    SELECT wc.company_id, wc.job_id, wc.state_json
    FROM whatsapp_conversations wc
    JOIN companies c ON c.id = wc.company_id AND c.name = 'FavorCool'
    JOIN jobs j ON j.id = wc.job_id AND j.company_id = wc.company_id AND j.archived = 0
    WHERE (j.reference_code LIKE 'SIM-%' OR j.id LIKE 'fc_scenario_quote_%')
    ORDER BY wc.updated_at DESC LIMIT 100
  `).all() as any[];
  for (const row of rows) {
    const state = { ...emptyWhatsAppConversation, ...safeJsonParse<Partial<WhatsAppConversationState>>(row.state_json, {}) };
    if (state.selected_job_id === row.job_id) {
      return { companyId: row.company_id, jobId: row.job_id };
    }
  }
  return null;
}

async function loadWhatsAppConversation(companyId: string): Promise<WhatsAppConversationState> {
  const integrationId = `int_whatsapp_test_${companyId}`;
  const row = await db.prepare(`SELECT config_json FROM integrations WHERE id = ? AND company_id = ?`).get<{ config_json: string }>(integrationId, companyId);
  const legacy = row ? { ...emptyWhatsAppConversation, ...safeJsonParse<Partial<WhatsAppConversationState>>(row.config_json, {}) } : { ...emptyWhatsAppConversation };
  const conversation = legacy.selected_job_id
    ? await db.prepare(`SELECT state_json, dossier_json FROM whatsapp_conversations WHERE company_id = ? AND job_id = ?`).get<{ state_json: string; dossier_json: string }>(companyId, legacy.selected_job_id)
    : await db.prepare(`SELECT state_json, dossier_json FROM whatsapp_conversations WHERE company_id = ? ORDER BY updated_at DESC LIMIT 1`).get<{ state_json: string; dossier_json: string }>(companyId);
  if (!conversation) return legacy;
  const saved = safeJsonParse<Partial<WhatsAppConversationState>>(conversation.state_json, {});
  const dossier = safeJsonParse<WhatsAppDossier>(conversation.dossier_json, { facts: {}, history: [] });
  return { ...emptyWhatsAppConversation, ...saved, dossier };
}

async function saveWhatsAppConversation(companyId: string, state: WhatsAppConversationState) {
  const integrationId = `int_whatsapp_test_${companyId}`;
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO integrations (id, company_id, provider, mode, config_json, last_sync_at, simulation_logs_json)
    VALUES (?, ?, 'WhatsApp', 'simulatie', ?, ?, '[]')
    ON DUPLICATE KEY UPDATE config_json = VALUES(config_json), last_sync_at = VALUES(last_sync_at)
  `).run(integrationId, companyId, JSON.stringify(state), ts);
  if (state.selected_job_id) {
    const conversationId = `wa_conv_${crypto.createHash('sha256').update(`${companyId}:${state.selected_job_id}`).digest('hex')}`;
    const expiry = state.options.map((option) => option.expires_at).filter(Boolean).sort().at(-1) || null;
    await db.prepare(`
      INSERT INTO whatsapp_conversations (id, company_id, job_id, state_json, dossier_json, slots_expires_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE state_json = VALUES(state_json), dossier_json = VALUES(dossier_json), slots_expires_at = VALUES(slots_expires_at), updated_at = VALUES(updated_at)
    `).run(conversationId, companyId, state.selected_job_id, JSON.stringify(state), JSON.stringify(state.dossier || { facts: {}, history: [] }), expiry, ts);
  }
}

async function loadWhatsAppSchedulerInput(companyId: string, jobId: string, excludedAppointmentIds: string[] = []) {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%') AND archived = 0`).get(jobId, companyId) as any;
  if (!jobRow) throw new Error('Alleen een niet-gearchiveerde FavorCool-testopdracht mag aan dit gesprek worden gekoppeld.');
  const job = mapJob(jobRow);
  const [technicianRows, teamRows, deviceRows, warehouseRows, knowledgeRows, ruleRows, appointmentRows, photoRows, questionRow] = await Promise.all([
    db.prepare(`SELECT * FROM technicians WHERE company_id = ? AND archived = 0`).all(companyId),
    db.prepare(`SELECT * FROM teams WHERE company_id = ? AND archived = 0`).all(companyId),
    db.prepare(`SELECT * FROM devices WHERE company_id = ? AND archived = 0`).all(companyId),
    db.prepare(`SELECT * FROM warehouses WHERE company_id = ? AND archived = 0`).all(companyId),
    db.prepare(`SELECT * FROM knowledge_items WHERE company_id = ? AND status = 'actief'`).all(companyId),
    db.prepare(`SELECT * FROM business_rules WHERE company_id = ?`).all(companyId),
    db.prepare(`SELECT * FROM appointments WHERE company_id = ?`).all(companyId),
    db.prepare(`SELECT * FROM job_photos WHERE job_id = ?`).all(jobId),
    db.prepare(`SELECT id, question FROM ai_questions WHERE company_id = ? AND job_id = ? AND status = 'open'`).all(companyId, jobId),
  ]);
  const excluded = new Set(excludedAppointmentIds);
  return {
    companyId,
    job,
    technicians: (technicianRows as any[]).map(mapTechnician),
    teams: (teamRows as any[]).map(mapTeam),
    devices: (deviceRows as any[]).map(mapDevice),
    warehouses: (warehouseRows as any[]).map(mapWarehouse),
    knowledgeItems: (knowledgeRows as any[]).map(mapKnowledge),
    rules: (ruleRows as any[]).map(mapRule),
    photos: (photoRows as any[]).map(mapPhoto),
    existingAppointments: (appointmentRows as any[]).map(mapAppointment).filter((appointment) =>
      !excluded.has(appointment.id) && !(appointment.job_id === jobId && appointment.status === 'voorstel')),
    openQuestionsCount: (questionRow as any[]).filter((row) => !isWhatsAppInternalPlanningQuestion(String(row.question || ''))).length,
  };
}

function isWhatsAppInternalPlanningQuestion(question: string) {
  return /duur|minuten|uren|ploeg|team|materiaal|voorraad/i.test(question);
}

function couldBeAnswerToWhatsAppQuestion(message: string): boolean {
  const text = message.trim();
  const asksQuestion = text.includes('?') || /^(?:hoe|wat|waar|wanneer|welke|kan|kunnen|is er|zijn er|mag|moet)\b/i.test(text);
  if (!asksQuestion) return true;
  return /\b\d+\b|\b(een|twee|drie|vier|vijf)\s+(?:binnenunits?|kamers?|verdiepingen?|meters?)\b/i.test(text)
    && !/^(?:hoe|wat|waar|wanneer|welke)\b/i.test(text);
}

function nextDateYmd(date: string, days = 1): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function persistWhatsAppPlanningRun(result: ReturnType<typeof defaultScheduler.solveJobPlanning>, proposal: Appointment) {
  const run = result.run;
  const events = [...run.events, {
    id: uid('evt'),
    timestamp: nowIso(),
    step_id: 'planning_opslaan',
    status: 'voltooid',
    message: `Onbevestigd WhatsApp-testvoorstel berekend: ${proposal.start_iso.slice(0, 16)}.`,
    source_type: 'handmatige_invoer',
  } as any];
  const storedRun = { ...run, events, proposals: [proposal], summary_text: `WhatsApp-testvoorstel berekend voor ${run.job_id}: ${proposal.start_iso.slice(0, 16)}–${proposal.end_iso.slice(11, 16)}.` };
  await db.prepare(`
    INSERT INTO planning_runs (id, company_id, job_id, trigger_source, status, workflow_steps_json, candidates_json, team_combinations_json, events_json, proposals_json, summary_text, started_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    storedRun.id, storedRun.company_id, storedRun.job_id, 'WhatsApp interactieve test', storedRun.status,
    JSON.stringify(storedRun.workflow_steps), JSON.stringify(storedRun.candidates), JSON.stringify(storedRun.team_combinations),
    JSON.stringify(storedRun.events), JSON.stringify(storedRun.proposals), storedRun.summary_text, storedRun.started_at, storedRun.completed_at
  );
  await logActivity(proposal.company_id, 'OptiGrid WhatsApp', 'Onbevestigd testvoorstel berekend', 'planning_run', storedRun.id, storedRun.summary_text, 'deterministische_regels');
}

async function createWhatsAppDateOptions(companyId: string, jobId: string, excludedAppointmentIds: string[] = []) {
  const confirmed = await db.prepare(`SELECT id FROM appointments WHERE company_id = ? AND job_id = ? AND status = 'bevestigd' LIMIT 1`).get(companyId, jobId);
  if (confirmed) throw new Error('Deze testopdracht heeft al een bevestigde afspraak; maak geen tweede voorstel.');
  const input = await loadWhatsAppSchedulerInput(companyId, jobId, excludedAppointmentIds);
  if (input.photos.length === 0) throw new Error('Planning geblokkeerd: voeg minstens één werffoto toe waarop het leidingtraject is ingetekend. Zonder die foto kan WhatsApp geen datumvoorstel berekenen.');
  if (input.openQuestionsCount > 0) throw new Error('Deze testopdracht heeft nog open technische vragen. Beantwoord die eerst in OptiGrid voordat de datumtest start.');
  const options: Appointment[] = [];
  const virtualAppointments = [...input.existingAppointments];
  let startDate = nextDateYmd(new Date().toISOString().slice(0, 10));
  for (let attempt = 0; attempt < 30 && options.length < 3; attempt++) {
    const result = defaultScheduler.solveJobPlanning({
      ...input,
      existingAppointments: virtualAppointments,
      simulationMode: true,
      triggerSource: 'WhatsApp interactieve klanttest',
      targetStartDate: startDate,
    });
    const candidate = result.createdAppointments[0];
    if (!candidate || result.run.status !== 'voltooid') {
      startDate = nextDateYmd(startDate, 7);
      continue;
    }
    const date = candidate.start_iso.slice(0, 10);
    if (options.some((option) => option.start_iso.slice(0, 10) === date)) {
      startDate = nextDateYmd(date);
      continue;
    }
    const proposal: Appointment = {
      ...candidate,
      status: WHATSAPP_PRECONSENT_APPOINTMENT_STATUS,
      is_simulation: true,
      notes: 'TESTVOORSTEL WhatsApp · niet bevestigd en blokkeert geen capaciteit.',
      created_by: 'OptiGrid WhatsApp',
      updated_at: nowIso(),
    };
    options.push(proposal);
    virtualAppointments.push(proposal);
    await persistWhatsAppPlanningRun(result, proposal);
    startDate = nextDateYmd(date);
  }
  if (options.length === 0) throw new Error('De bestaande planner vond geen beschikbare testdatums voor deze opdracht.');
  await db.transaction(async (tx) => {
    await tx.prepare(`DELETE FROM appointments WHERE company_id = ? AND job_id = ? AND status = 'voorstel' AND ((created_by = 'OptiGrid WhatsApp' AND is_simulation = 1) OR (created_by = 'OptiGrid Planner' AND is_simulation = 1))`).run(companyId, jobId);
    for (const option of options) {
      await tx.prepare(`
        INSERT INTO appointments (id, company_id, job_id, title, start_iso, end_iso, technician_ids_json, team_id, warehouse_id, status, is_simulation, assumptions_json, notes, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'OptiGrid WhatsApp', ?, ?)
      `).run(
        option.id, option.company_id, option.job_id, option.title, option.start_iso, option.end_iso,
        JSON.stringify(option.technician_ids), option.team_id, option.warehouse_id, WHATSAPP_PRECONSENT_APPOINTMENT_STATUS, JSON.stringify(option.assumptions), option.notes, option.created_at, option.updated_at
      );
    }
    await tx.prepare(`UPDATE jobs SET planning_status = ?, updated_at = ? WHERE id = ? AND company_id = ? AND NOT EXISTS (SELECT 1 FROM appointments WHERE company_id = ? AND job_id = ? AND status IN ('gereserveerd', 'bevestigd'))`).run(WHATSAPP_PRECONSENT_JOB_STATUS, nowIso(), jobId, companyId, companyId, jobId);
  });
  return options;
}

async function expireWhatsAppOptions(companyId: string, jobId: string, state: WhatsAppConversationState): Promise<boolean> {
  if (!state.options.length) return false;
  const expired = state.options.some((option) => isWhatsAppSlotExpired(option.expires_at));
  if (!expired) return false;
  const ids = state.options.map((option) => option.appointment_id);
  await deleteWhatsAppProposals(companyId, jobId, ids);
  state.options = [];
  state.selected_option_id = null;
  if (state.phase === 'awaiting_confirmation') state.phase = 'awaiting_date';
  await saveWhatsAppConversation(companyId, state);
  return true;
}

async function recordWhatsAppMessage(companyId: string, jobId: string, direction: 'inkomend' | 'uitgaand', sender: string, message: string, timestamp = nowIso(), providerMessageId?: string) {
  const id = direction === 'inkomend' && providerMessageId
    ? `wa_${crypto.createHash('sha256').update(providerMessageId).digest('hex')}`
    : uid('wa');
  const existing = await db.prepare(`SELECT id FROM job_communications WHERE id = ?`).get(id);
  if (existing) return null;
  await db.prepare(`INSERT INTO job_communications (id, company_id, job_id, channel, sender, message, direction, created_at) VALUES (?, ?, ?, 'whatsapp', ?, ?, ?, ?)`).run(id, companyId, jobId, sender, message, direction, timestamp);
  await logActivity(companyId, direction === 'inkomend' ? 'WhatsApp-klant' : 'OptiGrid WhatsApp', `WhatsApp-bericht ${direction}`, 'job', jobId, `${direction === 'inkomend' ? 'Bericht ontvangen van' : 'Bericht verzonden naar'} ${sender}.`, 'handmatige_invoer');
  return id;
}

async function sendWhatsAppConversationMessage(companyId: string, jobId: string, message: string): Promise<string | null> {
  const row = await db.prepare(`SELECT customer_phone, whatsapp_consent FROM jobs WHERE company_id = ? AND id = ?`).get<{ customer_phone: string; whatsapp_consent: number }>(companyId, jobId);
  const mode = ((process.env.WHATSAPP_SEND_MODE || 'SIMULATIE').toUpperCase() as WhatsAppSendMode);
  const resolvedMode: WhatsAppSendMode = ['SIMULATIE', 'TEST', 'DEMO', 'PRODUCTIE'].includes(mode) ? mode : 'SIMULATIE';
  const consent = Boolean(row?.whatsapp_consent);
  const target = resolveWhatsAppRecipient({ mode: resolvedMode, requested: process.env.WHATSAPP_DEMO_RECIPIENT, customerPhone: row?.customer_phone, consent });
  if (!target.recipient) {
    await logActivity(companyId, 'OptiGrid WhatsApp', 'WhatsApp-bericht niet verzonden', 'job', jobId, target.reason, 'handmatige_invoer');
    return null;
  }
  const contactNumber = normalizeWhatsAppE164(WHATSAPP_CUSTOMER_CONTACT_NUMBER);
  let customerMessage = message;
  if (contactNumber && !message.includes(contactNumber) && !message.includes(`wa.me/${contactNumber.slice(1)}`)) {
    const displayNumber = contactNumber.startsWith('+32')
      ? `0${contactNumber.slice(3).replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4')}`
      : contactNumber;
    customerMessage = `${message.trim()}\n\nRechtstreeks contact via Zoomiezz op WhatsApp: ${displayNumber}\nhttps://wa.me/${contactNumber.slice(1)}`;
  }
  return enqueueWhatsAppOutbound({ companyId, jobId, recipient: target.recipient, text: customerMessage, mode: resolvedMode, consent });
}

async function deleteWhatsAppProposals(companyId: string, jobId: string, appointmentIds: string[]) {
  if (!appointmentIds.length) return;
  const placeholders = appointmentIds.map(() => '?').join(',');
  await db.prepare(`DELETE FROM appointments WHERE company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel' AND id IN (${placeholders})`)
    .run(companyId, jobId, ...appointmentIds);
  const remaining = await db.prepare(`SELECT COUNT(*) AS c FROM appointments WHERE company_id = ? AND job_id = ? AND status IN ('voorstel', 'gereserveerd', 'bevestigd')`).get<any>(companyId, jobId);
  if (!Number(remaining?.c || 0)) await db.prepare(`UPDATE jobs SET planning_status = 'ongepland', updated_at = ? WHERE company_id = ? AND id = ?`).run(nowIso(), companyId, jobId);
  await logActivity(companyId, 'OptiGrid WhatsApp', 'Ongekozen testvoorstellen verwijderd', 'job', jobId, `${appointmentIds.length} tijdelijke WhatsApp-testvoorstel(len) verwijderd.`, 'handmatige_invoer');
}

async function cleanupExpiredWhatsAppProposalsForCompany(companyId?: string) {
  const now = nowIso();
  const rows = await db.prepare(`SELECT company_id, job_id FROM whatsapp_conversations WHERE slots_expires_at IS NOT NULL AND slots_expires_at <= ?${companyId ? ' AND company_id = ?' : ''}`)
    .all(...(companyId ? [now, companyId] : [now])) as { company_id: string; job_id: string }[];
  for (const row of rows) {
    await db.prepare(`DELETE FROM appointments WHERE company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel'`)
      .run(row.company_id, row.job_id);
    const conversation = await db.prepare(`SELECT state_json, dossier_json FROM whatsapp_conversations WHERE company_id = ? AND job_id = ?`).get<{ state_json: string; dossier_json: string }>(row.company_id, row.job_id);
    if (!conversation) continue;
    const state = { ...emptyWhatsAppConversation, ...safeJsonParse<Partial<WhatsAppConversationState>>(conversation.state_json, {}) };
    if (state.phase === 'confirmed') {
      await db.prepare(`UPDATE whatsapp_conversations SET slots_expires_at = NULL, updated_at = ? WHERE company_id = ? AND job_id = ?`).run(now, row.company_id, row.job_id);
      continue;
    }
    state.options = [];
    state.selected_option_id = null;
    if (state.phase === 'awaiting_confirmation') state.phase = 'awaiting_date';
    await db.prepare(`UPDATE whatsapp_conversations SET state_json = ?, slots_expires_at = NULL, updated_at = ? WHERE company_id = ? AND job_id = ?`)
      .run(JSON.stringify(state), now, row.company_id, row.job_id);
    const remaining = await db.prepare(`SELECT COUNT(*) AS c FROM appointments WHERE company_id = ? AND job_id = ? AND status IN ('voorstel', 'gereserveerd', 'bevestigd')`).get<any>(row.company_id, row.job_id);
    if (!Number(remaining?.c || 0)) await db.prepare(`UPDATE jobs SET planning_status = 'ongepland', updated_at = ? WHERE company_id = ? AND id = ?`).run(now, row.company_id, row.job_id);
  }
}

async function persistWhatsAppPreference(companyId: string, jobId: string, preference: string) {
  const value = preference.trim().slice(0, 500);
  if (!value) return;
  const job = await db.prepare(`SELECT customer_preferences FROM jobs WHERE id = ? AND company_id = ?`).get<any>(jobId, companyId);
  const current = String(job?.customer_preferences || '').trim();
  if (current.toLowerCase().includes(value.toLowerCase())) {
    const conversation = await loadWhatsAppConversation(companyId);
    conversation.customer_preference = value;
    conversation.dossier = conversation.dossier || { facts: {}, history: [] };
    conversation.dossier.facts.customer_preference = value;
    await saveWhatsAppConversation(companyId, conversation);
    return;
  }
  const combined = [current, `WhatsApp-test: ${value}`].filter(Boolean).join('\n');
  await db.prepare(`UPDATE jobs SET customer_preferences = ?, updated_at = ? WHERE id = ? AND company_id = ?`).run(combined, nowIso(), jobId, companyId);
  const conversation = await loadWhatsAppConversation(companyId);
  conversation.customer_preference = value;
  conversation.dossier = conversation.dossier || { facts: {}, history: [] };
  conversation.dossier.facts.customer_preference = value;
  await saveWhatsAppConversation(companyId, conversation);
  const existing = await db.prepare(`SELECT id FROM knowledge_items WHERE company_id = ? AND scope = 'opdracht' AND source_ref = ? AND title = ?`).get(companyId, jobId, 'WhatsApp klantvoorkeur');
  if (existing) {
    await db.prepare(`UPDATE knowledge_items SET answer_text = ?, updated_at = ? WHERE id = ?`).run(value, nowIso(), String(existing.id));
  } else {
    await db.prepare(`
      INSERT INTO knowledge_items (id, company_id, scope, category, title, structured_rule_json, answer_text, source, source_ref, status, usage_count, created_at, updated_at)
      VALUES (?, ?, 'opdracht', 'Klantvoorkeur', 'WhatsApp klantvoorkeur', ?, ?, 'handmatige_invoer', ?, 'actief', 0, ?, ?)
    `).run(uid('know'), companyId, JSON.stringify({ customer_preference: value }), value, jobId, nowIso(), nowIso());
  }
  await logActivity(companyId, 'OptiGrid WhatsApp', 'Klantvoorkeur opgeslagen', 'job', jobId, value, 'lokale_kennis');
}

async function getNextWhatsAppQuestion(companyId: string, jobId: string, preferredId: string | null = null) {
  if (preferredId) {
    const preferred = await db.prepare(`SELECT * FROM ai_questions WHERE id = ? AND company_id = ? AND job_id = ? AND status = 'open'`).get(preferredId, companyId, jobId) as any;
    if (preferred && !isWhatsAppInternalPlanningQuestion(String(preferred.question || ''))) return preferred;
  }
  const rows = await db.prepare(`SELECT * FROM ai_questions WHERE company_id = ? AND job_id = ? AND status = 'open' ORDER BY created_at ASC, id ASC`).all(companyId, jobId) as any[];
  return rows.find((question) => !isWhatsAppInternalPlanningQuestion(String(question.question || ''))) || null;
}

function parseCustomerDuration(question: string, answer: string): number | null {
  if (!/duur|minuten|uren/i.test(question)) return null;
  const explicit = answer.match(/(\d+(?:[.,]\d+)?)\s*(min(?:uten)?|uur|uren|u)\b/i);
  if (explicit) {
    const amount = Number(explicit[1].replace(',', '.'));
    return /uur|uren|\bu\b/i.test(explicit[2]) ? Math.round(amount * 60) : Math.round(amount);
  }
  if (/minuten/i.test(question) && /^\s*\d+(?:[.,]\d+)?\s*$/.test(answer)) return Math.round(Number(answer.replace(',', '.')));
  return null;
}

async function askWhatsAppCustomerQuestion(companyId: string, jobId: string, question: any, includeIntro = false) {
  const state = await loadWhatsAppConversation(companyId);
  const storedQuestion = String(question.question || '');
  const customerQuestion = /(?:duur|minuten|uren).*?(?:wanneer|datum|dag)|(?:wanneer|datum|dag).*?(?:duur|minuten|uren)/i.test(storedQuestion)
    ? 'Heeft u een gewenste datum of periode voor de installatie? Als u geen voorkeur heeft, zoeken wij zelf de eerstvolgende werkelijk beschikbare momenten.'
    : storedQuestion;
  if (customerQuestion !== storedQuestion) {
    await db.prepare(`UPDATE ai_questions SET question = ? WHERE id = ? AND company_id = ? AND job_id = ? AND status = 'open'`)
      .run(customerQuestion, question.id, companyId, jobId);
    await logActivity(companyId, 'OptiGrid WhatsApp', 'Planningsvraag verduidelijkt voor klant', 'job', jobId, 'Alleen een optionele voorkeursdatum wordt aan de klant gevraagd; de werkduur wordt intern ingeschat.', 'deterministische_regels');
  }
  state.selected_job_id = jobId;
  state.automatic = true;
  state.manual_handoff = false;
  state.phase = 'awaiting_information';
  state.current_question_id = String(question.id);
  state.selected_option_id = null;
  state.options = [];
  await saveWhatsAppConversation(companyId, state);
  const prefix = includeIntro ? 'Ik verzamel eerst de ontbrekende installatiegegevens voordat ik beschikbare datums bereken. ' : '';
  await sendWhatsAppConversationMessage(companyId, jobId, `${prefix}${customerQuestion}\n\nJe kunt gewoon in je eigen woorden antwoorden.`);
}

async function storeWhatsAppCustomerAnswer(companyId: string, jobId: string, question: any, answer: string) {
  const value = answer.trim().slice(0, 4000);
  const ts = nowIso();
  // Customer answers can provide preferences/facts, never installation duration or crew size.
  const duration = null;
  const teamMatch = null;
  const unitsMatch = /binnenunit|\bBU\b/i.test(String(question.question || '')) ? value.match(/\b([1-7])\b/) : null;
  const hasDatePreference = /wanneer|datum|dag|tijd/i.test(String(question.question || ''))
    && /\b(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|morgen|overmorgen|\d{1,2}[/-]\d{1,2})\b/i.test(value);
  const needsDuration = /duur|minuten|uren/i.test(String(question.question || ''));
  const complete = needsDuration ? false : isWhatsAppCustomerAnswerComplete(String(question.question || ''), value);
  const savedAnswer = [String(question.answer || '').trim(), value].filter(Boolean).join('\n');
  await db.prepare(`UPDATE ai_questions SET answer = ?, status = ?, answered_at = ? WHERE id = ? AND company_id = ? AND job_id = ?`)
    .run(savedAnswer, complete ? 'beantwoord' : 'open', ts, question.id, companyId, jobId);
  await db.prepare(`
    UPDATE jobs SET
      estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
      suggested_team_size = COALESCE(?, suggested_team_size),
      indoor_unit_count = COALESCE(?, indoor_unit_count),
      planning_status = CASE WHEN ? IS NOT NULL AND planning_status = 'wacht_op_info' THEN 'ongepland' ELSE planning_status END,
      updated_at = ?
    WHERE id = ? AND company_id = ?
  `).run(duration, teamMatch ? Number(teamMatch[1]) : null, unitsMatch ? Number(unitsMatch[1]) : null, duration, ts, jobId, companyId);
  const conversation = await loadWhatsAppConversation(companyId);
  conversation.dossier = conversation.dossier || { facts: {}, history: [] };
  conversation.dossier.facts[`question:${question.id}`] = value.slice(0, 1000);
  conversation.dossier.history = [...conversation.dossier.history, { role: 'customer' as const, text: value, timestamp: ts }].slice(-30);
  await saveWhatsAppConversation(companyId, conversation);
  await logActivity(companyId, 'WhatsApp-klant', complete ? 'Klantantwoord op AI-vraag opgeslagen' : 'Gedeeltelijk klantantwoord opgeslagen; duur blijft open', 'job', jobId, `${String(question.question)} — ${value}`, 'handmatige_invoer');
  if (hasDatePreference) await persistWhatsAppPreference(companyId, jobId, value);
  return { duration, complete };
}

async function placeWhatsAppInHandoff(companyId: string, jobId: string, reason: string, customerMessage: string) {
  const state = await loadWhatsAppConversation(companyId);
  state.resume_phase = state.phase === 'awaiting_information' || state.phase === 'awaiting_date' || state.phase === 'awaiting_confirmation' || state.phase === 'confirmed' ? state.phase : null;
  state.automatic = false;
  state.manual_handoff = true;
  state.phase = 'handoff';
  await saveWhatsAppConversation(companyId, state);
  const duplicate = await db.prepare(`SELECT id FROM ai_questions WHERE company_id = ? AND job_id = ? AND question = ? AND status = 'open'`).get(companyId, jobId, `WhatsApp: ${customerMessage.slice(0, 160)}`);
  if (!duplicate) {
    await db.prepare(`
      INSERT INTO ai_questions (id, company_id, job_id, question, reason, suggested_answer, answer, scope, target_ref, status, photo_ids_json, created_at, answered_at)
      VALUES (?, ?, ?, ?, ?, '', '', 'opdracht', ?, 'open', '[]', ?, NULL)
    `).run(uid('aiq'), companyId, jobId, `WhatsApp: ${customerMessage.slice(0, 160)}`, reason, jobId, nowIso());
  }
  await logActivity(companyId, 'OptiGrid WhatsApp', 'Menselijke overname nodig', 'job', jobId, reason, 'handmatige_invoer');
  await sendWhatsAppConversationMessage(companyId, jobId, 'Dank je. Ik wil hier geen onjuiste informatie over geven. Ik heb je vraag aan de planner doorgegeven; die neemt het gesprek handmatig over.');
}

function findChosenWhatsAppOption(text: string, options: WhatsAppTestOption[], appointments: Appointment[]): WhatsAppTestOption | null {
  const cleaned = text.toLowerCase().trim();
  if (!cleaned) return null;
  const rows = options.map((option, index) => ({ option, appointment: appointments.find((item) => item.id === option.appointment_id), index }));
  const explicitNumber = cleaned.match(/^(?:optie\s*)?([1-3])(?:\s*(?:graag|aub|akkoord|past|kies|neem)?[.!]*)?$/i)
    || cleaned.match(/\b(?:optie|keuze)\s*([1-3])\b/i);
  if (explicitNumber) return rows[Number(explicitNumber[1]) - 1]?.option || null;
  const weekdays: Record<string, string[]> = {
    maandag: ['ma'], dinsdag: ['di'], woensdag: ['wo'], donderdag: ['do'], vrijdag: ['vr'], zaterdag: ['za'], zondag: ['zo'],
  };
  return rows.find(({ appointment }) => {
    if (!appointment) return false;
    const isoDate = appointment.start_iso.slice(0, 10);
    const dmy = `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
    if (cleaned.includes(isoDate) || cleaned.includes(dmy)) return true;
    const weekday = new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'long' }).format(new Date(appointment.start_iso)).toLowerCase();
    return Object.entries(weekdays).some(([label]) => cleaned.includes(label) && weekday === label);
  })?.option || null;
}

function hasSlotConstraintOrQuestion(message: string): boolean {
  return /\?|\b(maar|na|vanaf|voor|uiterlijk|behalve|liever|alternatief|andere|later|vroeger|voormiddag|ochtend|namiddag|avond|tussen)\b|\b\d{1,2}(?:[:.]\d{2}\b|\s*(?:u|uur)\b)/i.test(message);
}

async function confirmWhatsAppOption(companyId: string, jobId: string, option: WhatsAppTestOption) {
  const state = await loadWhatsAppConversation(companyId);
  if (await expireWhatsAppOptions(companyId, jobId, state)) return false;
  const selected = await db.prepare(`SELECT * FROM appointments WHERE id = ? AND company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel'`).get<any>(option.appointment_id, companyId, jobId);
  if (!selected) throw new Error('Het gekozen testvoorstel is niet meer beschikbaar.');
  const allOwnIds = state.options.map((item) => item.appointment_id);
  const input = await loadWhatsAppSchedulerInput(companyId, jobId, allOwnIds);
  const validation = defaultScheduler.solveJobPlanning({
    ...input,
    targetStartDate: String(selected.start_iso).slice(0, 10),
    simulationMode: true,
    triggerSource: 'WhatsApp afspraakbevestiging opnieuw valideren',
  });
  const selectedTechs = safeJsonParse<string[]>(selected.technician_ids_json, []);
  const stillFree = validation.run.team_combinations.some((combination: any) =>
    combination.feasible
    && combination.slot_start_iso === selected.start_iso
    && combination.slot_end_iso === selected.end_iso
    && [...combination.technician_ids].sort().join('|') === [...selectedTechs].sort().join('|')
  );
  if (!stillFree) return false;

  await db.transaction(async (tx) => {
    await tx.prepare(`SELECT id FROM companies WHERE id = ? FOR UPDATE`).get(companyId);
    const lockedSelected = await tx.prepare(`SELECT id, start_iso, end_iso, technician_ids_json, status FROM appointments WHERE id = ? AND company_id = ? AND job_id = ? FOR UPDATE`).get<any>(option.appointment_id, companyId, jobId);
    if (!lockedSelected || lockedSelected.status !== 'voorstel') throw new Error('Het gekozen testvoorstel is niet meer beschikbaar.');
    if (isWhatsAppSlotExpired(option.expires_at)) throw new Error('Het tijdelijke testvoorstel is verlopen.');
    const currentRows = await tx.prepare(`SELECT * FROM appointments WHERE company_id = ? FOR UPDATE`).all(companyId) as any[];
    const currentInput = { ...input, existingAppointments: currentRows.map(mapAppointment).filter((appointment) =>
      !allOwnIds.includes(appointment.id) && !(appointment.job_id === jobId && appointment.status === 'voorstel')) };
    const finalCheck = defaultScheduler.solveJobPlanning({
      ...currentInput,
      targetStartDate: String(selected.start_iso).slice(0, 10),
      simulationMode: true,
      triggerSource: 'WhatsApp afspraakbevestiging definitief valideren',
    });
    const valid = finalCheck.run.team_combinations.some((combination: any) =>
      combination.feasible
      && combination.slot_start_iso === selected.start_iso
      && combination.slot_end_iso === selected.end_iso
      && [...combination.technician_ids].sort().join('|') === [...selectedTechs].sort().join('|')
    );
    if (!valid) throw new Error('De beschikbaarheid is gewijzigd tijdens de bevestiging.');
    const selectedStart = String(lockedSelected.start_iso);
    const selectedEnd = String(lockedSelected.end_iso);
    const selectedTechIds = safeJsonParse<string[]>(lockedSelected.technician_ids_json, []);
    const conflicts = currentRows.map(mapAppointment).filter((appointment) =>
      appointment.id !== option.appointment_id
      && !allOwnIds.includes(appointment.id)
      && !(appointment.created_by === 'OptiGrid WhatsApp' && appointment.status === 'voorstel')
      && !(appointment.job_id === jobId && appointment.status === 'voorstel')
      && ['voorstel', 'gereserveerd', 'bevestigd'].includes(appointment.status)
      && appointment.technician_ids.some((id) => selectedTechIds.includes(id))
      && appointment.start_iso.slice(0, 10) === selectedStart.slice(0, 10)
      && selectedStart < appointment.end_iso
      && selectedEnd > appointment.start_iso
    );
    if (conflicts.length) throw new Error('Een andere afspraak heeft het gekozen tijdslot inmiddels ingenomen.');
    const ts = nowIso();
    const updated = await tx.prepare(`UPDATE appointments SET status = 'bevestigd', updated_at = ? WHERE id = ? AND company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel'`).run(ts, option.appointment_id, companyId, jobId);
    if (updated.changes !== 1) throw new Error('Het testvoorstel is gewijzigd voordat het bevestigd kon worden.');
    const otherIds = allOwnIds.filter((id) => id !== option.appointment_id);
    if (otherIds.length) {
      const placeholders = otherIds.map(() => '?').join(',');
      await tx.prepare(`DELETE FROM appointments WHERE company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel' AND id IN (${placeholders})`).run(companyId, jobId, ...otherIds);
    }
    await tx.prepare(`UPDATE jobs SET planning_status = 'bevestigd', updated_at = ? WHERE id = ? AND company_id = ?`).run(ts, jobId, companyId);
  });
  state.options = [option];
  state.selected_option_id = null;
  state.automatic = false;
  state.manual_handoff = false;
  state.phase = 'confirmed';
  await saveWhatsAppConversation(companyId, state);
  await logActivity(companyId, 'OptiGrid WhatsApp', 'WhatsApp-testafspraak bevestigd', 'appointment', option.appointment_id, `Testafspraak bevestigd voor ${String(selected.start_iso).slice(0, 16)}.`, 'deterministische_regels');
  await sendWhatsAppConversationMessage(companyId, jobId, `Bedankt, je afspraak is bevestigd voor ${new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'full' }).format(new Date(selected.start_iso))} om ${String(selected.start_iso).slice(11, 16)}. Dit is uitsluitend een testafspraak in de FavorCool-planning.`);
  return true;
}

async function askForWhatsAppAppointmentConfirmation(companyId: string, jobId: string, option: WhatsAppTestOption) {
  const state = await loadWhatsAppConversation(companyId);
  const appointment = await db.prepare(`SELECT * FROM appointments WHERE id = ? AND company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'voorstel'`).get<any>(option.appointment_id, companyId, jobId);
  if (!appointment) throw new Error('Het gekozen testvoorstel is niet meer beschikbaar.');
  state.selected_option_id = option.appointment_id;
  state.phase = 'awaiting_confirmation';
  state.automatic = true;
  state.manual_handoff = false;
  await saveWhatsAppConversation(companyId, state);
  const date = new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(appointment.start_iso));
  await sendWhatsAppConversationMessage(companyId, jobId, `Je voorkeur is ${date} van ${String(appointment.start_iso).slice(11, 16)} tot ${String(appointment.end_iso).slice(11, 16)}. Wil je deze testafspraak definitief bevestigen? Antwoord duidelijk met “Ja, akkoord”. Zonder jouw akkoord bevestig ik niets.`);
  await logActivity(companyId, 'OptiGrid WhatsApp', 'Klantakkoord gevraagd', 'appointment', option.appointment_id, 'Gekozen voorkeur is nog niet bevestigd; wacht op expliciet klantakkoord.', 'handmatige_invoer');
}

async function replaceWhatsAppOptions(companyId: string, jobId: string, preference = '') {
  const state = await loadWhatsAppConversation(companyId);
  const oldIds = state.options.map((option) => option.appointment_id);
  if (preference) {
    state.customer_preference = preference;
    await persistWhatsAppPreference(companyId, jobId, preference);
  }
  const newOptions = await createWhatsAppDateOptions(companyId, jobId, oldIds);
  await deleteWhatsAppProposals(companyId, jobId, oldIds);
  state.options = newOptions.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
  state.selected_option_id = null;
  state.phase = 'awaiting_date';
  state.resume_phase = null;
  state.automatic = true;
  state.manual_handoff = false;
  await saveWhatsAppConversation(companyId, state);
  await sendWhatsAppConversationMessage(companyId, jobId, formatWhatsAppOptions(newOptions, preference));
}

function keywordOverlap(left: string, right: string) {
  const ignored = new Set(['de', 'het', 'een', 'en', 'van', 'voor', 'met', 'bij', 'naar', 'kan', 'kunnen', 'wat', 'hoe', 'is', 'zijn', 'ik', 'we', 'je', 'mijn', 'ons', 'the', 'and', 'for', 'with', 'are', 'you']);
  const words = (value: string) => new Set(value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g)?.filter((word) => !ignored.has(word)) || []);
  const a = words(left);
  const b = words(right);
  return [...a].filter((word) => b.has(word)).length;
}

async function interpretCustomerMessage(companyId: string, jobId: string, message: string, state: WhatsAppConversationState, jobSummary: string, options: WhatsAppTestOption[], knowledge: { id: string; title: string; answer_text: string }[]) {
  const rows = await db.prepare(`SELECT sender, message, direction, created_at FROM job_communications WHERE company_id = ? AND job_id = ? AND channel = 'whatsapp' ORDER BY created_at DESC LIMIT 24`).all(companyId, jobId) as any[];
  const history: WhatsAppDossier['history'] = rows.reverse().map((row): WhatsAppDossier['history'][number] => ({
    role: (row.direction === 'uitgaand' ? 'assistant' : 'customer') as 'assistant' | 'customer',
    text: String(row.message || '').slice(0, 4000),
    timestamp: String(row.created_at || ''),
  }));
  return interpretWhatsAppMessageWithCodex({
    companyId,
    jobId,
    message,
    jobSummary,
    options: options.map((option) => ({ id: option.appointment_id, start_iso: option.start_iso, end_iso: option.end_iso })),
    knowledge,
    context: {
      history: ([...(state.dossier?.history || []), ...history].slice(-30) as WhatsAppDossier['history']),
      facts: state.dossier?.facts || {},
      active_slots: { phase: state.phase, selected_option_id: state.selected_option_id || '' },
    },
  });
}

async function processWhatsAppCustomerMessage(companyId: string, jobId: string, message: string, sender: string) {
  await cleanupExpiredWhatsAppProposalsForCompany(companyId);
  const state = await loadWhatsAppConversation(companyId);
  const postConfirmation = state.phase === 'confirmed';
  if ((!state.automatic && !postConfirmation) || state.manual_handoff || state.selected_job_id !== jobId) return;
  if (await expireWhatsAppOptions(companyId, jobId, state) && (state.phase === 'awaiting_date' || state.phase === 'awaiting_confirmation')) {
    try {
      const refreshed = await createWhatsAppDateOptions(companyId, jobId);
      state.options = refreshed.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
      state.phase = 'awaiting_date';
      state.automatic = true;
      state.manual_handoff = false;
      await saveWhatsAppConversation(companyId, state);
      await sendWhatsAppConversationMessage(companyId, jobId, `De eerdere tijdelijke opties zijn verlopen. ${formatWhatsAppOptions(refreshed, state.customer_preference)}`);
    } catch (error: any) {
      await placeWhatsAppInHandoff(companyId, jobId, `De tijdelijke opties zijn verlopen en konden niet opnieuw worden berekend: ${String(error?.message || error)}`, message);
    }
    return;
  }
  const input = await loadWhatsAppSchedulerInput(companyId, jobId, state.options.map((option) => option.appointment_id));
  const currentOptionAppointments = await db.prepare(`SELECT * FROM appointments WHERE company_id = ? AND job_id = ? AND id IN (${state.options.map(() => '?').join(',') || "'__none__'"})`).all(companyId, jobId, ...state.options.map((option) => option.appointment_id)) as any[];
  const mappedOptions = currentOptionAppointments.map(mapAppointment);
  if (postConfirmation) {
    if (/\b(annuleer|annuleren|verzetten|verplaats|wijzig|aanpassen|cancel|toch niet|niet doorgaan|ander moment|andere datum|ander tijdstip)\b/i.test(message)) {
      await placeWhatsAppInHandoff(companyId, jobId, 'De testafspraak is al bevestigd. Een wijziging of annulering vereist handmatige plannercontrole.', message);
      return;
    }
    if (/\b(wanneer|welke dag|welk moment|hoe laat|tijdstip|datum|afspraak)\b/i.test(message)) {
      const confirmedOption = state.options[0];
      const confirmedAppointment = confirmedOption
        ? await db.prepare(`SELECT start_iso, end_iso FROM appointments WHERE id = ? AND company_id = ? AND job_id = ? AND created_by = 'OptiGrid WhatsApp' AND is_simulation = 1 AND status = 'bevestigd'`).get<any>(confirmedOption.appointment_id, companyId, jobId)
        : null;
      if (confirmedAppointment) {
        const date = new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'full' }).format(new Date(confirmedAppointment.start_iso));
        await sendWhatsAppConversationMessage(companyId, jobId, `Je testafspraak staat bevestigd op ${date}, van ${String(confirmedAppointment.start_iso).slice(11, 16)} tot ${String(confirmedAppointment.end_iso).slice(11, 16)}.`);
        return;
      }
    }
    const relevant = input.knowledgeItems
      .map((item) => ({ item, score: keywordOverlap(`${item.title} ${item.answer_text}`, message) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map(({ item }) => ({ id: item.id, title: item.title, answer_text: item.answer_text }));
    const intent = await interpretCustomerMessage(companyId, jobId, message, state, `${input.job.reference_code}: ${input.job.description || 'HVAC installatie'}; producten: ${input.job.products.map((product) => product.name).filter(Boolean).join(', ') || 'niet opgegeven'}`, [], relevant);
    const supported = relevant.filter((item) => intent.knowledge_ids.includes(item.id));
    if (intent.intents.includes('technical_question') && !intent.requires_handoff && intent.confidence >= 0.7 && supported.length && intent.response_text.trim()) {
      for (const item of supported) await db.prepare(`UPDATE knowledge_items SET usage_count = usage_count + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(nowIso(), item.id, companyId);
      await sendWhatsAppConversationMessage(companyId, jobId, intent.response_text);
      return;
    }
    await placeWhatsAppInHandoff(companyId, jobId, 'Klant stelde na bevestiging een vraag die niet veilig met gevalideerde FavorCool-kennis kon worden beantwoord.', message);
    return;
  }
  const explicitlyRejects = /\b(nee|neen|geen van|past niet|komt niet uit|andere datum|andere dag|later|vroeger|alternatief)\b/i.test(message);
  const explicitAgreement = !explicitlyRejects && isExplicitAppointmentAgreement(message);
  const constrainedRequest = hasSlotConstraintOrQuestion(message);
  const directChoice = explicitlyRejects || constrainedRequest ? null : findChosenWhatsAppOption(message, state.options, mappedOptions);

  if (state.phase === 'awaiting_information') {
    const question = await getNextWhatsAppQuestion(companyId, jobId, state.current_question_id);
    if (!question) {
      const options = await createWhatsAppDateOptions(companyId, jobId, state.options.map((option) => option.appointment_id));
      state.options = options.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
      state.current_question_id = null;
      state.phase = 'awaiting_date';
      state.manual_handoff = false;
      await saveWhatsAppConversation(companyId, state);
      await sendWhatsAppConversationMessage(companyId, jobId, formatWhatsAppOptions(options, state.customer_preference));
      return;
    }

    const relevant = input.knowledgeItems
      .map((item) => ({ item, score: keywordOverlap(`${item.title} ${item.answer_text}`, message) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map(({ item }) => ({ id: item.id, title: item.title, answer_text: item.answer_text }));
    const intent = await interpretCustomerMessage(companyId, jobId, message, state, `${input.job.reference_code}: ${input.job.description || 'HVAC installatie'}; producten: ${input.job.products.map((product) => product.name).filter(Boolean).join(', ') || 'niet opgegeven'}`, state.options, relevant);
    const intents = new Set(intent.intents || [intent.intent]);
    const preferences = intent.customer_preferences?.length ? intent.customer_preferences : intent.customer_preference ? [intent.customer_preference] : [];
    for (const preference of preferences) await persistWhatsAppPreference(companyId, jobId, preference);
    const supported = relevant.filter((item) => intent.knowledge_ids.includes(item.id));
    const hasSafeTechnicalAnswer = intents.has('technical_question') && !intent.requires_handoff && intent.confidence >= 0.7 && supported.length > 0 && intent.response_text.trim().length > 0;
    if (intents.has('technical_question') && !hasSafeTechnicalAnswer) {
      await placeWhatsAppInHandoff(companyId, jobId, 'Klant stelde een technische vraag die niet veilig met gevalideerde FavorCool-kennis kon worden beantwoord.', message);
      return;
    }
    if (hasSafeTechnicalAnswer) {
      for (const item of supported) await db.prepare(`UPDATE knowledge_items SET usage_count = usage_count + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(nowIso(), item.id, companyId);
      await logActivity(companyId, 'OptiGrid WhatsApp', 'Kennisbank geraadpleegd voor klantantwoord', 'job', jobId, `Gebruikte kennis: ${supported.map((item) => item.title).join(', ')}.`, 'lokale_kennis');
      await sendWhatsAppConversationMessage(companyId, jobId, intent.response_text);
    }
    const isDateOrAlternativeRequest = intents.has('request_alternative') || intents.has('reject') || preferences.length > 0;
    if (isDateOrAlternativeRequest) {
      await askWhatsAppCustomerQuestion(companyId, jobId, question);
      return;
    }
    const result = couldBeAnswerToWhatsAppQuestion(message) && isWhatsAppCustomerAnswerComplete(String(question.question || ''), message)
      ? await storeWhatsAppCustomerAnswer(companyId, jobId, question, message)
      : { complete: false, duration: null };
    if (!result.complete) {
      if (!hasSafeTechnicalAnswer) await sendWhatsAppConversationMessage(companyId, jobId, `Dank je. Kun je dit nog iets concreter beantwoorden: ${String(question.question)}`);
      return;
    }
    const nextQuestion = await getNextWhatsAppQuestion(companyId, jobId);
    if (nextQuestion) {
      await askWhatsAppCustomerQuestion(companyId, jobId, nextQuestion);
      return;
    }
    try {
      const options = await createWhatsAppDateOptions(companyId, jobId, state.options.map((option) => option.appointment_id));
      state.options = options.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
      state.current_question_id = null;
      state.phase = 'awaiting_date';
      state.manual_handoff = false;
      await saveWhatsAppConversation(companyId, state);
      await sendWhatsAppConversationMessage(companyId, jobId, formatWhatsAppOptions(options, state.customer_preference));
    } catch (error: any) {
      await placeWhatsAppInHandoff(companyId, jobId, `De planner kon na verwerking van de klantantwoorden geen beschikbare testdatum bepalen: ${String(error?.message || error)}`, message);
    }
    return;
  }

  if (state.phase === 'awaiting_confirmation' && explicitAgreement) {
    const selected = directChoice || state.options.find((option) => option.appointment_id === state.selected_option_id);
    if (selected && await confirmWhatsAppOption(companyId, jobId, selected)) return;
    if (selected) {
      await replaceWhatsAppOptions(companyId, jobId, message);
      return;
    }
  }

  if (directChoice) {
    if (explicitAgreement && await confirmWhatsAppOption(companyId, jobId, directChoice)) return;
    await askForWhatsAppAppointmentConfirmation(companyId, jobId, directChoice);
    return;
  }

  if (explicitlyRejects) {
    await replaceWhatsAppOptions(companyId, jobId, message);
    return;
  }

  const relevantKnowledge = input.knowledgeItems
    .map((item) => ({ item, score: keywordOverlap(`${item.title} ${item.answer_text}`, message) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 20)
    .map(({ item }) => ({ id: item.id, title: item.title, answer_text: item.answer_text }));

  const jobSummary = `${input.job.reference_code}: ${input.job.description || 'HVAC installatie'}; producten: ${input.job.products.map((product) => product.name).filter(Boolean).join(', ') || 'niet opgegeven'}; klantvoorkeur: ${input.job.customer_preferences || 'geen opgegeven'}`;
  const intent = await interpretCustomerMessage(companyId, jobId, message, state, jobSummary, state.options, relevantKnowledge);
  const intents = new Set(intent.intents || [intent.intent]);
  const primaryIntent = intent.intents?.[0] || intent.intent;
  await logActivity(companyId, 'OptiGrid AI', 'WhatsApp-intentie geanalyseerd', 'job', jobId, `Intenties: ${Array.from(intents).join(', ') || 'other'}; vertrouwen ${intent.confidence.toFixed(2)}; handoff=${intent.requires_handoff}.`, 'codex_cli');
  const preferences = intent.customer_preferences?.length ? intent.customer_preferences : intent.customer_preference ? [intent.customer_preference] : [];
  for (const preference of preferences) await persistWhatsAppPreference(companyId, jobId, preference);
  const supportedKnowledge = relevantKnowledge.filter((item) => intent.knowledge_ids.includes(item.id));

  if (constrainedRequest) {
    if (intents.has('technical_question') && !intent.requires_handoff && intent.confidence >= 0.7 && supportedKnowledge.length && intent.response_text.trim()) {
      for (const item of supportedKnowledge) await db.prepare(`UPDATE knowledge_items SET usage_count = usage_count + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(nowIso(), item.id, companyId);
      await sendWhatsAppConversationMessage(companyId, jobId, intent.response_text);
    }
    const preference = preferences.join('; ') || message;
    if (state.phase === 'awaiting_date' || state.phase === 'awaiting_confirmation') {
      await replaceWhatsAppOptions(companyId, jobId, preference);
      return;
    }
    const question = await getNextWhatsAppQuestion(companyId, jobId, state.current_question_id);
    if (question) await askWhatsAppCustomerQuestion(companyId, jobId, question);
    return;
  }

  const actionOptionId = intent.actions?.find((action) => action.type === 'select_option')?.option_id;
  const proposedOptionId = (intent.selected_option_ids || []).find((id) => state.options.some((option) => option.appointment_id === id)) || actionOptionId;
  const aiChoice = proposedOptionId && state.options.some((option) => option.appointment_id === proposedOptionId)
    ? state.options.find((option) => option.appointment_id === proposedOptionId) || null
    : intent.selected_date
      ? findChosenWhatsAppOption(intent.selected_date, state.options, mappedOptions)
      : null;
  if (intents.has('agree') && explicitAgreement && intent.confidence >= 0.7) {
    const pending = aiChoice || state.options.find((option) => option.appointment_id === state.selected_option_id);
    if (pending && await confirmWhatsAppOption(companyId, jobId, pending)) return;
    if (pending) {
      await replaceWhatsAppOptions(companyId, jobId, preferences.join('; ') || message);
      return;
    }
  }
  if (intents.has('choose_option') && aiChoice && intent.confidence >= 0.7) {
    await askForWhatsAppAppointmentConfirmation(companyId, jobId, aiChoice);
  }
  if (intents.has('request_alternative') || intents.has('reject')) {
    await replaceWhatsAppOptions(companyId, jobId, preferences.join('; ') || message);
    return;
  }
  if (intents.has('technical_question') && intent.confidence >= 0.7 && !intent.requires_handoff && intent.knowledge_ids.length && intent.response_text.trim()) {
    const supported = supportedKnowledge;
    if (supported.length) {
      for (const item of supported) await db.prepare(`UPDATE knowledge_items SET usage_count = usage_count + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(nowIso(), item.id, companyId);
      await logActivity(companyId, 'OptiGrid WhatsApp', 'Kennisbank geraadpleegd voor klantantwoord', 'job', jobId, `Gebruikte kennis: ${supported.map((item) => item.title).join(', ')}.`, 'lokale_kennis');
      await sendWhatsAppConversationMessage(companyId, jobId, intent.response_text);
    }
  }
  if (intents.has('choose_option') && aiChoice && intent.confidence >= 0.7) return;
  if (intents.has('technical_question') && intent.confidence >= 0.7 && !intent.requires_handoff && intent.knowledge_ids.length && intent.response_text.trim()) return;
  const reason = intent.requires_handoff
    ? 'Codex kon de vraag niet veilig beantwoorden met gevalideerde FavorCool-kennis.'
    : 'Klantbericht kon niet met voldoende zekerheid aan een datumkeuze of kennisbankantwoord worden gekoppeld.';
  await placeWhatsAppInHandoff(companyId, jobId, reason, message);
}

async function startWhatsAppConversation(companyId: string, jobId: string) {
  if (whatsappManager.getStatus().state !== 'connected') throw new Error('Koppel eerst het toegestane plannernummer via de QR-code.');
  const state = await loadWhatsAppConversation(companyId);
  if (state.automatic && ['awaiting_information', 'awaiting_date', 'awaiting_confirmation'].includes(state.phase)) {
    if (state.selected_job_id === jobId) return state;
    throw new Error('Er loopt al een WhatsApp-planningstest voor FavorCool.');
  }
  const firstQuestion = await getNextWhatsAppQuestion(companyId, jobId);
  state.selected_job_id = jobId;
  state.automatic = true;
  state.manual_handoff = false;
  state.phase = firstQuestion ? 'awaiting_information' : 'awaiting_date';
  state.current_question_id = firstQuestion ? String(firstQuestion.id) : null;
  state.options = [];
  state.processed_message_ids = [];
  await saveWhatsAppConversation(companyId, state);
  try {
    if (firstQuestion) {
      await sendWhatsAppConversationMessage(companyId, jobId, `Ik verzamel eerst de ontbrekende installatiegegevens voordat ik beschikbare datums bereken. ${String(firstQuestion.question)}\n\nJe kunt gewoon in je eigen woorden antwoorden.`);
    } else {
      const options = await createWhatsAppDateOptions(companyId, jobId);
      state.options = options.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
      await saveWhatsAppConversation(companyId, state);
      await sendWhatsAppConversationMessage(companyId, jobId, formatWhatsAppOptions(options));
    }
  } catch (error) {
    await deleteWhatsAppProposals(companyId, jobId, state.options.map((option) => option.appointment_id));
    state.automatic = false;
    state.manual_handoff = true;
    state.phase = 'handoff';
    state.options = [];
    state.selected_option_id = null;
    state.current_question_id = null;
    await saveWhatsAppConversation(companyId, state);
    throw error;
  }
  return state;
}

function formatWhatsAppOptions(options: Appointment[], preference = '') {
  const lines = options.map((option, index) => `${index + 1}. ${new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'long', day: '2-digit', month: 'long' }).format(new Date(option.start_iso))}, ${option.start_iso.slice(11, 16)}–${option.end_iso.slice(11, 16)}`);
  const intro = options.length === 1 ? 'Hallo! Voor de testinstallatie is dit werkelijk beschikbare moment gevonden:' : 'Hallo! Voor de testinstallatie zijn deze werkelijk beschikbare momenten gevonden:';
  const choice = options.length === 1 ? 'Antwoord met 1, of vertel welke dag/tijd beter past.' : `Antwoord met ${options.map((_option, index) => index + 1).join(', ')} of vertel welke dag/tijd beter past.`;
  return `${intro}\n${lines.join('\n')}\n\n${choice}${preference ? ` Ik heb je voorkeur (${preference}) genoteerd.` : ''}`;
}

function mapRun(r: any): PlanningRun {
  return {
    id: r.id,
    company_id: r.company_id,
    job_id: r.job_id,
    trigger_source: r.trigger_source,
    status: r.status,
    workflow_steps: safeJsonParse(r.workflow_steps_json, []),
    candidates: safeJsonParse(r.candidates_json, []),
    team_combinations: safeJsonParse(r.team_combinations_json, []),
    events: safeJsonParse(r.events_json, []),
    proposals: safeJsonParse(r.proposals_json, []),
    summary_text: r.summary_text,
    started_at: r.started_at,
    completed_at: r.completed_at,
  };
}

apiRouter.get('/health', async (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'OptiGrid API', timezone: 'Europe/Brussels' });
});

apiRouter.get('/users/me/preferences', async (req: Request, res: Response) => {
  const preference = await db.prepare('SELECT workspace_screens FROM user_preferences WHERE user_id = ?')
    .get<{ workspace_screens: number }>(req.authUser!.userId);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ workspace_screens: [1, 2, 3].includes(Number(preference?.workspace_screens)) ? Number(preference?.workspace_screens) : 1 });
});

apiRouter.put('/users/me/preferences', async (req: Request, res: Response) => {
  const screens = Number(req.body?.workspace_screens);
  if (![1, 2, 3].includes(screens)) return res.status(400).json({ error: 'Werkplekprofiel moet 1, 2 of 3 schermen bevatten.' });
  const userId = req.authUser!.userId;
  const existing = await db.prepare('SELECT user_id FROM user_preferences WHERE user_id = ?').get<{ user_id: string }>(userId);
  if (existing) {
    await db.prepare('UPDATE user_preferences SET workspace_screens = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?').run(screens, userId);
  } else {
    await db.prepare('INSERT INTO user_preferences (user_id, workspace_screens) VALUES (?, ?)').run(userId, screens);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ workspace_screens: screens });
});

// ---------------- WHATSAPP TEST CONNECTOR ----------------
// This transport is never started during application boot. It only connects after an authenticated user presses Connect.
apiRouter.get('/whatsapp/status', async (req: Request, res: Response) => {
  ensureWhatsAppWorkers();
  const companyId = String(req.query.companyId || '');
  await cleanupExpiredWhatsAppProposalsForCompany(companyId);
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  const conversation = await loadWhatsAppConversation(companyId);
  res.json({ ...whatsappManager.getStatus(), allowed_numbers: [WHATSAPP_PLANNER_NUMBER, WHATSAPP_TEST_NUMBER].filter(Boolean), conversation });
});

apiRouter.get('/whatsapp/test-jobs', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  const rows = await db.prepare(`
    SELECT j.id, j.reference_code, j.description, j.city, j.products_json, j.planning_status
    FROM jobs j
    WHERE j.company_id = ? AND j.archived = 0 AND (j.reference_code LIKE 'SIM-%' OR j.id LIKE 'fc_scenario_quote_%')
      AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.job_id = j.id AND a.status = 'bevestigd')
    ORDER BY j.created_at DESC LIMIT 500
  `).all(companyId) as any[];
  res.json(rows.map((row) => ({
    id: row.id,
    reference_code: row.reference_code,
    description: row.description,
    city: row.city,
    products: safeJsonParse(row.products_json, []),
    planning_status: row.planning_status,
  })));
});

apiRouter.post('/whatsapp/connect', async (req: Request, res: Response) => {
  ensureWhatsAppWorkers();
  const companyId = String(req.body?.company_id || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  const status = whatsappManager.getStatus().state === 'connected' ? whatsappManager.getStatus() : await whatsappManager.start();
  res.json({ ...status, allowed_numbers: [WHATSAPP_PLANNER_NUMBER, WHATSAPP_TEST_NUMBER].filter(Boolean), conversation: await loadWhatsAppConversation(companyId) });
});

apiRouter.post('/whatsapp/disconnect', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  res.json({ ...(await whatsappManager.stop()), allowed_numbers: [WHATSAPP_PLANNER_NUMBER, WHATSAPP_TEST_NUMBER].filter(Boolean), conversation: await loadWhatsAppConversation(companyId) });
});

apiRouter.post('/whatsapp/select-job', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const jobId = String(req.body?.job_id || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%')`).get(jobId, companyId);
  if (!company || company.name !== 'FavorCool' || !job) return res.status(404).json({ error: 'Testopdracht niet gevonden.' });
  const state = await loadWhatsAppConversation(companyId);
  if (state.automatic && state.selected_job_id !== jobId) return res.status(409).json({ error: 'Er loopt al een automatische WhatsApp-conversatie voor een andere testopdracht.' });
  state.selected_job_id = jobId;
  await saveWhatsAppConversation(companyId, state);
  res.json({ ok: true });
});

apiRouter.post('/whatsapp/automation/start', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const jobId = String(req.body?.job_id || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%')`).get(jobId, companyId);
  if (!company || company.name !== 'FavorCool' || !job) return res.status(404).json({ error: 'Testopdracht niet gevonden.' });
  try {
    const conversation = await startWhatsAppConversation(companyId, jobId);
    res.json({ ok: true, conversation });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'WhatsApp-conversatie starten is mislukt.' });
  }
});

apiRouter.post('/whatsapp/automation/stop', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  const state = await loadWhatsAppConversation(companyId);
  state.automatic = false;
  state.manual_handoff = true;
  if (state.phase !== 'confirmed') state.phase = 'idle';
  state.resume_phase = null;
  await deleteWhatsAppProposals(companyId, state.selected_job_id || '', state.options.map((option) => option.appointment_id));
  state.options = [];
  await saveWhatsAppConversation(companyId, state);
  if (state.selected_job_id) await logActivity(companyId, 'OptiGrid WhatsApp', 'Automatische communicatie gestopt', 'job', state.selected_job_id, 'Onbevestigde testvoorstellen verwijderd; handmatige overname actief.', 'handmatige_invoer');
  res.json({ ok: true, conversation: state });
});

apiRouter.post('/whatsapp/handoff', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const active = Boolean(req.body?.active);
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  if (!company || company.name !== 'FavorCool') return res.status(403).json({ error: 'WhatsApp-test is uitsluitend beschikbaar voor FavorCool.' });
  const state = await loadWhatsAppConversation(companyId);
  if (active) {
    state.resume_phase = state.phase === 'awaiting_information' || state.phase === 'awaiting_date' || state.phase === 'awaiting_confirmation' || state.phase === 'confirmed' ? state.phase : state.resume_phase;
    state.automatic = false;
    state.manual_handoff = true;
    state.phase = 'handoff';
  } else {
    if (whatsappManager.getStatus().state !== 'connected' || !state.selected_job_id || !['awaiting_information', 'awaiting_date', 'awaiting_confirmation', 'handoff'].includes(state.phase) || (!state.options.length && state.resume_phase !== 'awaiting_information')) {
      return res.status(409).json({ error: 'Er is geen actieve vraag of tijdslot om te hervatten.' });
    }
    state.automatic = true;
    state.manual_handoff = false;
    state.phase = state.resume_phase || 'awaiting_date';
    state.resume_phase = null;
    if (state.phase === 'awaiting_information') {
      const question = await getNextWhatsAppQuestion(companyId, state.selected_job_id, state.current_question_id);
      if (question) {
        await askWhatsAppCustomerQuestion(companyId, state.selected_job_id, question);
      } else {
        const options = await createWhatsAppDateOptions(companyId, state.selected_job_id, state.options.map((option) => option.appointment_id));
        state.options = options.map((option) => ({ appointment_id: option.id, start_iso: option.start_iso, end_iso: option.end_iso, expires_at: whatsappSlotExpiresAt() }));
        state.current_question_id = null;
        state.phase = 'awaiting_date';
        await saveWhatsAppConversation(companyId, state);
        try {
          await sendWhatsAppConversationMessage(companyId, state.selected_job_id, formatWhatsAppOptions(options, state.customer_preference));
        } catch (error) {
          await deleteWhatsAppProposals(companyId, state.selected_job_id, state.options.map((option) => option.appointment_id));
          state.options = [];
          state.automatic = false;
          state.manual_handoff = true;
          state.phase = 'handoff';
          state.resume_phase = 'awaiting_information';
          await saveWhatsAppConversation(companyId, state);
          throw error;
        }
      }
    }
  }
  await saveWhatsAppConversation(companyId, state);
  if (state.selected_job_id) await logActivity(companyId, 'OptiGrid WhatsApp', active ? 'Handmatige overname gestart' : 'Automatische communicatie hervat', 'job', state.selected_job_id, active ? 'Automatische antwoorden gepauzeerd.' : 'Automatische verwerking hervat.', 'handmatige_invoer');
  res.json({ ok: true, conversation: state });
});

apiRouter.get('/whatsapp/messages', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const jobId = String(req.query.jobId || '');
  const company = await db.prepare(`SELECT id FROM companies WHERE id = ?`).get<{ id: string }>(companyId);
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ?`).get(jobId, companyId);
  if (!company || !job) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const rows = await db.prepare(`SELECT id, channel, sender, message, direction, created_at FROM job_communications WHERE company_id = ? AND job_id = ? AND channel = 'whatsapp' ORDER BY created_at ASC LIMIT 250`).all(companyId, jobId);
  res.json(rows);
});

apiRouter.get('/whatsapp/inbox', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const jobId = String(req.query.jobId || '');
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%')`).get(jobId, companyId);
  if (!company || company.name !== 'FavorCool' || !job) return res.status(404).json({ error: 'Testopdracht niet gevonden.' });
  const rows = await db.prepare(`SELECT id, direction, status, attempts, available_at, created_at, updated_at, error_text, payload_json FROM whatsapp_messages WHERE company_id = ? AND job_id = ? ORDER BY created_at DESC LIMIT 100`).all(companyId, jobId) as any[];
  res.json(rows.map((row) => {
    const payload = safeJsonParse<Record<string, unknown>>(row.payload_json, {});
    return {
      id: row.id,
      direction: row.direction,
      status: row.status,
      attempts: Number(row.attempts || 0),
      available_at: row.available_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      error: row.error_text || null,
      message: String(payload.text || payload.message || ''),
    };
  }));
});

apiRouter.post('/whatsapp/send', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  const jobId = String(req.body?.job_id || '');
  const message = String(req.body?.message || '').trim();
  const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get<{ id: string; name: string }>(companyId);
  const job = await db.prepare(`SELECT id FROM jobs WHERE id = ? AND company_id = ? AND (reference_code LIKE 'SIM-%' OR id LIKE 'fc_scenario_quote_%')`).get(jobId, companyId);
  if (!company || company.name !== 'FavorCool' || !job) return res.status(404).json({ error: 'Testopdracht niet gevonden.' });
  try {
    if (whatsappManager.getStatus().state !== 'connected') return res.status(409).json({ error: 'WhatsApp is niet verbonden.' });
    ensureWhatsAppWorkers();
    const ts = nowIso();
    const mode: WhatsAppSendMode = req.body?.mode === 'DEMO' ? 'DEMO' : 'TEST';
    const target = resolveWhatsAppRecipient({ mode, requested: String(req.body?.recipient || ''), customerPhone: '', consent: false });
    if (!target.recipient) return res.status(400).json({ error: target.reason });
    const id = await enqueueWhatsAppOutbound({ companyId, jobId, recipient: target.recipient, text: message, mode, consent: false });
    res.json({ id, channel: 'whatsapp', sender: WHATSAPP_PLANNER_NUMBER, message, direction: 'uitgaand', created_at: ts, status: 'pending' });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'WhatsApp-bericht verzenden is mislukt.' });
  }
});

apiRouter.get('/adapters/status', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  if (companyId && req.authUser?.role !== 'platform_admin' && req.authUser?.companyId !== companyId) return res.status(403).json({ error: 'Geen toegang tot deze bedrijfsconfiguratie.' });
  const selection = companyId
    ? await db.prepare(`SELECT config_json FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(companyId) as { config_json?: string } | undefined
    : undefined;
  let selectedProvider: string | undefined;
  try { selectedProvider = JSON.parse(selection?.config_json || '{}').active_provider; } catch { /* use env default */ }
  const ai = resolveAIProviderConfig(process.env, selectedProvider);
  const apiKeyConfigured = Boolean((process.env.OPENAI_API_KEY || '').trim() && process.env.OPENAI_API_KEY !== 'MY_OPENAI_API_KEY');
  const codex = getCodexServerAuthStatus();
  const configured = ai.provider === 'dolphin' ? Boolean(ai.endpoint)
    : ai.provider === 'openai' ? apiKeyConfigured
      : ai.provider === 'hybrid' ? Boolean(ai.endpoint) && (!ai.fallbackEnabled || apiKeyConfigured)
        : ai.provider === 'codex_cli' ? codex.configured
          : false;
  res.json({
    ...getAdapterStatusSummary(),
    codex_cli: codex,
    ai_provider: {
      provider: ai.provider,
      model: ai.model,
      endpoint_configured: Boolean(ai.endpoint),
      timeout_ms: ai.timeoutMs,
      capabilities: ai.capabilities,
      external_fallback_allowed: ai.fallbackEnabled,
      health: ai.provider === 'n8n' ? 'planned' : configured ? 'configured' : 'missing_configuration',
    },
  });
});

// ---------------- FOURTH GRID TENANTS & SECURITY ----------------
function mapCompanySafe(r: any) {
  return {
    id: r.id,
    name: r.name,
    sector: r.sector,
    max_indoor_units: Number(r.max_indoor_units || 2),
    is_demo: Boolean(r.is_demo),
    timezone: r.timezone || 'Europe/Brussels',
    onboarding_completed: Boolean(r.onboarding_completed),
    onboarding_step: Number(r.onboarding_step || 0),
    contact_email: r.contact_email || '',
    tenant_slug: r.tenant_slug || '',
    status: r.status || 'actief',
    has_access_token: Boolean(r.access_token_hash),
    created_at: r.created_at,
  };
}

function slugifyTenant(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'klant';
}

apiRouter.get('/companies', async (_req: Request, res: Response) => {
  const rows = await db.prepare(`SELECT * FROM companies ORDER BY is_demo ASC, created_at ASC`).all() as any[];
  res.json(rows.map(mapCompanySafe));
});

apiRouter.get('/admin/tenants', async (req: Request, res: Response) => {
  const rows = await db.prepare(`SELECT * FROM companies ORDER BY is_demo ASC, created_at ASC`).all() as any[];
  const tenants = await Promise.all(rows.map(async (r) => ({
    ...mapCompanySafe(r),
    counts: {
      jobs: Number((await db.prepare(`SELECT COUNT(*) as c FROM jobs WHERE company_id = ? AND archived = 0`).get(r.id) as any)?.c || 0),
      technicians: Number((await db.prepare(`SELECT COUNT(*) as c FROM technicians WHERE company_id = ? AND archived = 0`).get(r.id) as any)?.c || 0),
      warehouses: Number((await db.prepare(`SELECT COUNT(*) as c FROM warehouses WHERE company_id = ? AND archived = 0`).get(r.id) as any)?.c || 0),
      devices: Number((await db.prepare(`SELECT COUNT(*) as c FROM devices WHERE company_id = ? AND archived = 0`).get(r.id) as any)?.c || 0),
    },
  })));

  const codexStatus = getCodexServerAuthStatus();
  const proto = String(req.header('x-forwarded-proto') || req.protocol || 'http');
  res.json({
    tenants,
    security: {
      session_authentication_active: true,
      https_active: proto.includes('https') || req.secure,
      tenant_isolation_enforced: true,
      simulations_locked: true,
      codex_configured: codexStatus.configured,
      codex_auth_method: codexStatus.auth_method,
    },
  });
});

apiRouter.post('/companies', async (req: Request, res: Response) => {
  const { name, sector, max_indoor_units, is_demo, contact_email, initial_warehouse_name, initial_warehouse_city } =
    req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Bedrijfsnaam is verplicht.' });
  }

  const cleanName = name.trim().slice(0, 120);
  const id = uid('comp');
  const ts = nowIso();
  const maxBU = Math.max(1, Math.min(50, Number(max_indoor_units) || 2));
  const slug = `${slugifyTenant(cleanName)}-${id.slice(-8)}`;
  const tenantUsername = slug.slice(0, 64);
  const initialPassword = crypto.randomBytes(24).toString('base64url');

  await db.prepare(`
    INSERT INTO companies (id, name, sector, max_indoor_units, is_demo, timezone, onboarding_completed, onboarding_step, contact_email, tenant_slug, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'Europe/Brussels', 0, 0, ?, ?, 'onboarding', ?)
  `).run(
    id,
    cleanName,
    String(sector || 'HVAC en airco-installaties').trim(),
    maxBU,
    is_demo ? 1 : 0,
    String(contact_email || '').trim(),
    slug,
    ts
  );

  // Strictly blank workspace: only safety/planning default rules + simulation integrations (zero dummy jobs/technicians)
  await seedDefaultCompanyConfig(id, maxBU);

  await db.prepare(`
    INSERT INTO auth_users (id, username, display_name, role, company_id, password_hash, must_change_password, is_active)
    VALUES (?, ?, ?, 'tenant_user', ?, ?, 1, 1)
  `).run(uid('user'), tenantUsername, cleanName, id, await hashPassword(initialPassword));

  if (initial_warehouse_name && String(initial_warehouse_name).trim()) {
    await db.prepare(`
      INSERT INTO warehouses (id, company_id, name, address, postal_code, city, opening_hours, logistics_notes, available_materials_json, validation_status, source, archived, created_at, updated_at)
      VALUES (?, ?, ?, '', '', ?, '07:00 - 17:30', 'Initieel aangemaakt bij klant-provisioning', '[]', 'gevalideerd', 'handmatige_invoer', 0, ?, ?)
    `).run(uid('wh'), id, String(initial_warehouse_name).trim(), String(initial_warehouse_city || '').trim(), ts, ts);
  }

  await logActivity(
    id,
    'Fourth Grid Provisioning',
    'Blanke klantwerkruimte aangemaakt',
    'company',
    id,
    `${cleanName} (${slug}) geprovisioneerd zonder testdata.`
  );

  const row = await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(id);
  res.status(201).json({
    ...mapCompanySafe(row),
    tenant_login: { username: tenantUsername, initial_password: initialPassword },
  });
});

apiRouter.put('/companies/:id', async (req: Request, res: Response) => {
  const ex = await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Bedrijf niet gevonden.' });
  const { name, sector, max_indoor_units, onboarding_completed, onboarding_step, contact_email, status } = req.body || {};
  const nextMaxBU = max_indoor_units !== undefined ? Number(max_indoor_units) || ex.max_indoor_units : ex.max_indoor_units;
  const nextCompleted = onboarding_completed !== undefined ? (onboarding_completed ? 1 : 0) : ex.onboarding_completed;
  const nextStatus =
    status && ['actief', 'onboarding', 'opgeschort'].includes(status)
      ? status
      : nextCompleted
        ? 'actief'
        : ex.status || 'onboarding';

  await db.prepare(`
    UPDATE companies SET name = ?, sector = ?, max_indoor_units = ?, onboarding_completed = ?, onboarding_step = ?, contact_email = ?, status = ?
    WHERE id = ?
  `).run(
    name !== undefined ? String(name).trim() || ex.name : ex.name,
    sector !== undefined ? String(sector).trim() || ex.sector : ex.sector,
    nextMaxBU,
    nextCompleted,
    onboarding_step !== undefined ? Number(onboarding_step) : ex.onboarding_step,
    contact_email !== undefined ? String(contact_email).trim() : ex.contact_email || '',
    nextStatus,
    req.params.id
  );
  if (max_indoor_units !== undefined) {
    await db.prepare(`UPDATE business_rules SET value_json = ?, updated_at = ? WHERE company_id = ? AND rule_key = 'max_indoor_units'`)
      .run(JSON.stringify(nextMaxBU), nowIso(), req.params.id);
  }
  const row = await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(req.params.id) as any;
  await logActivity(req.params.id, 'Beheerder', 'Bedrijfsprofiel bijgewerkt', 'company', req.params.id, `${row.name} (status: ${row.status})`);
  res.json(mapCompanySafe(row));
});

apiRouter.post('/admin/tenants/:id/reset-login', async (req: Request, res: Response) => {
  const ex = await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Klantwerkruimte niet gevonden.' });

  const user = await db.prepare('SELECT id, username FROM auth_users WHERE company_id = ? AND role = \'tenant_user\' ORDER BY created_at LIMIT 1').get<{ id: string; username: string }>(req.params.id);
  if (!user) return res.status(404).json({ error: 'Bedrijfslogin niet gevonden.' });
  const initialPassword = crypto.randomBytes(24).toString('base64url');
  await db.prepare('UPDATE auth_users SET password_hash = ?, must_change_password = 1, updated_at = UTC_TIMESTAMP(3) WHERE id = ?')
    .run(await hashPassword(initialPassword), user.id);
  await db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(user.id);
  await logActivity(req.params.id, 'Fourth Grid Beveiliging', 'Bedrijfslogin opnieuw ingesteld', 'company', req.params.id, `Wachtwoord opnieuw ingesteld voor ${ex.name}.`);
  res.json({ ok: true, username: user.username, initial_password: initialPassword });
});

apiRouter.post('/admin/tenants/:id/reset-blank', async (req: Request, res: Response) => {
  const companyId = req.params.id;
  const ex = await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId) as any;
  if (!ex) return res.status(404).json({ error: 'Klantwerkruimte niet gevonden.' });
  if (ex.is_demo && !req.body?.confirm_demo) {
    return res.status(400).json({ error: 'Demo-werkruimte wordt standaard behouden. Geef expliciet bevestiging mee.' });
  }

  await db.transaction(async (tx) => {
    const tables = [
      'job_photos',
      'job_documents',
      'job_communications',
      'appointments',
      'exceptions',
      'planning_runs',
      'ai_questions',
      'ai_usage_logs',
      'ai_cache',
      'jobs',
      'teams',
      'vehicles',
      'tools',
      'technicians',
      'devices',
      'warehouses',
      'knowledge_items',
      'import_profiles',
      'import_history',
      'activity_logs',
    ];
    for (const tbl of tables) {
      await tx.prepare(`DELETE FROM ${tbl} WHERE company_id = ?`).run(companyId);
    }
    await tx.prepare(`UPDATE companies SET onboarding_completed = 0, onboarding_step = 0, status = 'onboarding' WHERE id = ?`).run(companyId);
  });

  await logActivity(companyId, 'Fourth Grid Provisioning', 'Werkruimte teruggezet naar blanco', 'company', companyId, `${ex.name} is volledig opgeschoond naar een blanke OptiGrid-installatie.`);
  res.json({ ok: true, company: mapCompanySafe(await db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId)) });
});

// ---------------- DASHBOARD ----------------
apiRouter.get('/dashboard', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  if (!companyId) return res.status(400).json({ error: 'companyId ontbreekt.' });

  const jobs = await db.prepare(`SELECT planning_status FROM jobs WHERE company_id = ? AND archived = 0`).all(companyId) as any[];
  const unplanned = jobs.filter((j) => j.planning_status === 'ongepland').length;
  const waitingInfo = jobs.filter((j) => j.planning_status === 'wacht_op_info').length;
  const planned = jobs.filter((j) => ['gereserveerd', 'bevestigd', 'voltooid'].includes(j.planning_status)).length;

  const techs = await db.prepare(`SELECT daily_capacity_hours FROM technicians WHERE company_id = ? AND archived = 0`).all(companyId) as any[];
  const totalCap = techs.reduce((s, t) => s + (Number(t.daily_capacity_hours) || 8), 0);

  const openQ = (await db.prepare(`SELECT COUNT(*) as c FROM ai_questions WHERE company_id = ? AND status = 'open'`).get(companyId) as any).c;
  const openExc = (await db.prepare(`SELECT COUNT(*) as c FROM exceptions WHERE company_id = ? AND status = 'open'`).get(companyId) as any).c;

  const teamsCnt = (await db.prepare(`SELECT COUNT(*) as c FROM teams WHERE company_id = ? AND archived = 0`).get(companyId) as any).c;
  const devCnt = (await db.prepare(`SELECT COUNT(*) as c FROM devices WHERE company_id = ? AND archived = 0`).get(companyId) as any).c;
  const whCnt = (await db.prepare(`SELECT COUNT(*) as c FROM warehouses WHERE company_id = ? AND archived = 0`).get(companyId) as any).c;
  const vehCnt = (await db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE company_id = ? AND archived = 0`).get(companyId) as any).c;
  const toolCnt = (await db.prepare(`SELECT COUNT(*) as c FROM tools WHERE company_id = ? AND archived = 0`).get(companyId) as any).c;
  const knowCnt = (await db.prepare(`SELECT COUNT(*) as c FROM knowledge_items WHERE company_id = ? AND status = 'actief'`).get(companyId) as any).c;

  const latestRunRow = await db.prepare(`SELECT * FROM planning_runs WHERE company_id = ? ORDER BY started_at DESC LIMIT 1`).get(companyId) as any;
  const latestRun = latestRunRow ? mapRun(latestRunRow) : null;

  let aiStatus: 'gereed' | 'bezig' | 'wacht_op_info' | 'uitzondering' = 'gereed';
  if (latestRun?.status === 'bezig') aiStatus = 'bezig';
  else if (openQ > 0 || waitingInfo > 0) aiStatus = 'wacht_op_info';
  else if (openExc > 0) aiStatus = 'uitzondering';

  const usageRows = await db.prepare(`SELECT estimated_cost_eur, cached, source_type, created_at FROM ai_usage_logs WHERE company_id = ?`).all(companyId) as any[];
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const totalEur = usageRows.reduce((s, u) => s + Number(u.estimated_cost_eur || 0), 0);
  const monthEur = usageRows.filter((u) => String(u.created_at).startsWith(monthPrefix)).reduce((s, u) => s + Number(u.estimated_cost_eur || 0), 0);
  const codexCalls = usageRows.filter((u) => (u.source_type === 'codex_cli' || u.source_type === 'openai_api') && !u.cached).length;
  const localHits = usageRows.filter((u) => u.cached || (u.source_type !== 'codex_cli' && u.source_type !== 'openai_api')).length;

  const budgetRule = await db.prepare(`SELECT value_json FROM business_rules WHERE company_id = ? AND rule_key = 'monthly_ai_budget_eur' AND enabled = 1`).get(companyId) as any;
  const monthlyBudgetEur = budgetRule ? Number(safeJsonParse(budgetRule.value_json, 0)) : 0;

  const recentActivity = await db.prepare(`SELECT * FROM activity_logs WHERE company_id = ? ORDER BY created_at DESC LIMIT 12`).all(companyId);

  res.json({
    unplanned_jobs: unplanned,
    planned_jobs: planned,
    waiting_info_jobs: waitingInfo,
    available_technicians: techs.length,
    total_daily_capacity_hours: totalCap,
    open_ai_questions: openQ,
    open_exceptions: openExc,
    knowledge_stats: {
      technicians: techs.length,
      teams: teamsCnt,
      devices: devCnt,
      warehouses: whCnt,
      vehicles: vehCnt,
      tools: toolCnt,
      knowledge_items: knowCnt,
    },
    ai_status: aiStatus,
    latest_run: latestRun,
    ai_costs: {
      total_eur: Number(totalEur.toFixed(4)),
      month_eur: Number(monthEur.toFixed(4)),
      monthly_budget_eur: monthlyBudgetEur,
      codex_calls: codexCalls,
      local_hits: localHits,
      avg_cost_per_job_eur: jobs.length > 0 ? Number((totalEur / jobs.length).toFixed(4)) : 0,
    },
    recent_activity: recentActivity,
  });
});

// ---------------- WAREHOUSES ----------------
apiRouter.get('/warehouses', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db
    .prepare(`SELECT * FROM warehouses WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY name ASC`)
    .all(companyId) as any[];
  res.json(rows.map(mapWarehouse));
});

apiRouter.post('/warehouses', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.name) return res.status(400).json({ error: 'company_id en naam zijn verplicht.' });
  const id = uid('wh');
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO warehouses (id, company_id, name, address, postal_code, city, opening_hours, logistics_notes, available_materials_json, validation_status, source, archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    b.company_id,
    b.name.trim(),
    b.address || '',
    b.postal_code || '',
    b.city || '',
    b.opening_hours || '07:00 - 17:30',
    b.logistics_notes || '',
    JSON.stringify(Array.isArray(b.available_materials) ? b.available_materials : []),
    b.validation_status || 'gevalideerd',
    b.source || 'handmatige_invoer',
    ts,
    ts
  );
  await logActivity(b.company_id, 'Gebruiker', 'Magazijn toegevoegd', 'warehouse', id, b.name.trim());
  const row = await db.prepare(`SELECT * FROM warehouses WHERE id = ?`).get(id);
  res.status(201).json(mapWarehouse(row));
});

apiRouter.put('/warehouses/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const existing = await db.prepare(`SELECT * FROM warehouses WHERE id = ?`).get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'Magazijn niet gevonden.' });
  const ts = nowIso();
  await db.prepare(`
    UPDATE warehouses SET name=?, address=?, postal_code=?, city=?, opening_hours=?, logistics_notes=?, available_materials_json=?, validation_status=?, archived=?, updated_at=?
    WHERE id=?
  `).run(
    b.name ?? existing.name,
    b.address ?? existing.address,
    b.postal_code ?? existing.postal_code,
    b.city ?? existing.city,
    b.opening_hours ?? existing.opening_hours,
    b.logistics_notes ?? existing.logistics_notes,
    b.available_materials ? JSON.stringify(b.available_materials) : existing.available_materials_json,
    b.validation_status ?? existing.validation_status,
    b.archived !== undefined ? (b.archived ? 1 : 0) : existing.archived,
    ts,
    req.params.id
  );
  const row = await db.prepare(`SELECT * FROM warehouses WHERE id = ?`).get(req.params.id);
  res.json(mapWarehouse(row));
});

// ---------------- TECHNICIANS ----------------
apiRouter.get('/technicians', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db
    .prepare(`SELECT * FROM technicians WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY name ASC`)
    .all(companyId) as any[];
  res.json(rows.map(mapTechnician));
});

apiRouter.post('/technicians', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.name) return res.status(400).json({ error: 'Naam van technieker is verplicht.' });
  if (b.calendar_color !== undefined && !isTechnicianCalendarColor(b.calendar_color)) {
    return res.status(400).json({ error: 'Kalenderkleur moet een hexkleur in de vorm #RRGGBB zijn.' });
  }
  const id = uid('tech');
  const ts = nowIso();
  const boolOrNull = (v: unknown) => (v === true ? 1 : v === false ? 0 : null);

  await db.prepare(`
    INSERT INTO technicians (
      id, company_id, name, calendar_color, employment_type, main_warehouse_id, alternative_warehouse_ids_json,
      start_location, working_hours_json, availability_notes, unavailable_dates_json,
      skills_json, supported_brands_json, supported_install_types_json,
      has_driving_license, can_work_independently, can_work_at_height, can_act_as_helper,
      can_lead_team, can_join_dynamic_teams, daily_capacity_hours, experience_years,
      operational_restrictions, notes, validation_status, source, archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    b.company_id,
    b.name.trim(),
    b.calendar_color ?? DEFAULT_TECHNICIAN_CALENDAR_COLOR,
    b.employment_type || 'werknemer',
    b.main_warehouse_id || null,
    JSON.stringify(b.alternative_warehouse_ids || []),
    b.start_location || '',
    JSON.stringify(b.working_hours || DEFAULT_WORKING_HOURS),
    b.availability_notes || '',
    JSON.stringify(b.unavailable_dates || []),
    JSON.stringify(b.skills || []),
    JSON.stringify(b.supported_brands || []),
    JSON.stringify(b.supported_install_types || []),
    boolOrNull(b.has_driving_license),
    boolOrNull(b.can_work_independently),
    boolOrNull(b.can_work_at_height),
    boolOrNull(b.can_act_as_helper),
    boolOrNull(b.can_lead_team),
    boolOrNull(b.can_join_dynamic_teams),
    b.daily_capacity_hours !== undefined && b.daily_capacity_hours !== '' ? Number(b.daily_capacity_hours) : null,
    b.experience_years !== undefined && b.experience_years !== '' ? Number(b.experience_years) : null,
    b.operational_restrictions || '',
    b.notes || '',
    b.validation_status || 'gevalideerd',
    b.source || 'handmatige_invoer',
    ts,
    ts
  );

  await logActivity(b.company_id, 'Gebruiker', 'Technieker toegevoegd', 'technician', id, b.name.trim(), b.source || 'handmatige_invoer');
  const row = await db.prepare(`SELECT * FROM technicians WHERE id = ?`).get(id);
  res.status(201).json(mapTechnician(row));
});

apiRouter.put('/technicians/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM technicians WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Technieker niet gevonden.' });
  if (b.calendar_color !== undefined && !isTechnicianCalendarColor(b.calendar_color)) {
    return res.status(400).json({ error: 'Kalenderkleur moet een hexkleur in de vorm #RRGGBB zijn.' });
  }
  const ts = nowIso();
  const boolField = (val: unknown, prev: number | null) =>
    val === undefined ? prev : val === null ? null : val ? 1 : 0;

  await db.prepare(`
    UPDATE technicians SET
      name=?, calendar_color=?, employment_type=?, main_warehouse_id=?, alternative_warehouse_ids_json=?,
      start_location=?, working_hours_json=?, availability_notes=?, unavailable_dates_json=?,
      skills_json=?, supported_brands_json=?, supported_install_types_json=?,
      has_driving_license=?, can_work_independently=?, can_work_at_height=?, can_act_as_helper=?,
      can_lead_team=?, can_join_dynamic_teams=?, daily_capacity_hours=?, experience_years=?,
      operational_restrictions=?, notes=?, validation_status=?, archived=?, updated_at=?
    WHERE id=?
  `).run(
    b.name ?? ex.name,
    b.calendar_color ?? ex.calendar_color ?? DEFAULT_TECHNICIAN_CALENDAR_COLOR,
    b.employment_type ?? ex.employment_type,
    b.main_warehouse_id !== undefined ? b.main_warehouse_id : ex.main_warehouse_id,
    b.alternative_warehouse_ids ? JSON.stringify(b.alternative_warehouse_ids) : ex.alternative_warehouse_ids_json,
    b.start_location ?? ex.start_location,
    b.working_hours ? JSON.stringify(b.working_hours) : ex.working_hours_json,
    b.availability_notes ?? ex.availability_notes,
    b.unavailable_dates ? JSON.stringify(b.unavailable_dates) : ex.unavailable_dates_json,
    b.skills ? JSON.stringify(b.skills) : ex.skills_json,
    b.supported_brands ? JSON.stringify(b.supported_brands) : ex.supported_brands_json,
    b.supported_install_types ? JSON.stringify(b.supported_install_types) : ex.supported_install_types_json,
    boolField(b.has_driving_license, ex.has_driving_license),
    boolField(b.can_work_independently, ex.can_work_independently),
    boolField(b.can_work_at_height, ex.can_work_at_height),
    boolField(b.can_act_as_helper, ex.can_act_as_helper),
    boolField(b.can_lead_team, ex.can_lead_team),
    boolField(b.can_join_dynamic_teams, ex.can_join_dynamic_teams),
    b.daily_capacity_hours !== undefined ? (b.daily_capacity_hours === null || b.daily_capacity_hours === '' ? null : Number(b.daily_capacity_hours)) : ex.daily_capacity_hours,
    b.experience_years !== undefined ? (b.experience_years === null || b.experience_years === '' ? null : Number(b.experience_years)) : ex.experience_years,
    b.operational_restrictions ?? ex.operational_restrictions,
    b.notes ?? ex.notes,
    b.validation_status ?? ex.validation_status,
    b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived,
    ts,
    req.params.id
  );
  const row = await db.prepare(`SELECT * FROM technicians WHERE id = ?`).get(req.params.id);
  res.json(mapTechnician(row));
});

// ---------------- TEAMS ----------------
apiRouter.get('/teams', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db
    .prepare(`SELECT * FROM teams WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY name ASC`)
    .all(companyId) as any[];
  res.json(rows.map(mapTeam));
});

apiRouter.post('/teams', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.name) return res.status(400).json({ error: 'Teamnaam is verplicht.' });
  const id = uid('team');
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO teams (id, company_id, name, team_type, member_ids_json, lead_technician_id, base_warehouse_id, notes, validation_status, source, archived, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    b.company_id,
    b.name.trim(),
    b.team_type || 'vast',
    JSON.stringify(b.member_ids || []),
    b.lead_technician_id || null,
    b.base_warehouse_id || null,
    b.notes || '',
    b.validation_status || 'gevalideerd',
    b.source || 'handmatige_invoer',
    ts
  );
  await logActivity(b.company_id, 'Gebruiker', 'Team aangemaakt', 'team', id, b.name.trim());
  res.status(201).json(mapTeam(await db.prepare(`SELECT * FROM teams WHERE id = ?`).get(id)));
});

apiRouter.put('/teams/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM teams WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Team niet gevonden.' });
  await db.prepare(`
    UPDATE teams SET name=?, team_type=?, member_ids_json=?, lead_technician_id=?, base_warehouse_id=?, notes=?, validation_status=?, archived=?
    WHERE id=?
  `).run(
    b.name ?? ex.name,
    b.team_type ?? ex.team_type,
    b.member_ids ? JSON.stringify(b.member_ids) : ex.member_ids_json,
    b.lead_technician_id !== undefined ? b.lead_technician_id : ex.lead_technician_id,
    b.base_warehouse_id !== undefined ? b.base_warehouse_id : ex.base_warehouse_id,
    b.notes ?? ex.notes,
    b.validation_status ?? ex.validation_status,
    b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived,
    req.params.id
  );
  res.json(mapTeam(await db.prepare(`SELECT * FROM teams WHERE id = ?`).get(req.params.id)));
});

// ---------------- DEVICES ----------------
apiRouter.get('/devices', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db
    .prepare(`SELECT * FROM devices WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY brand ASC, model ASC`)
    .all(companyId) as any[];
  res.json(rows.map(mapDevice));
});

apiRouter.post('/devices', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.brand || !b.model) return res.status(400).json({ error: 'Merk en model zijn verplicht.' });
  const id = uid('dev');
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO devices (
      id, company_id, brand, model, product_category, unit_type, split_type, capacity_kw,
      dimensions, weight_kg, compatible_devices_json, installation_requirements_json,
      required_skills_json, technical_docs_json, installation_complexity, historical_duration_minutes,
      validation_status, source, archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    b.company_id,
    b.brand.trim(),
    b.model.trim(),
    b.product_category || 'Airco',
    b.unit_type || 'binnenunit',
    b.split_type || 'onbekend',
    b.capacity_kw ? Number(b.capacity_kw) : null,
    b.dimensions || '',
    b.weight_kg ? Number(b.weight_kg) : null,
    JSON.stringify(b.compatible_devices || []),
    JSON.stringify(b.installation_requirements || []),
    JSON.stringify(b.required_skills || []),
    JSON.stringify(b.technical_docs || []),
    b.installation_complexity || 'onbekend',
    b.historical_duration_minutes ? Number(b.historical_duration_minutes) : null,
    b.validation_status || 'gevalideerd',
    b.source || 'handmatige_invoer',
    ts,
    ts
  );
  await logActivity(b.company_id, 'Gebruiker', 'Toestel toegevoegd', 'device', id, `${b.brand} ${b.model}`, b.source || 'handmatige_invoer');
  res.status(201).json(mapDevice(await db.prepare(`SELECT * FROM devices WHERE id = ?`).get(id)));
});

apiRouter.put('/devices/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM devices WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Toestel niet gevonden.' });
  const ts = nowIso();
  await db.prepare(`
    UPDATE devices SET
      brand=?, model=?, product_category=?, unit_type=?, split_type=?, capacity_kw=?,
      dimensions=?, weight_kg=?, compatible_devices_json=?, installation_requirements_json=?,
      required_skills_json=?, technical_docs_json=?, installation_complexity=?, historical_duration_minutes=?,
      validation_status=?, archived=?, updated_at=?
    WHERE id=?
  `).run(
    b.brand ?? ex.brand,
    b.model ?? ex.model,
    b.product_category ?? ex.product_category,
    b.unit_type ?? ex.unit_type,
    b.split_type ?? ex.split_type,
    b.capacity_kw !== undefined ? (b.capacity_kw ? Number(b.capacity_kw) : null) : ex.capacity_kw,
    b.dimensions ?? ex.dimensions,
    b.weight_kg !== undefined ? (b.weight_kg ? Number(b.weight_kg) : null) : ex.weight_kg,
    b.compatible_devices ? JSON.stringify(b.compatible_devices) : ex.compatible_devices_json,
    b.installation_requirements ? JSON.stringify(b.installation_requirements) : ex.installation_requirements_json,
    b.required_skills ? JSON.stringify(b.required_skills) : ex.required_skills_json,
    b.technical_docs ? JSON.stringify(b.technical_docs) : ex.technical_docs_json,
    b.installation_complexity ?? ex.installation_complexity,
    b.historical_duration_minutes !== undefined ? (b.historical_duration_minutes ? Number(b.historical_duration_minutes) : null) : ex.historical_duration_minutes,
    b.validation_status ?? ex.validation_status,
    b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived,
    ts,
    req.params.id
  );
  res.json(mapDevice(await db.prepare(`SELECT * FROM devices WHERE id = ?`).get(req.params.id)));
});

apiRouter.post('/devices/extract', async (req: Request, res: Response) => {
  try {
    const { company_id, filename, mime_type, text_content, base64_data } = req.body || {};
    if (!company_id || !filename) {
      return res.status(400).json({ error: 'company_id en bestandsnaam zijn verplicht.' });
    }
    const result = await extractDeviceSpecsWithCodexCLI({
      companyId: company_id,
      filename,
      mimeType: mime_type || 'application/pdf',
      textContent: text_content,
      base64Data: base64_data,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Fout bij extractie van technische documentatie via Codex CLI.' });
  }
});

// ---------------- VEHICLES & TOOLS ----------------
apiRouter.get('/vehicles', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db.prepare(`SELECT * FROM vehicles WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY name ASC`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, has_ladder_rack: Boolean(r.has_ladder_rack), archived: Boolean(r.archived) })));
});

apiRouter.post('/vehicles', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.name) return res.status(400).json({ error: 'Voertuignaam is verplicht.' });
  const id = uid('veh');
  await db.prepare(`
    INSERT INTO vehicles (id, company_id, name, license_plate, vehicle_type, home_warehouse_id, assigned_technician_id, has_ladder_rack, payload_kg, status, notes, validation_status, source, archived, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'gevalideerd', 'handmatige_invoer', 0, ?)
  `).run(id, b.company_id, b.name, b.license_plate || '', b.vehicle_type || 'Bestelwagen', b.home_warehouse_id || null, b.assigned_technician_id || null, b.has_ladder_rack ? 1 : 0, b.payload_kg ? Number(b.payload_kg) : null, b.status || 'beschikbaar', b.notes || '', nowIso());
  res.status(201).json(await db.prepare(`SELECT * FROM vehicles WHERE id = ?`).get(id));
});

apiRouter.put('/vehicles/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM vehicles WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Voertuig niet gevonden.' });
  await db.prepare(`UPDATE vehicles SET name=?, license_plate=?, vehicle_type=?, home_warehouse_id=?, assigned_technician_id=?, has_ladder_rack=?, payload_kg=?, status=?, notes=?, archived=? WHERE id=?`)
    .run(b.name ?? ex.name, b.license_plate ?? ex.license_plate, b.vehicle_type ?? ex.vehicle_type, b.home_warehouse_id !== undefined ? b.home_warehouse_id : ex.home_warehouse_id, b.assigned_technician_id !== undefined ? b.assigned_technician_id : ex.assigned_technician_id, b.has_ladder_rack !== undefined ? (b.has_ladder_rack ? 1 : 0) : ex.has_ladder_rack, b.payload_kg !== undefined ? b.payload_kg : ex.payload_kg, b.status ?? ex.status, b.notes ?? ex.notes, b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived, req.params.id);
  res.json(await db.prepare(`SELECT * FROM vehicles WHERE id = ?`).get(req.params.id));
});

apiRouter.get('/tools', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db.prepare(`SELECT * FROM tools WHERE company_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY name ASC`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, requires_certification: Boolean(r.requires_certification), archived: Boolean(r.archived) })));
});

apiRouter.post('/tools', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.name) return res.status(400).json({ error: 'Gereedschapsnaam is verplicht.' });
  const id = uid('tool');
  await db.prepare(`
    INSERT INTO tools (id, company_id, name, category, serial_number, warehouse_id, requires_certification, status, notes, validation_status, source, archived, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'gevalideerd', 'handmatige_invoer', 0, ?)
  `).run(id, b.company_id, b.name, b.category || 'Algemeen', b.serial_number || '', b.warehouse_id || null, b.requires_certification ? 1 : 0, b.status || 'beschikbaar', b.notes || '', nowIso());
  res.status(201).json(await db.prepare(`SELECT * FROM tools WHERE id = ?`).get(id));
});

apiRouter.put('/tools/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM tools WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Gereedschap niet gevonden.' });
  await db.prepare(`UPDATE tools SET name=?, category=?, serial_number=?, warehouse_id=?, requires_certification=?, status=?, notes=?, archived=? WHERE id=?`)
    .run(b.name ?? ex.name, b.category ?? ex.category, b.serial_number ?? ex.serial_number, b.warehouse_id !== undefined ? b.warehouse_id : ex.warehouse_id, b.requires_certification !== undefined ? (b.requires_certification ? 1 : 0) : ex.requires_certification, b.status ?? ex.status, b.notes ?? ex.notes, b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived, req.params.id);
  res.json(await db.prepare(`SELECT * FROM tools WHERE id = ?`).get(req.params.id));
});

// ---------------- KNOWLEDGE ----------------
apiRouter.get('/knowledge', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM knowledge_items WHERE company_id = ? ORDER BY updated_at DESC`).all(companyId) as any[];
  res.json(rows.map(mapKnowledge));
});

apiRouter.post('/knowledge', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.title || !b.answer_text) return res.status(400).json({ error: 'Titel en kennisinhoud zijn verplicht.' });
  const id = uid('know');
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO knowledge_items (id, company_id, scope, category, title, structured_rule_json, answer_text, source, source_ref, status, usage_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'actief', 0, ?, ?)
  `).run(id, b.company_id, b.scope || 'bedrijf', b.category || 'Algemeen', b.title, JSON.stringify(b.structured_rule || {}), b.answer_text, b.source || 'handmatige_invoer', b.source_ref || '', ts, ts);
  await logActivity(b.company_id, 'Gebruiker', 'Kennisregel toegevoegd', 'knowledge', id, b.title);
  res.status(201).json(mapKnowledge(await db.prepare(`SELECT * FROM knowledge_items WHERE id = ?`).get(id)));
});

apiRouter.put('/knowledge/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM knowledge_items WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Kennisitem niet gevonden.' });
  await db.prepare(`UPDATE knowledge_items SET scope=?, category=?, title=?, structured_rule_json=?, answer_text=?, status=?, updated_at=? WHERE id=?`)
    .run(b.scope ?? ex.scope, b.category ?? ex.category, b.title ?? ex.title, b.structured_rule ? JSON.stringify(b.structured_rule) : ex.structured_rule_json, b.answer_text ?? ex.answer_text, b.status ?? ex.status, nowIso(), req.params.id);
  res.json(mapKnowledge(await db.prepare(`SELECT * FROM knowledge_items WHERE id = ?`).get(req.params.id)));
});

// ---------------- JOBS & DOSSIER ----------------
apiRouter.get('/jobs', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const includeArchived = req.query.archived === '1';
  const rows = await db
    .prepare(`SELECT j.*,
      (SELECT e.reasons_json FROM exceptions e WHERE e.company_id = j.company_id AND e.job_id = j.id AND e.status = 'open' ORDER BY e.created_at DESC LIMIT 1) AS open_exception_reasons_json
      FROM jobs j WHERE j.company_id = ? ${includeArchived ? '' : 'AND j.archived = 0'} ORDER BY j.created_at DESC`)
    .all(companyId) as any[];
  res.json(rows.map((row) => ({
    ...mapJob(row),
    missing_information: safeJsonParse<string[]>(row.open_exception_reasons_json, []),
  })));
});

apiRouter.post('/jobs', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.customer_name) return res.status(400).json({ error: 'Klantnaam is verplicht.' });
  const id = uid('job');
  const ts = nowIso();
  const ref = b.reference_code || `OPD-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`;
  await db.prepare(`
    INSERT INTO jobs (
      id, company_id, reference_code, customer_name, customer_email, customer_phone,
      installation_address, postal_code, city, description, products_json,
      indoor_unit_count, outdoor_unit_count, technical_requirements_json,
      required_skills_json, required_resources_json, estimated_duration_minutes,
      suggested_team_size, customer_preferences, advisor_name, planning_status, ai_analysis_json,
      ai_analysis_validated, priority, source, archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, 0, ?, ?)
  `).run(
    id,
    b.company_id,
    ref,
    b.customer_name.trim(),
    b.customer_email || '',
    b.customer_phone || '',
    b.installation_address || '',
    b.postal_code || '',
    b.city || '',
    b.description || '',
    JSON.stringify(b.products || []),
    b.indoor_unit_count !== undefined && b.indoor_unit_count !== '' && b.indoor_unit_count !== null ? Number(b.indoor_unit_count) : null,
    b.outdoor_unit_count !== undefined && b.outdoor_unit_count !== '' && b.outdoor_unit_count !== null ? Number(b.outdoor_unit_count) : null,
    JSON.stringify(b.technical_requirements || []),
    JSON.stringify(b.required_skills || []),
    JSON.stringify(b.required_resources || []),
    b.estimated_duration_minutes ? Number(b.estimated_duration_minutes) : null,
    b.suggested_team_size ? Number(b.suggested_team_size) : null,
    b.customer_preferences || '',
    b.advisor_name || '',
    b.planning_status || 'ongepland',
    b.priority || 'normaal',
    b.source || 'handmatige_invoer',
    ts,
    ts
  );
  await logActivity(b.company_id, 'Gebruiker', 'Opdracht aangemaakt', 'job', id, `${ref} · ${b.customer_name.trim()}`, b.source || 'handmatige_invoer');
  res.status(201).json(mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id)));
});

apiRouter.post('/jobs/won-offer', async (req: Request, res: Response) => {
  const b = req.body || {};
  const companyId = String(b.company_id || '');
  const offer = b.signed_offer as { filename?: string; mime_type?: string; data_url?: string; extracted_text?: string } | undefined;
  const photos = Array.isArray(b.photos) ? b.photos as { filename?: string; mime_type?: string; data_url?: string }[] : [];
  if (!companyId) return res.status(400).json({ error: 'Bedrijf is verplicht.' });
  const requiredOfferFields = [
    ['customer_name', 'klantnaam'],
    ['installation_address', 'installatieadres'],
    ['postal_code', 'postcode'],
    ['city', 'gemeente'],
  ] as const;
  const missingOfferFields: string[] = requiredOfferFields.filter(([field]) => !String(b[field] || '').trim()).map(([, label]) => label);
  if (!String(b.customer_email || '').trim() && !String(b.customer_phone || '').trim()) {
    missingOfferFields.push('telefoonnummer of e-mailadres');
  }
  if (missingOfferFields.length) {
    return res.status(400).json({ error: `Vul de verplichte offertevelden in: ${missingOfferFields.join(', ')}.` });
  }
  if (!offer?.filename || !offer.data_url || !/^data:(application\/pdf|image\/(jpeg|png|webp));base64,/i.test(offer.data_url)) {
    return res.status(400).json({ error: 'Voeg de ondertekende offerte toe als PDF, JPG, PNG of WebP.' });
  }
  if (photos.some((photo) => !photo.data_url || !/^data:image\/(jpeg|png|webp);base64,/i.test(photo.data_url))) {
    return res.status(400).json({ error: 'Offertefoto’s moeten JPG, PNG of WebP zijn.' });
  }
  const totalEncodedSize = [offer.data_url, ...photos.map((photo) => photo.data_url || '')].reduce((sum, item) => sum + item.length, 0);
  if (totalEncodedSize > 22_000_000) return res.status(413).json({ error: 'De offerte en foto’s samen zijn te groot (maximaal ongeveer 16 MB).' });

  const offerHash = crypto.createHash('sha256').update(offer.data_url).digest('hex');
  const offerDataUrl = offer.data_url;
  let extractedOfferText = String(offer.extracted_text || '').slice(0, 100_000);
  if (!extractedOfferText && /^application\/pdf$/i.test(offer.mime_type || '')) {
    try {
      const { extractPdfTextFromDataUrl } = await import('./pdf-text.ts');
      extractedOfferText = await extractPdfTextFromDataUrl(offerDataUrl);
    } catch (error) {
      console.warn('[OptiGrid] PDF-tekstextractie overgeslagen', { reason: error instanceof Error ? error.name : 'unknown' });
    }
  }
  const extractedFields = extractOfferFields(extractedOfferText);
  const submittedProducts = Array.isArray(b.products) ? b.products as { name?: string; device_id?: string; quantity?: number; unit_type?: string }[] : [];
  const submittedDeviceType = String(b.device_type || submittedProducts.find((product) => String(product.name || '').trim())?.name || extractedFields.product_name || '').trim();
  if (!photos.length) return res.status(400).json({ error: 'Voeg minstens één werffoto toe. Een foto van het toestel is niet nodig.' });
  if (!submittedDeviceType) return res.status(400).json({ error: 'Vul het type toestel of model in.' });
  const previous = await db.prepare(`SELECT job_id FROM won_offer_intake_keys WHERE company_id = ? AND offer_hash = ?`).get<any>(companyId, offerHash);
  if (previous) return res.status(200).json({ job: mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(previous.job_id, companyId)), duplicate: true });

  const jobId = uid('job');
  const timestamp = nowIso();
  const reference = `OG-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  try {
    await db.transaction(async (tx) => {
      const providedName = String(b.customer_name || '').trim();
      const customerName = !providedName || providedName === 'Nog uit offerte te lezen' ? extractedFields.customer_name || 'Nog uit offerte te lezen' : providedName;
      const products = submittedProducts.length ? [...submittedProducts] : [];
      if (!products.length) products.push({ name: submittedDeviceType, quantity: 1 });
      await tx.prepare(`INSERT INTO jobs (
        id, company_id, reference_code, customer_name, customer_email, customer_phone, installation_address, postal_code, city,
        description, products_json, indoor_unit_count, outdoor_unit_count, technical_requirements_json, required_skills_json,
        required_resources_json, estimated_duration_minutes, suggested_team_size, customer_preferences, advisor_name,
        planning_status, workflow_status, workflow_version, ai_analysis_json, ai_analysis_validated, priority, source, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', '[]', ?, ?, ?, ?, 'ongepland', 'nieuw_binnengekomen', 1, NULL, 0, ?, 'won_offer', 0, ?, ?)`)
        .run(
          jobId, companyId, reference, customerName, b.customer_email || extractedFields.customer_email || '', b.customer_phone || extractedFields.customer_phone || '',
          b.installation_address || extractedFields.installation_address || '', b.postal_code || extractedFields.postal_code || '', b.city || extractedFields.city || '', b.description || '', JSON.stringify(products),
          b.indoor_unit_count === '' || b.indoor_unit_count == null ? extractedFields.indoor_unit_count ?? null : Number(b.indoor_unit_count),
          b.outdoor_unit_count === '' || b.outdoor_unit_count == null ? extractedFields.outdoor_unit_count ?? null : Number(b.outdoor_unit_count),
          b.estimated_duration_minutes === '' || b.estimated_duration_minutes == null ? null : Number(b.estimated_duration_minutes),
          b.suggested_team_size === '' || b.suggested_team_size == null ? null : Number(b.suggested_team_size),
          b.customer_preferences || '', b.advisor_name || req.authUser?.displayName || '', b.priority || 'normaal', timestamp, timestamp
        );
      const documentId = uid('doc');
      await tx.prepare(`INSERT INTO job_documents (id, company_id, job_id, filename, doc_type, file_hash, mime_type, file_data_url, content_text, extracted_json, created_at)
        VALUES (?, ?, ?, ?, 'offerte', ?, ?, ?, ?, NULL, ?)`)
        .run(documentId, companyId, jobId, offer.filename || 'ondertekende-offerte.pdf', offerHash, offer.mime_type || 'application/pdf', offerDataUrl, extractedOfferText, timestamp);
      if (Object.keys(extractedFields).length) {
        await tx.prepare(`UPDATE job_documents SET extracted_json = ? WHERE id = ?`).run(JSON.stringify(extractedFields), documentId);
      }
      const analysisImages = offer.mime_type?.startsWith('image/')
        ? [{ filename: offer.filename, mime_type: offer.mime_type, data_url: offerDataUrl }, ...photos]
        : photos;
      for (const photo of analysisImages) {
        const hash = crypto.createHash('sha256').update(String(photo.data_url)).digest('hex');
        const duplicate = await tx.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? AND file_hash = ?`).get(companyId, jobId, hash);
        if (duplicate) continue;
        await tx.prepare(`INSERT INTO job_photos (id, company_id, job_id, filename, mime_type, file_hash, data_url, analysis_json, analysis_source, validated, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?)`)
          .run(uid('pho'), companyId, jobId, photo.filename || 'offertefoto', photo.mime_type || 'image/jpeg', hash, String(photo.data_url), timestamp);
      }
      await saveWorkflowEvent(companyId, jobId, 'won_offer_received', 'voltooid', 'Ondertekende offerte ontvangen; werkbon staat klaar voor technische voorbereiding.', { reference_code: reference, photo_count: analysisImages.length }, null, tx);
      await tx.prepare(`INSERT INTO won_offer_intake_keys (company_id, offer_hash, job_id, created_at) VALUES (?, ?, ?, ?)`)
        .run(companyId, offerHash, jobId, timestamp);
    });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY' || error?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || error?.code === 'SQLITE_CONSTRAINT') {
      const raced = await db.prepare(`SELECT job_id FROM won_offer_intake_keys WHERE company_id = ? AND offer_hash = ?`).get<any>(companyId, offerHash);
      if (raced) return res.status(200).json({ job: mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(raced.job_id, companyId)), duplicate: true });
    }
    throw error;
  }
  await logActivity(companyId, req.authUser?.displayName || 'Adviseur', 'Gewonnen offerte ontvangen', 'job', jobId, `${reference} · ${String(b.customer_name || extractedFields.customer_name || 'Nog uit offerte te lezen').trim()}`, 'won_offer');
  res.status(201).json({ job: mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(jobId, companyId)), duplicate: false });
});

apiRouter.get('/blox-offers', async (req: Request, res: Response) => {
  const root = process.env.BLOX_IMPORT_DIR || (process.env.NODE_ENV === 'production' ? '/var/lib/optigrid/blox-offers' : '');
  if (!root) return res.status(503).json({ error: 'De centrale BLOX-opslag is niet geconfigureerd.', code: 'BLOX_STORAGE_UNAVAILABLE' });
  try { await access(root); } catch { return res.status(503).json({ error: 'De centrale BLOX-opslag is niet bereikbaar.', code: 'BLOX_STORAGE_UNAVAILABLE' }); }
  const companyId = String(req.query.companyId || '');
  const company = await db.prepare(`SELECT name FROM companies WHERE id = ?`).get<any>(companyId);
  if (!company || !/favorcool/i.test(String(company.name || ''))) return res.status(403).json({ error: 'BLOX-offertes zijn alleen beschikbaar in de FavorCool-omgeving.' });
  const packages = await listCompleteBloxOffers(root);
  const results = [];
  for (const item of packages) {
    const imported = await db.prepare(`SELECT job_id FROM won_offer_intake_keys WHERE company_id = ? AND offer_hash = ?`).get<any>(companyId, item.sourceHash);
    results.push({ offer_id: item.offerId, imported: Boolean(imported), job_id: imported?.job_id || null });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ protocol: 'optigrid-blox-import-v1', count: results.length, offers: results });
});

apiRouter.post('/blox-offers/import', async (req: Request, res: Response) => {
  const root = process.env.BLOX_IMPORT_DIR || (process.env.NODE_ENV === 'production' ? '/var/lib/optigrid/blox-offers' : '');
  if (!root) return res.status(503).json({ error: 'De centrale BLOX-opslag is niet geconfigureerd.', code: 'BLOX_STORAGE_UNAVAILABLE' });
  try { await access(root); } catch { return res.status(503).json({ error: 'De centrale BLOX-opslag is niet bereikbaar.', code: 'BLOX_STORAGE_UNAVAILABLE' }); }
  const companyId = String(req.body?.company_id || '');
  const company = await db.prepare(`SELECT name FROM companies WHERE id = ?`).get<any>(companyId);
  if (!company || !/favorcool/i.test(String(company.name || ''))) return res.status(403).json({ error: 'BLOX-offertes zijn alleen beschikbaar in de FavorCool-omgeving.' });
  const requestedIds = Array.isArray(req.body?.offer_ids)
    ? new Set(req.body.offer_ids.map((value: unknown) => String(value)).filter((value: string) => /^[1-9]\d{0,14}$/.test(value)))
    : null;
  const limit = Math.max(1, Math.min(5, Math.floor(Number(req.body?.limit) || 1)));
  const packages = await listCompleteBloxOffers(root);
  const selected = (requestedIds ? packages.filter((item) => requestedIds.has(item.offerId)) : packages).slice(0, limit);
  const results: Array<{ offer_id: string; status: string; job_id?: string; reference_code?: string; missing?: string[] }> = [];
  for (const item of selected) {
    const source = await readCompleteBloxOffer(root, item.offerId, item.storageHash);
    if (!source) {
      results.push({ offer_id: item.offerId, status: 'overgeslagen_onvolledig_of_gewijzigd' });
      continue;
    }
    const offer = source.offer;
    const location = findBloxOfferLocation(offer);
    const duplicate = await db.prepare(`SELECT job_id FROM won_offer_intake_keys WHERE company_id = ? AND offer_hash = ?`).get<any>(companyId, source.sourceHash);
    if (duplicate) {
      const existing = await db.prepare(`SELECT reference_code, installation_address, postal_code, city, description FROM jobs WHERE company_id = ? AND id = ?`).get<any>(companyId, duplicate.job_id);
      const updates = {
        installation_address: existing?.installation_address || location.installationAddress,
        postal_code: existing?.postal_code || location.postalCode,
        city: existing?.city || location.city,
      };
      const reconciledFields = Object.keys(updates).filter((key) => !existing?.[key] && updates[key as keyof typeof updates]);
      if (reconciledFields.length) {
        await db.prepare(`UPDATE jobs SET installation_address = ?, postal_code = ?, city = ?, updated_at = ? WHERE company_id = ? AND id = ?`)
          .run(updates.installation_address, updates.postal_code, updates.city, nowIso(), companyId, duplicate.job_id);
        const openException = await db.prepare(`SELECT id, reasons_json FROM exceptions WHERE company_id = ? AND job_id = ? AND status = 'open' AND title LIKE 'BLOX-offerte %: ontbrekende brongegevens' ORDER BY created_at DESC LIMIT 1`)
          .get<any>(companyId, duplicate.job_id);
        if (openException) {
          const fieldLabels: Record<string, RegExp> = {
            installation_address: /installatieadres/i,
            postal_code: /postcode/i,
            city: /gemeente/i,
          };
          const previousReasons = safeJsonParse<string[]>(openException.reasons_json, []);
          const nextReasons = previousReasons.filter((reason) => !reconciledFields.some((field) => fieldLabels[field]?.test(reason)));
          await db.prepare(`UPDATE exceptions SET reasons_json = ? WHERE company_id = ? AND id = ?`)
            .run(JSON.stringify(nextReasons), companyId, openException.id);
        }
        await saveWorkflowEvent(companyId, duplicate.job_id, 'blox_source_fields_reconciled', 'voltooid',
          'Ontbrekende adresvelden uit de expliciete BLOX-bron zijn aan het dossier toegevoegd.',
          { fields: reconciledFields, source: 'BLOX address.summary / address.postal / address.city' });
      }
      const currentException = await db.prepare(`SELECT id, reasons_json FROM exceptions WHERE company_id = ? AND job_id = ? AND status = 'open' AND title LIKE 'BLOX-offerte %: ontbrekende brongegevens' ORDER BY created_at DESC LIMIT 1`)
        .get<any>(companyId, duplicate.job_id);
      if (currentException && existing?.description?.startsWith(`BLOX-offerte ${item.offerId}`) && existing.description.includes('Ontbrekende gegevens:')) {
        const remainingReasons = safeJsonParse<string[]>(currentException.reasons_json, []);
        const prefix = `BLOX-offerte ${item.offerId}`;
        const nextDescription = remainingReasons.length
          ? `${prefix} - Ontbrekende gegevens: ${remainingReasons.join(', ')}`
          : prefix;
        if (nextDescription !== existing.description) {
          await db.prepare(`UPDATE jobs SET description = ?, updated_at = ? WHERE company_id = ? AND id = ?`)
            .run(nextDescription, nowIso(), companyId, duplicate.job_id);
          await saveWorkflowEvent(companyId, duplicate.job_id, 'blox_missing_reasons_reconciled', 'voltooid',
            'De zichtbare ontbrekende gegevens zijn bijgewerkt op basis van de actuele BLOX-bron.',
            { remaining_fields: remainingReasons });
        }
      }
      results.push({ offer_id: item.offerId, status: 'bestond_al', job_id: duplicate.job_id, reference_code: existing?.reference_code });
      continue;
    }

    const technical = source.technical;
    const reference = `BLOX-${source.offerId}`;
    const offerJson = JSON.stringify(source.offer, null, 2);
    const technicalJson = JSON.stringify(source.technical, null, 2);
    const manifestJson = JSON.stringify(source.attachmentManifest, null, 2);
    const pdfUrl = bloxDataUrl(source.pdf, 'application/pdf');
    const pdfHash = crypto.createHash('sha256').update(pdfUrl).digest('hex');
    let pdfText = '';
    try { pdfText = await (await import('./pdf-text.ts')).extractPdfTextFromDataUrl(pdfUrl); }
    catch { /* The PDF remains attached; absent text is shown as an analysis limitation. */ }
    const extractedFields = extractOfferFields(pdfText);
    const customerName = findBloxScalar(offer, [/^(customername|clientname|contactname|name)$/i], /customer|client|contact|klant/i)
      || findBloxScalar(offer, [/^(customername|clientname|contactname)$/i]);
    const resolvedCustomerName = customerName || extractedFields.customer_name || '';
    const customerEmail = findBloxScalar(offer, [/^(email|emailaddress|mail)$/i], /customer|client|contact|klant/i) || extractedFields.customer_email || '';
    const customerPhone = findBloxScalar(offer, [/^(phone|phonenumber|mobile|mobilenumber|gsm|telephone)$/i], /customer|client|contact|klant/i) || extractedFields.customer_phone || '';
    const street = location.installationAddress
      || findBloxScalar(offer, [/^(street|streetname|addressline|address)$/i], /installation|delivery|site|werf/i)
      || extractedFields.installation_address || '';
    const postalCode = location.postalCode || extractedFields.postal_code || '';
    const city = location.city || extractedFields.city || '';
    const deviceType = findBloxScalar(technical, [/^(productname|devicename|modelname|equipmenttype|appliancetype|toesteltype|model)$/i])
      || findBloxScalar(offer, [/^(productname|devicename|modelname|equipmenttype|toesteltype|model)$/i]) || extractedFields.product_name || '';
    const indoorRaw = findBloxScalar(technical, [/^(indoorunitcount|numberofindoorunits|binnenunits|aantalbinnenunits)$/i])
      || findBloxScalar(offer, [/^(indoorunitcount|numberofindoorunits|binnenunits|aantalbinnenunits)$/i]) || String(extractedFields.indoor_unit_count || '');
    const outdoorRaw = findBloxScalar(technical, [/^(outdoorunitcount|numberofoutdoorunits|buitenunits|aantalbuitenunits)$/i])
      || findBloxScalar(offer, [/^(outdoorunitcount|numberofoutdoorunits|buitenunits|aantalbuitenunits)$/i]);
    const indoorUnits = indoorRaw && /^\d{1,2}$/.test(indoorRaw) ? Number(indoorRaw) : null;
    const outdoorUnits = outdoorRaw && /^\d{1,2}$/.test(outdoorRaw) ? Number(outdoorRaw) : null;
    const requiredSkills = findBloxStringList(technical, [/^(requiredskills|competencies|certifications|vereistecompetenties)$/i]);
    const technicalRequirements = findBloxStringList(technical, [/^(technicalrequirements|installationrequirements|technischevereisten)$/i]);
    const requiredResources = findBloxStringList(technical, [/^(requiredresources|requiredmaterials|materialrequirements|benodigdematerialen)$/i]);
    const missing = [
      !resolvedCustomerName ? 'Klantnaam' : '', !street ? 'Installatieadres' : '', !postalCode ? 'Postcode' : '', !city ? 'Gemeente' : '',
      !deviceType ? 'Type toestel/model' : '', indoorUnits === null ? 'Aantal binnenunits' : '', source.attachments.length === 0 ? 'Werffoto' : '',
      !customerEmail && !customerPhone ? 'Telefoonnummer of e-mailadres' : '',
    ].filter(Boolean);
    const timestamp = nowIso();
    const jobId = uid('job');
    const explicitDurationRaw = findBloxScalar(technical, [/^(durationminutes|installationdurationminutes|estimateddurationminutes)$/i]);
    const explicitDuration = explicitDurationRaw && /^\d{1,5}$/.test(explicitDurationRaw) ? Number(explicitDurationRaw) : null;
    const products = deviceType ? [{ name: deviceType, ...(indoorUnits !== null ? { quantity: indoorUnits } : {}) }] : [];
    const nextPlanningStatus = missing.length ? 'wacht_op_info' : 'ongepland';

    try {
      await db.transaction(async (tx) => {
        await tx.prepare(`INSERT INTO jobs (
          id, company_id, reference_code, customer_name, customer_email, customer_phone, installation_address, postal_code, city,
          description, products_json, indoor_unit_count, outdoor_unit_count, technical_requirements_json, required_skills_json,
          required_resources_json, estimated_duration_minutes, suggested_team_size, customer_preferences, advisor_name,
          planning_status, workflow_status, workflow_version, ai_analysis_json, ai_analysis_validated, priority, source, archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'BLOX Offer Exporter', ?, ?, 1, NULL, 0, 'normaal', 'won_offer', 0, ?, ?)`)
          .run(jobId, companyId, reference, resolvedCustomerName || 'Ontbreekt in BLOX-offerte', customerEmail, customerPhone, street, postalCode, city,
            `BLOX-offerte ${source.offerId}${missing.length ? ` · Ontbrekende gegevens: ${missing.join(', ')}` : ''}`,
            JSON.stringify(products), indoorUnits, outdoorUnits, JSON.stringify(technicalRequirements), JSON.stringify(requiredSkills), JSON.stringify(requiredResources), explicitDuration,
            `BLOX offerte-ID: ${source.offerId}${source.adjusted ? '\nWerffoto met aantekeningen beschikbaar.' : ''}`,
            nextPlanningStatus, missing.length ? 'in_voorbereiding' : 'nieuw_binnengekomen', timestamp, timestamp);

        const documentRows = [
          { type: 'offerte', filename: `BLOX-${source.offerId}.pdf`, hash: pdfHash, mime: 'application/pdf', data: pdfUrl, text: pdfText, extracted: JSON.stringify(extractedFields) },
          { type: 'blox_offerte_json', filename: `BLOX-${source.offerId}-offerte.json`, hash: crypto.createHash('sha256').update(offerJson).digest('hex'), mime: 'application/json', data: '', text: offerJson, extracted: offerJson },
          { type: 'technische_data', filename: `BLOX-${source.offerId}-technisch.json`, hash: crypto.createHash('sha256').update(technicalJson).digest('hex'), mime: 'application/json', data: '', text: technicalJson, extracted: technicalJson },
          { type: 'blox_bijlagen', filename: `BLOX-${source.offerId}-bijlagen.json`, hash: crypto.createHash('sha256').update(manifestJson).digest('hex'), mime: 'application/json', data: '', text: manifestJson, extracted: manifestJson },
        ];
        for (const document of documentRows) {
          await tx.prepare(`INSERT INTO job_documents (id, company_id, job_id, filename, doc_type, file_hash, mime_type, file_data_url, content_text, extracted_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(uid('doc'), companyId, jobId, document.filename, document.type, document.hash, document.mime, document.data, document.text, document.extracted, timestamp);
        }
        for (const attachment of source.attachments) {
          for (const version of (attachment.adjusted ? ['origineel', 'aangepast'] : ['origineel'])) {
            const bytes = version === 'aangepast' ? attachment.adjusted! : attachment.original;
            const data = bloxDataUrl(bytes, detectImageMime(bytes) || attachment.mimeType);
            const hash = crypto.createHash('sha256').update(data).digest('hex');
            await tx.prepare(`INSERT IGNORE INTO job_photos (id, company_id, job_id, filename, mime_type, file_hash, data_url, analysis_json, analysis_source, validated, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?)`)
              .run(uid('pho'), companyId, jobId, `BLOX-${attachment.id}-${version}-${attachment.filename}`, attachment.mimeType, hash, data, timestamp);
          }
        }
        if (indoorUnits === null) {
          await tx.prepare(`INSERT INTO ai_questions (id, company_id, job_id, question, reason, suggested_answer, answer, scope, target_ref, status, photo_ids_json, created_at, answered_at)
            VALUES (?, ?, ?, ?, ?, '', '', 'opdracht', ?, 'open', '[]', ?, NULL)`)
            .run(uid('aiq'), companyId, jobId, `Bevestig het aantal binnenunits van BLOX-offerte ${source.offerId}.`,
              'Dit veld ontbrak in de gevalideerde bronbestanden; OptiGrid heeft het niet aangevuld of afgeleid.', jobId, timestamp);
        }
        if (missing.length) {
          await tx.prepare(`INSERT INTO exceptions (id, company_id, job_id, title, reasons_json, severity, status, resolution_notes, created_at, resolved_at)
            VALUES (?, ?, ?, ?, ?, 'hoog', 'open', '', ?, NULL)`)
            .run(uid('exc'), companyId, jobId, `BLOX-offerte ${source.offerId}: ontbrekende brongegevens`, JSON.stringify(missing), timestamp);
        }
        await saveWorkflowEvent(companyId, jobId, 'won_offer_received', missing.length ? 'geblokkeerd' : 'voltooid',
          missing.length ? `BLOX-offerte volledig ontvangen. Planning wacht op ontbrekende brongegevens: ${missing.join(', ')}.` : 'Gevalideerde BLOX-offerte, technische gegevens, PDF en werffoto’s aan het OptiGrid-dossier gekoppeld.',
          { blox_offer_id: source.offerId, technical_data_attached: true, pdf_attached: true, photo_count: source.attachments.length, adjusted_photo_count: source.attachments.filter((entry) => entry.adjusted).length, missing_fields: missing }, null, tx);
        await tx.prepare(`INSERT INTO won_offer_intake_keys (company_id, offer_hash, job_id, created_at) VALUES (?, ?, ?, ?)`)
          .run(companyId, source.sourceHash, jobId, timestamp);
      });
    } catch (error: any) {
      if (error?.code === 'ER_DUP_ENTRY' || error?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || error?.code === 'SQLITE_CONSTRAINT') {
        const raced = await db.prepare(`SELECT job_id FROM won_offer_intake_keys WHERE company_id = ? AND offer_hash = ?`).get<any>(companyId, source.sourceHash);
        if (raced) {
          results.push({ offer_id: source.offerId, status: 'bestond_al', job_id: raced.job_id, reference_code: reference });
          continue;
        }
      }
      throw error;
    }
    await logActivity(companyId, req.authUser?.displayName || 'BLOX-import', 'BLOX-offerte ontvangen', 'job', jobId,
      `${reference} · ${resolvedCustomerName || 'Klantnaam ontbreekt'}`, 'won_offer');
    results.push({ offer_id: source.offerId, status: missing.length ? 'geïmporteerd_wacht_op_info' : 'geïmporteerd', job_id: jobId, reference_code: reference, missing });
  }
  res.status(200).json({ imported: results.filter((item) => item.status.startsWith('geïmporteerd')).length, selected: selected.length, results });
});

apiRouter.put('/jobs/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const ex = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const ts = nowIso();
  await db.prepare(`
    UPDATE jobs SET
      customer_name=?, customer_email=?, customer_phone=?, installation_address=?, postal_code=?, city=?, advisor_name=?,
      description=?, products_json=?, indoor_unit_count=?, outdoor_unit_count=?,
      technical_requirements_json=?, required_skills_json=?, required_resources_json=?,
      estimated_duration_minutes=?, suggested_team_size=?, customer_preferences=?,
      planning_status=?, priority=?, archived=?, whatsapp_consent=?, whatsapp_consent_updated_at=?, whatsapp_consent_updated_by=?, updated_at=?
    WHERE id=?
  `).run(
    b.customer_name ?? ex.customer_name,
    b.customer_email ?? ex.customer_email,
    b.customer_phone ?? ex.customer_phone,
    b.installation_address ?? ex.installation_address,
    b.postal_code ?? ex.postal_code,
    b.city ?? ex.city,
    b.advisor_name ?? ex.advisor_name ?? '',
    b.description ?? ex.description,
    b.products ? JSON.stringify(b.products) : ex.products_json,
    b.indoor_unit_count !== undefined ? (b.indoor_unit_count === null || b.indoor_unit_count === '' ? null : Number(b.indoor_unit_count)) : ex.indoor_unit_count,
    b.outdoor_unit_count !== undefined ? (b.outdoor_unit_count === null || b.outdoor_unit_count === '' ? null : Number(b.outdoor_unit_count)) : ex.outdoor_unit_count,
    b.technical_requirements ? JSON.stringify(b.technical_requirements) : ex.technical_requirements_json,
    b.required_skills ? JSON.stringify(b.required_skills) : ex.required_skills_json,
    b.required_resources ? JSON.stringify(b.required_resources) : ex.required_resources_json,
    b.estimated_duration_minutes !== undefined ? (b.estimated_duration_minutes === null || b.estimated_duration_minutes === '' ? null : Number(b.estimated_duration_minutes)) : ex.estimated_duration_minutes,
    b.suggested_team_size !== undefined ? (b.suggested_team_size === null || b.suggested_team_size === '' ? null : Number(b.suggested_team_size)) : ex.suggested_team_size,
    b.customer_preferences ?? ex.customer_preferences,
    b.planning_status ?? ex.planning_status,
    b.priority ?? ex.priority,
    b.archived !== undefined ? (b.archived ? 1 : 0) : ex.archived,
    b.whatsapp_consent !== undefined ? (b.whatsapp_consent ? 1 : 0) : ex.whatsapp_consent,
    b.whatsapp_consent !== undefined ? (b.whatsapp_consent ? ts : null) : ex.whatsapp_consent_updated_at,
    b.whatsapp_consent !== undefined ? (b.whatsapp_consent ? (req.authUser?.displayName || req.authUser?.username || 'Gebruiker') : null) : ex.whatsapp_consent_updated_by,
    ts,
    req.params.id
  );
  if (b.whatsapp_consent !== undefined && Boolean(b.whatsapp_consent) !== Boolean(ex.whatsapp_consent)) {
    await logActivity(ex.company_id, req.authUser?.displayName || req.authUser?.username || 'Gebruiker', b.whatsapp_consent ? 'WhatsApp-toestemming bevestigd' : 'WhatsApp-toestemming ingetrokken', 'job', req.params.id, b.whatsapp_consent ? 'Medewerker bevestigde dat de klant toestemming gaf voor WhatsApp-contact.' : 'WhatsApp-toestemming is ingetrokken.', 'handmatige_invoer');
  }
  res.json(mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id)));
});

apiRouter.get('/jobs/:id/details', async (req: Request, res: Response) => {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!jobRow) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const photos = (await db.prepare(`SELECT * FROM job_photos WHERE job_id = ? ORDER BY created_at DESC`).all(req.params.id) as any[]).map(mapPhoto);
  const documents = (await db.prepare(`SELECT id, company_id, job_id, filename, doc_type, file_hash, mime_type, content_text, extracted_json, CASE WHEN file_data_url <> '' THEN 1 ELSE 0 END AS has_file, created_at FROM job_documents WHERE job_id = ? ORDER BY created_at DESC`).all(req.params.id) as any[]).map((d) => ({
    ...d,
    extracted: safeJsonParse(d.extracted_json, null),
  }));
  const communications = await db.prepare(`SELECT * FROM job_communications WHERE job_id = ? ORDER BY created_at DESC`).all(req.params.id);
  const appointments = (await db.prepare(`SELECT * FROM appointments WHERE job_id = ? ORDER BY start_iso ASC`).all(req.params.id) as any[]).map(mapAppointment);
  const questions = (await db.prepare(`SELECT * FROM ai_questions WHERE job_id = ? ORDER BY created_at DESC`).all(req.params.id) as any[]).map((q) => ({
    ...q,
    photo_ids: safeJsonParse(q.photo_ids_json, []),
  }));
  const runs = (await db.prepare(`SELECT * FROM planning_runs WHERE job_id = ? ORDER BY started_at DESC`).all(req.params.id) as any[]).map(mapRun);
  const history = await db.prepare(`SELECT * FROM activity_logs WHERE entity_id = ? OR details LIKE ? ORDER BY created_at DESC LIMIT 30`).all(req.params.id, `%${jobRow.reference_code}%`);

  res.json({
    job: mapJob(jobRow),
    photos,
    documents,
    communications,
    appointments,
    questions,
    runs,
    history,
  });
});

apiRouter.get('/jobs/:id/documents/:documentId/content', async (req: Request, res: Response) => {
  const document = await db.prepare(`SELECT filename, mime_type, file_data_url FROM job_documents WHERE id = ? AND job_id = ?`).get<any>(req.params.documentId, req.params.id);
  if (!document || !document.file_data_url) return res.status(404).json({ error: 'Documentinhoud niet beschikbaar.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ filename: document.filename, mime_type: document.mime_type, data_url: document.file_data_url });
});

apiRouter.post('/jobs/:id/photos', async (req: Request, res: Response) => {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!jobRow) return res.status(404).json({ error: 'Opdracht niet gevonden.' });

  const items: { filename: string; mime_type: string; data_url: string }[] = Array.isArray(req.body?.photos)
    ? req.body.photos
    : req.body?.data_url
      ? [req.body]
      : [];

  if (items.length === 0) return res.status(400).json({ error: 'Geen foto-inhoud ontvangen.' });

  const inserted: JobPhoto[] = [];
  let duplicates = 0;

  for (const item of items) {
    const hash = crypto.createHash('sha256').update(String(item.data_url || '')).digest('hex');
    const existing = await db.prepare(`SELECT id FROM job_photos WHERE job_id = ? AND file_hash = ?`).get(req.params.id, hash);
    if (existing) {
      duplicates++;
      continue;
    }
    const id = uid('pho');
    const ts = nowIso();
    await db.prepare(`
      INSERT INTO job_photos (id, company_id, job_id, filename, mime_type, file_hash, data_url, analysis_json, analysis_source, validated, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?)
    `).run(id, jobRow.company_id, req.params.id, item.filename || 'foto.jpg', item.mime_type || 'image/jpeg', hash, item.data_url, ts);
    inserted.push(mapPhoto(await db.prepare(`SELECT * FROM job_photos WHERE id = ?`).get(id)));
  }

  await logActivity(jobRow.company_id, 'Gebruiker', "Foto's geüpload", 'job', req.params.id, `${inserted.length} nieuwe foto('s) toegevoegd aan ${jobRow.reference_code} (${duplicates} dubbels overgeslagen).`);
  res.status(201).json({ uploaded: inserted, duplicates });
});

apiRouter.delete('/jobs/:id/photos/:photoId', async (req: Request, res: Response) => {
  await db.prepare(`DELETE FROM job_photos WHERE id = ? AND job_id = ?`).run(req.params.photoId, req.params.id);
  res.json({ ok: true });
});

apiRouter.post('/jobs/:id/documents', async (req: Request, res: Response) => {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!jobRow) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const { filename, doc_type, content_text } = req.body || {};
  if (!filename) return res.status(400).json({ error: 'Bestandsnaam ontbreekt.' });
  const id = uid('doc');
  const hash = crypto.createHash('sha256').update(String(content_text || filename)).digest('hex');
  await db.prepare(`
    INSERT INTO job_documents (id, company_id, job_id, filename, doc_type, file_hash, content_text, extracted_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(id, jobRow.company_id, req.params.id, filename, doc_type || 'overig', hash, content_text || '', nowIso());
  await logActivity(jobRow.company_id, 'Gebruiker', 'Document toegevoegd', 'job', req.params.id, `${filename} bij ${jobRow.reference_code}`);
  res.status(201).json(await db.prepare(`SELECT * FROM job_documents WHERE id = ?`).get(id));
});

apiRouter.post('/jobs/:id/communications', async (req: Request, res: Response) => {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!jobRow) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const { channel, sender, message, direction } = req.body || {};
  if (!message) return res.status(400).json({ error: 'Bericht is leeg.' });
  const id = uid('comm');
  const ts = nowIso();
  await db.prepare(`
    INSERT INTO job_communications (id, company_id, job_id, channel, sender, message, direction, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, jobRow.company_id, req.params.id, channel || 'intern', sender || 'Planner', message, direction || 'notitie', ts);
  res.status(201).json(await db.prepare(`SELECT * FROM job_communications WHERE id = ?`).get(id));
});

// ---------------- CODEX CLI MULTIMODAL JOB ANALYSIS ----------------
async function persistJobCodexAnalysis(jobId: string, forceRefresh = false, planningRunId: string | null = null) {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(jobId) as any;
  if (!jobRow) throw new Error('Opdracht niet gevonden.');

  const { analysis, cached, sourceType } = await analyzeJobWithCodexCLI({
    companyId: jobRow.company_id,
    jobId,
    forceRefresh,
    planningRunId,
  });

  const ts = nowIso();
  await db.prepare(`
    UPDATE jobs SET
      ai_analysis_json = ?,
      ai_analysis_validated = 0,
      estimated_duration_minutes = COALESCE(estimated_duration_minutes, ?),
      suggested_team_size = COALESCE(suggested_team_size, ?),
      updated_at = ?
    WHERE id = ?
  `).run(
    JSON.stringify(analysis),
    analysis.proposed_duration_minutes,
    analysis.proposed_team_size,
    ts,
    jobId
  );

  const photos = await db.prepare(`SELECT id, file_hash FROM job_photos WHERE job_id = ? ORDER BY file_hash`).all(jobId) as any[];
  const photoIds = photos.map((p) => p.id);
  const photoHashes = photos.map((p) => String(p.file_hash || '')).filter(Boolean);
  const createdQuestions: any[] = [];

  const upsertQuestion = async (q: { question: string; reason: string; suggested_answer: string; recommended_scope: string }) => {
    if (!q.question) return;
    const dup = await db.prepare(`SELECT id FROM ai_questions WHERE job_id = ? AND question = ? LIMIT 1`).get(jobId, q.question);
    if (dup) return;

    const photoQuestionHash = validatedPhotoQuestionHash(photoHashes, q.question);
    const validatedPhotoAnswer = photoQuestionHash
      ? await db.prepare(`SELECT id, result_json FROM ai_cache WHERE company_id = ? AND cache_type = 'validated_photo_question' AND content_hash = ? ORDER BY created_at DESC LIMIT 1`)
        .get(jobRow.company_id, photoQuestionHash) as any
      : null;
    const reused = validatedPhotoAnswer ? safeJsonParse<any>(validatedPhotoAnswer.result_json, null) : null;
    const qId = uid('aiq');
    const inherited = Boolean(reused?.answer);
    const questionScope = q.recommended_scope || 'opdracht';
    const targetRef = await resolveKnowledgeTargetRef(jobRow.company_id, jobRow, questionScope);
    await db.prepare(`
      INSERT INTO ai_questions (id, company_id, job_id, question, reason, suggested_answer, answer, scope, target_ref, status, photo_ids_json, created_at, answered_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      qId, jobRow.company_id, jobId, q.question, q.reason || '', q.suggested_answer || '',
      inherited ? `Hergebruikt uit gevalideerde analyse van dezelfde foto's: ${reused.answer}` : '',
      questionScope, targetRef, inherited ? 'beantwoord' : 'open', JSON.stringify(photoIds), ts, inherited ? ts : null
    );
    if (inherited) {
      await db.prepare(`UPDATE ai_cache SET hit_count = hit_count + 1 WHERE id = ?`).run(validatedPhotoAnswer.id);
      await db.prepare(`
        UPDATE jobs SET estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
          suggested_team_size = COALESCE(?, suggested_team_size), indoor_unit_count = COALESCE(?, indoor_unit_count),
          updated_at = ? WHERE id = ? AND company_id = ?
      `).run(reused.duration_minutes || null, reused.team_size || null, reused.indoor_unit_count || null, ts, jobId, jobRow.company_id);
      await logActivity(jobRow.company_id, 'OptiGrid Kennisbank', 'Gevalideerd antwoord op dezelfde fotos hergebruikt', 'ai_question', qId,
        `De vraag "${q.question}" is beantwoord met eerder gevalideerde kennis voor exact dezelfde fotoreeks.`, 'lokale_kennis');
    }
    createdQuestions.push(await db.prepare(`SELECT * FROM ai_questions WHERE id = ?`).get(qId));
  };

  for (const q of analysis.questions_for_user || []) {
    await upsertQuestion(q);
  }

  // Also surface missing_information items if Codex didn't already create a question for them
  if ((analysis.questions_for_user || []).length === 0 && (analysis.missing_information || []).length > 0) {
    for (const missing of analysis.missing_information.slice(0, 3)) {
      await upsertQuestion({
        question: `Gelieve te verduidelijken: ${missing}`,
        reason: 'Gedetecteerd als ontbrekende technische randvoorwaarde tijdens multimodale Codex-analyse.',
        suggested_answer: '',
        recommended_scope: 'opdracht',
      });
    }
  }

  await logActivity(
    jobRow.company_id,
    'OptiGrid AI',
    cached ? 'Bestaande AI-analyse hergebruikt' : "Foto's en specificaties geanalyseerd",
    'job',
    jobId,
    `${jobRow.reference_code}: ${analysis.visible_complexity} complexiteit, ${createdQuestions.filter((question) => question.status === 'open').length} open AI-vraag/-vragen.`,
    sourceType
  );

  return { analysis, cached, sourceType, createdQuestions };
}

apiRouter.post('/jobs/:id/analyze', async (req: Request, res: Response) => {
  const job = await db.prepare(`SELECT company_id FROM jobs WHERE id = ?`).get<any>(req.params.id);
  if (!job) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const companyId = String(job.company_id);
  if (activePlannerCompanyLocks.has(companyId)) return res.status(409).json({ error: 'Er wordt al één werkbon verwerkt voor dit bedrijf.', code: 'PLANNER_BUSY' });
  activePlannerCompanyLocks.add(companyId);
  let lockToken: string | null;
  try { lockToken = await acquirePersistentPlannerLock(companyId, req.params.id); }
  catch (error) { activePlannerCompanyLocks.delete(companyId); throw error; }
  if (!lockToken) {
    activePlannerCompanyLocks.delete(companyId);
    return res.status(409).json({ error: 'Verwerking is gepauzeerd of een andere werkbon is actief.', code: 'PLANNER_BUSY' });
  }
  try {
    const resData = await persistJobCodexAnalysis(req.params.id, Boolean(req.body?.forceRefresh));
    res.json(resData);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Codex CLI-analyse mislukt.' });
  } finally {
    activePlannerCompanyLocks.delete(companyId);
    await releasePersistentPlannerLock(companyId, lockToken);
  }
});

apiRouter.post('/jobs/:id/validate-analysis', async (req: Request, res: Response) => {
  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id) as any;
  if (!jobRow) return res.status(404).json({ error: 'Opdracht niet gevonden.' });
  const { analysis, estimated_duration_minutes, suggested_team_size, required_skills, technical_requirements, save_as_knowledge } = req.body || {};
  const ts = nowIso();

  const updatedAnalysis = analysis ? { ...analysis, source_type: 'gevalideerde_analyse' } : safeJsonParse(jobRow.ai_analysis_json, null);

  await db.prepare(`
    UPDATE jobs SET
      ai_analysis_json = ?,
      ai_analysis_validated = 1,
      estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
      suggested_team_size = COALESCE(?, suggested_team_size),
      required_skills_json = COALESCE(?, required_skills_json),
      technical_requirements_json = COALESCE(?, technical_requirements_json),
      updated_at = ?
    WHERE id = ?
  `).run(
    updatedAnalysis ? JSON.stringify(updatedAnalysis) : jobRow.ai_analysis_json,
    estimated_duration_minutes !== undefined ? Number(estimated_duration_minutes) : null,
    suggested_team_size !== undefined ? Number(suggested_team_size) : null,
    required_skills ? JSON.stringify(required_skills) : null,
    technical_requirements ? JSON.stringify(technical_requirements) : null,
    ts,
    req.params.id
  );

  await db.prepare(`UPDATE job_photos SET validated = 1 WHERE job_id = ?`).run(req.params.id);

  if (save_as_knowledge && updatedAnalysis) {
    await db.prepare(`
      INSERT INTO knowledge_items (id, company_id, scope, category, title, structured_rule_json, answer_text, source, source_ref, status, usage_count, created_at, updated_at)
      VALUES (?, ?, 'opdracht', 'Gevalideerde werfanalyse', ?, ?, ?, 'gevalideerde_analyse', ?, 'actief', 1, ?, ?)
    `).run(
      uid('know'),
      jobRow.company_id,
      `Analyse ${jobRow.reference_code} (${jobRow.city || jobRow.customer_name})`,
      JSON.stringify({
        duration_minutes: estimated_duration_minutes ?? updatedAnalysis.proposed_duration_minutes,
        team_size: suggested_team_size ?? updatedAnalysis.proposed_team_size,
        complexity: updatedAnalysis.visible_complexity,
      }),
      `Gevalideerde werfkennis: ${updatedAnalysis.visible_location}. Duur: ${estimated_duration_minutes ?? updatedAnalysis.proposed_duration_minutes ?? 'onbekend'} min.`,
      req.params.id,
      ts,
      ts
    );
  }

  await logActivity(jobRow.company_id, 'Expert', 'AI-analyse gevalideerd', 'job', req.params.id, `Opdracht ${jobRow.reference_code} gevalideerd.`, 'gevalideerde_analyse');
  res.json({ job: mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(req.params.id)) });
});

// ---------------- AI QUESTIONS & SELF-LEARNING ----------------
apiRouter.get('/ai-questions', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const statusFilter = req.query.status ? String(req.query.status) : null;
  const jobIdFilter = req.query.jobId ? String(req.query.jobId) : null;
  const params: any[] = [companyId];
  const filters = [`q.company_id = ?`];
  if (statusFilter) {
    filters.push('q.status = ?');
    params.push(statusFilter);
  }
  if (jobIdFilter) {
    filters.push('q.job_id = ?');
    params.push(jobIdFilter);
  }
  const rows = await db
    .prepare(
      `SELECT q.*, j.reference_code as job_reference, j.customer_name as job_customer
       FROM ai_questions q
       LEFT JOIN jobs j ON q.job_id = j.id
       WHERE ${filters.join(' AND ')}
       ORDER BY CASE WHEN q.status = 'open' THEN 0 ELSE 1 END, q.created_at DESC${jobIdFilter ? ' LIMIT 100' : ''}`
    )
    .all(...params) as any[];

  res.json(
    rows.map((r) => ({
      ...r,
      photo_ids: safeJsonParse(r.photo_ids_json, []),
    }))
  );
});

apiRouter.post('/ai-questions/:id/answer', async (req: Request, res: Response) => {
  const qRow = await db.prepare(`SELECT * FROM ai_questions WHERE id = ?`).get(req.params.id) as any;
  if (!qRow) return res.status(404).json({ error: 'Vraag niet gevonden.' });

  const { answer, scope, apply_duration_minutes, apply_team_size, apply_indoor_units } = req.body || {};
  if (!answer || !String(answer).trim()) {
    return res.status(400).json({ error: 'Antwoord mag niet leeg zijn.' });
  }

  const ts = nowIso();
  const chosenScope = ['opdracht', 'toestelmodel', 'installatietype', 'bedrijf'].includes(scope) ? scope : qRow.scope;
  const jobRow = qRow.job_id ? await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(qRow.job_id, qRow.company_id) as any : null;
  const chosenTargetRef = await resolveKnowledgeTargetRef(qRow.company_id, jobRow, chosenScope);
  if ((chosenScope === 'toestelmodel' || chosenScope === 'installatietype') && !chosenTargetRef) {
    return res.status(400).json({ error: 'De opdracht bevat geen eenduidig toestelmodel of installatietype. Kies bereik “opdracht” of corrigeer eerst de opdrachtgegevens.' });
  }

  await db.prepare(`UPDATE ai_questions SET answer = ?, scope = ?, target_ref = ?, status = 'beantwoord', answered_at = ? WHERE id = ?`)
    .run(String(answer).trim(), chosenScope, chosenTargetRef, ts, req.params.id);

  // Extract numeric duration if user typed e.g. "240" or "4 uur" on a duration question
  let parsedDuration: number | null = apply_duration_minutes ? Number(apply_duration_minutes) : null;
  if (!parsedDuration && /tijd|duur|minuten|uren/i.test(qRow.question)) {
    const numMatch = String(answer).match(/(\d+(?:[.,]\d+)?)/);
    if (numMatch) {
      const n = Number(numMatch[1].replace(',', '.'));
      parsedDuration = /uur|u\b/i.test(String(answer)) && n <= 24 ? Math.round(n * 60) : Math.round(n);
    }
  }

  let parsedBU: number | null = apply_indoor_units ? Number(apply_indoor_units) : null;
  if (!parsedBU && /binnenunit|BU\b/i.test(qRow.question)) {
    const numMatch = String(answer).match(/(\d+)/);
    if (numMatch && Number(numMatch[1]) <= 7) parsedBU = Number(numMatch[1]);
  }
  const parsedTeamSize: number | null = apply_team_size ? Number(apply_team_size) : null;

  if (qRow.job_id) {
    if (jobRow) {
      await db.prepare(`
        UPDATE jobs SET
          estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
          suggested_team_size = COALESCE(?, suggested_team_size),
          indoor_unit_count = COALESCE(?, indoor_unit_count),
          planning_status = CASE WHEN planning_status = 'wacht_op_info' THEN 'ongepland' ELSE planning_status END,
          updated_at = ?
        WHERE id = ?
      `).run(parsedDuration, parsedTeamSize, parsedBU, ts, qRow.job_id);
    }
  }

  // Persist structured knowledge (explicitly respecting scope — never turning specific observation into universal company rule unless user chose 'bedrijf')
  const knowId = uid('know');
  await db.prepare(`
    INSERT INTO knowledge_items (id, company_id, scope, category, title, structured_rule_json, answer_text, source, source_ref, status, usage_count, created_at, updated_at)
    VALUES (?, ?, ?, 'Gevalideerd expert-antwoord', ?, ?, ?, 'handmatige_invoer', ?, 'actief', 0, ?, ?)
  `).run(
    knowId,
    qRow.company_id,
    chosenScope,
    qRow.question,
    JSON.stringify({
      duration_minutes: parsedDuration,
      team_size: apply_team_size ? Number(apply_team_size) : null,
      indoor_unit_count: parsedBU,
    }),
    String(answer).trim(),
    chosenScope === 'opdracht'
      ? (qRow.job_id || req.params.id)
        : chosenScope === 'toestelmodel' || chosenScope === 'installatietype'
        ? chosenTargetRef
        : '',
    ts,
    ts
  );

  if (jobRow) {
    const photoRows = await db.prepare(`SELECT file_hash FROM job_photos WHERE company_id = ? AND job_id = ?`).all(qRow.company_id, qRow.job_id) as any[];
    const photoKey = validatedPhotoQuestionHash(photoRows.map((row) => String(row.file_hash || '')), qRow.question);
    if (photoKey) {
      const existing = await db.prepare(`SELECT id FROM ai_cache WHERE company_id = ? AND cache_type = 'validated_photo_question' AND content_hash = ? LIMIT 1`).get(qRow.company_id, photoKey) as any;
      const result = JSON.stringify({
        answer: String(answer).trim(), duration_minutes: parsedDuration, team_size: parsedTeamSize,
        indoor_unit_count: parsedBU, knowledge_scope: chosenScope, knowledge_target_ref: chosenTargetRef,
        evidence_scope: 'exact_photo_set', source_job_id: qRow.job_id,
      });
      if (existing) {
        await db.prepare(`UPDATE ai_cache SET result_json = ?, model = 'expert-validatie', created_at = ? WHERE id = ?`).run(result, ts, existing.id);
      } else {
        await db.prepare(`INSERT INTO ai_cache (id, company_id, cache_type, content_hash, model, result_json, hit_count, created_at) VALUES (?, ?, 'validated_photo_question', ?, 'expert-validatie', ?, 0, ?)`)
          .run(uid('cache'), qRow.company_id, photoKey, result, ts);
      }
    }
  }

  await logActivity(qRow.company_id, 'Gebruiker', 'AI-vraag beantwoord en opgeslagen als kennis', 'knowledge', knowId, `Bereik: ${chosenScope} · Antwoord: ${String(answer).trim()}`);
  if ((chosenScope === 'toestelmodel' || chosenScope === 'installatietype') && chosenTargetRef) {
    const relatedQuestions = await db.prepare(`
      SELECT id, job_id, question FROM ai_questions
      WHERE company_id = ? AND id <> ? AND scope = ? AND target_ref = ? AND status = 'open'
    `).all(qRow.company_id, req.params.id, chosenScope, chosenTargetRef) as any[];
    for (const related of relatedQuestions) {
      const appliesDuration = parsedDuration !== null && /tijd|duur|minuten|uren/i.test(related.question);
      const appliesUnits = parsedBU !== null && /binnenunit|BU\b/i.test(related.question);
      const appliesTeamSize = parsedTeamSize !== null && /ploeg|team/i.test(related.question);
      if (!appliesDuration && !appliesUnits && !appliesTeamSize) continue;
      const inheritedAnswer = `Hergebruikt uit de gevalideerde kennisregel: ${String(answer).trim()}`;
      await db.prepare(`UPDATE ai_questions SET answer = ?, status = 'beantwoord', answered_at = ? WHERE id = ?`)
        .run(inheritedAnswer, ts, related.id);
      if (related.job_id) {
        await db.prepare(`
          UPDATE jobs SET
            estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
            suggested_team_size = COALESCE(?, suggested_team_size),
            indoor_unit_count = COALESCE(?, indoor_unit_count),
            planning_status = CASE WHEN planning_status = 'wacht_op_info' THEN 'ongepland' ELSE planning_status END,
            updated_at = ?
          WHERE id = ? AND company_id = ?
        `).run(
          appliesDuration ? parsedDuration : null,
          appliesTeamSize ? parsedTeamSize : null,
          appliesUnits ? parsedBU : null,
          ts,
          related.job_id,
          qRow.company_id
        );
      }
      await logActivity(
        qRow.company_id,
        'OptiGrid Kennisbank',
        'Vergelijkbaar antwoord hergebruikt',
        'ai_question',
        related.id,
        `Kennisbereik ${chosenScope}: ${chosenTargetRef}`,
        'lokale_kennis'
      );
    }
  }

  res.json({ ok: true, knowledge_id: knowId });
});

apiRouter.post('/ai-questions/:id/archive', async (req: Request, res: Response) => {
  await db.prepare(`UPDATE ai_questions SET status = 'gearchiveerd' WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// ---------------- SCHEDULER & OPTIGRID LIVE ----------------
const plannerRunHandler = async (req: Request, res: Response) => {
  const wantsEventStream = req.get('accept')?.includes('text/event-stream') === true;
  const sendProgress = (event: string, payload: unknown) => {
    if (!wantsEventStream || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };
  const lockCompanyId = String(req.body?.company_id || '');
  if (!lockCompanyId) return res.status(400).json({ error: 'company_id ontbreekt.' });
  if (activePlannerCompanyLocks.has(lockCompanyId)) return res.status(409).json({ error: 'Er wordt al één werkbon verwerkt voor dit bedrijf.', code: 'PLANNER_BUSY' });
  activePlannerCompanyLocks.add(lockCompanyId);
  let persistentRunLockToken: string | null;
  try { persistentRunLockToken = await acquirePersistentPlannerLock(lockCompanyId, String(req.body?.job_id || 'queue')); }
  catch (error) { activePlannerCompanyLocks.delete(lockCompanyId); throw error; }
  if (!persistentRunLockToken) {
    activePlannerCompanyLocks.delete(lockCompanyId);
    return res.status(409).json({ error: 'Er wordt al één werkbon verwerkt voor dit bedrijf.', code: 'PLANNER_BUSY' });
  }
  let processingRunId: string | null = null;
  try {
  const { company_id, job_id, simulation_mode, target_start_date, trigger_source } = req.body || {};
  if (!company_id) return res.status(400).json({ error: 'company_id ontbreekt.' });

  const jobsToPlan: Job[] = job_id
    ? ([await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(job_id, company_id)].filter(Boolean).map(mapJob))
    : (await db.prepare(`SELECT * FROM jobs WHERE company_id = ? AND archived = 0 AND planning_status = 'ongepland' ORDER BY CASE priority WHEN 'dringend' THEN 0 WHEN 'hoog' THEN 1 ELSE 2 END, created_at ASC LIMIT 1`).all(company_id) as any[]).map(mapJob);

  if (jobsToPlan.length === 0) {
    return res.status(400).json({ error: 'Geen ongeplande opdrachten gevonden om te verwerken.' });
  }
  if (jobsToPlan[0].source === 'won_offer' && /^BLOX-\d+$/.test(jobsToPlan[0].reference_code)) {
    const bloxJob = jobsToPlan[0];
    const photoCount = await db.prepare(`SELECT COUNT(*) AS count FROM job_photos WHERE company_id = ? AND job_id = ?`).get<any>(company_id, bloxJob.id);
    const missingSourceData = [
      !bloxJob.customer_name || bloxJob.customer_name === 'Ontbreekt in BLOX-offerte' ? 'klantnaam' : '',
      !bloxJob.installation_address ? 'installatieadres' : '', !bloxJob.postal_code ? 'postcode' : '', !bloxJob.city ? 'gemeente' : '',
      !bloxJob.products.length ? 'toesteltype/model' : '', bloxJob.indoor_unit_count === null ? 'aantal binnenunits' : '',
      Number(photoCount?.count || 0) === 0 ? 'werffoto' : '',
      !bloxJob.customer_email && !bloxJob.customer_phone ? 'telefoonnummer of e-mailadres' : '',
    ].filter(Boolean);
    if (missingSourceData.length) {
      return res.status(409).json({
        error: `BLOX-offerte ${bloxJob.reference_code} kan nog niet worden gepland. Vul eerst de ontbrekende brongegevens aan: ${missingSourceData.join(', ')}.`,
        code: 'BLOX_SOURCE_DATA_INCOMPLETE', missing: missingSourceData,
      });
    }
  }
  await db.prepare(`UPDATE planner_company_locks SET active_job_id = ? WHERE company_id = ? AND lock_token = ?`).run(jobsToPlan[0].id, lockCompanyId, persistentRunLockToken);
  if (jobsToPlan[0].source === 'won_offer') {
    const ts = nowIso();
    const changed = await db.prepare(`UPDATE jobs SET workflow_status = 'ai_planner', workflow_version = workflow_version + 1, updated_at = ?
      WHERE company_id = ? AND id = ? AND workflow_status <> 'ai_planner'`).run(ts, company_id, jobsToPlan[0].id);
    if (changed.changes > 0) {
      await saveWorkflowEvent(company_id, jobsToPlan[0].id, 'technical_analysis_started', 'actief',
        'OptiGrid analyseert de ontvangen offerte en foto’s; daarna controleert de deterministische planner de haalbare ploeg en momenten.',
        { run_id: null }, null);
    }
  }

  const technicians = (await db.prepare(`SELECT * FROM technicians WHERE company_id = ? AND archived = 0`).all(company_id) as any[]).map(mapTechnician);
  const teams = (await db.prepare(`SELECT * FROM teams WHERE company_id = ? AND archived = 0`).all(company_id) as any[]).map(mapTeam);
  const devices = (await db.prepare(`SELECT * FROM devices WHERE company_id = ? AND archived = 0`).all(company_id) as any[]).map(mapDevice);
  const warehouses = (await db.prepare(`SELECT * FROM warehouses WHERE company_id = ? AND archived = 0`).all(company_id) as any[]).map(mapWarehouse);
  const knowledgeItems = (await db.prepare(`SELECT * FROM knowledge_items WHERE company_id = ? AND status = 'actief'`).all(company_id) as any[]).map(mapKnowledge);
  const rules = (await db.prepare(`SELECT * FROM business_rules WHERE company_id = ?`).all(company_id) as any[]).map(mapRule);

  const runs: PlanningRun[] = [];
  const allAppointments: Appointment[] = [];
  const codexWarnings: string[] = [];
  const bookingLinks: { job_id: string; url: string; expires_at: string }[] = [];

  if (wantsEventStream) {
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    sendProgress('status', { message: 'Planner voorbereiden…' });
  }

  for (let job of jobsToPlan) {
    const runId = uid('run');
    processingRunId = runId;
    const runStartedAt = nowIso();
    await db.prepare(`
      INSERT INTO planning_runs (id, company_id, job_id, trigger_source, status, workflow_steps_json, candidates_json, team_combinations_json, events_json, proposals_json, summary_text, started_at, completed_at)
      VALUES (?, ?, ?, ?, 'actief', '[]', '[]', '[]', '[]', '[]', ?, ?, NULL)
    `).run(runId, company_id, job.id, trigger_source || 'OptiGrid Planner', 'Planningrun aangemaakt; analyse en constraintplanning worden uitgevoerd.', runStartedAt);
    let photos = (await db.prepare(`SELECT * FROM job_photos WHERE job_id = ?`).all(job.id) as any[]).map(mapPhoto);
    const docs = await db.prepare(`SELECT id FROM job_documents WHERE job_id = ?`).all(job.id) as any[];
    let codexNote: string | null = null;

    // Trigger multimodal Codex CLI request (1 request -> 1 response) when job has unanalyzed photos/specs or missing analysis
    if (!job.ai_analysis_validated && (photos.length > 0 || docs.length > 0)) {
      try {
        const analysisRes = await persistJobCodexAnalysis(job.id, false, runId);
        job = mapJob(await db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(job.id));
        codexNote = analysisRes.cached
          ? 'Bestaande Codex CLI-analyse uit cache hergebruikt.'
          : `Codex CLI multimodale analyse voltooid (${analysisRes.createdQuestions.filter((question: any) => question.status === 'open').length} open vraag/vragen voor AI Vragen).`;
      } catch (err: any) {
        const warnMsg = String(err?.message || 'Codex CLI-analyse overgeslagen.');
        codexNote = warnMsg;
        codexWarnings.push(`${job.reference_code}: ${warnMsg}`);
        await logActivity(
          company_id,
          'OptiGrid Codex CLI',
          'Codex CLI waarschuwing',
          'job',
          job.id,
          warnMsg,
          'codex_cli'
        );
      }
    }

    const existingAppointments = (await db.prepare(`SELECT * FROM appointments WHERE company_id = ?`).all(company_id) as any[]).map(mapAppointment);
    const openQuestionsCount = (await db.prepare(`SELECT COUNT(*) as c FROM ai_questions WHERE job_id = ? AND status = 'open'`).get(job.id) as any).c;

    const result = defaultScheduler.solveJobPlanning({
      companyId: company_id,
      job,
      photos,
      technicians,
      teams,
      devices,
      warehouses,
      existingAppointments,
      knowledgeItems,
      rules,
      openQuestionsCount,
      simulationMode: Boolean(simulation_mode),
      triggerSource: trigger_source || 'OptiGrid Planner',
      targetStartDate: target_start_date,
      runId,
      startedAt: runStartedAt,
      onStepProgress: (step) => sendProgress('step', { ...step, run_id: runId }),
    });

    const usedKnowledgeIds = result.run.events.flatMap((event) => event.knowledge_item_id ? [event.knowledge_item_id] : []);
    for (const knowledgeId of new Set(usedKnowledgeIds)) {
      await db.prepare(`UPDATE knowledge_items SET usage_count = usage_count + 1, updated_at = ? WHERE id = ? AND company_id = ?`)
        .run(nowIso(), knowledgeId, company_id);
    }

    if (codexNote) {
      const photoStep = result.run.workflow_steps.find((s) => s.id === 'fotos_analyseren');
      if (photoStep) {
        photoStep.detail = `${codexNote} ${photoStep.detail}`.trim();
      }
      result.run.events.unshift({
        id: uid('evt'),
        timestamp: nowIso(),
        step_id: 'fotos_analyseren',
        status: codexWarnings.length > 0 ? 'geblokkeerd' : 'voltooid',
        message: codexNote,
        source_type: 'codex_cli',
      });
    }

    // Complete the persistent run record created before analysis/solver work.
    await db.prepare(`
      UPDATE planning_runs SET status = ?, workflow_steps_json = ?, candidates_json = ?, team_combinations_json = ?, events_json = ?, proposals_json = ?, summary_text = ?, completed_at = ? WHERE id = ? AND company_id = ?
    `).run(
      result.run.status,
      JSON.stringify(result.run.workflow_steps),
      JSON.stringify(result.run.candidates),
      JSON.stringify(result.run.team_combinations),
      JSON.stringify(result.run.events),
      JSON.stringify(result.run.proposals),
      result.run.summary_text,
      result.run.completed_at,
      runId,
      company_id
    );

    const ts = nowIso();
    if (result.createdAppointments.length > 0) {
      await db.prepare(`DELETE FROM appointments WHERE job_id = ? AND status = 'voorstel'`).run(job.id);
      for (const a of result.createdAppointments) {
        await db.prepare(`
          INSERT INTO appointments (id, company_id, job_id, title, start_iso, end_iso, technician_ids_json, team_id, warehouse_id, status, is_simulation, assumptions_json, notes, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          a.id, a.company_id, a.job_id, a.title, a.start_iso, a.end_iso, JSON.stringify(a.technician_ids), a.team_id, a.warehouse_id,
          a.status, a.is_simulation ? 1 : 0, JSON.stringify(a.assumptions), a.notes, a.created_by, a.created_at, a.updated_at
        );
        allAppointments.push(a);
      }
      await db.prepare(`UPDATE jobs SET planning_status = 'voorstel', updated_at = ? WHERE id = ?`).run(ts, job.id);
    } else if (result.run.status === 'wacht_op_info') {
      await db.prepare(`UPDATE jobs SET planning_status = 'wacht_op_info', workflow_status = CASE WHEN source = 'won_offer' THEN 'in_voorbereiding' ELSE workflow_status END, workflow_version = CASE WHEN source = 'won_offer' THEN workflow_version + 1 ELSE workflow_version END, updated_at = ? WHERE id = ?`).run(ts, job.id);
      for (const q of result.createdQuestions) {
        const dup = await db.prepare(`SELECT id FROM ai_questions WHERE job_id = ? AND question = ? AND status = 'open'`).get(job.id, q.question);
        if (!dup) {
          await db.prepare(`
            INSERT INTO ai_questions (id, company_id, job_id, question, reason, suggested_answer, answer, scope, target_ref, status, photo_ids_json, created_at, answered_at)
            VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, 'open', '[]', ?, NULL)
          `).run(uid('aiq'), company_id, job.id, q.question, q.reason, q.suggested_answer, q.scope, q.target_ref || job.id, ts);
        }
      }
    } else if (result.run.status === 'uitzondering') {
      await db.prepare(`UPDATE jobs SET planning_status = 'uitzondering', workflow_status = CASE WHEN source = 'won_offer' THEN 'in_voorbereiding' ELSE workflow_status END, workflow_version = CASE WHEN source = 'won_offer' THEN workflow_version + 1 ELSE workflow_version END, updated_at = ? WHERE id = ?`).run(ts, job.id);
      await db.prepare(`
        INSERT INTO exceptions (id, company_id, job_id, title, reasons_json, severity, status, resolution_notes, created_at, resolved_at)
        VALUES (?, ?, ?, ?, ?, 'hoog', 'open', '', ?, NULL)
      `).run(uid('exc'), company_id, job.id, `Geen haalbare planning voor ${job.reference_code}`, JSON.stringify(result.exceptionReasons), ts);
    }

    if (job.source === 'won_offer' && result.run.status === 'voltooid' && openQuestionsCount === 0 && result.createdAppointments[0]) {
      try {
        const origin = String(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
        const bookingLink = await prepareWonOfferBookingLink({
          companyId: company_id,
          job,
          run: result.run,
          photos,
          proposal: result.createdAppointments[0],
          publicOrigin: origin,
        });
        if (bookingLink) bookingLinks.push({ job_id: job.id, ...bookingLink });
      } catch (error) {
        await logActivity(company_id, 'OptiGrid', 'Klantboekingslink niet voorbereid', 'job', job.id,
          error instanceof Error ? error.message : 'Onbekende fout bij linkvoorbereiding.', 'deterministische_regels');
      }
    }

    await db.prepare(`
      INSERT INTO ai_usage_logs (id, company_id, job_id, operation, model, source_type, input_tokens, output_tokens, estimated_cost_eur, cached, duration_ms, created_at)
      VALUES (?, ?, ?, ?, 'Deterministische Solver', 'deterministische_regels', 0, 0, 0, 1, 18, ?)
    `).run(uid('usage'), company_id, job.id, `Planningsberekening (${job.reference_code})`, ts);

    await logActivity(company_id, 'OptiGrid Planner', `Planning uitgevoerd (${result.run.status})`, 'planning_run', result.run.id, result.run.summary_text, 'deterministische_regels');

    const testJob = await db.prepare(`
      SELECT j.reference_code, c.name AS company_name FROM jobs j
      JOIN companies c ON c.id = j.company_id
      WHERE j.id = ? AND j.company_id = ?
        AND (j.reference_code LIKE 'SIM-%' OR j.id LIKE 'fc_scenario_quote_%')
        AND c.name = 'FavorCool'
    `).get(job.id, company_id) as any;
    if (testJob && ['voorstel', 'wacht_op_info'].includes(result.run.status)) {
      try {
        const conversation = await startWhatsAppConversation(company_id, job.id);
        const sentDateOptions = conversation.phase === 'awaiting_date' && conversation.options.length > 0;
        const eventMessage = sentDateOptions
          ? `WhatsApp stuurde ${conversation.options.length} vrijblijvende testvoorstellen; er wordt geen capaciteit vastgehouden. Wacht op klantkeuze en expliciet akkoord.`
          : 'WhatsApp vroeg de klant om de ontbrekende installatie-informatie; daarna volgen beschikbare datums en een expliciet akkoord.';
        result.run.events.push({ id: uid('evt'), timestamp: nowIso(), step_id: 'klantdatum_voorleggen', status: 'voltooid', message: eventMessage, source_type: 'handmatige_invoer' });
        result.run.summary_text = `${result.run.summary_text} ${eventMessage}`.trim();
        await db.prepare(`UPDATE planning_runs SET events_json = ?, summary_text = ? WHERE id = ? AND company_id = ?`)
          .run(JSON.stringify(result.run.events), result.run.summary_text, result.run.id, company_id);
      } catch (error: any) {
        const detail = String(error?.message || 'WhatsApp kon niet worden gestart.');
        result.run.events.push({ id: uid('evt'), timestamp: nowIso(), step_id: 'klantdatum_voorleggen', status: 'geblokkeerd', message: `WhatsApp-datumvraag niet verstuurd: ${detail}`, source_type: 'handmatige_invoer' });
        result.run.summary_text = `${result.run.summary_text} WhatsApp-vraag niet verstuurd: ${detail}`.trim();
        await db.prepare(`UPDATE planning_runs SET events_json = ?, summary_text = ? WHERE id = ? AND company_id = ?`)
          .run(JSON.stringify(result.run.events), result.run.summary_text, result.run.id, company_id);
        await logActivity(company_id, 'OptiGrid WhatsApp', 'Klantdatumvraag niet gestart', 'planning_run', result.run.id, detail, 'handmatige_invoer');
      }
    }
    runs.push(result.run);
    processingRunId = null;
  }

  const responsePayload = { runs, latestRun: runs[0], createdAppointments: allAppointments, codexWarnings, bookingLinks };
  if (wantsEventStream) {
    sendProgress('complete', responsePayload);
    res.end();
  } else {
    res.json(responsePayload);
  }
  } catch (error) {
    const failedAt = nowIso();
    if (processingRunId) {
      try {
        await db.prepare(`UPDATE planning_runs SET status = 'mislukt', summary_text = ?, completed_at = ? WHERE id = ? AND status = 'actief'`)
          .run('De planningrun is afgebroken door een serverfout. Start de opdracht opnieuw na controle van de foutmelding.', failedAt, processingRunId);
      } catch {
        // Preserve the original planner failure if persisting its final status also fails.
      }
    }
    console.error('[OptiGrid planner] request failed', {
      run_id: processingRunId,
      error: error instanceof Error ? error.message : 'Onbekende serverfout',
    });
    if (wantsEventStream && res.headersSent) {
      sendProgress('error', {
        error: 'De AI Planner kon deze opdracht niet verwerken. De mislukte run is geregistreerd; probeer de opdracht opnieuw.',
        code: 'PLANNER_REQUEST_FAILED',
        run_id: processingRunId,
      });
      res.end();
    } else if (!res.headersSent) {
      res.status(500).json({
        error: 'De AI Planner kon deze opdracht niet verwerken. De mislukte run is geregistreerd; probeer de opdracht opnieuw.',
        code: 'PLANNER_REQUEST_FAILED',
        run_id: processingRunId,
      });
    }
  } finally {
    activePlannerCompanyLocks.delete(lockCompanyId);
    await releasePersistentPlannerLock(lockCompanyId, persistentRunLockToken);
  }
};

apiRouter.post('/planner/run', plannerRunHandler);

let automaticOfferQueueTimer: ReturnType<typeof setInterval> | null = null;
let automaticOfferQueueRunning = false;

/**
 * Server-side worker for the serial won-offer queue. It calls the exact same
 * planner handler as the interactive endpoint, so scheduler validation,
 * persistent locking and run/event writes stay on the existing path.
 */
export function startAutomaticWonOfferPlanner(): void {
  if (automaticOfferQueueTimer) return;
  const tick = async () => {
    if (automaticOfferQueueRunning) return;
    automaticOfferQueueRunning = true;
    try {
      const next = await db.prepare(`
        SELECT j.id, j.company_id
        FROM jobs j
        LEFT JOIN planner_company_locks l ON l.company_id = j.company_id
        WHERE j.archived = 0 AND j.source = 'won_offer' AND j.planning_status = 'ongepland'
          AND COALESCE(l.paused, 0) = 0 AND l.lock_token IS NULL
        ORDER BY CASE j.priority WHEN 'dringend' THEN 0 WHEN 'hoog' THEN 1 ELSE 2 END, j.created_at ASC
        LIMIT 1
      `).get<{ id: string; company_id: string }>();
      if (!next) return;

      let responseStatus = 200;
      let responseBody: unknown;
      const response = {
        headersSent: false,
        status(code: number) { responseStatus = code; return this; },
        json(body: unknown) { responseBody = body; return this; },
      } as unknown as Response;
      const request = {
        body: {
          company_id: next.company_id,
          job_id: next.id,
          simulation_mode: false,
          trigger_source: 'gewonnen-offerte-wachtrij',
        },
        protocol: 'http',
        get: (name: string) => name.toLowerCase() === 'host' ? '127.0.0.1' : undefined,
      } as Request;
      await plannerRunHandler(request, response);
      if (responseStatus >= 500) {
        // A server error must not cause the four-second queue poll to repeat
        // an expensive analysis forever. Keep the job and source files intact,
        // surface it as an exception, and require an explicit retry after review.
        const failedAt = nowIso();
        await db.prepare(`UPDATE jobs SET planning_status = 'uitzondering', updated_at = ?
          WHERE company_id = ? AND id = ? AND source = 'won_offer' AND planning_status = 'ongepland'`)
          .run(failedAt, next.company_id, next.id);
        await db.prepare(`INSERT INTO exceptions (id, company_id, job_id, title, reasons_json, severity, status, resolution_notes, created_at, resolved_at)
          SELECT ?, ?, ?, ?, ?, 'hoog', 'open', '', ?, NULL
          WHERE NOT EXISTS (SELECT 1 FROM exceptions WHERE company_id = ? AND job_id = ? AND status = 'open' AND title = ?)`)
          .run(uid('exc'), next.company_id, next.id, 'Automatische offerteverwerking onderbroken',
            JSON.stringify([(responseBody as any)?.error || 'Planner-serverfout']), failedAt,
            next.company_id, next.id, 'Automatische offerteverwerking onderbroken');
        await saveWorkflowEvent(next.company_id, next.id, 'automatic_planning_failed', 'geblokkeerd',
          'Automatische verwerking is gestopt na een serverfout. Controleer de blokkade voordat u opnieuw start.',
          { code: (responseBody as any)?.code || 'PLANNER_REQUEST_FAILED' });
        console.error('[OptiGrid offer queue] planner run failed', {
          job_id: next.id,
          company_id: next.company_id,
          code: (responseBody as any)?.code || 'PLANNER_REQUEST_FAILED',
        });
      }
    } catch (error) {
      console.error('[OptiGrid offer queue] tick failed', {
        error: error instanceof Error ? error.message : 'UnknownError',
      });
    } finally {
      automaticOfferQueueRunning = false;
    }
  };

  automaticOfferQueueTimer = setInterval(() => void tick(), 4_000);
  automaticOfferQueueTimer.unref?.();
  void tick();
}

apiRouter.get('/planner/runs', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM planning_runs WHERE company_id = ? ORDER BY started_at DESC LIMIT 25`).all(companyId) as any[];
  res.json(rows.map(mapRun));
});

apiRouter.get('/planner/queue', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const lock = await db.prepare(`SELECT active_job_id, paused, locked_at FROM planner_company_locks WHERE company_id = ?`).get<any>(companyId);
  const queued = await db.prepare(`SELECT id, reference_code, customer_name, created_at FROM jobs WHERE company_id = ? AND archived = 0 AND planning_status = 'ongepland' ORDER BY CASE priority WHEN 'dringend' THEN 0 WHEN 'hoog' THEN 1 ELSE 2 END, created_at ASC`).all<any>(companyId);
  res.json({ paused: Boolean(lock?.paused), active_job_id: lock?.active_job_id || null, locked_at: lock?.locked_at || null, queued });
});

apiRouter.post('/planner/queue/pause', async (req: Request, res: Response) => {
  const companyId = String(req.body?.company_id || '');
  if (!companyId || typeof req.body?.paused !== 'boolean') return res.status(400).json({ error: 'company_id en pauzestatus zijn verplicht.' });
  await db.prepare(`INSERT IGNORE INTO planner_company_locks (company_id, active_job_id, lock_token, locked_at, paused) VALUES (?, NULL, NULL, NULL, 0)`).run(companyId);
  await db.prepare(`UPDATE planner_company_locks SET paused = ? WHERE company_id = ?`).run(req.body.paused, companyId);
  res.json({ paused: req.body.paused });
});

// ---------------- APPOINTMENTS / CALENDAR ----------------
async function hasRequiredPlanningPhoto(companyId: string, jobId: string): Promise<boolean> {
  const photo = await db.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? LIMIT 1`).get(companyId, jobId);
  return Boolean(photo);
}

apiRouter.get('/appointments', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM appointments WHERE company_id = ? ORDER BY start_iso ASC`).all(companyId) as any[];
  res.json(rows.map(mapAppointment));
});

apiRouter.post('/appointments', async (req: Request, res: Response) => {
  const b = req.body || {};
  if (!b.company_id || !b.job_id || !b.start_iso || !b.end_iso) {
    return res.status(400).json({ error: 'Verplichte afspraakgegevens ontbreken.' });
  }
  const techIds: string[] = Array.isArray(b.technician_ids) ? b.technician_ids : [];
  const result = await db.transaction(async (tx) => {
    await tx.prepare(`SELECT id FROM companies WHERE id = ? FOR UPDATE`).get(b.company_id);
    const job = await tx.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(b.job_id, b.company_id);
    if (!job) return { status: 'job' as const };
    const photo = await tx.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? LIMIT 1`).get(b.company_id, b.job_id);
    if (!photo) return { status: 'photo' as const };
    const existing = (await tx.prepare(`SELECT * FROM appointments WHERE company_id = ? FOR UPDATE`).all(b.company_id) as any[]).map(mapAppointment);
    for (const ex of existing) if (b.start_iso < ex.end_iso && b.end_iso > ex.start_iso && techIds.some((tid) => ex.technician_ids.includes(tid))) return { status: 'conflict' as const, title: ex.title };
    const id = uid('appt'); const ts = nowIso();
    await tx.prepare(`INSERT INTO appointments (id, company_id, job_id, title, start_iso, end_iso, technician_ids_json, team_id, warehouse_id, status, is_simulation, assumptions_json, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, b.company_id, b.job_id, b.title || 'Installatie', b.start_iso, b.end_iso, JSON.stringify(techIds), b.team_id || null, b.warehouse_id || null, b.status || 'gereserveerd', b.is_simulation ? 1 : 0, JSON.stringify(b.assumptions || []), b.notes || '', 'Planner', ts, ts);
    await tx.prepare(`UPDATE jobs SET planning_status = ?, updated_at = ? WHERE id = ? AND company_id = ?`).run(b.status || 'gereserveerd', ts, b.job_id, b.company_id);
    return { status: 'ok' as const, id };
  });
  if (result.status === 'job') return res.status(404).json({ error: 'Werkbon niet gevonden.' });
  if (result.status === 'photo') return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
  if (result.status === 'conflict') return res.status(409).json({ error: `Conflict: technieker is op dit tijdstip al ingepland voor "${result.title}".` });
  res.status(201).json(mapAppointment(await db.prepare(`SELECT * FROM appointments WHERE id = ? AND company_id = ?`).get(result.id, b.company_id)));});

apiRouter.put('/appointments/:id', async (req: Request, res: Response) => {
  const b = req.body || {};
  const result = await db.transaction(async (tx) => {
    const preliminary = await tx.prepare(`SELECT company_id FROM appointments WHERE id = ?`).get<any>(req.params.id);
    if (!preliminary) return { status: 'missing' as const };
    await tx.prepare(`SELECT id FROM companies WHERE id = ? FOR UPDATE`).get(preliminary.company_id);
    const ex = await tx.prepare(`SELECT * FROM appointments WHERE id = ? AND company_id = ? FOR UPDATE`).get<any>(req.params.id, preliminary.company_id);
    if (!ex) return { status: 'missing' as const };
    const startIso = b.start_iso ?? ex.start_iso;
    const endIso = b.end_iso ?? ex.end_iso;
    const techIds: string[] = b.technician_ids ?? safeJsonParse(ex.technician_ids_json, []);
    const photo = await tx.prepare(`SELECT id FROM job_photos WHERE company_id = ? AND job_id = ? LIMIT 1`).get(ex.company_id, ex.job_id);
    if (!photo) return { status: 'photo' as const };
    const others = (await tx.prepare(`SELECT * FROM appointments WHERE company_id = ? AND id != ? FOR UPDATE`).all(ex.company_id, req.params.id) as any[]).map(mapAppointment);
    for (const other of others) if (startIso < other.end_iso && endIso > other.start_iso && techIds.some((tid) => other.technician_ids.includes(tid))) return { status: 'conflict' as const, other };
    const nextStatus = b.status ?? ex.status; const ts = nowIso();
    await tx.prepare(`UPDATE appointments SET start_iso=?, end_iso=?, technician_ids_json=?, warehouse_id=?, status=?, is_simulation=?, notes=?, updated_at=? WHERE id=? AND company_id=?`)
      .run(startIso, endIso, JSON.stringify(techIds), b.warehouse_id !== undefined ? b.warehouse_id : ex.warehouse_id, nextStatus, b.is_simulation !== undefined ? (b.is_simulation ? 1 : 0) : ex.is_simulation, b.notes ?? ex.notes, ts, req.params.id, ex.company_id);
    if (nextStatus === 'bevestigd') {
      await tx.prepare(`UPDATE jobs SET planning_status = 'bevestigd', workflow_status = 'ingepland', workflow_version = workflow_version + 1, updated_at = ? WHERE id = ? AND company_id = ?`).run(ts, ex.job_id, ex.company_id);
      await saveWorkflowEvent(ex.company_id, ex.job_id, 'appointment_confirmed', 'voltooid', 'Planner bevestigde het voorstel; de afspraak staat nu ingepland.', { appointment_id: req.params.id, start_iso: startIso, end_iso: endIso }, null, tx);
    } else {
      if (['gereserveerd', 'voorstel'].includes(nextStatus)) await tx.prepare(`UPDATE jobs SET planning_status = ?, updated_at = ? WHERE id = ? AND company_id = ?`).run(nextStatus, ts, ex.job_id, ex.company_id);
      await saveWorkflowEvent(ex.company_id, ex.job_id, 'appointment_updated', 'voltooid', 'Planner wijzigde afspraak via kalender.', { appointment_id: req.params.id, start_iso: startIso, end_iso: endIso }, null, tx);
    }
    return { status: 'ok' as const, companyId: ex.company_id, title: ex.title, startIso, nextStatus };
  });
  if (result.status === 'missing') return res.status(404).json({ error: 'Afspraak niet gevonden.' });
  if (result.status === 'photo') return res.status(409).json({ error: 'Voeg eerst een werffoto toe om de installatieroute te documenteren.', code: 'SITE_PHOTO_REQUIRED' });
  if (result.status === 'conflict') return res.status(409).json({ error: `Dubbele boeking geweigerd: geselecteerde technieker werkt al aan "${result.other.title}" (${result.other.start_iso.slice(11, 16)}–${result.other.end_iso.slice(11, 16)}).` });
  await logActivity(result.companyId, 'Planner', `Afspraak bijgewerkt (${result.nextStatus})`, 'appointment', req.params.id, `${result.title} → ${result.startIso.slice(0, 16)}`);
  res.json(mapAppointment(await db.prepare(`SELECT * FROM appointments WHERE id = ? AND company_id = ?`).get(req.params.id, result.companyId)));
});

apiRouter.delete('/appointments/:id', async (req: Request, res: Response) => {
  const ex = await db.prepare(`SELECT * FROM appointments WHERE id = ?`).get(req.params.id) as any;
  if (ex) {
    await db.prepare(`DELETE FROM appointments WHERE id = ?`).run(req.params.id);
    await db.prepare(`UPDATE jobs SET planning_status = 'ongepland', updated_at = ? WHERE id = ?`).run(nowIso(), ex.job_id);
  }
  res.json({ ok: true });
});

// ---------------- EXCEPTIONS ----------------
apiRouter.get('/exceptions', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const jobId = String(req.query.jobId || '');
  const rows = jobId
    ? await db.prepare(`SELECT e.*, j.reference_code, j.customer_name FROM exceptions e LEFT JOIN jobs j ON e.job_id = j.id WHERE e.company_id = ? AND e.job_id = ? ORDER BY e.created_at DESC`).all(companyId, jobId) as any[]
    : await db.prepare(`SELECT e.*, j.reference_code, j.customer_name FROM exceptions e LEFT JOIN jobs j ON e.job_id = j.id WHERE e.company_id = ? ORDER BY e.created_at DESC`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, reasons: safeJsonParse(r.reasons_json, []) })));
});

apiRouter.post('/exceptions/:id/resolve', async (req: Request, res: Response) => {
  const { resolution_notes } = req.body || {};
  const ts = nowIso();
  const ex = await db.prepare(`SELECT * FROM exceptions WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Uitzondering niet gevonden.' });
  await db.prepare(`UPDATE exceptions SET status = 'opgelost', resolution_notes = ?, resolved_at = ? WHERE id = ?`).run(resolution_notes || 'Opgelost door planner', ts, req.params.id);
  await db.prepare(`UPDATE jobs SET planning_status = 'ongepland', updated_at = ? WHERE id = ? AND planning_status = 'uitzondering'`).run(ts, ex.job_id);
  res.json({ ok: true });
});

// ---------------- SELF-LEARNING METRICS ----------------
apiRouter.get('/self-learning/metrics', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const usage = await db.prepare(`SELECT * FROM ai_usage_logs WHERE company_id = ? ORDER BY created_at DESC LIMIT 100`).all(companyId) as any[];
  const cacheRows = await db.prepare(`SELECT cache_type, model, hit_count, created_at FROM ai_cache WHERE company_id = ?`).all(companyId) as any[];
  const knowledge = (await db.prepare(`SELECT * FROM knowledge_items WHERE company_id = ? ORDER BY updated_at DESC`).all(companyId) as any[]).map(mapKnowledge);

  const bySource = {
    lokale_kennis: usage.filter((u) => u.source_type === 'lokale_kennis').length,
    gevalideerde_analyse: usage.filter((u) => u.source_type === 'gevalideerde_analyse').length,
    deterministische_regels: usage.filter((u) => u.source_type === 'deterministische_regels').length,
    codex_cli: usage.filter((u) => u.source_type === 'codex_cli').length,
    openai_api: usage.filter((u) => u.source_type === 'openai_api').length,
    handmatige_invoer: usage.filter((u) => u.source_type === 'handmatige_invoer').length,
  };

  res.json({
    usage,
    cache_entries: cacheRows.length,
    total_cache_hits: cacheRows.reduce((s, c) => s + Number(c.hit_count || 0), 0),
    knowledge_count: knowledge.length,
    by_source: bySource,
    total_cost_eur: Number(usage.reduce((s, u) => s + Number(u.estimated_cost_eur || 0), 0).toFixed(4)),
  });
});

// ---------------- IMPORT CENTER (UNIVERSELE TABEL-IMPORTER) ----------------
const IMPORT_TARGET_FIELDS: Record<string, { value: string; label: string; required?: boolean }[]> = {
  jobs: [
    { value: 'reference_code', label: 'Referentiecode' },
    { value: 'customer_name', label: 'Klantnaam *', required: true },
    { value: 'customer_email', label: 'E-mail' },
    { value: 'customer_phone', label: 'Telefoon' },
    { value: 'installation_address', label: 'Installatieadres' },
    { value: 'postal_code', label: 'Postcode' },
    { value: 'city', label: 'Gemeente' },
    { value: 'description', label: 'Omschrijving' },
    { value: 'product_name', label: 'Toestel / Productnaam' },
    { value: 'indoor_unit_count', label: 'Aantal binnenunits (BU)' },
    { value: 'outdoor_unit_count', label: 'Aantal buitenunits' },
    { value: 'estimated_duration_minutes', label: 'Geschatte duur (min / uren)' },
    { value: 'suggested_team_size', label: 'Ploegsterkte (pers.)' },
    { value: 'required_skills', label: 'Vereiste competenties (komma)' },
    { value: 'customer_preferences', label: 'Klantvoorkeuren' },
    { value: 'priority', label: 'Prioriteit (normaal/hoog/dringend)' },
    { value: '__extra__', label: '+ Extra kolom in omschrijving bewaren' },
  ],
  technicians: [
    { value: 'name', label: 'Naam *', required: true },
    { value: 'employment_type', label: 'Statuut (werknemer/onderaannemer)' },
    { value: 'main_warehouse', label: 'Hoofdmagazijn (naam)' },
    { value: 'start_location', label: 'Startlocatie' },
    { value: 'availability_notes', label: 'Beschikbaarheid / starturen' },
    { value: 'operational_restrictions', label: 'Regio, unitlimiet of planningsrestricties' },
    { value: 'skills', label: 'Competenties (komma)' },
    { value: 'supported_brands', label: 'Ondersteunde merken' },
    { value: 'daily_capacity_hours', label: 'Dagcapaciteit (u)' },
    { value: 'experience_years', label: 'Ervaring (jaren)' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Extra kolom in notities bewaren' },
  ],
  teams: [
    { value: 'name', label: 'Teamnaam *', required: true },
    { value: 'team_type', label: 'Teamtype (vast/dynamisch)' },
    { value: 'lead_technician', label: 'Teamleider (naam)' },
    { value: 'member_names', label: 'Leden (namen, komma)' },
    { value: 'base_warehouse', label: 'Basismagazijn (naam)' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Extra kolom in notities bewaren' },
  ],
  devices: [
    { value: 'brand', label: 'Merk *', required: true },
    { value: 'model', label: 'Model *', required: true },
    { value: 'product_category', label: 'Productcategorie' },
    { value: 'unit_type', label: 'Unittype (binnenunit/buitenunit/set)' },
    { value: 'split_type', label: 'Split-type (single-split/multi-split)' },
    { value: 'capacity_kw', label: 'Vermogen (kW)' },
    { value: 'dimensions', label: 'Afmetingen' },
    { value: 'weight_kg', label: 'Gewicht (kg)' },
    { value: 'historical_duration_minutes', label: 'Installatieduur (min / uren)' },
    { value: 'required_skills', label: 'Vereiste competenties' },
    { value: '__extra__', label: '+ Extra kolom negeren/bijhouden' },
  ],
  warehouses: [
    { value: 'name', label: 'Magazijnnaam *', required: true },
    { value: 'address', label: 'Adres' },
    { value: 'postal_code', label: 'Postcode' },
    { value: 'city', label: 'Gemeente' },
    { value: 'opening_hours', label: 'Openingsuren' },
    { value: 'logistics_notes', label: 'Logistieke info' },
    { value: '__extra__', label: '+ Extra kolom in logistieke info bewaren' },
  ],
  vehicles: [
    { value: 'name', label: 'Voertuignaam *', required: true },
    { value: 'license_plate', label: 'Nummerplaat' },
    { value: 'vehicle_type', label: 'Voertuigtype' },
    { value: 'home_warehouse', label: 'Magazijn (naam)' },
    { value: 'assigned_technician', label: 'Toegewezen technieker (naam)' },
    { value: 'has_ladder_rack', label: 'Ladderrek (ja/nee)' },
    { value: 'payload_kg', label: 'Laadvermogen (kg)' },
    { value: 'status', label: 'Status' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Extra kolom in notities bewaren' },
  ],
  tools: [
    { value: 'name', label: 'Gereedschapsnaam *', required: true },
    { value: 'category', label: 'Categorie' },
    { value: 'serial_number', label: 'Serienummer' },
    { value: 'warehouse', label: 'Magazijn (naam)' },
    { value: 'requires_certification', label: 'Attest vereist (ja/nee)' },
    { value: 'status', label: 'Status' },
    { value: 'notes', label: 'Notities' },
    { value: '__extra__', label: '+ Extra kolom in notities bewaren' },
  ],
};

const IMPORT_SYNONYMS: Record<string, string[]> = {
  name: ['naam', 'name', 'technieker', 'magazijn', 'volledige naam', 'voornaam', 'achternaam', 'familienaam', 'teamnaam', 'voertuig', 'gereedschap', 'artikelnaam', 'benaming', 'omschrijving_kort'],
  employment_type: ['type', 'statuut', 'dienstverband', 'employment_type', 'contract', 'rol'],
  main_warehouse: ['hoofdmagazijn', 'magazijn', 'vestiging', 'depot', 'main_warehouse', 'standplaats'],
  base_warehouse: ['basismagazijn', 'magazijn', 'vestiging', 'depot', 'base_warehouse'],
  home_warehouse: ['magazijn', 'vestiging', 'depot', 'standplaats', 'home_warehouse'],
  warehouse: ['magazijn', 'vestiging', 'depot', 'warehouse', 'locatie'],
  start_location: ['startlocatie', 'vertreklocatie', 'vertrekplaats', 'woonplaats', 'stad', 'postcode', 'start_location'],
  availability_notes: ['start uur', 'startuur', 'starttijd', 'werkuren', 'beschikbaarheid', 'availability_notes'],
  operational_restrictions: ['aantal units', 'unitlimiet', 'regio', "regio's", 'regios', 'operationele beperkingen', 'operational_restrictions', 'allowed_regions', 'emergency_only_regions'],
  skills: ['competenties', 'vaardigheden', 'skills', 'certificaten', 'diploma', 'kwalificaties'],
  supported_brands: ['merken', 'supported_brands', 'brands', 'fabrikanten'],
  daily_capacity_hours: ['dagcapaciteit', 'uren', 'capaciteit', 'daily_capacity_hours', 'werkuren'],
  experience_years: ['ervaring', 'jaren', 'experience_years', 'anciënniteit', 'ancienniteit'],
  brand: ['merk', 'brand', 'fabrikant', 'manufacturer'],
  model: ['model', 'type', 'referentie', 'artikelcode', 'serie'],
  product_category: ['categorie', 'product_category', 'productgroep', 'groep'],
  unit_type: ['unittype', 'unit_type', 'binnen_buiten', 'uitvoering'],
  split_type: ['splittype', 'split_type', 'split', 'systeem'],
  capacity_kw: ['vermogen', 'kw', 'capacity_kw', 'koelvermogen'],
  dimensions: ['afmetingen', 'dimensions', 'formaat', 'maten'],
  weight_kg: ['gewicht', 'weight_kg', 'kg', 'massa'],
  historical_duration_minutes: ['duur', 'installatieduur', 'minuten', 'historical_duration_minutes', 'normtijd', 'uren'],
  reference_code: ['referentie', 'ref', 'nummer', 'ordernummer', 'order', 'werkbon', 'bon', 'dossier', 'dossiernummer', 'offerte', 'factuur', 'reference_code', 'projectcode', 'job_id'],
  customer_name: ['klant', 'klantnaam', 'opdrachtgever', 'bedrijf', 'firma', 'customer_name', 'customer', 'client', 'naam', 'voornaam', 'achternaam', 'contactpersoon', 'werfnaam'],
  customer_email: ['email', 'e-mail', 'mail', 'customer_email'],
  customer_phone: ['telefoon', 'gsm', 'mobiel', 'telefoonnummer', 'tel.', 'phone', 'mobile', 'customer_phone'],
  installation_address: ['adres', 'straat', 'straatnaam', 'huisnummer', 'werfadres', 'installatieadres', 'installation_address', 'address', 'street', 'rue'],
  postal_code: ['postcode', 'postal_code', 'zip', 'postnr'],
  city: ['gemeente', 'stad', 'plaats', 'woonplaats', 'city', 'ville', 'localiteit'],
  description: ['omschrijving', 'beschrijving', 'description', 'opmerking', 'toelichting', 'werkzaamheden', 'taak', 'opdracht'],
  indoor_unit_count: ['binnenunits', 'bu', 'aantal_bu', 'aantal bu', 'indoor_unit_count', 'aantal binnenunits'],
  outdoor_unit_count: ['buitenunits', 'aantal buitenunits', 'outdoor_unit_count'],
  estimated_duration_minutes: ['duur', 'minuten', 'geschatte duur', 'uren', 'aantal uren', 'werkduur', 'tijd', 'estimated_duration_minutes', 'duration'],
  required_skills: ['competenties', 'vaardigheden', 'skills', 'vereiste_competenties', 'required_skills', 'certificaat'],
  suggested_team_size: ['ploeg', 'ploegsterkte', 'team_size', 'personen', 'aantal personen', 'suggested_team_size', 'techniekers'],
  customer_preferences: ['voorkeur', 'voorkeuren', 'preferences', 'tijdslot', 'afspraak', 'customer_preferences', 'datum', 'planningdatum', 'gewenste datum'],
  priority: ['prioriteit', 'priority', 'urgentie', 'spoed'],
  product_name: ['toestel', 'product', 'model', 'airco', 'warmtepomp', 'artikel', 'product_name', 'type toestel'],
  address: ['adres', 'straat', 'address', 'straatnaam'],
  opening_hours: ['openingsuren', 'uren', 'opening_hours'],
  logistics_notes: ['logistiek', 'notities', 'logistics_notes', 'opmerkingen'],
  notes: ['opmerkingen', 'notities', 'notes', 'extra', 'extra info', 'opmerking', 'source_name', 'do_not_schedule', 'refrigerant_technical_work'],
  team_type: ['teamtype', 'team_type', 'type'],
  lead_technician: ['teamleider', 'leider', 'chef', 'lead', 'hoofdtechnieker', 'lead_technician'],
  member_names: ['leden', 'techniekers', 'members', 'ploegleden', 'member_names'],
  license_plate: ['nummerplaat', 'kenteken', 'plaat', 'license_plate'],
  vehicle_type: ['voertuigtype', 'type', 'vehicle_type', 'categorie'],
  assigned_technician: ['technieker', 'bestuurder', 'chauffeur', 'assigned_technician'],
  has_ladder_rack: ['ladderrek', 'dakdrager', 'ladder', 'has_ladder_rack'],
  payload_kg: ['laadvermogen', 'kg', 'payload', 'payload_kg'],
  status: ['status', 'staat', 'beschikbaarheid'],
  category: ['categorie', 'category', 'groep', 'type'],
  serial_number: ['serienummer', 'serial', 'serial_number', 'code', 'inventarisnummer'],
  requires_certification: ['attest', 'certificaat', 'keuring', 'requires_certification'],
};

function normalizeHeaderToken(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\-./()+]+/g, ' ')
    .trim()
    .toLowerCase();
}

function detectColumnMapping(headers: string[], entityType: string): Record<string, string> {
  const allowed = (IMPORT_TARGET_FIELDS[entityType] || []).map((f) => f.value).filter((v) => v !== '__extra__');
  const mapping: Record<string, string> = {};
  const multiAllowed = new Set(['name', 'customer_name', 'installation_address', 'description', 'notes', 'logistics_notes', 'availability_notes', 'operational_restrictions']);

  for (const h of headers) {
    const clean = normalizeHeaderToken(h);
    if (!clean) continue;

    let bestField = '';
    let bestScore = 0;

    for (const field of allowed) {
      const syns = IMPORT_SYNONYMS[field] || [field];
      for (const s of syns) {
        const sNorm = normalizeHeaderToken(s);
        let score = 0;
        if (clean === sNorm) {
          score = 100;
        } else if (sNorm.length > 3 && clean.includes(sNorm)) {
          score = 70 + sNorm.length;
        } else if (clean.length > 3 && sNorm.includes(clean)) {
          score = 50 + clean.length;
        }
        if (score > bestScore) {
          if (!Object.values(mapping).includes(field) || multiAllowed.has(field)) {
            bestScore = score;
            bestField = field;
          }
        }
      }
    }

    if (bestField && bestScore >= 50) {
      mapping[h] = bestField;
    }
  }
  return mapping;
}

function deduplicateHeaders(rawHeaders: string[]): string[] {
  const counts = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = String(raw ?? '').replace(/\s+/g, ' ').trim() || `Kolom ${idx + 1}`;
    const prev = counts.get(base) || 0;
    counts.set(base, prev + 1);
    return prev === 0 ? base : `${base} (${prev + 1})`;
  });
}

function detectBestHeaderRowIndex(matrix: string[][], entityType: string): number {
  const maxScan = Math.min(matrix.length, 15);
  let bestIdx = 0;
  let bestScore = -1;
  const allSyns = new Set<string>();
  for (const f of IMPORT_TARGET_FIELDS[entityType] || []) {
    for (const s of IMPORT_SYNONYMS[f.value] || [f.value]) {
      allSyns.add(normalizeHeaderToken(s));
    }
  }

  for (let i = 0; i < maxScan; i++) {
    const row = (matrix[i] || []).map((c) => String(c ?? '').trim());
    const nonEmpty = row.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    // Penalize pure numeric/date rows or single-cell title rows
    const textCells = nonEmpty.filter((c) => /[a-zA-ZÀ-ÿ]/.test(c) && c.length <= 45);
    const uniqueRatio = new Set(nonEmpty.map((c) => c.toLowerCase())).size / nonEmpty.length;
    let synHits = 0;
    for (const cell of nonEmpty) {
      const norm = normalizeHeaderToken(cell);
      for (const s of allSyns) {
        if (norm === s || (s.length > 3 && norm.includes(s))) {
          synHits++;
          break;
        }
      }
    }

    const score = nonEmpty.length * 3 + textCells.length * 2 + synHits * 12 + (uniqueRatio === 1 ? 4 : 0) - (nonEmpty.length === 1 ? 15 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function matrixToTable(matrix: string[][], headerRowIdx: number, entityType = ''): { headers: string[]; rows: Record<string, string>[] } {
  if (matrix.length === 0) return { headers: [], rows: [] };
  const safeIdx = Math.max(0, Math.min(headerRowIdx, matrix.length - 1));
  const rawHeaderRow = matrix[safeIdx] || [];
  const maxCols = Math.max(
    rawHeaderRow.length,
    ...matrix.slice(safeIdx + 1, safeIdx + 30).map((r) => r.length)
  );
  const paddedHeaderRow = Array.from({ length: maxCols }, (_, i) => String(rawHeaderRow[i] ?? '').trim());
  // Trim trailing completely empty columns across header + sample rows
  let lastUsedCol = paddedHeaderRow.length - 1;
  while (lastUsedCol > 0) {
    const hasAny =
      paddedHeaderRow[lastUsedCol] ||
      matrix.slice(safeIdx + 1, safeIdx + 30).some((r) => String(r[lastUsedCol] ?? '').trim() !== '');
    if (hasAny) break;
    lastUsedCol--;
  }
  const headers = deduplicateHeaders(paddedHeaderRow.slice(0, lastUsedCol + 1));
  const rows: Record<string, string>[] = [];
  let currentGroup = '';
  const headerTokens = new Set(headers.map(normalizeHeaderToken).filter(Boolean));
  for (let rIdx = safeIdx + 1; rIdx < matrix.length; rIdx++) {
    const r = matrix[rIdx] || [];
    const cells = r.slice(0, headers.length).map((v) => String(v ?? '').trim());
    const nonEmptyCells = cells.filter(Boolean);
    if (!nonEmptyCells.length) continue;

    // Excel exports often repeat the same header after each merged section. Treat
    // those rows as section boundaries instead of importing them as fake people.
    const headerHits = cells.filter((v) => headerTokens.has(normalizeHeaderToken(v))).length;
    if (headerHits >= Math.max(2, Math.ceil(nonEmptyCells.length * 0.6))) continue;

    // Keep merged group labels with the following technician rows. This preserves
    // depot/contract/crew context from grouped worksheets in the imported notes.
    if (entityType === 'technicians' && nonEmptyCells.length === 1 && cells.indexOf(nonEmptyCells[0]) <= 1) {
      currentGroup = nonEmptyCells[0];
      continue;
    }
    const obj: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((h, cIdx) => {
      const val = String(r[cIdx] ?? '').trim();
      if (val) hasValue = true;
      obj[h] = val;
    });
    if (hasValue) {
      if (entityType === 'technicians' && currentGroup) obj.__import_group = currentGroup;
      rows.push(obj);
    }
  }
  return { headers, rows };
}

function parseDelimitedMatrix(rawText: string, requestedDelimiter?: string): { matrix: string[][]; delimiter: string } {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { matrix: [], delimiter: ';' };

  // Support HTML <table> copy-pasted from Excel/Web
  if (/<table[\s>]/i.test(cleaned) && /<t[dh][\s>]/i.test(cleaned)) {
    const rowMatches = cleaned.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const matrix: string[][] = rowMatches
      .map((tr) => {
        const cellMatches = tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || [];
        return cellMatches.map((cell) =>
          cell
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/\s+/g, ' ')
            .trim()
        );
      })
      .filter((r) => r.some(Boolean));
    return { matrix, delimiter: 'html' };
  }

  // Support Markdown pipe tables
  const rawLines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length >= 2 && rawLines[0].trim().startsWith('|') && /^\|?[\s:|-]+\|/.test(rawLines[1].trim())) {
    const matrix = rawLines
      .filter((_, idx) => idx !== 1)
      .map((line) =>
        line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      );
    return { matrix, delimiter: '|' };
  }

  // Auto-detect delimiter across first 5 lines (\t, ;, ,, |)
  let actualDelimiter = (requestedDelimiter || '').trim();
  if (requestedDelimiter === '\t' || requestedDelimiter === '\\t') actualDelimiter = '\t';
  if (!actualDelimiter) {
    const sample = rawLines.slice(0, 8);
    const candidates = ['\t', ';', ',', '|'];
    let bestDelim = ';';
    let bestScore = -1;
    for (const d of candidates) {
      const counts = sample.map((l) => l.split(d).length - 1);
      const total = counts.reduce((a, b) => a + b, 0);
      const nonZero = counts.filter((c) => c > 0).length;
      if (total > 0) {
        const score = total + nonZero * 3;
        if (score > bestScore) {
          bestScore = score;
          bestDelim = d;
        }
      }
    }
    actualDelimiter = bestDelim;
  }

  // RFC-compliant multi-line CSV/TSV parser
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === actualDelimiter && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) matrix.push(row);

  return { matrix, delimiter: actualDelimiter };
}

function splitBelgianPostalCity(rawPostal: string, rawCity: string, rawAddress: string): {
  postal_code: string;
  city: string;
} {
  let postal = rawPostal.trim();
  let city = rawCity.trim();
  if (!postal && city) {
    const m = city.match(/^(\d{4})\s+(.+)$/);
    if (m) {
      postal = m[1];
      city = m[2].trim();
    }
  }
  if (!postal && rawAddress) {
    const m = rawAddress.match(/\b(\d{4})\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s-]{1,30})$/);
    if (m) {
      postal = m[1];
      if (!city) city = m[2].trim();
    }
  }
  return { postal_code: postal, city };
}

function parseFlexibleNumber(raw: string): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const cleaned = s.replace(/[^\d,.-]/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDurationMinutes(raw: string, sourceHeaderHint = ''): number | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  // Formats like "4u30", "4u", "4:30", "4h30"
  const hm = s.match(/^(\d{1,2})\s*[uh:]\s*(\d{1,2})?$/);
  if (hm) {
    const h = Number(hm[1]);
    const m = hm[2] ? Number(hm[2]) : 0;
    return h * 60 + m;
  }
  const num = parseFlexibleNumber(s);
  if (num === null) return null;
  const looksLikeHours =
    /\b(uur|uren|hour|hours|u|h)\b/i.test(sourceHeaderHint) || /\b(uur|uren|u|h)\b/i.test(s);
  if (looksLikeHours && num > 0 && num <= 24) {
    return Math.round(num * 60);
  }
  return Math.round(num);
}

function parseFlexibleBoolean(raw: string): boolean {
  return /^(1|ja|yes|true|waar|x|v|ok|vereist)$/i.test(String(raw || '').trim());
}

apiRouter.post('/import/parse', async (req: Request, res: Response) => {
  try {
    const {
      company_id,
      entity_type,
      filename,
      format,
      text_content,
      base64_data,
      delimiter,
      sheet_name,
      header_row_index,
    } = req.body || {};
    if (!company_id || !entity_type) return res.status(400).json({ error: 'company_id en entity_type zijn verplicht.' });

    let headers: string[] = [];
    let rows: Record<string, any>[] = [];
    let sheetNames: string[] = [];
    let selectedSheet = '';
    let detectedHeaderRow = 0;
    let detectedDelimiter: string | null = null;
    let rawPreviewRows: string[][] = [];

    if ((format === 'excel' || /\.(xlsx|xls|xlsm|xlsb|ods)$/i.test(String(filename || ''))) && base64_data) {
      const buf = Buffer.from(base64_data, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer', cellDates: false });
      sheetNames = wb.SheetNames || [];
      if (sheetNames.length === 0) {
        return res.status(400).json({ error: 'Het Excel-/ODS-bestand bevat geen werkbladen.' });
      }
      // Choose requested sheet, or sheet matching entity_type, or sheet with most rows
      selectedSheet =
        (sheet_name && sheetNames.includes(sheet_name) ? sheet_name : '') ||
        sheetNames.find((s) => s.toLowerCase().includes(entity_type === 'jobs' ? 'opdracht' : entity_type)) ||
        sheetNames.reduce((best, cur) => {
          const curRows = XLSX.utils.sheet_to_json(wb.Sheets[cur], { header: 1 }).length;
          const bestRows = XLSX.utils.sheet_to_json(wb.Sheets[best], { header: 1 }).length;
          return curRows > bestRows ? cur : best;
        }, sheetNames[0]);

      const ws = wb.Sheets[selectedSheet];
      const matrix = (XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: false }) as any[][]).map((r) =>
        (Array.isArray(r) ? r : []).map((cell) => String(cell ?? '').trim())
      );
      rawPreviewRows = matrix.slice(0, 12);
      detectedHeaderRow =
        typeof header_row_index === 'number' && header_row_index >= 0
          ? header_row_index
          : detectBestHeaderRowIndex(matrix, entity_type);
      const table = matrixToTable(matrix, detectedHeaderRow, entity_type);
      headers = table.headers;
      rows = table.rows;
    } else if (format === 'json' && text_content) {
      const parsed = JSON.parse(text_content);
      if (Array.isArray(parsed)) {
        rows = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const arrayVal =
          parsed[entity_type] ||
          parsed.items ||
          parsed.data ||
          parsed.rows ||
          Object.values(parsed).find((v) => Array.isArray(v));
        rows = Array.isArray(arrayVal) ? arrayVal : [parsed];
      }
      rows = rows.map((r) => {
        if (!r || typeof r !== 'object') return { waarde: String(r ?? '') };
        const flat: Record<string, any> = {};
        for (const [k, v] of Object.entries(r)) {
          flat[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
        }
        return flat;
      });
      headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    } else {
      const { matrix, delimiter: detDelim } = parseDelimitedMatrix(String(text_content || ''), delimiter);
      detectedDelimiter = detDelim;
      rawPreviewRows = matrix.slice(0, 12);
      detectedHeaderRow =
        typeof header_row_index === 'number' && header_row_index >= 0
          ? header_row_index
          : detectBestHeaderRowIndex(matrix, entity_type);
      const table = matrixToTable(matrix, detectedHeaderRow, entity_type);
      headers = table.headers;
      rows = table.rows;
    }

    const suggestedMapping = detectColumnMapping(headers, entity_type);
    res.json({
      filename,
      headers,
      rows: rows.slice(0, 1500),
      total_rows: rows.length,
      suggestedMapping,
      sheet_names: sheetNames,
      selected_sheet: selectedSheet || null,
      detected_header_row: detectedHeaderRow,
      detected_delimiter: detectedDelimiter,
      raw_preview_rows: rawPreviewRows,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Bestand of tabel kon niet geparseerd worden.' });
  }
});

apiRouter.post('/import/suggest-mapping', async (req: Request, res: Response) => {
  try {
    const { company_id, entity_type, headers, sample_rows } = req.body || {};
    if (!company_id || !entity_type || !Array.isArray(headers)) {
      return res.status(400).json({ error: 'Onvolledige gegevens voor AI-kolomherkenning.' });
    }
    const allowedFields = IMPORT_TARGET_FIELDS[entity_type] || [];
    const aiMapping = await suggestImportColumnMappingWithCodex({
      companyId: company_id,
      entityType: entity_type,
      headers,
      sampleRows: Array.isArray(sample_rows) ? sample_rows : [],
      allowedFields,
    });
    res.json({ mapping: aiMapping });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Codex AI-kolomherkenning niet beschikbaar.' });
  }
});

apiRouter.post('/import/commit', async (req: Request, res: Response) => {
  const { company_id, entity_type, filename, rows, mapping, source_type } = req.body || {};
  if (!company_id || !entity_type || !Array.isArray(rows) || !mapping) {
    return res.status(400).json({ error: 'Onvolledige importgegevens.' });
  }

  const ts = nowIso();
  const warnings: string[] = [];
  let imported = 0;
  let duplicates = 0;
  let skipped = 0;
  let nextTechnicianColorIndex = 0;
  if (entity_type === 'technicians') {
    const existing = await db.prepare('SELECT COUNT(*) AS total FROM technicians WHERE company_id = ?').get<{ total: number }>(company_id);
    nextTechnicianColorIndex = Number(existing?.total || 0);
  }
  const src: ResultSourceType = source_type || 'csv_import';

  // Supports mapping multiple source columns into the same target field (e.g. Voornaam + Achternaam)
  const getMapped = (row: Record<string, any>, targetField: string): string => {
    const parts: string[] = [];
    for (const [col, target] of Object.entries(mapping)) {
      if (target === targetField) {
        const val = String(row[col] ?? '').trim();
        if (val) parts.push(val);
      }
    }
    return parts.join(' ');
  };

  const getMappedSourceHeader = (targetField: string): string => {
    for (const [col, target] of Object.entries(mapping)) {
      if (target === targetField) return col;
    }
    return '';
  };

  const getMappedLabeled = (row: Record<string, any>, targetField: string): string => {
    return Object.entries(mapping)
      .filter(([, target]) => target === targetField)
      .map(([col]) => {
        const val = String(row[col] ?? '').trim();
        const token = normalizeHeaderToken(col);
        const label = token === 'allowed regions' ? "Regio's"
          : token === 'emergency only regions' ? "Alleen spoed in regio's"
            : col;
        return val ? `${label}: ${val}` : '';
      })
      .filter(Boolean)
      .join(' · ');
  };

  const getExtraNotes = (row: Record<string, any>): string => {
    const extraParts: string[] = [];
    for (const [col, target] of Object.entries(mapping)) {
      if (target === '__extra__') {
        const val = String(row[col] ?? '').trim();
        if (val) extraParts.push(`${col}: ${val}`);
      }
    }
    return extraParts.join(' | ');
  };

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const extraInfo = getExtraNotes(r);

    if (entity_type === 'technicians') {
      const name = getMapped(r, 'name');
      if (!name) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (naam ontbreekt).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM technicians WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
        .get(company_id, name);
      if (dup) {
        duplicates++;
        warnings.push(`Rij ${idx + 1}: "${name}" bestaat al (duplicaat overgeslagen).`);
        continue;
      }
      const skillsStr = getMapped(r, 'skills');
      const brandsStr = getMapped(r, 'supported_brands');
      const capNum = parseFlexibleNumber(getMapped(r, 'daily_capacity_hours'));
      const expNum = parseFlexibleNumber(getMapped(r, 'experience_years'));
      const mainWhName = getMapped(r, 'main_warehouse');
      let mainWhId: string | null = null;
      if (mainWhName) {
        const whRow = await db
          .prepare(`SELECT id FROM warehouses WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
          .get(company_id, mainWhName) as { id: string } | undefined;
        mainWhId = whRow?.id || null;
      }
      const planningDetails = getMappedLabeled(r, 'operational_restrictions');
      const combinedNotes = [
        getMapped(r, 'notes'),
        extraInfo,
        r.__import_group ? `Excel-groep: ${String(r.__import_group).trim()}` : '',
      ].filter(Boolean).join('\n');
      const calendarColor = technicianCalendarColorAt(nextTechnicianColorIndex);
      await db.prepare(`
        INSERT INTO technicians (id, company_id, name, calendar_color, employment_type, main_warehouse_id, start_location, working_hours_json, availability_notes, operational_restrictions, skills_json, supported_brands_json, daily_capacity_hours, experience_years, notes, validation_status, source, archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'te_controleren', ?, 0, ?, ?)
      `).run(
        uid('tech'),
        company_id,
        name,
        calendarColor,
        /onderaan/i.test(getMapped(r, 'employment_type')) ? 'onderaannemer' : 'werknemer',
        mainWhId,
        getMapped(r, 'start_location'),
        JSON.stringify(DEFAULT_WORKING_HOURS),
        getMapped(r, 'availability_notes'),
        planningDetails,
        JSON.stringify(skillsStr ? skillsStr.split(/[,;/]/).map((s) => s.trim()).filter(Boolean) : []),
        JSON.stringify(brandsStr ? brandsStr.split(/[,;/]/).map((s) => s.trim()).filter(Boolean) : []),
        capNum,
        expNum,
        combinedNotes,
        src,
        ts,
        ts
      );
      imported++;
      nextTechnicianColorIndex++;
    } else if (entity_type === 'teams') {
      const name = getMapped(r, 'name');
      if (!name) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (teamnaam ontbreekt).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM teams WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
        .get(company_id, name);
      if (dup) {
        duplicates++;
        continue;
      }
      const whName = getMapped(r, 'base_warehouse');
      const whRow = whName
        ? (await db.prepare(`SELECT id FROM warehouses WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`).get(company_id, whName) as any)
        : null;
      const leadName = getMapped(r, 'lead_technician');
      const leadRow = leadName
        ? (await db.prepare(`SELECT id FROM technicians WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`).get(company_id, leadName) as any)
        : null;
      const memberNames = getMapped(r, 'member_names')
        .split(/[,;/]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const memberIds: string[] = [];
      for (const mn of memberNames) {
        const tRow = await db
          .prepare(`SELECT id FROM technicians WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
          .get(company_id, mn) as any;
        if (tRow?.id) memberIds.push(tRow.id);
      }
      const combinedNotes = [getMapped(r, 'notes'), extraInfo].filter(Boolean).join('\n');
      await db.prepare(`
        INSERT INTO teams (id, company_id, name, team_type, member_ids_json, lead_technician_id, base_warehouse_id, notes, validation_status, source, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'te_controleren', ?, 0, ?)
      `).run(
        uid('team'),
        company_id,
        name,
        /dynam/i.test(getMapped(r, 'team_type')) ? 'dynamisch' : 'vast',
        JSON.stringify(memberIds),
        leadRow?.id || null,
        whRow?.id || null,
        combinedNotes,
        src,
        ts
      );
      imported++;
    } else if (entity_type === 'devices') {
      let brand = getMapped(r, 'brand');
      let model = getMapped(r, 'model');
      if (brand && !model) {
        model = brand;
        brand = 'Onbekend';
      } else if (!brand && model) {
        const parts = model.split(/\s+/);
        brand = parts.length > 1 ? parts[0] : 'Onbekend';
      }
      if (!brand || !model) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (merk en model ontbreken).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM devices WHERE company_id = ? AND LOWER(brand) = LOWER(?) AND LOWER(model) = LOWER(?) AND archived = 0`)
        .get(company_id, brand, model);
      if (dup) {
        duplicates++;
        continue;
      }
      const durMin = parseDurationMinutes(
        getMapped(r, 'historical_duration_minutes'),
        getMappedSourceHeader('historical_duration_minutes')
      );
      const reqSkills = getMapped(r, 'required_skills')
        .split(/[,;/]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await db.prepare(`
        INSERT INTO devices (id, company_id, brand, model, product_category, unit_type, split_type, capacity_kw, dimensions, weight_kg, required_skills_json, historical_duration_minutes, validation_status, source, archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'te_controleren', ?, 0, ?, ?)
      `).run(
        uid('dev'),
        company_id,
        brand,
        model,
        getMapped(r, 'product_category') || 'Airco',
        /buiten/i.test(getMapped(r, 'unit_type'))
          ? 'buitenunit'
          : /set/i.test(getMapped(r, 'unit_type'))
            ? 'set'
            : 'binnenunit',
        /multi/i.test(getMapped(r, 'split_type'))
          ? 'multi-split'
          : /single/i.test(getMapped(r, 'split_type'))
            ? 'single-split'
            : 'onbekend',
        parseFlexibleNumber(getMapped(r, 'capacity_kw')),
        getMapped(r, 'dimensions'),
        parseFlexibleNumber(getMapped(r, 'weight_kg')),
        JSON.stringify(reqSkills),
        durMin,
        src,
        ts,
        ts
      );
      imported++;
    } else if (entity_type === 'jobs') {
      const rawAddress = getMapped(r, 'installation_address');
      const rawRef = getMapped(r, 'reference_code');
      const rawDesc = getMapped(r, 'description');
      let customer = getMapped(r, 'customer_name');
      if (!customer) {
        if (rawAddress) customer = `Werf ${rawAddress}`;
        else if (rawRef) customer = `Klant ${rawRef}`;
        else if (rawDesc) customer = rawDesc.slice(0, 48);
      }
      if (!customer) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (lege rij zonder klant, adres of referentie).`);
        continue;
      }
      const ref = rawRef || `IMP-${Date.now().toString().slice(-4)}-${idx + 1}`;
      const dup = await db.prepare(`SELECT id FROM jobs WHERE company_id = ? AND reference_code = ?`).get(company_id, ref);
      if (dup) {
        duplicates++;
        warnings.push(`Rij ${idx + 1}: referentie "${ref}" bestaat al (duplicaat overgeslagen).`);
        continue;
      }
      const { postal_code, city } = splitBelgianPostalCity(getMapped(r, 'postal_code'), getMapped(r, 'city'), rawAddress);
      const reqSkillsRaw = getMapped(r, 'required_skills');
      const reqSkills = reqSkillsRaw ? reqSkillsRaw.split(/[,;/]/).map((s) => s.trim()).filter(Boolean) : [];
      const teamSize = parseFlexibleNumber(getMapped(r, 'suggested_team_size'));
      const prioRaw = getMapped(r, 'priority').toLowerCase();
      const priority = /dring|spoed|urg/i.test(prioRaw) ? 'dringend' : /hoog|high/i.test(prioRaw) ? 'hoog' : 'normaal';
      const productName = getMapped(r, 'product_name');
      const indoorCount = parseFlexibleNumber(getMapped(r, 'indoor_unit_count'));
      const outdoorCount = parseFlexibleNumber(getMapped(r, 'outdoor_unit_count'));
      const durMin = parseDurationMinutes(
        getMapped(r, 'estimated_duration_minutes'),
        getMappedSourceHeader('estimated_duration_minutes')
      );
      const products = productName
        ? [{ name: productName, quantity: indoorCount ? Math.round(indoorCount) : 1, unit_type: 'binnenunit' }]
        : [];
      const combinedDescription = [rawDesc, extraInfo].filter(Boolean).join('\n');

      await db.prepare(`
        INSERT INTO jobs (id, company_id, reference_code, customer_name, customer_email, customer_phone, installation_address, postal_code, city, description, products_json, indoor_unit_count, outdoor_unit_count, required_skills_json, estimated_duration_minutes, suggested_team_size, customer_preferences, planning_status, priority, source, archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ongepland', ?, ?, 0, ?, ?)
      `).run(
        uid('job'),
        company_id,
        ref,
        customer,
        getMapped(r, 'customer_email'),
        getMapped(r, 'customer_phone'),
        rawAddress,
        postal_code,
        city,
        combinedDescription,
        JSON.stringify(products),
        indoorCount !== null ? Math.round(indoorCount) : null,
        outdoorCount !== null ? Math.round(outdoorCount) : null,
        JSON.stringify(reqSkills),
        durMin,
        teamSize !== null ? Math.round(teamSize) : null,
        getMapped(r, 'customer_preferences'),
        priority,
        src,
        ts,
        ts
      );
      imported++;
    } else if (entity_type === 'warehouses') {
      const name = getMapped(r, 'name');
      if (!name) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (magazijnnaam ontbreekt).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM warehouses WHERE company_id = ? AND LOWER(name) = LOWER(?)`)
        .get(company_id, name);
      if (dup) {
        duplicates++;
        continue;
      }
      const rawAddress = getMapped(r, 'address');
      const { postal_code, city } = splitBelgianPostalCity(getMapped(r, 'postal_code'), getMapped(r, 'city'), rawAddress);
      const combinedNotes = [getMapped(r, 'logistics_notes'), extraInfo].filter(Boolean).join('\n');
      await db.prepare(`
        INSERT INTO warehouses (id, company_id, name, address, postal_code, city, opening_hours, logistics_notes, validation_status, source, archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'gevalideerd', ?, 0, ?, ?)
      `).run(
        uid('wh'),
        company_id,
        name,
        rawAddress,
        postal_code,
        city,
        getMapped(r, 'opening_hours') || '07:00 - 17:30',
        combinedNotes,
        src,
        ts,
        ts
      );
      imported++;
    } else if (entity_type === 'vehicles') {
      const name = getMapped(r, 'name');
      if (!name) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (voertuignaam ontbreekt).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM vehicles WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
        .get(company_id, name);
      if (dup) {
        duplicates++;
        continue;
      }
      const whName = getMapped(r, 'home_warehouse');
      const whRow = whName
        ? (await db.prepare(`SELECT id FROM warehouses WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`).get(company_id, whName) as any)
        : null;
      const techName = getMapped(r, 'assigned_technician');
      const techRow = techName
        ? (await db.prepare(`SELECT id FROM technicians WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`).get(company_id, techName) as any)
        : null;
      const combinedNotes = [getMapped(r, 'notes'), extraInfo].filter(Boolean).join('\n');
      await db.prepare(`
        INSERT INTO vehicles (id, company_id, name, license_plate, vehicle_type, home_warehouse_id, assigned_technician_id, has_ladder_rack, payload_kg, status, notes, validation_status, source, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'te_controleren', ?, 0, ?)
      `).run(
        uid('veh'),
        company_id,
        name,
        getMapped(r, 'license_plate'),
        getMapped(r, 'vehicle_type') || 'Bestelwagen',
        whRow?.id || null,
        techRow?.id || null,
        parseFlexibleBoolean(getMapped(r, 'has_ladder_rack')) ? 1 : 0,
        parseFlexibleNumber(getMapped(r, 'payload_kg')),
        getMapped(r, 'status') || 'beschikbaar',
        combinedNotes,
        src,
        ts
      );
      imported++;
    } else if (entity_type === 'tools') {
      const name = getMapped(r, 'name');
      if (!name) {
        skipped++;
        warnings.push(`Rij ${idx + 1}: overgeslagen (gereedschapsnaam ontbreekt).`);
        continue;
      }
      const dup = await db
        .prepare(`SELECT id FROM tools WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`)
        .get(company_id, name);
      if (dup) {
        duplicates++;
        continue;
      }
      const whName = getMapped(r, 'warehouse');
      const whRow = whName
        ? (await db.prepare(`SELECT id FROM warehouses WHERE company_id = ? AND LOWER(name) = LOWER(?) AND archived = 0`).get(company_id, whName) as any)
        : null;
      const combinedNotes = [getMapped(r, 'notes'), extraInfo].filter(Boolean).join('\n');
      await db.prepare(`
        INSERT INTO tools (id, company_id, name, category, serial_number, warehouse_id, requires_certification, status, notes, validation_status, source, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'te_controleren', ?, 0, ?)
      `).run(
        uid('tool'),
        company_id,
        name,
        getMapped(r, 'category') || 'Algemeen',
        getMapped(r, 'serial_number'),
        whRow?.id || null,
        parseFlexibleBoolean(getMapped(r, 'requires_certification')) ? 1 : 0,
        getMapped(r, 'status') || 'beschikbaar',
        combinedNotes,
        src,
        ts
      );
      imported++;
    }
  }

  const histId = uid('imp');
  await db.prepare(`
    INSERT INTO import_history (id, company_id, entity_type, filename, total_rows, imported_rows, skipped_rows, duplicate_rows, status, warnings_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    histId,
    company_id,
    entity_type,
    filename || 'import.csv',
    rows.length,
    imported,
    skipped,
    duplicates,
    warnings.length > 0 ? 'met_waarschuwingen' : 'voltooid',
    JSON.stringify(warnings),
    ts
  );

  await logActivity(
    company_id,
    'Importcentrum',
    `Import ${entity_type} voltooid`,
    'import',
    histId,
    `${imported} geïmporteerd, ${duplicates} dubbels, ${skipped} overgeslagen.`,
    src
  );
  res.json({ imported, duplicates, skipped, warnings });
});

apiRouter.get('/import/profiles', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM import_profiles WHERE company_id = ? ORDER BY created_at DESC`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, mapping: safeJsonParse(r.mapping_json, {}) })));
});

apiRouter.post('/import/profiles', async (req: Request, res: Response) => {
  const { company_id, name, entity_type, mapping, delimiter } = req.body || {};
  if (!company_id || !name) return res.status(400).json({ error: 'Profielnaam is verplicht.' });
  const id = uid('prof');
  await db.prepare(
    `INSERT INTO import_profiles (id, company_id, name, entity_type, mapping_json, delimiter, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, company_id, name, entity_type || 'jobs', JSON.stringify(mapping || {}), delimiter || ';', nowIso());
  res.status(201).json({ id, company_id, name, entity_type, mapping, delimiter });
});

apiRouter.get('/import/history', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM import_history WHERE company_id = ? ORDER BY created_at DESC LIMIT 50`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, warnings: safeJsonParse(r.warnings_json, []) })));
});

// ---------------- BUSINESS RULES, INTEGRATIONS, ACTIVITY ----------------
apiRouter.get('/business-rules', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM business_rules WHERE company_id = ? ORDER BY category ASC, label ASC`).all(companyId) as any[];
  res.json(rows.map(mapRule));
});

apiRouter.put('/business-rules/:id', async (req: Request, res: Response) => {
  const { value, enabled } = req.body || {};
  const ex = await db.prepare(`SELECT * FROM business_rules WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Regel niet gevonden.' });
  await db.prepare(`UPDATE business_rules SET value_json = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(value !== undefined ? JSON.stringify(value) : ex.value_json, enabled !== undefined ? (enabled ? 1 : 0) : ex.enabled, nowIso(), req.params.id);
  await logActivity(ex.company_id, 'Beheerder', 'Bedrijfsregel bijgewerkt', 'business_rule', req.params.id, ex.label);
  res.json(mapRule(await db.prepare(`SELECT * FROM business_rules WHERE id = ?`).get(req.params.id)));
});

apiRouter.get('/integrations', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  if (req.authUser?.role !== 'platform_admin' && req.authUser?.companyId !== companyId) return res.status(403).json({ error: 'Geen toegang tot deze bedrijfsintegraties.' });
  if (companyId) {
    const aiManager = await db.prepare(`SELECT id FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(companyId);
    if (!aiManager) await db.prepare(`INSERT INTO integrations (id, company_id, provider, mode, config_json, last_sync_at, simulation_logs_json) VALUES (?, ?, 'AI Provider Manager', 'actief', ?, NULL, '[]')`)
      .run(uid('int'), companyId, JSON.stringify({ active_provider: process.env.AI_PROVIDER || 'openai' }));
  }
  const rows = await db.prepare(`SELECT * FROM integrations WHERE company_id = ?`).all(companyId) as any[];
  res.json(rows.map((r) => ({ ...r, config: safeJsonParse(r.config_json, {}), simulation_logs: safeJsonParse(r.simulation_logs_json, []) })));
});

apiRouter.post('/integrations/:id/simulate', async (req: Request, res: Response) => {
  const ex = await db.prepare(`SELECT * FROM integrations WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Integratie niet gevonden.' });
  const logs = safeJsonParse<any[]>(ex.simulation_logs_json, []);
  const ts = nowIso();
  const entry = {
    id: uid('sim'),
    action: req.body?.action || `Simulatie-synchronisatie (${ex.provider})`,
    payload_summary: req.body?.payload_summary || 'Geen externe gegevens gewijzigd — testbericht vastgelegd in simulatiestatus.',
    timestamp: ts,
  };
  const updatedLogs = [entry, ...logs].slice(0, 20);
  await db.prepare(`UPDATE integrations SET last_sync_at = ?, simulation_logs_json = ? WHERE id = ?`).run(ts, JSON.stringify(updatedLogs), req.params.id);
  await logActivity(ex.company_id, 'Integratie-adapter', `${ex.provider} simulatie uitgevoerd`, 'integration', req.params.id, entry.action);
  const row = await db.prepare(`SELECT * FROM integrations WHERE id = ?`).get(req.params.id) as any;
  res.json({ ...row, config: safeJsonParse(row.config_json, {}), simulation_logs: safeJsonParse(row.simulation_logs_json, []) });
});

apiRouter.put('/integrations/:id', async (req: Request, res: Response) => {
  const { mode, config } = req.body || {};
  const ex = await db.prepare(`SELECT * FROM integrations WHERE id = ?`).get(req.params.id) as any;
  if (!ex) return res.status(404).json({ error: 'Integratie niet gevonden.' });
  if (ex.provider === 'AI Provider Manager' && req.authUser?.role !== 'platform_admin' && req.authUser?.companyId !== ex.company_id) return res.status(404).json({ error: 'Integratie niet gevonden.' });
  let nextConfig = config || safeJsonParse(ex.config_json, {});
  if (ex.provider === 'AI Provider Manager') {
    const allowed = ['dolphin', 'openai', 'hybrid', 'codex_cli', 'n8n'];
    const selected = String(config?.active_provider || '').toLowerCase();
    if (!allowed.includes(selected)) return res.status(400).json({ error: 'Ongeldige AI-providerselectie.' });
    nextConfig = { active_provider: selected };
  }
  await db.prepare(`UPDATE integrations SET mode = ?, config_json = ? WHERE id = ?`)
    .run(mode ?? ex.mode, JSON.stringify(nextConfig), req.params.id);
  const row = await db.prepare(`SELECT * FROM integrations WHERE id = ?`).get(req.params.id) as any;
  res.json({ ...row, config: safeJsonParse(row.config_json, {}), simulation_logs: safeJsonParse(row.simulation_logs_json, []) });
});

apiRouter.get('/activity-logs', async (req: Request, res: Response) => {
  const companyId = String(req.query.companyId || '');
  const rows = await db.prepare(`SELECT * FROM activity_logs WHERE company_id = ? ORDER BY created_at DESC LIMIT 100`).all(companyId);
  res.json(rows);
});
