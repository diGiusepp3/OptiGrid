import type { Job, JobPlanningStatus, PlanningRun } from '../types';

export type PlannerQueueBucket = 'alle' | 'te_verwerken' | 'wacht_op_info' | 'voorstel' | 'ingepland' | 'afgerond';

export const PLANNER_QUEUE_BUCKETS: { id: PlannerQueueBucket; label: string }[] = [
  { id: 'alle', label: 'Alle opdrachten' },
  { id: 'te_verwerken', label: 'Te verwerken' },
  { id: 'wacht_op_info', label: 'Wacht op info' },
  { id: 'voorstel', label: 'Voorstel' },
  { id: 'ingepland', label: 'Ingepland' },
  { id: 'afgerond', label: 'Afgerond' },
];

export function getPlannerQueueBucket(status: JobPlanningStatus): Exclude<PlannerQueueBucket, 'alle'> {
  if (status === 'ongepland') return 'te_verwerken';
  if (status === 'wacht_op_info' || status === 'uitzondering') return 'wacht_op_info';
  if (status === 'voorstel' || status === 'gereserveerd') return 'voorstel';
  if (status === 'bevestigd') return 'ingepland';
  return 'afgerond';
}

/** Synthetic learning records are useful for QA, but must never appear as live work. */
export function isSyntheticPlannerJob(job: Job): boolean {
  return /^LEARN-/i.test(job.reference_code || '')
    || /^SIM-/i.test(job.reference_code || '')
    || /^fc_scenario_quote_/i.test(job.id || '')
    || /\[SYNTHETISCHE LEERCASE\s*[·-]\s*GEEN ECHTE KLANT\]/i.test(job.description || '')
    || /synthetische testklant/i.test(job.customer_name || '');
}

function isOperationalPlannerJob(job: Job): boolean {
  return !job.archived && job.planning_status !== 'gearchiveerd' && !isSyntheticPlannerJob(job);
}

export function getPlannerQueueCounts(jobs: Job[]) {
  const counts: Record<PlannerQueueBucket, number> = {
    alle: 0,
    te_verwerken: 0,
    wacht_op_info: 0,
    voorstel: 0,
    ingepland: 0,
    afgerond: 0,
  };
  for (const job of jobs) {
    if (!isOperationalPlannerJob(job)) continue;
    counts.alle += 1;
    counts[getPlannerQueueBucket(job.planning_status)] += 1;
  }
  return counts;
}

export function getPlannerQueueType(job: Job): string {
  const names = job.products.map((product) => product.name.trim()).filter(Boolean);
  if (names.length) return [...new Set(names)].join(', ');
  const unitTypes = job.products.map((product) => product.unit_type?.trim()).filter((value): value is string => Boolean(value));
  return unitTypes.length ? [...new Set(unitTypes)].join(', ') : 'Type niet opgegeven';
}

export function filterPlannerQueue(jobs: Job[], options: { bucket: PlannerQueueBucket; type: string; query: string }): Job[] {
  const query = options.query.trim().toLocaleLowerCase('nl-BE');
  return jobs
    .filter(isOperationalPlannerJob)
    .filter((job) => options.bucket === 'alle' || getPlannerQueueBucket(job.planning_status) === options.bucket)
    .filter((job) => options.type === 'alle' || getPlannerQueueType(job) === options.type)
    .filter((job) => !query || [job.reference_code, job.customer_name, job.city, job.description, getPlannerQueueType(job)]
      .join(' ')
      .toLocaleLowerCase('nl-BE')
      .includes(query))
    .sort((a, b) => {
      const byUpdated = b.updated_at.localeCompare(a.updated_at);
      return byUpdated || a.reference_code.localeCompare(b.reference_code, 'nl-BE');
    });
}

export function getActiveJobId(jobs: Job[], runs: PlanningRun[]): string | null {
  const activeRun = runs.find((run) => run.status === 'bezig' && jobs.some((job) => job.id === run.job_id && isOperationalPlannerJob(job)));
  if (activeRun) return activeRun.job_id;
  return null;
}

export function formatQueueAge(createdAt: string, now = Date.now()): string {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created) || created > now) return 'Wachttijd onbekend';
  const minutes = Math.floor((now - created) / 60_000);
  if (minutes < 1) return 'Minder dan 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} u ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} u`;
}
