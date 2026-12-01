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
  if (duration <= vmCapacity && duration <= nmCapacity) return [vm, nm];
  if (duration <= vmCapacity) return [vm];
  if (duration <= nmCapacity) return [nm];
  if (duration > nmEnd - vmStart) return [];
  return [{ kind: 'DAG', startMinute: vmStart, endMinute: nmEnd }];
}

export function uniqueTechnicianHours(technicianIds: string[], hoursPerTechnician: number): number {
  return new Set(technicianIds).size * hoursPerTechnician;
}
