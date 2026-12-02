import { spawn, spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { JobAIAnalysis, KnowledgeItem, ResultSourceType } from '../src/types.ts';
import { doclingAdapter, sqliteVecAdapter } from './adapters.ts';
import { planAIRequest, resolveAIProviderConfig, resolveOpenAICompatibleChatEndpoint, validateCanonicalAIObject } from './ai-provider-manager.ts';
import { db, nowIso, uid } from './db.ts';
import {
  interpretWhatsAppMessage,
  type WhatsAppIntelligenceContext,
  type WhatsAppIntentKind,
  type WhatsAppProposedAction,
} from './whatsapp-intelligence.ts';

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

async function getMonthlyBudgetStatus(companyId: string): Promise<{ spentEur: number; budgetEur: number; exceeded: boolean }> {
  const ruleRow = await db
    .prepare(
      `SELECT value_json FROM business_rules WHERE company_id = ? AND rule_key = 'monthly_ai_budget_eur' AND enabled = 1`
    )
    .get(companyId) as { value_json: string } | undefined;

  const budgetEur = ruleRow ? Number(JSON.parse(ruleRow.value_json)) : 0;
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const spentRow = await db
    .prepare(
      `SELECT COALESCE(SUM(estimated_cost_eur), 0) as total FROM ai_usage_logs WHERE company_id = ? AND created_at LIKE ?`
    )
    .get(companyId, `${monthPrefix}%`) as { total: number };

  const spentEur = Number(spentRow?.total || 0);
  return {
    spentEur,
    budgetEur,
    exceeded: budgetEur > 0 && spentEur >= budgetEur,
  };
}

function estimateCostEur(inputTokens: number, outputTokens: number, isLocal = false): number | null {
  if (isLocal) return null;
  return Number(((inputTokens * 0.00000125 + outputTokens * 0.00001) * 0.92).toFixed(6));
}

async function logUsage(params: {
  companyId: string;
  jobId: string | null;
  operation: string;
  model: string;
  sourceType: ResultSourceType;
  inputTokens: number;
  outputTokens: number;
  cached: boolean;
  isLocal?: boolean;
  durationMs: number;
}): Promise<void> {
  const cost = params.cached ? 0 : estimateCostEur(params.inputTokens, params.outputTokens, params.isLocal);
  await db.prepare(`
    INSERT INTO ai_usage_logs (id, company_id, job_id, operation, model, source_type, input_tokens, output_tokens, estimated_cost_eur, cached, duration_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid('usage'),
    params.companyId,
    params.jobId,
    params.operation,
    params.model,
    params.sourceType,
    params.inputTokens,
    params.outputTokens,
    cost,
    params.cached ? 1 : 0,
    params.durationMs,
    nowIso()
  );
}

function resolveCodexBinary(): { bin: string; found: boolean } {
  const localBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'codex');
  if (fs.existsSync(localBin)) return { bin: localBin, found: true };
  return { bin: 'codex', found: false };
}

let cachedLoginCheck: { at: number; loggedIn: boolean; detail: string } | null = null;

export function getCodexServerAuthStatus(): {
  configured: boolean;
  auth_method: 'api_key' | 'codex_login' | 'niet_geconfigureerd';
  binary_found: boolean;
  codex_home: string;
  model: string;
  detail: string;
} {
  const apiKey = (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY || '').trim();
  const hasApiKey = Boolean(apiKey && apiKey !== 'MY_OPENAI_API_KEY');
  const codexHome = (process.env.CODEX_HOME || '').trim() || path.join(os.homedir(), '.codex');
  const authJsonPath = path.join(codexHome, 'auth.json');
  const hasAuthFile = fs.existsSync(authJsonPath);
  const { bin, found } = resolveCodexBinary();
  const model = hasApiKey
    ? `OpenAI API (${(process.env.OPENAI_API_MODEL || 'gpt-4.1-mini').trim()})`
    : (process.env.CODEX_MODEL || '').trim() || 'standaard (Codex CLI)';

  if (hasApiKey) {
    return {
      configured: true,
      auth_method: 'api_key',
      binary_found: found,
      codex_home: codexHome,
      model,
      detail: 'API-sleutel actief op server',
    };
  }

  if (hasAuthFile) {
    return {
      configured: true,
      auth_method: 'codex_login',
      binary_found: found,
      codex_home: codexHome,
      model,
      detail: `Server-sessie gevonden (${authJsonPath})`,
    };
  }

  // Fallback: probe `codex login status` (covers OS keyring auth) with short 15s cache
  const now = Date.now();
  if (!cachedLoginCheck || now - cachedLoginCheck.at > 15_000) {
    try {
      const check = spawnSync(bin, ['login', 'status'], {
        encoding: 'utf8',
        timeout: 2500,
        shell: false,
        env: { ...process.env, CODEX_HOME: codexHome },
      });
      const out = `${check.stdout || ''} ${check.stderr || ''}`.trim();
      const loggedIn = check.status === 0 && !/not logged in/i.test(out);
      cachedLoginCheck = {
        at: now,
        loggedIn,
        detail: loggedIn ? out || 'Ingelogd via codex login' : out || 'Niet ingelogd op server',
      };
    } catch {
      cachedLoginCheck = { at: now, loggedIn: false, detail: 'Codex login status niet beschikbaar' };
    }
  }

  if (cachedLoginCheck.loggedIn) {
    return {
      configured: true,
      auth_method: 'codex_login',
      binary_found: found,
      codex_home: codexHome,
      model,
      detail: cachedLoginCheck.detail,
    };
  }

  return {
    configured: false,
    auth_method: 'niet_geconfigureerd',
    binary_found: found,
    codex_home: codexHome,
    model,
    detail: 'Voer `codex login` uit op de server of stel OPENAI_API_KEY in.',
  };
}

function assertInsideDir(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Ongeldig bestandspad buiten geïsoleerde werkmap.');
  }
  return resolvedTarget;
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Model antwoordde niet in geldig JSON-formaat.');
  }
}

async function runLocalModelSingleShot(params: {
  prompt: string;
  schema: Record<string, unknown>;
  images?: { mimeType: string; base64: string }[];
  timeoutMs?: number;
}): Promise<{ data: any; inputTokens: number; outputTokens: number; modelLabel: string; isLocal: boolean; sourceType: ResultSourceType }> {
  const rawUrl = (process.env.LOCAL_MODEL_URL || '').trim();
  if (!rawUrl) {
    throw new Error('LOCAL_MODEL_URL is niet ingesteld.');
  }

  const endpoint = resolveOpenAICompatibleChatEndpoint(rawUrl);
  const modelName = (process.env.LOCAL_MODEL_NAME || 'qwen2.5-vl:7b').trim();

  const contentParts: any[] = [
    {
      type: 'text',
      text: `${params.prompt}\n\nAntwoord UITSLUITEND met één geldig JSON-object dat exact voldoet aan dit JSON-schema:\n${JSON.stringify(params.schema)}`,
    },
  ];

  for (const img of (params.images || []).slice(0, 12)) {
    contentParts.push({
      type: 'image_url',
      image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 90_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Je bent OptiGrid AI. Geef precies één bondig JSON-antwoord in Nederlands (België).' },
          { role: 'user', content: contentParts },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Lokaal model gaf status ${res.status}: ${errTxt.slice(0, 240)}`);
    }

    const payload = (await res.json()) as any;
    const rawContent = String(payload?.choices?.[0]?.message?.content || '');
    if (!rawContent.trim()) {
      throw new Error('Lokaal model gaf een leeg antwoord terug.');
    }

    const data = extractJsonObject(rawContent);
    const inputTokens = Number(payload?.usage?.prompt_tokens ?? Math.ceil(params.prompt.length / 4));
    const outputTokens = Number(payload?.usage?.completion_tokens ?? Math.ceil(rawContent.length / 4));

    return {
      data,
      inputTokens,
      outputTokens,
      modelLabel: `lokaal (${modelName})`,
      isLocal: true,
      sourceType: 'lokale_kennis',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runOpenAIResponsesSingleShot(params: {
  prompt: string;
  schema: Record<string, unknown>;
  images?: { mimeType: string; base64: string }[];
  timeoutMs?: number;
}): Promise<{ data: any; inputTokens: number; outputTokens: number; modelLabel: string; isLocal: boolean; sourceType: ResultSourceType }> {
  const apiKey = (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_OPENAI_API_KEY') throw new Error('OpenAI API-sleutel ontbreekt.');
  const model = (process.env.OPENAI_API_MODEL || 'gpt-4.1-mini').trim();
  const content: Array<Record<string, unknown>> = [{ type: 'input_text', text: params.prompt }];
  for (const image of params.images || []) {
    content.push({
      type: 'input_image',
      image_url: `data:${image.mimeType};base64,${image.base64}`,
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 90_000);
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: [{ role: 'user', content }],
        text: {
          format: {
            type: 'json_schema',
            name: 'optigrid_analysis',
            strict: true,
            schema: params.schema,
          },
        },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`OpenAI Responses API gaf status ${response.status}: ${detail.slice(0, 400)}`);
    }
    const payload = await response.json() as any;
    const text = Array.isArray(payload.output)
      ? payload.output.flatMap((item: any) => Array.isArray(item.content) ? item.content : [])
        .filter((item: any) => item.type === 'output_text')
        .map((item: any) => String(item.text || ''))
        .join('\n')
      : '';
    if (!text.trim()) throw new Error('OpenAI Responses API gaf geen gestructureerde uitvoer terug.');
    return {
      data: extractJsonObject(text),
      inputTokens: Number(payload.usage?.input_tokens || Math.ceil(params.prompt.length / 4)),
      outputTokens: Number(payload.usage?.output_tokens || Math.ceil(text.length / 4)),
      modelLabel: `OpenAI API (${model})`,
      isLocal: false,
      sourceType: 'openai_api',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runCodexSingleShot(params: {
  prompt: string;
  schema: Record<string, unknown>;
  images?: { mimeType: string; base64: string }[];
  timeoutMs?: number;
  companyId?: string;
  operation?: string;
  planningRunId?: string | null;
}): Promise<{ data: any; inputTokens: number; outputTokens: number; modelLabel: string; isLocal: boolean; sourceType: ResultSourceType }> {
  let selectedProvider: string | undefined;
  if (params.companyId) {
    const row = await db.prepare(`SELECT config_json FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(params.companyId) as { config_json?: string } | undefined;
    try { selectedProvider = JSON.parse(row?.config_json || '{}').active_provider; } catch { selectedProvider = undefined; }
  }
  const config = resolveAIProviderConfig(process.env, selectedProvider);
  const plan = planAIRequest(config, Boolean(params.images?.length));
  const recordObservation = async (entry: {
    usedProvider: string; model: string; durationMs: number; status: 'success' | 'error'; error?: string; fallbackReason?: string | null;
  }) => {
    if (!params.companyId) return;
    await db.prepare(`INSERT INTO ai_provider_observations
      (id, company_id, planning_run_id, requested_provider, used_provider, model, operation, duration_ms, token_kind, input_tokens, output_tokens, cost_eur, cache_hit, fallback_reason, status, error_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unknown', NULL, NULL, NULL, 0, ?, ?, ?, ?)`)
      .run(uid('aip'), params.companyId, params.planningRunId || null, config.provider, entry.usedProvider, entry.model,
        params.operation || 'AI single-shot', Math.max(0, entry.durationMs), entry.fallbackReason || null, entry.status,
        entry.error?.slice(0, 1000) || null, nowIso()).catch(() => undefined);
  };
  const validate = (result: Awaited<ReturnType<typeof runLocalModelSingleShot>>) => {
    const required = Array.isArray(params.schema.required) ? params.schema.required.map(String) : [];
    return { ...result, data: validateCanonicalAIObject(result.data, required) };
  };
  let lastError: unknown;
  for (const provider of plan.providers) {
    const attemptStarted = Date.now();
    try {
      if (provider === 'dolphin') {
        const result = validate(await runLocalModelSingleShot({ ...params, timeoutMs: params.timeoutMs ?? config.timeoutMs }));
        await recordObservation({ usedProvider: provider, model: result.modelLabel, durationMs: Date.now() - attemptStarted, status: 'success' });
        return result;
      }
      if (provider === 'openai') {
        const result = validate(await runOpenAIResponsesSingleShot({ ...params, timeoutMs: params.timeoutMs ?? config.timeoutMs }));
        await recordObservation({ usedProvider: provider, model: result.modelLabel, durationMs: Date.now() - attemptStarted, status: 'success', fallbackReason: config.provider === 'hybrid' ? plan.fallbackReason : null });
        return result;
      }
      if (provider === 'codex_cli') {
        const status = getCodexServerAuthStatus();
        if (!status.configured || status.auth_method === 'api_key') {
          if (status.auth_method === 'api_key') throw new Error('codex_cli is geselecteerd, maar alleen een API-sleutel is geconfigureerd. Kies expliciet openai of configureer Codex CLI-login.');
          throw new Error('Codex CLI is geselecteerd maar niet ingelogd.');
        }
        break;
      }
    } catch (error) {
      lastError = error;
      await recordObservation({ usedProvider: provider, model: config.model, durationMs: Date.now() - attemptStarted, status: 'error', error: error instanceof Error ? error.message : String(error), fallbackReason: config.provider === 'hybrid' ? `Vorige provider faalde: ${error instanceof Error ? error.message : String(error)}` : null });
      if (provider === plan.providers[plan.providers.length - 1]) throw error;
    }
  }
  if (lastError && config.provider !== 'codex_cli' && plan.providers.length === 1) throw lastError;
  if (config.provider !== 'codex_cli' && plan.providers.includes('codex_cli') === false && !lastError) {
    throw new Error('Geen uitvoerbare AI-provider beschikbaar.');
  }
  const authStatus = getCodexServerAuthStatus();
  const apiKey = (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY || '').trim();
  if (!authStatus.configured || authStatus.auth_method !== 'codex_login') throw lastError || new Error('Codex CLI is niet beschikbaar.');

  const cliStartedAt = Date.now();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'optigrid-codex-'));
  try {
    const schemaPath = assertInsideDir(tmpDir, path.join(tmpDir, 'schema.json'));
    const outputPath = assertInsideDir(tmpDir, path.join(tmpDir, 'output.json'));
    fs.writeFileSync(schemaPath, JSON.stringify(params.schema, null, 2), 'utf8');

    const imagePaths: string[] = [];
    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };

    (params.images || []).slice(0, 12).forEach((img, idx) => {
      const ext = extMap[img.mimeType.toLowerCase()] || 'jpg';
      const imgPath = assertInsideDir(tmpDir, path.join(tmpDir, `photo_${idx}.${ext}`));
      fs.writeFileSync(imgPath, Buffer.from(img.base64, 'base64'));
      imagePaths.push(imgPath);
    });

    const args: string[] = [
      'exec',
      '--ephemeral',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '--color',
      'never',
      '--json',
      '--output-schema',
      schemaPath,
      '-o',
      outputPath,
    ];

    const configuredModel = (process.env.CODEX_MODEL || '').trim();
    if (configuredModel) {
      args.push('-m', configuredModel);
    }

    for (const imgPath of imagePaths) {
      args.push('--image', imgPath);
    }

    args.push('-');

    const { bin } = resolveCodexBinary();
    const timeoutMs = params.timeoutMs ?? config.timeoutMs;

    const result = await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
      const child = spawn(bin, args, {
        cwd: tmpDir,
        shell: false,
        env: {
          ...process.env,
          CODEX_HOME: authStatus.codex_home,
          ...(apiKey && apiKey !== 'MY_OPENAI_API_KEY' ? { OPENAI_API_KEY: apiKey } : {}),
        },
      });

      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
        reject(new Error('Codex CLI time-out bereikt tijdens analyse.'));
      }, timeoutMs);

      child.stdout.on('data', (chunk) => {
        stdout += String(chunk);
      });
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`Kon Codex CLI niet starten: ${err.message}`));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (!timedOut) resolve({ stdout, stderr, code });
      });

      child.stdin.write(params.prompt);
      child.stdin.end();
    });

    if (result.code !== 0) {
      const errSnippet = (result.stderr || result.stdout || '').trim().slice(0, 400);
      throw new Error(
        `Codex CLI gaf foutcode ${result.code ?? 'onbekend'}: ${errSnippet || 'controleer de Codex CLI-serverlogin.'}`
      );
    }

    let rawOutput = '';
    if (fs.existsSync(outputPath)) {
      rawOutput = fs.readFileSync(outputPath, 'utf8');
    }

    let inputTokens = Math.ceil(params.prompt.length / 4);
    let outputTokens = 0;

    for (const line of result.stdout.split('\n')) {
      const trimmedLine = line.trim();
      if (!trimmedLine.startsWith('{')) continue;
      try {
        const evt = JSON.parse(trimmedLine);
        if (evt?.usage) {
          inputTokens = Number(evt.usage.input_tokens ?? evt.usage.prompt_tokens ?? inputTokens);
          outputTokens = Number(evt.usage.output_tokens ?? evt.usage.completion_tokens ?? outputTokens);
        }
        if (!rawOutput && evt?.type === 'item.completed' && evt?.item?.text) {
          rawOutput = String(evt.item.text);
        }
      } catch {
        // Ignore non-JSONL status lines
      }
    }

    if (!rawOutput.trim()) {
      throw new Error('Codex CLI gaf geen gestructureerde uitvoer terug.');
    }

    const data = validateCanonicalAIObject(extractJsonObject(rawOutput), Array.isArray(params.schema.required) ? params.schema.required.map(String) : []);
    if (!outputTokens) {
      outputTokens = Math.ceil(rawOutput.length / 4);
    }

    await recordObservation({ usedProvider: 'codex_cli', model: configuredModel || 'codex-cli-default', durationMs: Date.now() - cliStartedAt, status: 'success' });

    return {
      data,
      inputTokens,
      outputTokens,
      modelLabel: configuredModel ? `codex-cli (${configuredModel})` : 'codex-cli',
      isLocal: false,
      sourceType: 'codex_cli',
    };
  } catch (error) {
    await recordObservation({ usedProvider: 'codex_cli', model: (process.env.CODEX_MODEL || '').trim() || 'codex-cli-default', durationMs: Date.now() - cliStartedAt, status: 'error', error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Best-effort temp cleanup
    }
  }
}

const JOB_ANALYSIS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    visible_location: { type: 'string' },
    indoor_mounting_location: { type: 'string' },
    outdoor_mounting_location: { type: 'string' },
    obstacles: { type: 'array', items: { type: 'string' } },
    accessibility: { type: 'string' },
    possible_pipe_routes: { type: 'string' },
    possible_wall_penetrations: { type: 'string' },
    potential_height_work: { type: ['boolean', 'null'] },
    potential_lifting_equipment: { type: ['boolean', 'null'] },
    visible_complexity: { type: 'string', enum: ['laag', 'gemiddeld', 'hoog', 'onbekend'] },
    additional_work: { type: 'array', items: { type: 'string' } },
    potential_materials: { type: 'array', items: { type: 'string' } },
    missing_information: { type: 'array', items: { type: 'string' } },
    proposed_duration_minutes: { type: ['integer', 'null'] },
    proposed_team_size: { type: ['integer', 'null'] },
    proposed_skills: { type: 'array', items: { type: 'string' } },
    proposed_equipment: { type: 'array', items: { type: 'string' } },
    safety_disclaimer: { type: 'string' },
    questions_for_user: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          question: { type: 'string' },
          reason: { type: 'string' },
          suggested_answer: { type: 'string' },
          recommended_scope: { type: 'string', enum: ['opdracht', 'toestelmodel', 'installatietype', 'bedrijf'] },
        },
        required: ['question', 'reason', 'suggested_answer', 'recommended_scope'],
      },
    },
  },
  required: [
    'visible_location',
    'indoor_mounting_location',
    'outdoor_mounting_location',
    'obstacles',
    'accessibility',
    'possible_pipe_routes',
    'possible_wall_penetrations',
    'potential_height_work',
    'potential_lifting_equipment',
    'visible_complexity',
    'additional_work',
    'potential_materials',
    'missing_information',
    'proposed_duration_minutes',
    'proposed_team_size',
    'proposed_skills',
    'proposed_equipment',
    'safety_disclaimer',
    'questions_for_user',
  ],
};

export async function analyzeJobWithCodexCLI(params: {
  companyId: string;
  jobId: string;
  forceRefresh?: boolean;
  planningRunId?: string | null;
}): Promise<{ analysis: JobAIAnalysis; cached: boolean; sourceType: ResultSourceType }> {
  const startMs = Date.now();

  const jobRow = await db.prepare(`SELECT * FROM jobs WHERE id = ? AND company_id = ?`).get(params.jobId, params.companyId) as any;
  if (!jobRow) {
    throw new Error('Opdracht niet gevonden.');
  }

  const photos = await db
    .prepare(`SELECT * FROM job_photos WHERE job_id = ? AND company_id = ? ORDER BY created_at ASC`)
    .all(params.jobId, params.companyId) as any[];

  const docs = await db
    .prepare(`SELECT * FROM job_documents WHERE job_id = ? AND company_id = ? ORDER BY created_at ASC`)
    .all(params.jobId, params.companyId) as any[];

  const devices = await db
    .prepare(`SELECT brand, model, unit_type, split_type, capacity_kw, installation_requirements_json, required_skills_json, historical_duration_minutes, installation_complexity FROM devices WHERE company_id = ? AND archived = 0`)
    .all(params.companyId) as any[];

  const knowledgeRows = await db
    .prepare(`SELECT * FROM knowledge_items WHERE company_id = ? AND status = 'actief'`)
    .all(params.companyId) as any[];
  const mappedKnowledge: KnowledgeItem[] = knowledgeRows.map((k) => ({
    ...k,
    structured_rule: (() => {
      try {
        return JSON.parse(k.structured_rule_json || '{}');
      } catch {
        return {};
      }
    })(),
  }));
  const vecMatches = sqliteVecAdapter.searchSimilarKnowledge(
    `${jobRow.description || ''} ${jobRow.products_json || ''} ${jobRow.city || ''}`,
    mappedKnowledge,
    12
  );
  const knowledge = (vecMatches.length > 0 ? vecMatches.map((m) => m.item) : mappedKnowledge.slice(0, 12)).map((k) => ({
    id: k.id,
    scope: k.scope,
    category: k.category,
    title: k.title,
    answer_text: k.answer_text,
    structured_rule: k.structured_rule,
  }));

  const rules = await db
    .prepare(`SELECT category, rule_key, label, value_json FROM business_rules WHERE company_id = ? AND enabled = 1`)
    .all(params.companyId) as any[];

  const techSummary = await db
    .prepare(`SELECT name, skills_json, can_work_at_height, can_work_independently FROM technicians WHERE company_id = ? AND archived = 0`)
    .all(params.companyId) as any[];

  const photoHashes = photos.map((p) => p.file_hash).join(',');
  const docHashes = docs.map((d) => d.file_hash).join(',');
  const knowledgeHash = sha256(JSON.stringify(knowledge.map((k) => `${k.id}:${k.answer_text}`)));
  const providerSetting = await db.prepare(`SELECT config_json FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(params.companyId) as { config_json?: string } | undefined;
  let selectedProvider = process.env.AI_PROVIDER || 'openai';
  try { selectedProvider = JSON.parse(providerSetting?.config_json || '{}').active_provider || selectedProvider; } catch { /* use server default */ }
  const selectedModel = selectedProvider === 'openai' ? process.env.OPENAI_API_MODEL || 'gpt-4.1-mini' : process.env.LOCAL_MODEL_NAME || 'dolphin';
  const contentHash = sha256(
    `${jobRow.description}|${jobRow.products_json}|${jobRow.indoor_unit_count}|${jobRow.outdoor_unit_count}|${photoHashes}|${docHashes}|${knowledgeHash}|provider=${selectedProvider}|model=${selectedModel}|prompt=v1|schema=v1`
  );

  const useCacheRule = rules.find((r) => r.rule_key === 'reuse_cached_and_validated_knowledge');
  const shouldCheckCache = !params.forceRefresh && (!useCacheRule || JSON.parse(useCacheRule.value_json) === true);

  if (shouldCheckCache) {
    const cachedRow = await db
      .prepare(`SELECT * FROM ai_cache WHERE company_id = ? AND cache_type = 'job_vision_analysis' AND content_hash = ?`)
      .get(params.companyId, contentHash) as any;

    if (cachedRow) {
      await db.prepare(`UPDATE ai_cache SET hit_count = hit_count + 1 WHERE id = ?`).run(cachedRow.id);
      const cachedAnalysis = JSON.parse(cachedRow.result_json) as JobAIAnalysis;
      cachedAnalysis.source_type = 'gevalideerde_analyse';
      await logUsage({
        companyId: params.companyId,
        jobId: params.jobId,
        operation: 'Codex opdracht- en fotoanalyse (cache-hit)',
        model: cachedRow.model,
        sourceType: 'gevalideerde_analyse',
        inputTokens: 0,
        outputTokens: 0,
        cached: true,
        durationMs: Date.now() - startMs,
      });
      return { analysis: cachedAnalysis, cached: true, sourceType: 'gevalideerde_analyse' };
    }
  }

  const budget = await getMonthlyBudgetStatus(params.companyId);
  if (budget.exceeded) {
    throw new Error(
      `Maandelijks AI-budget bereikt (€ ${budget.spentEur.toFixed(4)} / € ${budget.budgetEur.toFixed(2)}). Verhoog het budget in Beheer > Bedrijfsregels.`
    );
  }

  const attachedImages: { mimeType: string; base64: string }[] = [];
  for (const photo of photos) {
    const base64Match = String(photo.data_url || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (base64Match) {
      attachedImages.push({
        mimeType: base64Match[1],
        base64: base64Match[2],
      });
    }
  }

  const prompt = `Analyseer in één bondig, krachtig JSON-antwoord deze Belgische HVAC-opdracht voor OptiGrid (Nederlands België).

REGELS:
1. Verzin NOOIT exacte afmetingen als er geen meetlat of expliciete maat vermeld staat ("niet af te lezen — opmeting vereist").
2. Bevestig veiligheidseisen (hoogtewerker, stelling, hijsmateriaal) NOOIT definitief op basis van foto's alleen; markeer als indicatie ter expert-validatie.
3. Combineer bijgevoegde werffoto's (${attachedImages.length}), specs, toestellendatabank, techniekerprofielen en geleerde kennis.
4. Als essentiële planningsdata ontbreekt (duur, BU-aantal, leidinglengte, hoogtewerk, daktoegang, ploegsterkte), zet maximaal 4 gerichte vragen in 'questions_for_user'.

OPDRACHT:
- Ref: ${jobRow.reference_code} | Klant: ${jobRow.customer_name}
- Locatie: ${jobRow.installation_address}, ${jobRow.postal_code} ${jobRow.city}
- Omschrijving: ${jobRow.description || 'Geen'}
- Binnenunits (BU): ${jobRow.indoor_unit_count ?? 'onbekend'} | Buitenunits: ${jobRow.outdoor_unit_count ?? 'onbekend'}
- Producten: ${jobRow.products_json}
- Klantvoorkeuren: ${jobRow.customer_preferences || 'geen'}

DOCUMENTEN:
${docs.map((d) => `- ${d.filename} (${d.doc_type}): ${String(d.content_text || '').slice(0, 12000)}`).join('\n') || 'Geen'}

TOESTELLEN: ${JSON.stringify(devices.slice(0, 20))}
GELEERDE KENNIS: ${JSON.stringify(knowledge.slice(0, 20))}
REGELS: ${JSON.stringify(rules.map((r) => ({ key: r.rule_key, waarde: r.value_json })))}
TECHNIEKERS: ${JSON.stringify(techSummary.slice(0, 15))}`;

  const { data: parsed, inputTokens, outputTokens, modelLabel, isLocal, sourceType } = await runCodexSingleShot({
    prompt,
    schema: JOB_ANALYSIS_SCHEMA,
    images: attachedImages,
    companyId: params.companyId,
    operation: 'job-vision-analysis',
    planningRunId: params.planningRunId,
  });

  const normalizedComplexity = ['laag', 'gemiddeld', 'hoog', 'onbekend'].includes(parsed.visible_complexity)
    ? parsed.visible_complexity
    : 'onbekend';

  const analysis: JobAIAnalysis = {
    visible_location: parsed.visible_location || 'Niet zichtbaar',
    indoor_mounting_location: parsed.indoor_mounting_location || 'Nog te bepalen',
    outdoor_mounting_location: parsed.outdoor_mounting_location || 'Nog te bepalen',
    obstacles: Array.isArray(parsed.obstacles) ? parsed.obstacles : [],
    accessibility: parsed.accessibility || 'Nog te controleren',
    possible_pipe_routes: parsed.possible_pipe_routes || 'Nog te bepalen ter plaatse',
    possible_wall_penetrations: parsed.possible_wall_penetrations || 'Nog te bepalen',
    potential_height_work: typeof parsed.potential_height_work === 'boolean' ? parsed.potential_height_work : null,
    potential_lifting_equipment: typeof parsed.potential_lifting_equipment === 'boolean' ? parsed.potential_lifting_equipment : null,
    visible_complexity: normalizedComplexity,
    additional_work: Array.isArray(parsed.additional_work) ? parsed.additional_work : [],
    potential_materials: Array.isArray(parsed.potential_materials) ? parsed.potential_materials : [],
    missing_information: Array.isArray(parsed.missing_information) ? parsed.missing_information : [],
    proposed_duration_minutes: typeof parsed.proposed_duration_minutes === 'number' ? parsed.proposed_duration_minutes : null,
    proposed_team_size: typeof parsed.proposed_team_size === 'number' ? parsed.proposed_team_size : null,
    proposed_skills: Array.isArray(parsed.proposed_skills) ? parsed.proposed_skills : [],
    proposed_equipment: Array.isArray(parsed.proposed_equipment) ? parsed.proposed_equipment : [],
    safety_disclaimer:
      parsed.safety_disclaimer ||
      'Veiligheidseisen (hoogtewerk, hijsmateriaal, toegankelijkheid) zijn indicatief en worden nooit louter op basis van beeldanalyse bevestigd.',
    questions_for_user: Array.isArray(parsed.questions_for_user)
      ? parsed.questions_for_user.map((q: any) => ({
          question: String(q.question || ''),
          reason: String(q.reason || ''),
          suggested_answer: String(q.suggested_answer || ''),
          recommended_scope: ['opdracht', 'toestelmodel', 'installatietype', 'bedrijf'].includes(q.recommended_scope)
            ? q.recommended_scope
            : 'opdracht',
        }))
      : [],
    source_type: sourceType,
    analyzed_at: nowIso(),
  };

  await logUsage({
    companyId: params.companyId,
    jobId: params.jobId,
    operation: isLocal
      ? `Lokaal model multimodale analyse (${photos.length} foto's)`
      : sourceType === 'openai_api'
        ? `OpenAI API multimodale analyse (${photos.length} foto's)`
        : `Codex CLI multimodale analyse (${photos.length} foto's)`,
    model: modelLabel,
    sourceType,
    inputTokens,
    outputTokens,
    cached: false,
    isLocal,
    durationMs: Date.now() - startMs,
  });

  await db.prepare(`
    INSERT INTO ai_cache (id, company_id, cache_type, content_hash, model, result_json, hit_count, created_at)
    VALUES (?, ?, 'job_vision_analysis', ?, ?, ?, 0, ?)
  `).run(uid('cache'), params.companyId, contentHash, modelLabel, JSON.stringify(analysis), nowIso());

  return { analysis, cached: false, sourceType };
}

const DEVICE_EXTRACT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    brand: { type: 'string' },
    model: { type: 'string' },
    product_category: { type: 'string' },
    unit_type: { type: 'string', enum: ['binnenunit', 'buitenunit', 'set'] },
    split_type: { type: 'string', enum: ['single-split', 'multi-split', 'onbekend'] },
    capacity_kw: { type: ['number', 'null'] },
    dimensions: { type: 'string' },
    weight_kg: { type: ['number', 'null'] },
    compatible_devices: { type: 'array', items: { type: 'string' } },
    installation_requirements: { type: 'array', items: { type: 'string' } },
    required_skills: { type: 'array', items: { type: 'string' } },
    installation_complexity: { type: 'string', enum: ['laag', 'gemiddeld', 'hoog', 'onbekend'] },
    summary: { type: 'string' },
  },
  required: [
    'brand',
    'model',
    'product_category',
    'unit_type',
    'split_type',
    'capacity_kw',
    'dimensions',
    'weight_kg',
    'compatible_devices',
    'installation_requirements',
    'required_skills',
    'installation_complexity',
    'summary',
  ],
};

export async function extractDeviceSpecsWithCodexCLI(params: {
  companyId: string;
  filename: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}): Promise<{ extracted: Record<string, any>; cached: boolean; sourceType: ResultSourceType }> {
  const startMs = Date.now();
  const providerSetting = await db.prepare(`SELECT config_json FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(params.companyId) as { config_json?: string } | undefined;
  let selectedProvider = process.env.AI_PROVIDER || 'openai';
  try { selectedProvider = JSON.parse(providerSetting?.config_json || '{}').active_provider || selectedProvider; } catch { /* use server default */ }
  const selectedModel = selectedProvider === 'openai' ? process.env.OPENAI_API_MODEL || 'gpt-4.1-mini' : process.env.LOCAL_MODEL_NAME || 'dolphin';
  const contentHash = sha256(`${params.filename}|${params.textContent || ''}|${params.base64Data?.slice(0, 4000) || ''}|provider=${selectedProvider}|model=${selectedModel}|prompt=v1|schema=device-v1`);

  const cachedRow = await db
    .prepare(`SELECT * FROM ai_cache WHERE company_id = ? AND cache_type = 'device_doc_extract' AND content_hash = ?`)
    .get(params.companyId, contentHash) as any;

  if (cachedRow) {
    await db.prepare(`UPDATE ai_cache SET hit_count = hit_count + 1 WHERE id = ?`).run(cachedRow.id);
    await logUsage({
      companyId: params.companyId,
      jobId: null,
      operation: `Toestel-fiche extractie (${params.filename}) [cache]`,
      model: cachedRow.model,
      sourceType: 'lokale_kennis',
      inputTokens: 0,
      outputTokens: 0,
      cached: true,
      durationMs: Date.now() - startMs,
    });
    return { extracted: JSON.parse(cachedRow.result_json), cached: true, sourceType: 'lokale_kennis' };
  }

  const budget = await getMonthlyBudgetStatus(params.companyId);
  if (budget.exceeded) {
    throw new Error('Maandelijks AI-budget bereikt voor documentextractie.');
  }

  const images: { mimeType: string; base64: string }[] = [];
  if (params.base64Data && params.mimeType.startsWith('image/')) {
    images.push({ mimeType: params.mimeType, base64: params.base64Data });
  }

  const docParsed = await doclingAdapter.extractText({
    filename: params.filename,
    mimeType: params.mimeType,
    base64Data: params.base64Data,
    rawText: params.textContent,
  });
  const decodedText = docParsed.text;

  const prompt = `Extraheer gestructureerde HVAC-toestelgegevens uit het document (${params.filename}) in het Nederlands (België).
Verzin geen niet-vermelde afmetingen of gewichten; gebruik null of "" als iets ontbreekt.
${decodedText ? `\nDOCUMENTINHOUD:\n${decodedText.slice(0, 10000)}` : ''}`;

  const { data: extracted, inputTokens, outputTokens, modelLabel, isLocal } = await runCodexSingleShot({
    prompt,
    schema: DEVICE_EXTRACT_SCHEMA,
    images,
    companyId: params.companyId,
    operation: 'device-document-extraction',
  });

  await logUsage({
    companyId: params.companyId,
    jobId: null,
    operation: isLocal ? `Lokaal model toestel-fiche (${params.filename})` : `Codex CLI toestel-fiche (${params.filename})`,
    model: modelLabel,
    sourceType: 'codex_cli',
    inputTokens,
    outputTokens,
    cached: false,
    isLocal,
    durationMs: Date.now() - startMs,
  });

  await db.prepare(`
    INSERT INTO ai_cache (id, company_id, cache_type, content_hash, model, result_json, hit_count, created_at)
    VALUES (?, ?, 'device_doc_extract', ?, ?, ?, 0, ?)
  `).run(uid('cache'), params.companyId, contentHash, modelLabel, JSON.stringify(extracted), nowIso());

  return { extracted, cached: false, sourceType: 'codex_cli' };
}

export async function suggestImportColumnMappingWithCodex(params: {
  companyId: string;
  entityType: string;
  headers: string[];
  sampleRows: Record<string, any>[];
  allowedFields: { value: string; label: string }[];
}): Promise<Record<string, string>> {
  const schema: Record<string, unknown> = {
    type: 'object',
    additionalProperties: false,
    properties: {
      mappings: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            source_column: { type: 'string' },
            target_field: { type: 'string' },
          },
          required: ['source_column', 'target_field'],
        },
      },
    },
    required: ['mappings'],
  };

  const validTargets = new Set(params.allowedFields.map((f) => f.value));
  const prompt = `Koppel de kolommen uit een geüploade tabel aan OptiGrid-doelvelden voor entiteit "${params.entityType}".
Regels:
- Kies voor elke bronkolom exact één doelveld uit de toegestane lijst, of "__extra__" voor nuttige bijkomende kolommen die in notities/omschrijving mogen, of "" als het een lege/overbodige kolom is.
- Je mag meerdere bronkolommen aan hetzelfde tekstveld koppelen (bv. Voornaam + Achternaam -> naam/klantnaam, of Straat + Huisnummer -> adres).

TOEGESTANE DOELVELDEN:
${params.allowedFields.map((f) => `- "${f.value}": ${f.label}`).join('\n')}

BRONKOLOMMEN: ${JSON.stringify(params.headers)}
VOORBEELDRIJEN: ${JSON.stringify(params.sampleRows.slice(0, 3))}`;

  const { data } = await runCodexSingleShot({
    prompt,
    schema,
    timeoutMs: 45_000,
    companyId: params.companyId,
    operation: 'import-column-mapping',
  });

  const out: Record<string, string> = {};
  for (const item of Array.isArray(data?.mappings) ? data.mappings : []) {
    const src = String(item?.source_column || '');
    const tgt = String(item?.target_field || '');
    if (params.headers.includes(src) && validTargets.has(tgt)) {
      out[src] = tgt;
    }
  }
  return out;
}

export type WhatsAppIntent = {
  intent: WhatsAppIntentKind;
  intents: WhatsAppIntentKind[];
  selected_option_ids: string[];
  selected_date: string;
  customer_preference: string;
  customer_preferences: string[];
  knowledge_ids: string[];
  response_text: string;
  reply_guidance: string;
  confidence: number;
  requires_handoff: boolean;
  actions: WhatsAppProposedAction[];
};

export async function interpretWhatsAppMessageWithCodex(params: {
  companyId: string;
  jobId: string;
  message: string;
  jobSummary: string;
  options: { id: string; start_iso: string; end_iso: string }[];
  knowledge: { id: string; title: string; answer_text: string }[];
  context?: WhatsAppIntelligenceContext;
}): Promise<WhatsAppIntent> {
  const startMs = Date.now();
  const usage: { current: { inputTokens: number; outputTokens: number; modelLabel: string; isLocal: boolean } | null } = { current: null };
  const interpreted = await interpretWhatsAppMessage({
    message: params.message,
    context: {
      ...params.context,
      job_summary: params.context?.job_summary ?? params.jobSummary,
      options: params.context?.options ?? params.options,
      knowledge: params.context?.knowledge ?? params.knowledge,
    },
    provider: async (prompt, schema) => {
      const result = await runCodexSingleShot({ prompt, schema, timeoutMs: 45_000, companyId: params.companyId, operation: 'whatsapp-message-interpretation' });
      usage.current = {
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        modelLabel: result.modelLabel,
        isLocal: result.isLocal,
      };
      return result.data;
    },
  });

  if (usage.current) {
    await logUsage({
      companyId: params.companyId,
      jobId: params.jobId,
      operation: 'WhatsApp-testbericht interpreteren',
      model: usage.current.modelLabel,
      sourceType: 'codex_cli',
      inputTokens: usage.current.inputTokens,
      outputTokens: usage.current.outputTokens,
      cached: false,
      isLocal: usage.current.isLocal,
      durationMs: Date.now() - startMs,
    });
  }

  const priority: WhatsAppIntentKind[] = ['choose_option', 'request_alternative', 'technical_question', 'agree', 'reject', 'other'];
  const intent = priority.find((candidate) => interpreted.intents.includes(candidate)) || 'other';
  const selectedOption = interpreted.selected_option_ids[0];
  const selectedDate = selectedOption
    ? params.options.find((option) => option.id === selectedOption)?.start_iso || ''
    : interpreted.selected_date;

  return {
    intent,
    intents: interpreted.intents,
    selected_option_ids: interpreted.selected_option_ids,
    selected_date: selectedDate,
    customer_preference: interpreted.customer_preferences.join('; '),
    customer_preferences: interpreted.customer_preferences,
    knowledge_ids: interpreted.knowledge_ids,
    response_text: interpreted.reply_guidance,
    reply_guidance: interpreted.reply_guidance,
    confidence: interpreted.confidence,
    requires_handoff: interpreted.requires_handoff,
    actions: interpreted.actions,
  };
}
