import assert from 'node:assert/strict';
import test from 'node:test';
import { filterPlannerQueue, formatQueueAge, getActiveJobId, getPlannerQueueCounts, getPlannerQueueType } from './planner-queue.ts';
import { parseOptiGridLocation, pathForPlannerDisplay } from './routing.ts';
import type { Job, PlanningRun } from '../types.ts';

const makeJob = (index: number, status: Job['planning_status'] = 'ongepland'): Job => ({
  id: `job-${index}`,
  company_id: 'synthetic-company',
  reference_code: `SYN-${String(index).padStart(3, '0')}`,
  customer_name: `Synthetische klant ${index}`,
  customer_email: '', customer_phone: '', whatsapp_consent: false,
  whatsapp_consent_updated_at: null, whatsapp_consent_updated_by: null,
  installation_address: `${index} Voorbeeldstraat`, postal_code: '9000', city: 'Gent',
  description: `Synthetische HVAC opdracht ${index}`,
  products: [{ name: index % 2 ? 'Lucht-lucht airco' : 'Warmtepomp', quantity: 1, unit_type: 'set' }],
  indoor_unit_count: 1, outdoor_unit_count: 1, technical_requirements: [], required_skills: [], required_resources: [],
  estimated_duration_minutes: 180, suggested_team_size: 2, customer_preferences: '',
  planning_status: status, ai_analysis: null, ai_analysis_validated: false, priority: 'normaal', source: 'handmatige_invoer',
  archived: false, created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  updated_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
});

test('plannerqueue verwerkt en filtert minstens 60 opdrachten zonder verlies', () => {
  const statuses: Job['planning_status'][] = ['ongepland', 'wacht_op_info', 'voorstel', 'bevestigd', 'voltooid'];
  const jobs = Array.from({ length: 60 }, (_, index) => makeJob(index + 1, statuses[index % statuses.length]));
  const counts = getPlannerQueueCounts(jobs);
  assert.equal(counts.alle, 60);
  assert.equal(counts.te_verwerken, 12);
  assert.equal(counts.wacht_op_info, 12);
  assert.equal(counts.voorstel, 12);
  assert.equal(counts.ingepland, 12);
  assert.equal(counts.afgerond, 12);
  assert.equal(filterPlannerQueue(jobs, { bucket: 'alle', type: 'alle', query: '' }).length, 60);
  assert.equal(filterPlannerQueue(jobs, { bucket: 'wacht_op_info', type: 'alle', query: '' }).length, 12);
  assert.equal(filterPlannerQueue(jobs, { bucket: 'alle', type: 'Lucht-lucht airco', query: 'SYN-001' }).length, 1);
  assert.equal(getPlannerQueueType(jobs[0]), 'Lucht-lucht airco');
});

test('wachtrij markeert alleen een werkelijk actieve backendrun', () => {
  const jobs = [makeJob(1), makeJob(2)];
  const run = { id: 'run-1', company_id: 'synthetic-company', job_id: 'job-2', status: 'bezig' } as PlanningRun;
  assert.equal(getActiveJobId(jobs, [run]), 'job-2');
  assert.equal(getActiveJobId(jobs, []), null);
  assert.equal(getActiveJobId(jobs, [{ ...run, status: 'wacht_op_info' }]), null);
});

test('synthetische leerrecords worden nooit als live operationele opdrachten getoond', () => {
  const liveJob = makeJob(1);
  liveJob.customer_name = 'Echte klant';
  liveJob.reference_code = 'FC-2026-001';
  const syntheticJob = makeJob(2);
  syntheticJob.customer_name = 'Synthetische testklant 86BE77';
  syntheticJob.reference_code = 'LEARN-20261202-86BE77';
  syntheticJob.description = '[SYNTHETISCHE LEERCASE · GEEN ECHTE KLANT] testdata';
  const jobs = [liveJob, syntheticJob];

  assert.equal(getPlannerQueueCounts(jobs).alle, 1);
  assert.deepEqual(filterPlannerQueue(jobs, { bucket: 'alle', type: 'alle', query: '' }).map((job) => job.id), ['job-1']);
  const syntheticRun = { id: 'run-test', company_id: liveJob.company_id, job_id: syntheticJob.id, status: 'bezig' } as PlanningRun;
  assert.equal(getActiveJobId(jobs, [syntheticRun]), null);
});

test('SIM en scenario fixtures verschijnen uitsluitend in de testweergave', () => {
  const realJob = makeJob(1);
  realJob.reference_code = 'BLOX-143018';
  const simJob = makeJob(2);
  simJob.reference_code = 'SIM-OFF2670492';
  const scenarioJob = makeJob(3);
  scenarioJob.id = 'fc_scenario_quote_123';

  assert.deepEqual(filterPlannerQueue([realJob, simJob, scenarioJob], { bucket: 'alle', type: 'alle', query: '' }).map((job) => job.id), ['job-1']);
  assert.equal(getPlannerQueueCounts([realJob, simJob, scenarioJob]).alle, 1);
});

test('wachttijd wordt alleen uit een geldige aanmaaktijd berekend', () => {
  assert.equal(formatQueueAge('invalid', Date.UTC(2026, 0, 1)), 'Wachttijd onbekend');
  assert.equal(formatQueueAge(new Date(Date.UTC(2026, 0, 1) - 65 * 60_000).toISOString(), Date.UTC(2026, 0, 1)), '1 u 5 min');
});

test('planner monitoren hebben aparte, herkenbare URL-routes', () => {
  assert.deepEqual(parseOptiGridLocation('/optigrid-live/queue'), { route: 'optigrid-live', plannerDisplay: 'queue' });
  assert.deepEqual(parseOptiGridLocation('/optigrid-live/planner'), { route: 'optigrid-live', plannerDisplay: 'planner' });
  assert.deepEqual(parseOptiGridLocation('/optigrid-live/week'), { route: 'optigrid-live', plannerDisplay: 'week' });
  assert.equal(pathForPlannerDisplay('single'), '/optigrid-live');
});
