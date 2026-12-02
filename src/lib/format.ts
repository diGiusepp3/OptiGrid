import type { JobPlanningStatus, ResultSourceType, ValidationStatus } from '../types';

export function formatDateBE(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeBE(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatTimeBE(iso: string | null | undefined): string {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) {
    return iso.slice(11, 16);
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatEur(amount: number): string {
  return new Intl.NumberFormat('nl-BE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return 'Onbekend';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} uur`;
  return `${h}u ${String(m).padStart(2, '0')}m`;
}

export const SOURCE_LABELS: Record<ResultSourceType, string> = {
  lokale_kennis: 'Lokale kennis',
  gevalideerde_analyse: 'Eerdere gevalideerde analyse',
  deterministische_regels: 'Deterministische regels',
  codex_cli: 'Codex CLI',
  openai_api: 'OpenAI API',
  handmatige_invoer: 'Handmatige invoer van expert',
  csv_import: 'CSV-import',
  excel_import: 'Excel-import',
  json_import: 'JSON-import',
  won_offer: 'Gewonnen offerte',
};

export const VALIDATION_LABELS: Record<ValidationStatus, string> = {
  gevalideerd: 'Gevalideerd',
  onbekend: 'Onbekend',
  te_controleren: 'Te controleren',
};

export const JOB_STATUS_LABELS: Record<JobPlanningStatus, string> = {
  ongepland: 'Ongepland',
  wacht_op_info: 'Wacht op info',
  voorstel: 'Voorstel',
  gereserveerd: 'Gereserveerd',
  bevestigd: 'Bevestigd',
  uitzondering: 'Uitzondering',
  voltooid: 'Voltooid',
  gearchiveerd: 'Gearchiveerd',
};

export function exportBelgianCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]): void {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes(';') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvBody = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
