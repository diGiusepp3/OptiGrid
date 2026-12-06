import type {
  Appointment,
  BusinessRule,
  CandidateConstraintCheck,
  CandidateEvaluation,
  Device,
  Job,
  JobPhoto,
  KnowledgeItem,
  PlanningRun,
  ResultSourceType,
  Team,
  TeamCombination,
  Technician,
  Warehouse,
  WorkingHoursMap,
  WorkflowEvent,
  WorkflowNodeStatus,
  WorkflowStepState,
} from '../src/types.ts';
import { db, nowIso, uid } from './db.ts';
import { resolvePlanningBlocks } from './planning-blocks.ts';

export interface SchedulingInput {
  companyId: string;
  job: Job;
  photos: JobPhoto[];
  technicians: Technician[];
  teams: Team[];
  devices: Device[];
  warehouses: Warehouse[];
  existingAppointments: Appointment[];
  knowledgeItems: KnowledgeItem[];
  rules: BusinessRule[];
  openQuestionsCount: number;
  simulationMode: boolean;
  triggerSource: string;
  targetStartDate?: string; // YYYY-MM-DD
  onStepProgress?: (step: WorkflowStepState) => void;
  runId?: string;
  startedAt?: string;
}

export interface SchedulingResult {
  run: PlanningRun;
  createdAppointments: Appointment[];
  createdQuestions: { question: string; reason: string; suggested_answer: string; scope: 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf'; target_ref?: string }[];
  exceptionReasons: string[];
}

export interface SchedulingAdapter {
  readonly adapterName: string;
  solveJobPlanning(input: SchedulingInput): SchedulingResult;
}

const WORKFLOW_TEMPLATE: { id: string; label: string }[] = [
  { id: 'opdracht_ontvangen', label: 'Opdracht ontvangen' },
  { id: 'kennisbank_raadplegen', label: 'Kennisbank raadplegen' },
  { id: 'toestellen_herkennen', label: 'Toestellen herkennen' },
  { id: 'fotos_analyseren', label: "Foto's analyseren" },
  { id: 'technische_vereisten_bepalen', label: 'Technische vereisten bepalen' },
  { id: 'ontbrekende_informatie_opvragen', label: 'Ontbrekende informatie opvragen' },
  { id: 'techniekers_zoeken', label: 'Techniekers zoeken' },
  { id: 'beschikbaarheid_controleren', label: 'Beschikbaarheid controleren' },
  { id: 'teams_samenstellen', label: 'Teams samenstellen' },
  { id: 'reistijden_bepalen', label: 'Reistijden bepalen' },
  { id: 'planning_optimaliseren', label: 'Planning optimaliseren' },
  { id: 'resultaat_valideren', label: 'Resultaat valideren' },
  { id: 'planning_opslaan', label: 'Planning opslaan' },
];

// Deterministic Belgian postal zone heuristic (province/region centroids for transparent estimation)
function estimateBelgianTravelMinutes(fromPostal: string, toPostal: string): { minutes: number | null; note: string } {
  const p1 = (fromPostal || '').replace(/\D/g, '').slice(0, 2);
  const p2 = (toPostal || '').replace(/\D/g, '').slice(0, 2);
  if (p1.length < 2 || p2.length < 2) {
    return { minutes: null, note: 'Reistijd onbekend (postcode ontbreekt)' };
  }
  const n1 = Number(p1);
  const n2 = Number(p2);
  if (fromPostal.trim() === toPostal.trim()) {
    return { minutes: 15, note: 'Zelfde postcodezone (schatting ~15 min)' };
  }
  if (n1 === n2) {
    return { minutes: 22, note: `Zelfde regiozone ${p1}xx (schatting ~22 min)` };
  }

  // Approximate Belgian region coordinates (lat/lon-like grid in km)
  const regionCoord = (prefix: number): [number, number] => {
    if (prefix >= 10 && prefix <= 19) return [50.85, 4.35]; // Brussel / Vlaams-Brabant W
    if (prefix >= 20 && prefix <= 29) return [51.18, 4.45]; // Antwerpen
    if (prefix >= 30 && prefix <= 34) return [50.88, 4.75]; // Vlaams-Brabant O
    if (prefix >= 35 && prefix <= 39) return [51.05, 5.45]; // Limburg (Bree 39xx)
    if (prefix >= 40 && prefix <= 49) return [50.62, 5.57]; // Luik
    if (prefix >= 50 && prefix <= 59) return [50.46, 4.86]; // Namen
    if (prefix >= 60 && prefix <= 79) return [50.45, 4.15]; // Henegouwen/Luxemburg
    if (prefix >= 80 && prefix <= 89) return [51.02, 3.05]; // West-Vlaanderen
    if (prefix >= 90 && prefix <= 99) return [50.95, 3.72]; // Oost-Vlaanderen (Kluisbergen 96xx)
    return [50.85, 4.35];
  };

  const [lat1, lon1] = regionCoord(n1);
  const [lat2, lon2] = regionCoord(n2);
  const dLat = (lat1 - lat2) * 111;
  const dLon = (lon1 - lon2) * 70;
  const km = Math.sqrt(dLat * dLat + dLon * dLon) * 1.25; // road factor
  const mins = Math.max(15, Math.min(130, Math.round((km / 68) * 60 + 10)));
  return { minutes: mins, note: `Regioschatting (${p1}xx → ${p2}xx, ~${Math.round(km)} km)` };
}

const REGION_ALIASES: Array<{ name: string; aliases: string[]; prefixes: number[][] }> = [
  { name: 'Brussel', aliases: ['brussel', 'bruxelles', 'brussels'], prefixes: [[10, 12]] },
  { name: 'Waals-Brabant', aliases: ['waalsbrabant', 'brabantwallon'], prefixes: [[13, 14]] },
  { name: 'Vlaams-Brabant', aliases: ['vlaamsbrabant', 'brabantflamand'], prefixes: [[15, 19], [30, 34]] },
  { name: 'Antwerpen', aliases: ['antwerpen', 'anvers'], prefixes: [[20, 29]] },
  { name: 'Limburg', aliases: ['limburg'], prefixes: [[35, 39]] },
  { name: 'Luik', aliases: ['luik', 'liege'], prefixes: [[40, 49]] },
  { name: 'Namen', aliases: ['namen', 'namur'], prefixes: [[50, 56]] },
  { name: 'Henegouwen', aliases: ['henegouwen', 'hainaut'], prefixes: [[60, 65], [70, 79]] },
  { name: 'Luxemburg', aliases: ['luxemburg', 'luxembourg'], prefixes: [[66, 69]] },
  { name: 'West-Vlaanderen', aliases: ['westvlaanderen', 'flandreoccidentale'], prefixes: [[80, 89]] },
  { name: 'Oost-Vlaanderen', aliases: ['oostvlaanderen', 'flandreorientale'], prefixes: [[90, 99]] },
];

function normalizedRegion(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function evaluateTechnicianServiceRegion(restrictions: string, jobPostalCode: string, jobCity: string, isEmergency = false): { applicable: boolean; allowed: boolean | null; detail: string } {
  const restrictionText = String(restrictions || '');
  const emergencyOnlyRegion = restrictionText.match(/(?:^|[\n|;·])\s*alleen\s+spoed\s+in\s+regio'?s?\s*:\s*([^\n|;·]+)/i)?.[1]?.trim();
  if (emergencyOnlyRegion && !isEmergency) {
    return { applicable: true, allowed: false, detail: 'Deze technieker is alleen inzetbaar voor spoedopdrachten' };
  }
  const regionText = emergencyOnlyRegion || restrictionText.match(/(?:^|[\n|;·])\s*(?:regio'?s?|regions?)\s*:\s*([^\n|;·]+)/i)?.[1]?.trim();
  if (!regionText) return { applicable: false, allowed: true, detail: 'Geen expliciete regiobeperking geregistreerd' };
  const normalizedAllowed = normalizedRegion(regionText);
  const city = normalizedRegion(jobCity || '');
  if (city && regionText.split(/[,/]+/).map(normalizedRegion).some((item) => item && (item.includes(city) || city.includes(item)))) {
    return { applicable: true, allowed: true, detail: `Gemeente ${jobCity} staat expliciet in de regiobeperking` };
  }
  const prefix = Number(String(jobPostalCode || '').replace(/\D/g, '').slice(0, 2));
  if (Number.isFinite(prefix) && prefix > 0) {
    const jobRegion = REGION_ALIASES.find((region) => region.prefixes.some(([min, max]) => prefix >= min && prefix <= max));
    if (jobRegion && jobRegion.aliases.some((alias) => normalizedAllowed.includes(alias))) {
      return { applicable: true, allowed: true, detail: `${jobRegion.name} valt binnen de geregistreerde regio` };
    }
    const knownRegionTokens = REGION_ALIASES.filter((region) => region.aliases.some((alias) => normalizedAllowed.includes(alias)));
    if (knownRegionTokens.length > 0) {
      return { applicable: true, allowed: false, detail: `${jobRegion?.name || 'Regio onbekend'} valt buiten: ${knownRegionTokens.map((region) => region.name).join(', ')}` };
    }
  }
  return { applicable: true, allowed: null, detail: `Regiorestrictie “${regionText}” kan niet veilig aan postcode ${jobPostalCode || 'onbekend'} worden getoetst` };
}

function getDayKey(date: Date): keyof WorkingHoursMap {
  const keys: (keyof WorkingHoursMap)[] = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  return keys[date.getDay()];
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '08:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeBrusselsIso(dateYmd: string, minutesFromMidnight: number): string {
  const h = String(Math.floor(minutesFromMidnight / 60)).padStart(2, '0');
  const m = String(minutesFromMidnight % 60).padStart(2, '0');
  // Store ISO in Europe/Brussels offset approximation (+01:00 winter) or clean local-aware ISO
  return `${dateYmd}T${h}:${m}:00`;
}

function getRuleValue<T>(rules: BusinessRule[], key: string, fallback: T): T {
  const found = rules.find((r) => r.rule_key === key && r.enabled);
  if (!found) return fallback;
  return found.value as T;
}

function getIntegerRuleValue(rules: BusinessRule[], key: string, fallback: number, minimum: number): number {
  const value = Number(getRuleValue<unknown>(rules, key, fallback));
  return Number.isInteger(value) && value >= minimum && value <= 1440 ? value : fallback;
}

function inferIndoorUnitCount(job: Job): number | null {
  const text = [job.description || '', ...job.products.map((p) => p.name || '')].join('\n');
  const splitCount = text.match(/(?:single|multi)[\s-]*split\s*[-–:]\s*(\d+)\s*[-–:]/i);
  if (splitCount) return Number(splitCount[1]);
  const unitCount = text.match(/\b(\d+)\s*(?:binnenunits?|bu)\b/i);
  if (unitCount) return Number(unitCount[1]);
  const rows = [...text.matchAll(/^\s*(\d+)\s+[A-Z0-9._-]*\.IDU\b/gim)];
  if (rows.length > 0) return rows.reduce((sum, match) => sum + Number(match[1]), 0);
  return null;
}

function inferInstallationType(job: Job, matchedDevices: Device[]): string | null {
  const text = [job.description || '', ...job.products.map((p) => p.name || '')].join(' ').toLowerCase();
  if (/multi[\s-]*split/.test(text) || matchedDevices.some((d) => /multi/i.test(d.split_type))) return 'multi-split';
  if (/single[\s-]*split/.test(text) || matchedDevices.some((d) => /single/i.test(d.split_type))) return 'single-split';
  return null;
}

function technicianHasRequiredSkill(skills: string[], requiredSkill: string, indoorUnits: number | null): boolean {
  if (requiredSkill.toLowerCase() !== 'multi-split montage') {
    return skills.some((skill) => skill.toLowerCase() === requiredSkill.toLowerCase());
  }

  const capacities = skills.flatMap((skill) => {
    const capacity = skill.match(/^multi-split montage tot (\d+) binnenunits$/i);
    return capacity ? [Number(capacity[1])] : [];
  });

  if (capacities.length > 0 && indoorUnits !== null) {
    return Math.max(...capacities) >= indoorUnits;
  }

  return skills.some((skill) => skill.toLowerCase() === requiredSkill.toLowerCase())
    || (indoorUnits !== null && capacities.some((capacity) => capacity >= indoorUnits));
}

function missingWarehouseMaterials(job: Job, warehouse: Warehouse | undefined): string[] {
  const stock = new Set((warehouse?.available_materials || []).map((item) => item.trim().toLowerCase()));
  return (job.required_resources || []).filter((resource) => !stock.has(resource.trim().toLowerCase()));
}

export class DeterministicConstraintScheduler implements SchedulingAdapter {
  public readonly adapterName = 'OptiGrid Deterministische Constraint-Solver (TypeScript)';

  public solveJobPlanning(input: SchedulingInput): SchedulingResult {
    const runId = input.runId || uid('run');
    const startedAt = input.startedAt || nowIso();

    const steps: WorkflowStepState[] = WORKFLOW_TEMPLATE.map((t) => ({
      id: t.id,
      label: t.label,
      status: 'wachtend',
      started_at: null,
      ended_at: null,
      detail: '',
    }));

    const events: WorkflowEvent[] = [];
    const createdQuestions: SchedulingResult['createdQuestions'] = [];
    const exceptionReasons: string[] = [];
    const createdAppointments: Appointment[] = [];

    const setStep = (
      stepId: string,
      status: WorkflowNodeStatus,
      detail: string,
      sourceType: ResultSourceType = 'deterministische_regels'
    ) => {
      const ts = nowIso();
      const s = steps.find((x) => x.id === stepId);
      if (s) {
        if (!s.started_at) s.started_at = ts;
        if (status === 'voltooid' || status === 'geblokkeerd' || status === 'mislukt') {
          s.ended_at = ts;
        }
        s.status = status;
        s.detail = detail;
        s.source_type = sourceType;
      }
      events.push({
        id: uid('evt'),
        timestamp: ts,
        step_id: stepId,
        status,
        message: detail,
        source_type: sourceType,
      });
      if (s) input.onStepProgress?.({ ...s });
    };

    const job = input.job;
    const isTestOrder = /^SIM-/i.test(job.reference_code) || job.id.startsWith('fc_scenario_quote_');

    // 1. Opdracht ontvangen
    setStep(
      'opdracht_ontvangen',
      'voltooid',
      `Opdracht ${job.reference_code} voor ${job.customer_name} (${job.postal_code || 'postcode onbekend'} ${job.city || ''}) geladen.`,
      'handmatige_invoer'
    );

    // 2. Kennisbank raadplegen
    const matchedDevices: Device[] = [];
    for (const prod of job.products) {
      const byId = prod.device_id ? input.devices.find((d) => d.id === prod.device_id && !d.archived) : undefined;
      if (byId) {
        matchedDevices.push(byId);
      } else if (prod.name) {
        const lower = prod.name.toLowerCase();
        const byName = input.devices.find(
          (d) => !d.archived && (`${d.brand} ${d.model}`.toLowerCase().includes(lower) || lower.includes(d.model.toLowerCase()))
        );
        if (byName) matchedDevices.push(byName);
      }
    }
    const productModels = new Set(matchedDevices.map((d) => d.model.toLowerCase()));
    for (const product of job.products) {
      if (product.name) productModels.add(product.name.toLowerCase().trim());
    }
    const installationType = inferInstallationType(job, matchedDevices);
    const matchingKnowledge = input.knowledgeItems
      .filter((k) => {
        if (k.status !== 'actief') return false;
        if (k.scope === 'opdracht') return k.source_ref === job.id;
        if (k.scope === 'toestelmodel') return Boolean(k.source_ref && productModels.has(k.source_ref.toLowerCase().trim()));
        if (k.scope === 'installatietype') return Boolean(installationType && k.source_ref?.toLowerCase() === installationType);
        return k.scope === 'bedrijf';
      })
      .sort((a, b) => {
        const rank = (scope: string) => scope === 'opdracht' ? 0 : scope === 'toestelmodel' ? 1 : scope === 'installatietype' ? 2 : 3;
        return rank(a.scope) - rank(b.scope);
      });

    let knowledgeDurationMinutes: number | null = null;
    let knowledgeDurationMinutesPerIndoorUnit: number | null = null;
    let knowledgeTeamSize: number | null = null;
    for (const k of matchingKnowledge) {
      if (typeof k.structured_rule?.duration_minutes === 'number' && !knowledgeDurationMinutes) {
        knowledgeDurationMinutes = k.structured_rule.duration_minutes;
      }
      if (k.scope === 'bedrijf' && typeof k.structured_rule?.duration_minutes_per_indoor_unit === 'number' && !knowledgeDurationMinutesPerIndoorUnit) {
        knowledgeDurationMinutesPerIndoorUnit = k.structured_rule.duration_minutes_per_indoor_unit;
      }
      if (typeof k.structured_rule?.team_size === 'number' && !knowledgeTeamSize) {
        knowledgeTeamSize = k.structured_rule.team_size;
      }
    }

    setStep(
      'kennisbank_raadplegen',
      'voltooid',
      matchingKnowledge.length > 0
        ? `${matchingKnowledge.length} relevante kennisregels gevonden en toegepast.`
        : 'Geen specifieke eerdere kennisregels gevonden; standaardregels actief.',
      'lokale_kennis'
    );
    for (const item of matchingKnowledge) {
      events.push({
        id: uid('evt'),
        timestamp: nowIso(),
        step_id: 'kennisbank_raadplegen',
        status: 'voltooid',
        message: `Kennisregel hergebruikt: ${item.title} (bereik: ${item.scope}).`,
        source_type: 'lokale_kennis',
        knowledge_item_id: item.id,
      });
    }

    // 3. Toestellen herkennen
    const deviceBrands = Array.from(new Set(matchedDevices.map((d) => d.brand).filter(Boolean)));
    const deviceSkills = Array.from(new Set(matchedDevices.flatMap((d) => d.required_skills || [])));
    const deviceReqs = Array.from(new Set(matchedDevices.flatMap((d) => d.installation_requirements || [])));
    const deviceDuration = matchedDevices.reduce((acc, d) => acc + (d.historical_duration_minutes || 0), 0);

    setStep(
      'toestellen_herkennen',
      'voltooid',
      matchedDevices.length > 0
        ? `${matchedDevices.length} toestelprofiel(en) herkend: ${matchedDevices.map((d) => `${d.brand} ${d.model}`).join(', ')}.`
        : job.products.length > 0
          ? `${job.products.length} product(en) vermeld zonder gekoppeld databankprofiel.`
          : 'Geen specifieke toestellen gekoppeld aan opdracht.',
      matchedDevices.length > 0 ? 'lokale_kennis' : 'deterministische_regels'
    );

    // 4. Foto's analyseren
    const photoStatusDetail =
      input.photos.length === 0
        ? 'Planning geblokkeerd: voeg minstens één werffoto toe waarop het leidingtraject is ingetekend. Zonder die foto kan geen datumvoorstel worden berekend.'
        : job.ai_analysis
          ? `${input.photos.length} foto('s) geanalyseerd (${job.ai_analysis_validated ? 'gevalideerd door gebruiker' : 'voorlopige AI-analyse'}).`
          : `${input.photos.length} foto('s) aanwezig, maar nog niet geanalyseerd met Codex CLI.`;

    setStep(
      'fotos_analyseren',
      input.photos.length === 0 ? 'mislukt' : 'voltooid',
      photoStatusDetail,
      job.ai_analysis ? (job.ai_analysis_validated ? 'gevalideerde_analyse' : job.ai_analysis.source_type) : 'deterministische_regels'
    );

    if (input.photos.length === 0) {
      for (const step of WORKFLOW_TEMPLATE.slice(WORKFLOW_TEMPLATE.findIndex((item) => item.id === 'fotos_analyseren') + 1)) {
        setStep(step.id, 'geblokkeerd', 'Geblokkeerd totdat een werffoto met ingetekend leidingtraject aan de opdracht is toegevoegd.');
      }
      exceptionReasons.push(photoStatusDetail);
      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'uitzondering',
          workflow_steps: steps,
          candidates: [],
          team_combinations: [],
          events,
          proposals: [],
          summary_text: photoStatusDetail,
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments,
        createdQuestions,
        exceptionReasons,
      };
    }

    // 5. Technische vereisten bepalen
    const maxIndoorUnits = Math.max(1, Number(getRuleValue(input.rules, 'max_indoor_units', 2)) || 2);
    const indoorUnits = job.indoor_unit_count ?? inferIndoorUnitCount(job);
    const complexitySkills = matchedDevices.some((device) => device.installation_complexity === 'hoog')
      ? ['Complexe installatie']
      : [];
    const requiredSkills = Array.from(
      new Set([
        ...(job.required_skills || []),
        ...deviceSkills,
        ...complexitySkills,
        ...(job.ai_analysis_validated ? job.ai_analysis?.proposed_skills || [] : []),
      ])
    );
    const technicalReqs = Array.from(
      new Set([...(job.technical_requirements || []), ...deviceReqs])
    );

    const requiresHeightWork =
      technicalReqs.some((r) => /hoogte|dak|stelling|hoogtewerker/i.test(r)) ||
      job.ai_analysis?.potential_height_work === true;

    const fallbackFixedMinutes = getIntegerRuleValue(input.rules, 'preliminary_duration_fixed_minutes', 60, 0);
    const fallbackMinutesPerIndoorUnit = getIntegerRuleValue(input.rules, 'preliminary_duration_per_indoor_unit_minutes', 180, 1);
    const fallbackTeamSize = getIntegerRuleValue(input.rules, 'preliminary_duration_team_size', 2, 1);
    const fallbackUnitCount = indoorUnits !== null && indoorUnits <= maxIndoorUnits ? indoorUnits : null;

    let effectiveDuration =
      job.estimated_duration_minutes ??
      knowledgeDurationMinutes ??
      (deviceDuration > 0 ? deviceDuration : null) ??
      job.ai_analysis?.proposed_duration_minutes ??
      (indoorUnits && knowledgeDurationMinutesPerIndoorUnit ? Math.round(indoorUnits * knowledgeDurationMinutesPerIndoorUnit) : null) ??
      (fallbackUnitCount !== null ? fallbackFixedMinutes + fallbackMinutesPerIndoorUnit * fallbackUnitCount : null);

    const usesPreliminaryFallback =
      job.estimated_duration_minutes == null &&
      knowledgeDurationMinutes == null &&
      !(deviceDuration > 0) &&
      job.ai_analysis?.proposed_duration_minutes == null &&
      !(indoorUnits !== null && knowledgeDurationMinutesPerIndoorUnit !== null) &&
      fallbackUnitCount !== null;

    let effectiveTeamSize =
      job.suggested_team_size ??
      knowledgeTeamSize ??
      (usesPreliminaryFallback ? fallbackTeamSize : job.ai_analysis?.proposed_team_size) ??
      (indoorUnits && indoorUnits >= 2 ? 2 : 1);

    const assumptions: string[] = [];
    if (effectiveDuration !== null) {
      const durationSource = job.estimated_duration_minutes != null
        ? 'opdrachtestimatie'
        : knowledgeDurationMinutes !== null
          ? 'gevalideerde bedrijfskennis'
          : deviceDuration > 0
            ? 'historische toestelduur'
            : job.ai_analysis?.proposed_duration_minutes != null
              ? 'AI-suggestie'
              : indoorUnits !== null && knowledgeDurationMinutesPerIndoorUnit !== null
                ? 'bedrijfsrichtduur per binnenunit'
                : 'configureerbare voorlopige fallback';
      assumptions.push(`Duurprovenance: ${effectiveDuration} minuten op basis van ${durationSource}; gebruik de broninformatie bij handmatige validatie.`);
    }
    if (usesPreliminaryFallback && effectiveDuration !== null && fallbackUnitCount !== null) {
      assumptions.push(
        `Voorlopige duurfallback: ${fallbackFixedMinutes} min vaste werkzaamheden + ${fallbackMinutesPerIndoorUnit} min per binnenunit × ${fallbackUnitCount} BU = ${effectiveDuration} min. Aanname: ervaren ploeg van ${fallbackTeamSize}; confidence onbekend, geen gemeten FavorCool-resultaat. Valideer deze voorwaarden vóór goedkeuring.`
      );
    }
    const usedPerIndoorUnitEstimate = job.estimated_duration_minutes == null
      && knowledgeDurationMinutes == null
      && !(deviceDuration > 0)
      && job.ai_analysis?.proposed_duration_minutes == null
      && indoorUnits !== null
      && knowledgeDurationMinutesPerIndoorUnit !== null;
    if (usedPerIndoorUnitEstimate) {
      assumptions.push(`Interne richtduur uit bedrijfskennis: circa ${knowledgeDurationMinutesPerIndoorUnit} minuten per binnenunit × ${indoorUnits} binnenunits = circa ${effectiveDuration} minuten; dit is een schatting, geen historische meting.`);
    }

    if (indoorUnits !== null && indoorUnits > maxIndoorUnits) {
      const msg = `Opdracht bevat ${indoorUnits} binnenunits, terwijl de bedrijfsregel maximaal ${maxIndoorUnits} binnenunits toestaat.`;
      setStep('technische_vereisten_bepalen', 'mislukt', msg, 'deterministische_regels');
      exceptionReasons.push(msg);
      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'uitzondering',
          workflow_steps: steps,
          candidates: [],
          team_combinations: [],
          events,
          proposals: [],
          summary_text: msg,
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments: [],
        createdQuestions: [],
        exceptionReasons,
      };
    }

    setStep(
      'technische_vereisten_bepalen',
      'voltooid',
      `Duur: ${effectiveDuration ? `${effectiveDuration} min` : 'onbekend'}${usesPreliminaryFallback ? ' (voorlopige fallback; confidence onbekend)' : ''} · Ploeg: ${effectiveTeamSize} pers.${usesPreliminaryFallback ? ' (ervaren ploeg-aanname)' : ''} · Competenties: ${requiredSkills.length > 0 ? requiredSkills.join(', ') : 'geen specifieke vereist'}${complexitySkills.length > 0 ? ' · Complexiteit: hoog' : ''}${requiresHeightWork ? ' · Hoogtewerk vereist' : ''}${job.ai_analysis?.proposed_skills?.length && !job.ai_analysis_validated ? ' · AI-competentiesuggesties nog niet gevalideerd; niet als harde uitsluiting toegepast' : ''}.`,
      'deterministische_regels'
    );

    // 6. Ontbrekende informatie opvragen
    const missingItems: string[] = [];
    if (effectiveDuration === null) {
      missingItems.push('Geschatte installatieduur ontbreekt');
      createdQuestions.push({
        question: `Hoeveel tijd (in minuten) heeft een ploeg nodig voor opdracht ${job.reference_code}?`,
        reason: 'Er is nog geen installatieduur opgegeven en geen historische toestelduur gevonden.',
        suggested_answer: String(effectiveDuration ?? ''),
        scope: matchedDevices.length > 0 ? 'toestelmodel' : installationType ? 'installatietype' : 'opdracht',
        target_ref: matchedDevices[0]?.model || installationType || job.id,
      });
    }
    if (indoorUnits === null) {
      missingItems.push('Aantal binnenunits (BU) is onbekend');
      createdQuestions.push({
        question: `Hoeveel binnenunits (BU) omvat opdracht ${job.reference_code}?`,
        reason: `Het aantal binnenunits bepaalt of de opdracht binnen de toegestane scope (max ${maxIndoorUnits} BU) valt.`,
        suggested_answer: '1',
        scope: 'opdracht',
        target_ref: job.id,
      });
    }
    if (input.openQuestionsCount > 0) {
      missingItems.push(`${input.openQuestionsCount} openstaande AI-vraag/-vragen nog niet beantwoord`);
    }

    if (indoorUnits === null) {
      const msg = `Planning gepauzeerd: ${missingItems.join('; ')}. Het aantal binnenunits moet bekend zijn om de scope te controleren en een voorlopige duur te berekenen.`;
      setStep('ontbrekende_informatie_opvragen', 'geblokkeerd', msg, 'deterministische_regels');
      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'wacht_op_info',
          workflow_steps: steps,
          candidates: [],
          team_combinations: [],
          events,
          proposals: [],
          summary_text: msg,
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments: [],
        createdQuestions,
        exceptionReasons: [],
      };
    }

    const askBeforeGuessing = Boolean(getRuleValue(input.rules, 'ask_before_guessing_missing_data', true));
    if (missingItems.length > 0 && !input.simulationMode && askBeforeGuessing) {
      const msg = `Planning gepauzeerd: ${missingItems.join('; ')}. Beantwoord de vragen in AI Vragen om verder te gaan (of gebruik Simulatiemodus).`;
      setStep('ontbrekende_informatie_opvragen', 'geblokkeerd', msg, 'deterministische_regels');
      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'wacht_op_info',
          workflow_steps: steps,
          candidates: [],
          team_combinations: [],
          events,
          proposals: [],
          summary_text: msg,
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments: [],
        createdQuestions,
        exceptionReasons: [],
      };
    }

    if (missingItems.length > 0 && input.simulationMode) {
      if (indoorUnits === null) {
        assumptions.push('Simulatie-aanname: aantal binnenunits niet bevestigd.');
      }
      if (input.openQuestionsCount > 0) {
        assumptions.push(`Simulatie-aanname: ${input.openQuestionsCount} openstaande AI-vraag/-vragen genegeerd.`);
      }
    }

    setStep(
      'ontbrekende_informatie_opvragen',
      'voltooid',
      input.simulationMode && assumptions.length > 0
        ? `Voorlopige simulatie actief met ${assumptions.length} expliciete aanname(s).`
        : 'Alle vereiste planningsparameters aanwezig.',
      'deterministische_regels'
    );

    // 7. Techniekers zoeken (real DB records + constraint evaluation)
    const activeTechs = input.technicians.filter((t) => !t.archived);
    if (activeTechs.length === 0) {
      const msg = 'Er zijn geen actieve techniekers beschikbaar in deze bedrijfsomgeving. Voeg eerst minstens één technieker toe.';
      setStep('techniekers_zoeken', 'mislukt', msg, 'deterministische_regels');
      exceptionReasons.push(msg);
      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'uitzondering',
          workflow_steps: steps,
          candidates: [],
          team_combinations: [],
          events,
          proposals: [],
          summary_text: msg,
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments: [],
        createdQuestions: [],
        exceptionReasons,
      };
    }

    const requireLicense = Boolean(getRuleValue(input.rules, 'require_driving_license', false));
    const requireHeightCert = Boolean(getRuleValue(input.rules, 'height_work_requires_certification', false));
    const defaultCapHours = Number(getRuleValue(input.rules, 'default_daily_capacity_hours', 0));
    const resolvedDurationMinutes = effectiveDuration ?? fallbackFixedMinutes + fallbackMinutesPerIndoorUnit * indoorUnits;
    const durationHours = resolvedDurationMinutes / 60;

    const candidates: CandidateEvaluation[] = activeTechs.map((tech) => {
      const wh = input.warehouses.find((w) => w.id === tech.main_warehouse_id);
      const whName = wh ? wh.name : 'Magazijn onbekend';
      const checks: CandidateConstraintCheck[] = [];
      const rejections: string[] = [];

      if (tech.validation_status !== 'gevalideerd') {
        checks.push({ rule: 'Technische gegevens gevalideerd', passed: false, detail: 'Techniekergegevens zijn nog niet gevalideerd; beschikbaarheid en bevoegdheden moeten eerst gecontroleerd worden' });
        rejections.push('Techniekergegevens zijn nog niet gevalideerd');
      }

      const region = evaluateTechnicianServiceRegion(tech.operational_restrictions, job.postal_code, job.city, job.priority === 'dringend');
      if (region.applicable) {
        const passed = region.allowed === true;
        checks.push({ rule: 'Servicegebied', passed: region.allowed, detail: region.detail });
        if (!passed) rejections.push(region.allowed === false ? `Buiten toegestaan servicegebied (${region.detail})` : `Servicegebied moet eerst worden gevalideerd (${region.detail})`);
      }

      // Skill check
      const missingSkills = requiredSkills.filter(
        (reqSkill) => !technicianHasRequiredSkill(tech.skills, reqSkill, indoorUnits)
      );
      if (requiredSkills.length > 0) {
        if (missingSkills.length === 0) {
          checks.push({ rule: 'Vereiste competenties', passed: true, detail: `Voldoet aan: ${requiredSkills.join(', ')}` });
        } else {
          checks.push({
            rule: 'Vereiste competenties',
            passed: false,
            detail: `Mist competenties: ${missingSkills.join(', ')}`,
          });
          rejections.push(`Mist vereiste competenties (${missingSkills.join(', ')})`);
        }
      } else {
        checks.push({ rule: 'Vereiste competenties', passed: true, detail: 'Geen specifieke competenties vereist' });
      }

      // Brand check
      if (deviceBrands.length > 0) {
        const missingBrands = deviceBrands.filter(
          (b) => !tech.supported_brands.some((tb) => tb.toLowerCase() === b.toLowerCase())
        );
        if (tech.supported_brands.length === 0) {
          checks.push({ rule: 'Merkondersteuning', passed: null, detail: `Merken onbekend voor technieker (${deviceBrands.join(', ')})` });
        } else if (missingBrands.length === 0) {
          checks.push({ rule: 'Merkondersteuning', passed: true, detail: `Ondersteunt ${deviceBrands.join(', ')}` });
        } else {
          checks.push({ rule: 'Merkondersteuning', passed: false, detail: `Ondersteunt merk niet: ${missingBrands.join(', ')}` });
          rejections.push(`Ondersteunt toestelmerk ${missingBrands.join(', ')} niet`);
        }
      }

      // Height work check
      if (requiresHeightWork && requireHeightCert) {
        if (tech.can_work_at_height === true) {
          checks.push({ rule: 'Hoogtewerk', passed: true, detail: 'Mag op hoogte werken' });
        } else if (tech.can_work_at_height === false) {
          checks.push({ rule: 'Hoogtewerk', passed: false, detail: 'Geen toelating voor hoogtewerk' });
          rejections.push('Geen toelating voor hoogtewerk');
        } else {
          checks.push({ rule: 'Hoogtewerk', passed: null, detail: 'Hoogtewerkmachtiging nog onbekend' });
          rejections.push('Hoogtewerkmachtiging is nog onbekend (validatie vereist)');
        }
      }

      // Driving license check (for solo work)
      if (effectiveTeamSize === 1 && requireLicense) {
        if (tech.has_driving_license === true) {
          checks.push({ rule: 'Rijbewijs', passed: true, detail: 'Rijbewijs beschikbaar' });
        } else if (tech.has_driving_license === false) {
          checks.push({ rule: 'Rijbewijs', passed: false, detail: 'Geen rijbewijs voor zelfstandige verplaatsing' });
          rejections.push('Geen rijbewijs voor solo-opdracht');
        } else {
          checks.push({ rule: 'Rijbewijs', passed: null, detail: 'Rijbewijsstatus onbekend' });
        }
      }

      // Solo independence check
      if (effectiveTeamSize === 1) {
        if (tech.can_work_independently === false) {
          checks.push({ rule: 'Zelfstandig werken', passed: false, detail: 'Mag niet zelfstandig werken (enkel als helper)' });
          rejections.push('Kan niet zelfstandig werken');
        } else if (tech.can_work_independently === true) {
          checks.push({ rule: 'Zelfstandig werken', passed: true, detail: 'Mag zelfstandig installaties uitvoeren' });
        } else {
          checks.push({ rule: 'Zelfstandig werken', passed: null, detail: 'Zelfstandigheid onbekend' });
        }
      }

      // Daily capacity check
      const cap = tech.daily_capacity_hours ?? defaultCapHours;
      if (cap <= 0 && tech.daily_capacity_hours == null) {
        checks.push({ rule: 'Dagcapaciteit', passed: null, detail: 'Dagcapaciteit is nog niet gevalideerd' });
        rejections.push('Dagcapaciteit is nog niet gevalideerd');
      } else if (effectiveTeamSize === 1 && durationHours > cap) {
        checks.push({ rule: 'Dagcapaciteit', passed: false, detail: `Opdracht (${durationHours.toFixed(1)}u) > dagcapaciteit (${cap}u)` });
        rejections.push(`Duur (${durationHours.toFixed(1)}u) overschrijdt dagcapaciteit (${cap}u)`);
      } else {
        checks.push({ rule: 'Dagcapaciteit', passed: true, detail: `${cap}u/dag beschikbaar` });
      }

      const fromPostal = wh?.postal_code || tech.start_location;
      const travel = estimateBelgianTravelMinutes(fromPostal, job.postal_code);

      return {
        technician_id: tech.id,
        technician_name: tech.name,
        warehouse_name: whName,
        competencies: tech.skills,
        availability_label: tech.availability_notes || 'Standaard werkuren',
        experience_years: tech.experience_years,
        estimated_travel_minutes: travel.minutes,
        travel_note: travel.note,
        estimated_duration_minutes: effectiveDuration,
        restrictions: tech.operational_restrictions || 'Geen beperkingen gemeld',
        eligible: rejections.length === 0,
        selected: false,
        rejection_reasons: rejections,
        checks,
      };
    });

    const eligibleCount = candidates.filter((c) => c.eligible).length;
    setStep(
      'techniekers_zoeken',
      'voltooid',
      `${candidates.length} technieker(s) geëvalueerd: ${eligibleCount} geschikt bevonden, ${candidates.length - eligibleCount} uitgesloten o.b.v. harde beperkingen.`,
      'deterministische_regels'
    );

    // 8. Beschikbaarheid controleren across the planning horizon, starting tomorrow or targetStartDate.
    const startBase = input.targetStartDate ? new Date(`${input.targetStartDate}T08:00:00`) : new Date(Date.now() + 86400000);
    const configuredHorizon = Number(getRuleValue(input.rules, 'planning_horizon_days', 180));
    const planningHorizonDays = Number.isFinite(configuredHorizon)
      ? Math.max(1, Math.min(366, Math.floor(configuredHorizon)))
      : 180;
    const candidateDays: string[] = [];
    for (let i = 0; i < planningHorizonDays; i++) {
      const d = new Date(startBase.getTime() + i * 86400000);
      const dk = getDayKey(d);
      if (dk !== 'zo') {
        candidateDays.push(formatDateYMD(d));
      }
    }

    const whatsappPreferences = String(job.customer_preferences || '')
      .split('\n')
      .filter((line) => /^\s*whatsapp-test\s*:/i.test(line))
      .map((line) => line.replace(/^\s*whatsapp-test\s*:/i, '').trim().toLowerCase())
      .join(' ');
    const weekdayCodes: Record<string, string> = { maandag: 'ma', dinsdag: 'di', woensdag: 'wo', donderdag: 'do', vrijdag: 'vr', zaterdag: 'za', zondag: 'zo' };
    const requiredWeekdays = new Set<string>();
    const excludedWeekdays = new Set<string>();
    for (const [word, code] of Object.entries(weekdayCodes)) {
      const idx = whatsappPreferences.indexOf(word);
      if (idx < 0) continue;
      if (/\b(geen|niet|behalve|uitgezonderd)\s+(?:op\s+)?$/.test(whatsappPreferences.slice(Math.max(0, idx - 22), idx))) excludedWeekdays.add(code);
      else requiredWeekdays.add(code);
    }
    if (requiredWeekdays.size) {
      for (let index = candidateDays.length - 1; index >= 0; index--) {
        if (!requiredWeekdays.has(getDayKey(new Date(`${candidateDays[index]}T12:00:00`)))) candidateDays.splice(index, 1);
      }
    }
    if (excludedWeekdays.size) {
      for (let index = candidateDays.length - 1; index >= 0; index--) {
        if (excludedWeekdays.has(getDayKey(new Date(`${candidateDays[index]}T12:00:00`)))) candidateDays.splice(index, 1);
      }
    }
    const asMinute = (key: string, fallback: number) => {
      const value = getRuleValue<number | string>(input.rules, key, fallback);
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value)) {
        const [h, m] = value.split(':').map(Number);
        return h * 60 + m;
      }
      return fallback;
    };
    const planningBlocks = resolvePlanningBlocks({
      durationMinutes: effectiveDuration || 240,
      morningStart: asMinute('planning_vm_start', 480),
      morningEnd: asMinute('planning_vm_end', 720),
      afternoonStart: asMinute('planning_nm_start', 750),
      afternoonEnd: asMinute('planning_nm_end', 990),
    });
    const candidateEndByStart = new Map(planningBlocks.map((block) => [block.startMinute, block.endMinute]));
    const candidateStartTimes = planningBlocks.map((block) => block.startMinute).filter((startMin) => {
      if (/\b(voormiddag|ochtend|voor de middag)\b/.test(whatsappPreferences) && startMin >= 720) return false;
      if (/\b(namiddag|na de middag)\b/.test(whatsappPreferences) && startMin < 720) return false;
      const minMatch = whatsappPreferences.match(/\b(?:na|vanaf)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:u|uur)?\b/);
      if (minMatch) {
        const min = Number(minMatch[1]) * 60 + Number(minMatch[2] || 0);
        if (startMin < min) return false;
      }
      const maxMatch = whatsappPreferences.match(/\b(?:voor|uiterlijk)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:u|uur)?\b/);
      if (maxMatch) {
        const max = Number(maxMatch[1]) * 60 + Number(maxMatch[2] || 0);
        if (startMin > max) return false;
      }
      return true;
    });
    const appliedPreferenceDetails = [
      requiredWeekdays.size ? `voorkeursdagen ${Array.from(requiredWeekdays).join(', ')}` : '',
      excludedWeekdays.size ? `uitgesloten dagen ${Array.from(excludedWeekdays).join(', ')}` : '',
      candidateStartTimes.length < planningBlocks.length ? `voorkeurstijden ${candidateStartTimes.map((minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`).join(', ') || 'geen passend dagdeel'}` : '',
    ].filter(Boolean).join('; ');

    const preventOverlap = Boolean(getRuleValue(input.rules, 'prevent_double_booking', true));

    const isTechAvailableOnSlot = (tech: Technician, dateYmd: string, startMin: number, endMin: number): { ok: boolean; reason?: string } => {
      if (tech.unavailable_dates.includes(dateYmd)) {
        return { ok: false, reason: `Afwezig op ${dateYmd}` };
      }
      const d = new Date(`${dateYmd}T12:00:00`);
      const dk = getDayKey(d);
      const whDay = tech.working_hours?.[dk];
      if (!whDay || !whDay.enabled) {
        return { ok: false, reason: `Werkt niet op ${dk}` };
      }
      const workStart = timeToMinutes(whDay.start);
      const workEnd = timeToMinutes(whDay.end);
      if (startMin < workStart || endMin > workEnd) {
        return { ok: false, reason: `Buiten werkuren (${whDay.start}-${whDay.end})` };
      }
      if (preventOverlap) {
        for (const appt of input.existingAppointments) {
          if (appt.job_id === job.id && appt.status === 'voorstel') continue;
          if (appt.created_by === 'OptiGrid WhatsApp' && appt.is_simulation && appt.status === 'voorstel') continue;
          if (!appt.technician_ids.includes(tech.id)) continue;
          if (!appt.start_iso.startsWith(dateYmd)) continue;
          const aStart = timeToMinutes(appt.start_iso.slice(11, 16));
          const aEnd = timeToMinutes(appt.end_iso.slice(11, 16));
          if (startMin < aEnd && endMin > aStart) {
            return { ok: false, reason: `Overlap met bestaande afspraak (${appt.title})` };
          }
        }
      }
      return { ok: true };
    };

    setStep(
      'beschikbaarheid_controleren',
      'voltooid',
      `Beschikbaarheid en conflicten gecontroleerd over ${planningHorizonDays} kalenderdagen; ${candidateDays.length} kandidaatdatums (${candidateDays[0] || 'geen passende datum'} t.e.m. ${candidateDays[candidateDays.length - 1] || 'geen passende datum'}).${appliedPreferenceDetails ? ` Klantvoorkeur toegepast: ${appliedPreferenceDetails}.` : ''}`,
      'deterministische_regels'
    );

    // 9. Teams samenstellen
    const allowDynamic = Boolean(getRuleValue(input.rules, 'allow_dynamic_teams', false));
    const maxTeamSize = Number(getRuleValue(input.rules, 'max_team_size', Number.MAX_SAFE_INTEGER));
    const neededTeamSize = Math.min(maxTeamSize, Math.max(1, effectiveTeamSize));
    const teamCombinations: TeamCombination[] = [];

    const eligibleTechObjs = activeTechs.filter((t) => candidates.find((c) => c.technician_id === t.id)?.eligible);

    if (neededTeamSize === 1) {
      for (const t of eligibleTechObjs) {
        const wh = input.warehouses.find((w) => w.id === t.main_warehouse_id);
        const missingMaterials = missingWarehouseMaterials(job, wh);
        teamCombinations.push({
          id: uid('comb'),
          label: `${t.name} (Solo)`,
          technician_ids: [t.id],
          technician_names: [t.name],
          team_type: 'individueel',
          warehouse_id: t.main_warehouse_id,
          warehouse_name: wh?.name || 'Onbekend',
          team_id: null,
          feasible: missingMaterials.length === 0,
          selected: false,
          total_daily_capacity_hours: t.daily_capacity_hours ?? defaultCapHours,
          estimated_travel_minutes: candidates.find((c) => c.technician_id === t.id)?.estimated_travel_minutes ?? null,
          slot_start_iso: null,
          slot_end_iso: null,
          reasons: missingMaterials.length > 0
            ? missingMaterials.map((material) => `Voorraad ontbreekt: ${material}`)
            : ['Zelfstandige solo-uitvoering mogelijk'],
        });
      }
    } else {
      // Check fixed teams first
      for (const team of input.teams.filter((tm) => !tm.archived && tm.member_ids.length >= neededTeamSize)) {
        const members = activeTechs.filter((t) => team.member_ids.includes(t.id));
        const eligibleMembers = members.filter((m) => candidates.find((c) => c.technician_id === m.id)?.eligible);
        const lead = members.find((m) => m.can_lead_team === true && candidates.find((c) => c.technician_id === m.id)?.eligible);
        const hasLead = Boolean(lead);
        const allMembersEligible = members.length >= neededTeamSize && eligibleMembers.length === members.length;
        const wh = input.warehouses.find((w) => w.id === team.base_warehouse_id);
        const missingMaterials = missingWarehouseMaterials(job, wh);
        const leadTravel = lead
          ? candidates.find((c) => c.technician_id === lead.id)?.estimated_travel_minutes ?? null
          : null;
        teamCombinations.push({
          id: uid('comb'),
          label: `${team.name} (${members.map((m) => m.name).join(' + ')})`,
          technician_ids: members.map((m) => m.id),
          technician_names: members.map((m) => m.name),
          team_type: team.team_type,
          warehouse_id: team.base_warehouse_id,
          warehouse_name: wh?.name || 'Onbekend',
          team_id: team.id,
          feasible: hasLead && allMembersEligible && missingMaterials.length === 0,
          selected: false,
          total_daily_capacity_hours: members.reduce((s, m) => s + (m.daily_capacity_hours ?? defaultCapHours), 0),
          estimated_travel_minutes: leadTravel,
          slot_start_iso: null,
          slot_end_iso: null,
          reasons: [
            ...(!hasLead ? ['Geen geschikte ploegleider in de vaste ploeg'] : []),
            ...(!allMembersEligible
              ? members.filter((m) => !eligibleMembers.some((eligible) => eligible.id === m.id)).flatMap((m) => {
                  const candidate = candidates.find((c) => c.technician_id === m.id);
                  return candidate?.rejection_reasons.length
                    ? candidate.rejection_reasons.map((reason) => `${m.name}: ${reason}`)
                    : [`${m.name}: niet alle ploegleden zijn geschikt`];
                })
              : ['Alle ploegleden voldoen aan de vereiste competenties en beperkingen']),
            ...missingMaterials.map((material) => `Voorraad ontbreekt: ${material}`),
            ...(missingMaterials.length === 0 ? ['Vereiste materialen zijn in het testmagazijn beschikbaar'] : []),
          ],
        });
      }

      // Dynamic combinations (1 eligible lead + helpers/colleagues who can join dynamic teams)
      if (allowDynamic && activeTechs.length >= neededTeamSize) {
        const dynamicPool = eligibleTechObjs.filter((t) => t.can_join_dynamic_teams !== false);
        for (const lead of eligibleTechObjs) {
          if (lead.can_lead_team !== true && effectiveTeamSize > 1) continue;
          const helpers = dynamicPool.filter((h) => h.id !== lead.id);
          if (neededTeamSize === 2) {
            for (const helper of helpers) {
              const wh = input.warehouses.find((w) => w.id === lead.main_warehouse_id);
              const missingMaterials = missingWarehouseMaterials(job, wh);
              const leadTravel = candidates.find((c) => c.technician_id === lead.id)?.estimated_travel_minutes ?? null;
              teamCombinations.push({
                id: uid('comb'),
                label: `Dynamisch: ${lead.name} + ${helper.name}`,
                technician_ids: [lead.id, helper.id],
                technician_names: [lead.name, helper.name],
                team_type: 'dynamisch',
                warehouse_id: lead.main_warehouse_id,
                warehouse_name: wh?.name || 'Onbekend',
                team_id: null,
                feasible: missingMaterials.length === 0,
                selected: false,
                total_daily_capacity_hours:
                  (lead.daily_capacity_hours ?? defaultCapHours) + (helper.daily_capacity_hours ?? defaultCapHours),
                estimated_travel_minutes: leadTravel,
                slot_start_iso: null,
                slot_end_iso: null,
                reasons: missingMaterials.length > 0
                  ? missingMaterials.map((material) => `Voorraad ontbreekt: ${material}`)
                  : [`${lead.name} als ploegbaas + ${helper.name} als tweede technieker`],
              });
            }
          } else if (helpers.length >= neededTeamSize - 1) {
            const chosen = [lead, ...helpers.slice(0, neededTeamSize - 1)];
            const wh = input.warehouses.find((w) => w.id === lead.main_warehouse_id);
            const missingMaterials = missingWarehouseMaterials(job, wh);
            const leadTravel = candidates.find((c) => c.technician_id === lead.id)?.estimated_travel_minutes ?? null;
            teamCombinations.push({
              id: uid('comb'),
              label: `Dynamisch: ${chosen.map((c) => c.name).join(' + ')}`,
              technician_ids: chosen.map((c) => c.id),
              technician_names: chosen.map((c) => c.name),
              team_type: 'dynamisch',
              warehouse_id: lead.main_warehouse_id,
              warehouse_name: wh?.name || 'Onbekend',
              team_id: null,
              feasible: missingMaterials.length === 0,
              selected: false,
              total_daily_capacity_hours: chosen.reduce((s, m) => s + (m.daily_capacity_hours ?? defaultCapHours), 0),
              estimated_travel_minutes: leadTravel,
              slot_start_iso: null,
              slot_end_iso: null,
              reasons: missingMaterials.length > 0
                ? missingMaterials.map((material) => `Voorraad ontbreekt: ${material}`)
                : [`Dynamische ploeg van ${chosen.length} techniekers`],
            });
          }
        }
      }
    }

    setStep(
      'teams_samenstellen',
      'voltooid',
      `${teamCombinations.length} mogelijke teamcombinatie(s) samengesteld voor ploegsterkte ${neededTeamSize}.`,
      'deterministische_regels'
    );

    // 10. Reistijden bepalen
    setStep(
      'reistijden_bepalen',
      'voltooid',
      job.postal_code
        ? `Reistijdschattingen berekend o.b.v. Belgische postcodezones naar ${job.postal_code} ${job.city}.`
        : 'Postcode van werf ontbreekt; reistijden gemarkeerd als onbekend.',
      'deterministische_regels'
    );

    // 11. Planning optimaliseren (find earliest feasible slot for each feasible combination, rank deterministically)
    const durationMins = resolvedDurationMinutes;
    const slotCandidates: { comb: TeamCombination; startIso: string; endIso: string; score: number }[] = [];

    for (const comb of teamCombinations.filter((c) => c.feasible)) {
      const members = activeTechs.filter((t) => comb.technician_ids.includes(t.id));
      let foundSlot: { startIso: string; endIso: string; dayIndex: number } | null = null;

      for (let dIdx = 0; dIdx < candidateDays.length; dIdx++) {
        const ymd = candidateDays[dIdx];
        // Installaties reserveren een volledig dagdeel of een volledige werkdag.
        for (const startMin of candidateStartTimes) {
          const endMin = candidateEndByStart.get(startMin)!;
          const allOk = members.every((m) => isTechAvailableOnSlot(m, ymd, startMin, endMin).ok);
          if (allOk) {
            foundSlot = {
              startIso: makeBrusselsIso(ymd, startMin),
              endIso: makeBrusselsIso(ymd, endMin),
              dayIndex: dIdx,
            };
            break;
          }
        }
        if (foundSlot) break;
      }

      if (foundSlot) {
        comb.slot_start_iso = foundSlot.startIso;
        comb.slot_end_iso = foundSlot.endIso;
        // Lower score is better: earliest day + travel minutes + dynamic penalty
        const travelScore = comb.estimated_travel_minutes ?? 45;
        const typePenalty = comb.team_type === 'vast' ? 0 : comb.team_type === 'individueel' ? 0 : 8;
        const score = foundSlot.dayIndex * 30 + travelScore + typePenalty;
        slotCandidates.push({ comb, startIso: foundSlot.startIso, endIso: foundSlot.endIso, score });
      } else {
        comb.feasible = false;
        comb.reasons.push(`Geen vrij tijdslot gevonden binnen ${planningHorizonDays} kalenderdagen zonder overlap.`);
      }
    }

    slotCandidates.sort((a, b) => a.score - b.score);

    if (slotCandidates.length === 0) {
      const reasons = [
        eligibleTechObjs.length === 0
          ? 'Geen enkele technieker voldoet aan alle vereiste competenties/beperkingen.'
          : `Geen enkele geschikte ploeg heeft een vrij aaneensluitend tijdslot binnen ${planningHorizonDays} kalenderdagen.`,
      ];
      for (const c of candidates.filter((x) => !x.eligible)) {
        reasons.push(`${c.technician_name}: ${c.rejection_reasons.join(', ')}`);
      }
      setStep('planning_optimaliseren', 'mislukt', reasons[0], 'deterministische_regels');
      setStep('resultaat_valideren', 'geblokkeerd', 'Validatie niet uitgevoerd wegens ontbrekend voorstel.', 'deterministische_regels');
      exceptionReasons.push(...reasons);

      return {
        run: {
          id: runId,
          company_id: input.companyId,
          job_id: job.id,
          trigger_source: input.triggerSource,
          status: 'uitzondering',
          workflow_steps: steps,
          candidates,
          team_combinations: teamCombinations,
          events,
          proposals: [],
          summary_text: reasons[0],
          started_at: startedAt,
          completed_at: nowIso(),
        },
        createdAppointments: [],
        createdQuestions: [],
        exceptionReasons,
      };
    }

    const best = slotCandidates[0];
    best.comb.selected = true;
    for (const c of candidates) {
      if (best.comb.technician_ids.includes(c.technician_id)) {
        c.selected = true;
      }
    }

    const chosenStartMinute = timeToMinutes(best.startIso.slice(11, 16));
    const chosenEndMinute = timeToMinutes(best.endIso.slice(11, 16));
    const chosenBlock = planningBlocks.find((block) => block.startMinute === chosenStartMinute && block.endMinute === chosenEndMinute);
    setStep(
      'planning_optimaliseren',
      'voltooid',
      `Optimaal voorstel gevonden: ${best.comb.label} op ${best.startIso.slice(0, 10)} (${best.startIso.slice(11, 16)}–${best.endIso.slice(11, 16)}). Blok ${chosenBlock?.kind || 'FLEX'}: technische schatting ${((effectiveDuration || 240) / 60).toFixed(1)}u; volledige blokcapaciteit gereserveerd.`,
      'deterministische_regels'
    );

    // 12. Resultaat valideren
    setStep(
      'resultaat_valideren',
      'voltooid',
      'Alle harde beperkingen (competenties, dubbele boekingen, werkuren, max binnenunits) geverifieerd.',
      'deterministische_regels'
    );

    // 13. Planning opslaan
    const ts = nowIso();
    const proposal: Appointment = {
      id: uid('appt'),
      company_id: input.companyId,
      job_id: job.id,
      title: `${isTestOrder ? 'TESTVOORSTEL · ' : ''}${job.reference_code} · ${job.customer_name}`,
      start_iso: best.startIso,
      end_iso: best.endIso,
      technician_ids: best.comb.technician_ids,
      team_id: best.comb.team_id || null,
      warehouse_id: best.comb.warehouse_id,
      status: 'voorstel',
      is_simulation: input.simulationMode,
      assumptions,
      notes: input.simulationMode
        ? `Voorlopige simulatie (${this.adapterName}). Nog niet bevestigd.`
        : `${isTestOrder ? 'TESTVOORSTEL — uitsluitend testdata; geen klantafspraak. ' : ''}Automatisch voorstel (${this.adapterName}).`,
      created_by: 'OptiGrid Planner',
      created_at: ts,
      updated_at: ts,
    };
    createdAppointments.push(proposal);

    setStep(
      'planning_opslaan',
      'voltooid',
      input.simulationMode
        ? `Voorlopige simulatie-afspraak opgeslagen (${best.startIso.slice(0, 10)}).`
        : `Planningsvoorstel opgeslagen op ${best.startIso.slice(0, 10)} met ${best.comb.technician_names.join(' + ')}.`,
      'deterministische_regels'
    );

    return {
      run: {
        id: runId,
        company_id: input.companyId,
        job_id: job.id,
        trigger_source: input.triggerSource,
        status: 'voltooid',
        workflow_steps: steps,
        candidates,
        team_combinations: teamCombinations,
        events,
        proposals: createdAppointments,
        summary_text: `Voorstel gegenereerd voor ${job.reference_code}: ${best.comb.technician_names.join(' + ')} op ${best.startIso.slice(0, 10)} (${best.startIso.slice(11, 16)}–${best.endIso.slice(11, 16)}).`,
        started_at: startedAt,
        completed_at: nowIso(),
      },
      createdAppointments,
      createdQuestions,
      exceptionReasons: [],
    };
  }
}

export const defaultScheduler: SchedulingAdapter = new DeterministicConstraintScheduler();
