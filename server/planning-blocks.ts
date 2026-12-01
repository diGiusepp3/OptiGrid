export type PlanningBlockKind = 'VM' | 'NM' | 'DAG' | 'FLEX';
export type PlanningBlock = { kind: PlanningBlockKind; startMinute: number; endMinute: number };

export function resolvePlanningBlocks(options: {
  durationMinutes: number;
  morningStart?: number;
  morningEnd?: number;
  afternoonStart?: number;
  afternoonEnd?: number;
  workdayStart?: number;
  workdayEnd?: number;
  flex?: boolean;
}): PlanningBlock[] {
  const vmStart = options.morningStart ?? options.workdayStart ?? 480;
  const vmEnd = options.morningEnd ?? 720;
  const nmStart = options.afternoonStart ?? 750;
  const nmEnd = options.afternoonEnd ?? options.workdayEnd ?? 990;
  const duration = Math.max(1, options.durationMinutes);
  if (options.flex) return [{ kind: 'FLEX', startMinute: vmStart, endMinute: vmStart + duration }];
  const vm = { kind: 'VM' as const, startMinute: vmStart, endMinute: vmEnd };
  const nm = { kind: 'NM' as const, startMinute: nmStart, endMinute: nmEnd };
  const vmCapacity = vmEnd - vmStart;
  const nmCapacity = nmEnd - nmStart;
  const effectiveDayCapacity = vmCapacity + nmCapacity;
  if (duration > effectiveDayCapacity) return [];
  if (duration <= vmCapacity && duration <= nmCapacity) return [vm, nm];
  if (duration <= vmCapacity) return [vm];
  if (duration <= nmCapacity) return [nm];
  return [{ kind: 'DAG', startMinute: vmStart, endMinute: nmEnd }];
}

/** Minutes occupied on the calendar minus the configured non-working lunch interval. */
export function effectiveBlockMinutes(block: PlanningBlock, lunchStart = 720, lunchEnd = 750): number {
  const reserved = Math.max(0, block.endMinute - block.startMinute);
  const overlap = Math.max(0, Math.min(block.endMinute, lunchEnd) - Math.max(block.startMinute, lunchStart));
  return Math.max(0, reserved - overlap);
}

export function uniqueTechnicianHours(technicianIds: string[], hoursPerTechnician: number): number {
  return new Set(technicianIds).size * hoursPerTechnician;
}
