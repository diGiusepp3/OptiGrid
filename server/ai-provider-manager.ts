export type AIProvider = 'dolphin' | 'openai' | 'hybrid' | 'codex_cli' | 'n8n';
export type AIProviderCapabilities = { text: boolean; vision: boolean; structuredOutput: boolean };
export type AIProviderConfig = {
  provider: AIProvider;
  model: string;
  endpoint: string | null;
  timeoutMs: number;
  capabilities: AIProviderCapabilities;
  fallbackEnabled: boolean;
  openAIVision: boolean;
};

const providerNames: AIProvider[] = ['dolphin', 'openai', 'hybrid', 'codex_cli', 'n8n'];
const bool = (value: string | undefined) => value === 'true' || value === '1';

export function resolveAIProviderConfig(env: NodeJS.ProcessEnv = process.env, providerOverride?: string): AIProviderConfig {
  const raw = (providerOverride || env.AI_PROVIDER || 'openai').trim().toLowerCase() as AIProvider;
  if (!providerNames.includes(raw)) throw new Error(`Ongeldige AI_PROVIDER: ${raw}`);
  const provider = raw;
  const endpoint = (env.LOCAL_MODEL_URL || '').trim().replace(/\/$/, '') || null;
  const model = provider === 'openai'
    ? (env.OPENAI_API_MODEL || 'gpt-4.1-mini').trim()
    : provider === 'codex_cli'
      ? (env.CODEX_MODEL || 'codex-default').trim()
      : (env.LOCAL_MODEL_NAME || 'dolphin').trim();
  const configuredVision = bool(env.LOCAL_MODEL_SUPPORTS_VISION);
  const openAIModelSupportsVision = bool(env.OPENAI_MODEL_SUPPORTS_VISION) || /^gpt-(?:4\.1|4o)(?:-|$)/i.test((env.OPENAI_API_MODEL || 'gpt-4.1-mini').trim());
  return {
    provider,
    model,
    endpoint: provider === 'dolphin' || provider === 'hybrid' ? endpoint : null,
    timeoutMs: Math.max(1_000, Math.min(300_000, Number(env.AI_TIMEOUT_MS) || 90_000)),
    capabilities: {
      text: provider === 'dolphin' || provider === 'hybrid' ? Boolean(endpoint) : true,
      vision: provider === 'dolphin' || provider === 'hybrid' ? configuredVision : provider === 'openai' ? openAIModelSupportsVision : provider === 'codex_cli',
      structuredOutput: true,
    },
    fallbackEnabled: bool(env.AI_ALLOW_EXTERNAL_FALLBACK),
    openAIVision: openAIModelSupportsVision,
  };
}

export function resolveOpenAICompatibleChatEndpoint(baseUrl: string): string {
  const url = baseUrl.trim().replace(/\/$/, '');
  if (!url) throw new Error('Inference-endpoint ontbreekt.');
  if (url.endsWith('/chat/completions')) return url;
  if (url.endsWith('/v1')) return `${url}/chat/completions`;
  return `${url}/v1/chat/completions`;
}

export type AIRequestPlan = { providers: Exclude<AIProvider, 'n8n'>[]; fallbackReason: string | null };

export function planAIRequest(config: AIProviderConfig, hasImages: boolean): AIRequestPlan {
  if (config.provider === 'n8n') throw new Error('n8n-runtime is alleen een contract; er is geen actieve provideradapter geconfigureerd.');
  if (config.provider === 'dolphin') {
    if (!config.endpoint) throw new Error('Dolphin is geselecteerd, maar LOCAL_MODEL_URL ontbreekt.');
    if (hasImages && !config.capabilities.vision) throw new Error('Dolphin is tekst-only; afbeeldingen zijn niet doorgestuurd. Kies een vision-provider of configureer aantoonbare vision-ondersteuning.');
    return { providers: ['dolphin'], fallbackReason: null };
  }
  if (config.provider === 'openai') {
    if (hasImages && !config.capabilities.vision) throw new Error('Het geselecteerde OpenAI-model is niet expliciet als vision-geschikt geconfigureerd; afbeeldingen zijn niet doorgestuurd.');
    return { providers: ['openai'], fallbackReason: null };
  }
  if (config.provider === 'codex_cli') return { providers: ['codex_cli'], fallbackReason: null };
  if (config.provider === 'hybrid') {
    if (!config.endpoint) throw new Error('Hybrid vereist een geconfigureerde lokale inference-endpoint.');
    if (hasImages && !config.capabilities.vision && config.fallbackEnabled && config.openAIVision) return { providers: ['openai'], fallbackReason: 'Lokale provider ondersteunt geen vision; externe multimodale overdracht is expliciet toegestaan.' };
    if (hasImages && !config.capabilities.vision && config.fallbackEnabled && !config.openAIVision) throw new Error('Dolphin is tekst-only en het gekozen OpenAI-model is niet vision-geschikt; afbeeldingen zijn niet doorgestuurd.');
    if (hasImages && !config.capabilities.vision) throw new Error('Hybrid kan afbeeldingen niet lokaal analyseren en externe fallback is niet toegestaan.');
    return { providers: ['dolphin', ...(config.fallbackEnabled ? ['openai' as const] : [])], fallbackReason: config.fallbackEnabled ? 'Lokale providerfout; expliciet toegestane OpenAI-fallback.' : null };
  }
  throw new Error('AI-providerconfiguratie ongeldig.');
}

export function validateCanonicalAIObject(value: unknown, requiredKeys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('AI-provider gaf geen JSON-object terug.');
  const result = value as Record<string, unknown>;
  const missing = requiredKeys.filter((key) => !(key in result));
  if (missing.length) throw new Error(`AI-uitvoer mist verplichte velden: ${missing.join(', ')}`);
  return result;
}

export type AIProviderObservation = {
  requestedProvider: AIProvider;
  usedProvider: Exclude<AIProvider, 'hybrid' | 'n8n'>;
  model: string;
  operation: string;
  durationMs: number;
  tokenKind: 'actual' | 'estimated' | 'unknown';
  inputTokens: number | null;
  outputTokens: number | null;
  costEur: number | null;
  cacheHit: boolean;
  fallbackReason: string | null;
  status: 'success' | 'error';
  planningRunId: string | null;
};

export function n8nRuntimeContract() {
  return { contractVersion: '1', transport: 'http-webhook', auth: 'server-managed-secret', streaming: false, status: 'planned', requiredFields: ['run_id', 'tenant_id', 'operation', 'schema_version', 'payload'] } as const;
}
