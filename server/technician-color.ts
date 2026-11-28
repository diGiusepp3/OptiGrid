export const DEFAULT_TECHNICIAN_CALENDAR_COLOR = '#22C55E';

export const TECHNICIAN_CALENDAR_COLOR_PALETTE = [
  '#22C55E',
  '#3B82F6',
  '#F59E0B',
  '#A855F7',
  '#EF4444',
  '#06B6D4',
  '#F97316',
  '#14B8A6',
  '#EC4899',
  '#84CC16',
  '#6366F1',
  '#64748B',
] as const;

export function isTechnicianCalendarColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);
}

export function technicianCalendarColorAt(index: number): string {
  const paletteIndex = ((index % TECHNICIAN_CALENDAR_COLOR_PALETTE.length) + TECHNICIAN_CALENDAR_COLOR_PALETTE.length)
    % TECHNICIAN_CALENDAR_COLOR_PALETTE.length;
  return TECHNICIAN_CALENDAR_COLOR_PALETTE[paletteIndex];
}
