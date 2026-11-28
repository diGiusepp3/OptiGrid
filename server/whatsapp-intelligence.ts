import { isExplicitAppointmentAgreement } from './whatsapp-conversation.ts';

export type WhatsAppIntentKind =
  | 'choose_option'
  | 'request_alternative'
  | 'technical_question'
  | 'agree'
  | 'reject'
  | 'other';

export type WhatsAppIntelligenceContext = {
  history?: { role: 'customer' | 'assistant'; text: string; timestamp?: string }[];
  facts?: Record<string, string>;
  active_slots?: Record<string, string>;
  job_summary?: string;
  options?: { id: string; start_iso: string; end_iso: string }[];
  knowledge?: { id: string; title: string; answer_text: string }[];
};

export type WhatsAppProposedAction =
  | { type: 'select_option'; option_id: string }
  | { type: 'request_alternative'; preference?: string }
  | { type: 'answer_knowledge'; knowledge_ids: string[] }
  | { type: 'handoff' };

export type WhatsAppInterpretation = {
  intents: WhatsAppIntentKind[];
  selected_option_ids: string[];
  selected_date: string;
  customer_preferences: string[];
  knowledge_ids: string[];
  reply_guidance: string;
  confidence: number;
  requires_handoff: boolean;
  actions: WhatsAppProposedAction[];
};

export type WhatsAppIntelligenceProvider = (prompt: string, schema: Record<string, unknown>) => Promise<unknown>;

const INTENTS: WhatsAppIntentKind[] = [
  'choose_option', 'request_alternative', 'technical_question', 'agree', 'reject', 'other',
];
const MAX_HISTORY = 12;
const MAX_OPTIONS = 12;
const MAX_KNOWLEDGE = 12;

export const WHATSAPP_INTERPRETATION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    intents: { type: 'array', items: { type: 'string', enum: INTENTS }, maxItems: INTENTS.length },
    selected_option_ids: { type: 'array', items: { type: 'string' }, maxItems: MAX_OPTIONS },
    selected_date: { type: 'string' },
    customer_preferences: { type: 'array', items: { type: 'string' }, maxItems: 8 },
    knowledge_ids: { type: 'array', items: { type: 'string' }, maxItems: MAX_KNOWLEDGE },
    reply_guidance: { type: 'string' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    requires_handoff: { type: 'boolean' },
  },
  required: ['intents', 'selected_option_ids', 'selected_date', 'customer_preferences', 'knowledge_ids', 'reply_guidance', 'confidence', 'requires_handoff'],
};

function boundedContext(input: WhatsAppIntelligenceContext): WhatsAppIntelligenceContext {
  const entries = (value?: Record<string, string>) => Object.fromEntries(
    Object.entries(value || {}).slice(0, 20).map(([key, item]) => [key.slice(0, 80), String(item).slice(0, 500)])
  );
  return {
    history: (input.history || []).slice(-MAX_HISTORY).map((entry) => ({
      role: entry.role,
      text: String(entry.text).slice(0, 700),
      ...(entry.timestamp ? { timestamp: entry.timestamp.slice(0, 40) } : {}),
    })),
    facts: entries(input.facts),
    active_slots: entries(input.active_slots),
    job_summary: String(input.job_summary || '').slice(0, 1000),
    options: (input.options || []).slice(0, MAX_OPTIONS).map(({ id, start_iso, end_iso }) => ({
      id: String(id).slice(0, 120), start_iso: String(start_iso).slice(0, 40), end_iso: String(end_iso).slice(0, 40),
    })),
    knowledge: (input.knowledge || []).slice(0, MAX_KNOWLEDGE).map(({ id, title, answer_text }) => ({
      id: String(id).slice(0, 120), title: String(title).slice(0, 300), answer_text: String(answer_text).slice(0, 2000),
    })),
  };
}

function normalize(value: string): string {
  return value.toLocaleLowerCase('nl-BE').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function localDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dateForReference(reference: string, now: Date): string {
  const today = localDate(now.toISOString());
  const [year, month, date] = today.split('-').map(Number);
  const day = new Date(Date.UTC(year, month - 1, date, 12));
  const normalized = normalize(reference);
  if (/\b(overmorgen|overmorg(en)?|binnen twee dagen)\b/.test(normalized)) day.setUTCDate(day.getUTCDate() + 2);
  else if (/\b(morgen|tomorrow)\b/.test(normalized)) day.setUTCDate(day.getUTCDate() + 1);
  else if (/\b(vandaag|today)\b/.test(normalized)) return today;
  else {
    const weekdays: Record<string, number> = {
      zondag: 0, maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6,
    };
    const found = Object.entries(weekdays).find(([name]) => new RegExp(`\\b${name}\\b`).test(normalized));
    if (!found) return '';
    const current = day.getUTCDay();
    let delta = (found[1] - current + 7) % 7;
    if (delta === 0 || /\bvolgende\b/.test(normalized)) delta += 7;
    day.setUTCDate(day.getUTCDate() + delta);
  }
  return localDate(day.toISOString());
}

function deterministicOptionIds(message: string, context: WhatsAppIntelligenceContext, now: Date): string[] {
  const options = context.options || [];
  const normalized = normalize(message);
  const ids: string[] = [];
  const indexMatches: { index: number; value: string }[] = [...normalized.matchAll(/\boptie\s*(\d{1,2})\b/g)]
    .map((match) => ({ index: Number(match[1]), value: match[0] }));
  const ordinalWords: Record<string, number> = { eerste: 1, tweede: 2, derde: 3, vierde: 4, laatste: options.length };
  for (const [word, index] of Object.entries(ordinalWords)) {
    if (new RegExp(`\\b(?:de\\s+)?${word}\\s+(?:optie|datum|slot)\\b`).test(normalized)) indexMatches.push({ index, value: word });
  }
  if (/^\s*\d{1,2}\s*$/.test(normalized)) indexMatches.push({ index: Number(normalized.trim()), value: normalized.trim() });
  for (const match of indexMatches) {
    const index = match.index;
    if (index >= 1 && index <= options.length) ids.push(options[index - 1].id);
  }
  const weekdayNames = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const refs: string[] = [];
  if (/\b(overmorgen|morgen|vandaag)\b/.test(normalized)) refs.push(normalized.match(/\b(overmorgen|morgen|vandaag)\b/)![0]);
  for (const weekday of weekdayNames) {
    if (new RegExp(`\\b${weekday}\\b`).test(normalized)) refs.push(weekday);
  }
  for (const match of normalized.matchAll(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g)) {
    const year = match[3] ? (match[3].length === 2 ? `20${match[3]}` : match[3]) : localDate(now.toISOString()).slice(0, 4);
    refs.push(`${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`);
  }
  for (const reference of refs) {
    const target = /^\d{4}-\d{2}-\d{2}$/.test(reference) ? reference : dateForReference(reference, now);
    if (!target) continue;
    let matching = options.filter((option) => localDate(option.start_iso) === target);
    const clock = /\b(?:na|vanaf|later dan|voor|tot)\s+\d{1,2}\b/.test(normalized)
      ? null
      : normalized.match(/\b(?:om\s+(\d{1,2})(?::(\d{2}))?|(?:om\s*)?(\d{1,2})(?::(\d{2}))?\s*(?:u|uur))\b/);
    if (clock) {
      const requestedTime = `${(clock[1] || clock[3]).padStart(2, '0')}:${(clock[2] || clock[4] || '00').padStart(2, '0')}`;
      matching = matching.filter((option) => {
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(option.start_iso));
        return `${parts.find((part) => part.type === 'hour')?.value}:${parts.find((part) => part.type === 'minute')?.value}` === requestedTime;
      });
    }
    for (const option of matching) ids.push(option.id);
  }
  return [...new Set(ids)];
}

function safePreferences(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map((item) => String(item).trim().slice(0, 300)).filter(Boolean))].slice(0, 8);
}

export async function interpretWhatsAppMessage(params: {
  message: string;
  context: WhatsAppIntelligenceContext;
  now?: Date;
  provider?: WhatsAppIntelligenceProvider;
}): Promise<WhatsAppInterpretation> {
  const message = String(params.message || '').trim().slice(0, 2000);
  const context = boundedContext(params.context || {});
  const now = params.now || new Date();
  if (!message) return {
    intents: ['other'], selected_option_ids: [], selected_date: '', customer_preferences: [], knowledge_ids: [],
    reply_guidance: '', confidence: 0, requires_handoff: true, actions: [{ type: 'handoff' }],
  };

  const prompt = `Interpreteer dit klantbericht voor een HVAC-planningsgesprek. Gebruik alle relevante delen van het korte gesprek; een bericht kan meerdere intenties en voorkeuren bevatten. Geef geen feiten buiten de gevalideerde kennis. Kies alleen aangeboden opties die duidelijk bij het bericht passen. Datums zijn lokale datums in Europe/Brussels. Alle acties zijn voorstellen: voer niets uit en bevestig geen afspraak. Bij twijfel of een niet-beantwoorde technische vraag: requires_handoff=true. Schrijf kort in natuurlijk Nederlands (België).\n\nHUIDIGE TIJD: ${now.toISOString()}\nCONTEXT (begrensd): ${JSON.stringify(context)}\nNIEUW BERICHT: ${message}`;
  let data: any = {};
  let providerFailed = false;
  if (params.provider) {
    try { data = await params.provider(prompt, WHATSAPP_INTERPRETATION_SCHEMA); } catch { providerFailed = true; }
  }
  const allowedIds = new Set(context.options?.map((option) => option.id) || []);
  const deterministicIds = deterministicOptionIds(message, context, now).filter((id) => allowedIds.has(id));
  // A provider may only echo a choice grounded by an unambiguous message-to-option match.
  const modelIds = Array.isArray(data?.selected_option_ids)
    ? data.selected_option_ids.map(String).filter((id: string) => allowedIds.has(id) && deterministicIds.includes(id))
    : [];
  const selectedOptionIds: string[] = [...new Set([...deterministicIds, ...modelIds])];
  if (selectedOptionIds.length > 1) selectedOptionIds.length = 0;
  const knowledgeIdsAllowed = new Set(context.knowledge?.map((item) => item.id) || []);
  const knowledgeIds: string[] = Array.isArray(data?.knowledge_ids)
    ? [...new Set<string>(data.knowledge_ids.map(String).filter((id: string) => knowledgeIdsAllowed.has(id)))].slice(0, MAX_KNOWLEDGE)
    : [];
  let intents: WhatsAppIntentKind[] = Array.isArray(data?.intents)
    ? [...new Set<WhatsAppIntentKind>(data.intents.filter((intent: unknown): intent is WhatsAppIntentKind => INTENTS.includes(intent as WhatsAppIntentKind)))]
    : [];
  const normalizedMessage = normalize(message);
  const asksAlternative = /\b(andere (?:dag|datum|tijd)|alternatief|later|vroeger|past niet|komt niet uit)\b/.test(normalizedMessage);
  if (asksAlternative) {
    intents = intents.filter((intent) => intent !== 'agree' && intent !== 'choose_option');
    if (!intents.includes('request_alternative')) intents.push('request_alternative');
  }
  if (intents.includes('agree') && !isExplicitAppointmentAgreement(message)) intents = intents.filter((intent) => intent !== 'agree');
  if (intents.includes('choose_option') && selectedOptionIds.length === 0) intents = intents.filter((intent) => intent !== 'choose_option');
  if (selectedOptionIds.length && !intents.includes('choose_option')) intents.push('choose_option');
  if (!intents.length) intents = ['other'];
  const technical = intents.includes('technical_question');
  const requiresHandoff = providerFailed || Boolean(data?.requires_handoff) || (technical && knowledgeIds.length === 0);
  const knowledge = (context.knowledge || []).filter((item) => knowledgeIds.includes(item.id));
  // Use only validated source text for technical guidance; model-generated claims are not trusted.
  const replyGuidance = technical && !requiresHandoff ? knowledge.map((item) => item.answer_text).filter(Boolean).join('\n') : '';
  const preferenceItems = safePreferences(data?.customer_preferences);
  const preference = preferenceItems.join('; ');
  const actions: WhatsAppProposedAction[] = [];
  for (const optionId of selectedOptionIds) actions.push({ type: 'select_option', option_id: optionId });
  if (intents.includes('request_alternative') || intents.includes('reject')) actions.push({ type: 'request_alternative', ...(preference ? { preference } : {}) });
  if (technical && knowledgeIds.length && !requiresHandoff) actions.push({ type: 'answer_knowledge', knowledge_ids: knowledgeIds });
  if (requiresHandoff) actions.push({ type: 'handoff' });
  const selectedDate = selectedOptionIds.length
    ? localDate((context.options || []).find((option) => option.id === selectedOptionIds[0])?.start_iso || '')
    : '';
  return {
    intents,
    selected_option_ids: selectedOptionIds,
    selected_date: selectedDate,
    customer_preferences: preferenceItems,
    knowledge_ids: knowledgeIds,
    reply_guidance: replyGuidance,
    confidence: providerFailed ? 0 : Math.max(0, Math.min(1, Number(data?.confidence) || (deterministicIds.length ? 0.8 : 0))),
    requires_handoff: requiresHandoff,
    actions,
  };
}

