import type { KnowledgeItem } from '../src/types.ts';
import type { SchedulingAdapter, SchedulingInput, SchedulingResult } from './scheduler.ts';
import { defaultScheduler } from './scheduler.ts';

/**
 * Compatibele localhost-adapters voor OptiGrid:
 * - OR-Tools (Python/HTTP solver service op localhost)
 * - OSRM (Project-OSRM routing/distance matrix op localhost)
 * - sqlite-vec (lokale vectorzoek-adapter voor kennisbank & eerdere dossiers)
 * - Docling (documentextractie voor PDF's/offertes/technische fiches op localhost)
 */

export interface RoutingResult {
  minutes: number | null;
  distanceKm: number | null;
  provider: 'osrm' | 'postzone_schatting';
  note: string;
}

export interface RoutingAdapter {
  readonly adapterName: string;
  estimateTravel(fromPostal: string, toPostal: string, fromCoords?: [number, number], toCoords?: [number, number]): Promise<RoutingResult>;
}

export interface VectorMatch {
  item: KnowledgeItem;
  score: number;
}

export interface VectorKnowledgeAdapter {
  readonly adapterName: string;
  searchSimilarKnowledge(query: string, items: KnowledgeItem[], limit?: number): VectorMatch[];
}

export interface DocumentParseResult {
  text: string;
  provider: 'docling' | 'utf8_fallback';
  metadata: Record<string, unknown>;
}

export interface DocumentParsingAdapter {
  readonly adapterName: string;
  extractText(params: { filename: string; mimeType: string; base64Data?: string; rawText?: string }): Promise<DocumentParseResult>;
}

export class ORToolsSchedulerAdapter implements SchedulingAdapter {
  public readonly adapterName: string;
  private readonly serviceUrl: string;

  constructor(serviceUrl = process.env.OR_TOOLS_URL || '') {
    this.serviceUrl = serviceUrl.trim().replace(/\/$/, '');
    this.adapterName = this.serviceUrl
      ? `OR-Tools Adapter (${this.serviceUrl}) met deterministische fallback`
      : 'OR-Tools Compatibele Constraint-Adapter (Lokaal)';
  }

  public getConfiguredUrl(): string {
    return this.serviceUrl;
  }

  public solveJobPlanning(input: SchedulingInput): SchedulingResult {
    // Synchrone deterministic solver garandeert onmiddellijke conflict-vrije resultaten;
    // asynchrone OR-Tools microservice kan via solveJobPlanningAsync() aangeroepen worden.
    return defaultScheduler.solveJobPlanning(input);
  }

  public async solveJobPlanningAsync(input: SchedulingInput): Promise<SchedulingResult> {
    if (this.serviceUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(`${this.serviceUrl}/solve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            company_id: input.companyId,
            job: input.job,
            technicians: input.technicians,
            teams: input.teams,
            warehouses: input.warehouses,
            existing_appointments: input.existingAppointments,
            rules: input.rules,
            simulation_mode: input.simulationMode,
            target_start_date: input.targetStartDate,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const externalResult = (await res.json()) as SchedulingResult;
          if (externalResult && externalResult.run) {
            return externalResult;
          }
        }
      } catch {
        // Val terug op lokale constraint-solver als OR-Tools daemon niet actief is op localhost
      }
    }
    return defaultScheduler.solveJobPlanning(input);
  }
}

export class OSRMRoutingAdapter implements RoutingAdapter {
  public readonly adapterName = 'OSRM Routing Adapter (localhost / Belgische postzones)';
  private readonly baseUrl: string;

  constructor(baseUrl = process.env.OSRM_URL || '') {
    this.baseUrl = baseUrl.trim().replace(/\/$/, '');
  }

  public getConfiguredUrl(): string {
    return this.baseUrl;
  }

  public async estimateTravel(
    fromPostal: string,
    toPostal: string,
    fromCoords?: [number, number],
    toCoords?: [number, number]
  ): Promise<RoutingResult> {
    if (this.baseUrl && fromCoords && toCoords) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const url = `${this.baseUrl}/route/v1/driving/${fromCoords[1]},${fromCoords[0]};${toCoords[1]},${toCoords[0]}?overview=false`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as any;
          const route = data?.routes?.[0];
          if (route && typeof route.duration === 'number') {
            const minutes = Math.max(5, Math.round(route.duration / 60));
            const distanceKm = Number(((route.distance || 0) / 1000).toFixed(1));
            return {
              minutes,
              distanceKm,
              provider: 'osrm',
              note: `OSRM route (${distanceKm} km · ${minutes} min)`,
            };
          }
        }
      } catch {
        // Fallback op postzone-schatting
      }
    }

    const p1 = (fromPostal || '').replace(/\D/g, '').slice(0, 2);
    const p2 = (toPostal || '').replace(/\D/g, '').slice(0, 2);
    if (p1.length < 2 || p2.length < 2) {
      return { minutes: null, distanceKm: null, provider: 'postzone_schatting', note: 'Reistijd onbekend (postcode ontbreekt)' };
    }
    if (fromPostal.trim() === toPostal.trim()) {
      return { minutes: 15, distanceKm: 8, provider: 'postzone_schatting', note: 'Zelfde postcodezone (~15 min)' };
    }
    if (p1 === p2) {
      return { minutes: 22, distanceKm: 18, provider: 'postzone_schatting', note: `Zelfde regiozone ${p1}xx (~22 min)` };
    }
    return {
      minutes: 45,
      distanceKm: 42,
      provider: 'postzone_schatting',
      note: `Regioschatting ${p1}xx → ${p2}xx`,
    };
  }
}

export class SqliteVecKnowledgeAdapter implements VectorKnowledgeAdapter {
  public readonly adapterName = 'sqlite-vec Compatibele Kennisvector-Adapter';

  public searchSimilarKnowledge(query: string, items: KnowledgeItem[], limit = 8): VectorMatch[] {
    const tokens = query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 3);
    if (tokens.length === 0) return items.slice(0, limit).map((item) => ({ item, score: 0.5 }));

    const scored: VectorMatch[] = items
      .filter((i) => i.status === 'actief')
      .map((item) => {
        const hay = `${item.title} ${item.category} ${item.answer_text} ${JSON.stringify(item.structured_rule)}`.toLowerCase();
        let hits = 0;
        for (const tok of tokens) {
          if (hay.includes(tok)) hits++;
        }
        const score = Number((hits / tokens.length).toFixed(3));
        return { item, score };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, limit);
  }
}

export class DoclingDocumentAdapter implements DocumentParsingAdapter {
  public readonly adapterName = 'Docling Documentextractie-Adapter (localhost / UTF-8 fallback)';
  private readonly baseUrl: string;

  constructor(baseUrl = process.env.DOCLING_URL || '') {
    this.baseUrl = baseUrl.trim().replace(/\/$/, '');
  }

  public getConfiguredUrl(): string {
    return this.baseUrl;
  }

  public async extractText(params: {
    filename: string;
    mimeType: string;
    base64Data?: string;
    rawText?: string;
  }): Promise<DocumentParseResult> {
    if (this.baseUrl && params.base64Data) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${this.baseUrl}/v1/convert/source`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: params.filename,
            mime_type: params.mimeType,
            content_base64: params.base64Data,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as any;
          const mdText = String(data?.document?.md_content || data?.text || '').trim();
          if (mdText) {
            return { text: mdText.slice(0, 14000), provider: 'docling', metadata: { filename: params.filename } };
          }
        }
      } catch {
        // Fallback op UTF-8 decodering
      }
    }

    const fallbackText =
      params.rawText ||
      (params.base64Data && !params.mimeType.startsWith('image/')
        ? Buffer.from(params.base64Data, 'base64')
            .toString('utf8')
            .replace(/[^\x20-\x7E\u00C0-\u017F\n\r\t]/g, ' ')
            .slice(0, 12000)
        : '');

    return {
      text: fallbackText,
      provider: 'utf8_fallback',
      metadata: { filename: params.filename },
    };
  }
}

export const orToolsAdapter = new ORToolsSchedulerAdapter();
export const osrmAdapter = new OSRMRoutingAdapter();
export const sqliteVecAdapter = new SqliteVecKnowledgeAdapter();
export const doclingAdapter = new DoclingDocumentAdapter();

export function getAdapterStatusSummary() {
  return {
    codex_cli: {
      configured: Boolean(
        (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'MY_OPENAI_API_KEY') ||
          process.env.CODEX_API_KEY
      ),
      model: process.env.CODEX_MODEL || 'standaard (Codex CLI)',
    },
    local_model: {
      configured: Boolean(process.env.LOCAL_MODEL_URL),
      url: process.env.LOCAL_MODEL_URL || '',
      model: process.env.LOCAL_MODEL_NAME || 'qwen2.5-vl:7b',
    },
    or_tools: {
      configured: Boolean(process.env.OR_TOOLS_URL),
      url: process.env.OR_TOOLS_URL || '',
      adapter: orToolsAdapter.adapterName,
    },
    osrm: {
      configured: Boolean(process.env.OSRM_URL),
      url: process.env.OSRM_URL || '',
      adapter: osrmAdapter.adapterName,
    },
    sqlite_vec: {
      configured: true,
      adapter: sqliteVecAdapter.adapterName,
    },
    docling: {
      configured: Boolean(process.env.DOCLING_URL),
      url: process.env.DOCLING_URL || '',
      adapter: doclingAdapter.adapterName,
    },
  };
}
