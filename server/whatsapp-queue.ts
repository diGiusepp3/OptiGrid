import { createHash, randomUUID } from 'node:crypto';
import { db } from './db.ts';
import { isAllowedWhatsAppCustomerNumber, normalizeWhatsAppE164, normalizeWhatsAppPhone, resolveWhatsAppRecipient, WhatsAppNotDispatchedError, type IncomingWhatsAppMessage, type WhatsAppSendMode } from './whatsapp.ts';

export type WhatsAppOutboundMessage = {
  id?: string;
  companyId?: string | null;
  jobId?: string | null;
  recipient: string;
  text: string;
  mode?: WhatsAppSendMode;
  consent?: boolean;
};

type WhatsAppQueueRow = {
  id: string;
  company_id: string | null;
  job_id: string | null;
  provider_message_id: string | null;
  direction: 'inbound' | 'outbound';
  payload_json: string;
  attempts: number;
};

type InboundPayload = Pick<IncomingWhatsAppMessage, 'id' | 'sender' | 'text' | 'timestamp'>;
type OutboundPayload = Pick<WhatsAppOutboundMessage, 'recipient' | 'text' | 'mode' | 'consent'>;

export function staleWhatsAppProcessingStatus(direction: 'inbound' | 'outbound'): 'pending' | 'uncertain' {
  return direction === 'inbound' ? 'pending' : 'uncertain';
}

export type QueuedWhatsAppOutbound = {
  id: string;
  companyId: string | null;
  jobId: string | null;
  recipient: string;
  text: string;
  mode: WhatsAppSendMode;
  consent: boolean;
};

export type WhatsAppConversationTarget = { companyId: string; jobId: string };
export type WhatsAppInboundHandler = (message: IncomingWhatsAppMessage) => Promise<void | WhatsAppConversationTarget>;

function makeInboundQueueId(providerMessageId: string): string {
  return `wa_in_${createHash('sha256').update(providerMessageId).digest('hex')}`;
}

function parsePayload<T>(value: string): T {
  return JSON.parse(value) as T;
}

function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 2_000);
}

/** Persist an inbound event before any conversation logic runs. The deterministic PK makes retries idempotent. */
export async function enqueueWhatsAppInbound(message: IncomingWhatsAppMessage): Promise<boolean> {
  const id = makeInboundQueueId(message.id);
  const result = await db.prepare(`
    INSERT IGNORE INTO whatsapp_messages
      (id, company_id, job_id, provider_message_id, direction, payload_json, status, attempts, available_at, created_at, updated_at, error_text)
    VALUES (?, NULL, NULL, ?, 'inbound', ?, 'pending', 0, DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), NULL)
  `).run(id, message.id, JSON.stringify({ id: message.id, sender: message.sender, text: message.text, timestamp: message.timestamp }));
  return result.changes > 0;
}

/** Persist an outbound event. Supply a stable id when callers may retry enqueueing the same business action. */
export async function enqueueWhatsAppOutbound(message: WhatsAppOutboundMessage): Promise<string> {
  const mode = message.mode || 'SIMULATIE';
  const consent = message.consent === true;
  const resolution = resolveWhatsAppRecipient({ mode, requested: message.recipient, customerPhone: message.recipient, consent });
  if (!resolution.recipient) throw new Error(resolution.reason);
  if (mode !== 'PRODUCTIE' && !isAllowedWhatsAppCustomerNumber(resolution.recipient)) throw new Error('Ontvanger staat niet op de geconfigureerde test-/demo-allowlist.');
  const recipient = resolution.recipient;
  const id = message.id || `wa_out_${randomUUID()}`;
  await db.prepare(`
    INSERT IGNORE INTO whatsapp_messages
      (id, company_id, job_id, provider_message_id, direction, payload_json, status, attempts, available_at, created_at, updated_at, error_text)
    VALUES (?, ?, ?, NULL, 'outbound', ?, 'pending', 0, DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), NULL)
  `).run(id, message.companyId || null, message.jobId || null, JSON.stringify({ recipient, text: message.text, mode, consent }));
  return id;
}

async function claimNext(direction: 'inbound' | 'outbound'): Promise<WhatsAppQueueRow | null> {
  return db.transaction(async (tx) => {
    // Inbound processing is safe to replay; outbound dispatch may already have reached the provider.
    await tx.prepare(`
      UPDATE whatsapp_messages
      SET status = ?, available_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = ?
      WHERE direction = ? AND status = 'processing' AND updated_at < DATE_FORMAT(DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 MINUTE), '%Y-%m-%dT%H:%i:%s.%fZ')
    `).run(staleWhatsAppProcessingStatus(direction), direction === 'outbound' ? 'Delivery outcome unknown after worker interruption' : 'Recovered after worker interruption', direction);
    const row = await tx.prepare(`
      SELECT id, company_id, job_id, provider_message_id, direction, payload_json, attempts
      FROM whatsapp_messages
      WHERE direction = ? AND status = 'pending' AND available_at <= DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ')
      ORDER BY created_at ASC, id ASC
      LIMIT 1 FOR UPDATE
    `).get<WhatsAppQueueRow>(direction);
    if (!row) return null;
    const claim = await tx.prepare(`
      UPDATE whatsapp_messages
      SET status = 'processing', attempts = attempts + 1, updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = NULL
      WHERE id = ? AND status = 'pending'
    `).run(row.id);
    if (claim.changes !== 1) return null;
    return { ...row, attempts: Number(row.attempts) + 1 };
  });
}

async function finish(id: string, status: 'processed' | 'sent', providerMessageId?: string | null): Promise<void> {
  await db.prepare(`
    UPDATE whatsapp_messages
    SET status = ?, provider_message_id = COALESCE(?, provider_message_id), updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = NULL
    WHERE id = ? AND status = 'processing'
  `).run(status, providerMessageId || null, id);
}

async function fail(row: WhatsAppQueueRow, error: unknown): Promise<void> {
  const terminal = row.attempts >= 8;
  const delaySeconds = Math.min(300, 2 ** Math.min(row.attempts, 8));
  await db.prepare(`
    UPDATE whatsapp_messages
    SET status = ?, available_at = DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? SECOND), '%Y-%m-%dT%H:%i:%s.%fZ'), updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = ?
    WHERE id = ? AND status = 'processing'
  `).run(terminal ? 'failed' : 'pending', delaySeconds, errorText(error), row.id);
}

export async function processNextWhatsAppInbound(handle: WhatsAppInboundHandler): Promise<boolean> {
  const row = await claimNext('inbound');
  if (!row) return false;
  try {
    const message = parsePayload<InboundPayload>(row.payload_json);
    const target = await handle({ ...message });
    if (target?.companyId && target.jobId) {
      await db.prepare(`
        UPDATE whatsapp_messages
        SET company_id = ?, job_id = ?, updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ')
        WHERE id = ? AND status = 'processing'
      `).run(target.companyId, target.jobId, row.id);
    }
    await finish(row.id, 'processed');
  } catch (error) {
    await fail(row, error);
  }
  return true;
}

export async function processNextWhatsAppOutbound(send: (message: QueuedWhatsAppOutbound) => Promise<unknown>): Promise<boolean> {
  const row = await claimNext('outbound');
  if (!row) return false;
  let message: OutboundPayload;
  try {
    message = parsePayload<OutboundPayload>(row.payload_json);
    const mode = message.mode || 'SIMULATIE';
    const recipient = resolveWhatsAppRecipient({ mode, requested: message.recipient, customerPhone: message.recipient, consent: message.consent === true }).recipient;
    const allowed = mode === 'PRODUCTIE' ? message.consent === true : isAllowedWhatsAppCustomerNumber(message.recipient);
    if (!recipient || !allowed || !message.text.trim() || message.text.length > 4000) {
      throw new Error('Outboxbericht heeft een ongeldige ontvanger of berichttekst.');
    }
  } catch (error) {
    await db.prepare(`
      UPDATE whatsapp_messages SET status = 'failed', updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = ? WHERE id = ? AND status = 'processing'
    `).run(errorText(error), row.id);
    return true;
  }
  try {
    const result = await send({
      id: row.id,
      companyId: row.company_id,
      jobId: row.job_id,
      recipient: `+${normalizeWhatsAppPhone(message.recipient)}`,
      text: message.text,
      mode: message.mode || 'SIMULATIE',
      consent: message.consent === true,
    });
    const providerMessageId = (result as { key?: { id?: string | null } } | null)?.key?.id || null;
    await finish(row.id, 'sent', providerMessageId);
  } catch (error) {
    if (error instanceof WhatsAppNotDispatchedError) await fail(row, error);
    else {
      await db.prepare(`
        UPDATE whatsapp_messages SET status = 'uncertain', updated_at = DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ'), error_text = ? WHERE id = ? AND status = 'processing'
      `).run(errorText(error), row.id);
    }
  }
  return true;
}

export type WhatsAppQueueWorkers = {
  handleInbound: WhatsAppInboundHandler;
  sendOutbound: (message: QueuedWhatsAppOutbound) => Promise<unknown>;
  intervalMs?: number;
};

let activeWorker: { timer: ReturnType<typeof setInterval>; stop: () => void } | null = null;

/** Start one in-process polling worker pair. Queue rows remain durable across process restarts. */
export function startWhatsAppQueueWorkers(options: WhatsAppQueueWorkers): () => void {
  if (activeWorker) return activeWorker.stop;
  const intervalMs = Math.max(100, options.intervalMs ?? 1_000);
  let running = false;
  let stopped = false;
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      await Promise.all([
        processNextWhatsAppInbound(options.handleInbound),
        processNextWhatsAppOutbound((message) => options.sendOutbound(message)),
      ]);
    } catch {
      // DB outages are retried on the next polling interval; queued rows remain durable.
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref?.();
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (activeWorker?.timer === timer) activeWorker = null;
  };
  activeWorker = { timer, stop };
  void tick();
  return stop;
}
