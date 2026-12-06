import assert from 'node:assert/strict';
import test from 'node:test';
import { DeterministicConstraintScheduler, evaluateTechnicianServiceRegion, type SchedulingInput } from './scheduler.ts';

const weekdays = {
  zo: { enabled: false, start: '08:00', end: '12:00' },
  ma: { enabled: true, start: '07:30', end: '16:30' },
  di: { enabled: true, start: '07:30', end: '16:30' },
  wo: { enabled: true, start: '07:30', end: '16:30' },
  do: { enabled: true, start: '07:30', end: '16:30' },
  vr: { enabled: true, start: '07:30', end: '16:30' },
  za: { enabled: false, start: '08:00', end: '12:00' },
};

function makeInput(overrides: Partial<SchedulingInput> = {}): SchedulingInput {
  const companyId = 'comp_scheduler_test';
  const tech = (id: string, lead: boolean, skills: string[]) => ({
    id,
    company_id: companyId,
    name: id,
    calendar_color: '#22C55E',
    employment_type: 'werknemer' as const,
    main_warehouse_id: 'wh_test',
    alternative_warehouse_ids: [],
    start_location: '9000',
    working_hours: weekdays,
    availability_notes: 'testrooster',
    unavailable_dates: [],
    skills,
    supported_brands: ['Nuova'],
    supported_install_types: ['single-split'],
    has_driving_license: true,
    can_work_independently: lead,
    can_work_at_height: true,
    can_act_as_helper: !lead,
    can_lead_team: lead,
    can_join_dynamic_teams: true,
    daily_capacity_hours: 8,
    experience_years: lead ? 5 : 2,
    operational_restrictions: '',
    notes: 'test',
    validation_status: 'gevalideerd' as const,
    source: 'handmatige_invoer' as const,
    archived: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  });
  const job = {
    id: 'job_test',
    company_id: companyId,
    reference_code: 'SIM-TEST-001',
    customer_name: 'Testklant',
    customer_email: '',
    customer_phone: '',
    whatsapp_consent: false,
    whatsapp_consent_updated_at: null,
    whatsapp_consent_updated_by: null,
    installation_address: 'Teststraat 1',
    postal_code: '9000',
    city: 'Gent',
    description: 'Single split - 1 - CINF25O.ODU\n1 CINF25WI.IDU - Woonkamer',
    products: [
      { device_id: 'dev_odu', name: 'Nuova CINF25O.ODU', quantity: 1, unit_type: 'buitenunit' },
      { device_id: 'dev_idu', name: 'Nuova CINF25WI.IDU', quantity: 1, unit_type: 'binnenunit' },
    ],
    indoor_unit_count: null,
    outdoor_unit_count: 1,
    technical_requirements: [],
    required_skills: ['Airco-installatie', 'Single-split montage'],
    required_resources: [],
    estimated_duration_minutes: null,
    suggested_team_size: 2,
    customer_preferences: 'TESTDATA',
    planning_status: 'ongepland' as const,
    ai_analysis: null,
    ai_analysis_validated: false,
    priority: 'normaal' as const,
    source: 'csv_import' as const,
    archived: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
  const devices = [
    {
      id: 'dev_odu', company_id: companyId, brand: 'Nuova', model: 'CINF25O.ODU', product_category: 'Airco',
      unit_type: 'buitenunit' as const, split_type: 'single-split' as const, capacity_kw: 2.5, dimensions: '', weight_kg: null,
      compatible_devices: [], installation_requirements: [], required_skills: ['Airco-installatie', 'Single-split montage'],
      technical_docs: [], installation_complexity: 'onbekend' as const, historical_duration_minutes: null,
      validation_status: 'te_controleren' as const, source: 'csv_import' as const, archived: false,
      created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'dev_idu', company_id: companyId, brand: 'Nuova', model: 'CINF25WI.IDU', product_category: 'Airco',
      unit_type: 'binnenunit' as const, split_type: 'onbekend' as const, capacity_kw: 2.5, dimensions: '', weight_kg: null,
      compatible_devices: [], installation_requirements: [], required_skills: ['Airco-installatie', 'Montage binnenunit'],
      technical_docs: [], installation_complexity: 'onbekend' as const, historical_duration_minutes: null,
      validation_status: 'te_controleren' as const, source: 'csv_import' as const, archived: false,
      created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    },
  ];
  const knowledge = {
    id: 'know_model_test', company_id: companyId, scope: 'toestelmodel' as const, category: 'test',
    title: 'Testduur CINF25O.ODU', structured_rule: { duration_minutes: 240, team_size: 2 },
    answer_text: '240 minuten testduur', source: 'handmatige_invoer' as const, source_ref: 'CINF25O.ODU',
    status: 'actief' as const, usage_count: 0, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  };
  return {
    companyId,
    job,
    photos: [{
      id: 'photo_test', company_id: companyId, job_id: job.id, filename: 'werffoto-test.jpg',
      mime_type: 'image/jpeg', file_hash: 'test-photo-hash', data_url: 'data:image/jpeg;base64,dGVzdA==',
      analysis: null, analysis_source: null, validated: false, created_at: '2026-01-01T00:00:00.000Z',
    }],
    technicians: [
      tech('lead_test', true, ['Airco-installatie', 'Single-split montage', 'Montage binnenunit']),
      tech('helper_test', false, ['Airco-installatie', 'Single-split montage', 'Montage binnenunit']),
    ],
    teams: [{
      id: 'team_test', company_id: companyId, name: 'Testploeg', team_type: 'vast',
      member_ids: ['lead_test', 'helper_test'], lead_technician_id: 'lead_test', base_warehouse_id: 'wh_test',
      notes: 'test', validation_status: 'gevalideerd', source: 'handmatige_invoer', archived: false,
      created_at: '2026-01-01T00:00:00.000Z',
    }],
    devices,
    warehouses: [{
      id: 'wh_test', company_id: companyId, name: 'Testmagazijn', address: '', postal_code: '9000', city: 'Gent',
      opening_hours: '07:00-17:00', logistics_notes: 'test', available_materials: ['NP-MBALK-600'],
      validation_status: 'te_controleren', source: 'csv_import', archived: false,
      created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    }],
    existingAppointments: [],
    knowledgeItems: [knowledge],
    rules: [],
    openQuestionsCount: 0,
    simulationMode: false,
    triggerSource: 'scheduler.test.ts',
    targetStartDate: '2030-01-02',
    ...overrides,
  };
}

test('blocks all planning when no site photo is attached', () => {
  const result = new DeterministicConstraintScheduler().solveJobPlanning(makeInput({ photos: [] }));
  assert.equal(result.run.status, 'uitzondering');
  assert.equal(result.createdAppointments.length, 0);
  assert.match(result.run.summary_text, /werffoto/i);
});

test('infers indoor unit count from Bonnen instruction lines', () => {
  const result = new DeterministicConstraintScheduler().solveJobPlanning(makeInput());
  assert.equal(result.createdQuestions.some((q) => /binnenunits/i.test(q.question)), false);
  assert.equal(result.createdQuestions.length, 0);
  assert.equal(result.run.status, 'voltooid');
  assert.equal(result.createdAppointments[0]?.title.startsWith('TESTVOORSTEL'), true);
  assert.equal(result.createdAppointments[0]?.team_id, 'team_test');
});

test('planner preserves a persisted run id and its pre-solver start timestamp', () => {
  const startedAt = '2030-01-02T07:00:00.000Z';
  const result = new DeterministicConstraintScheduler().solveJobPlanning(makeInput({
    runId: 'run_persisted_before_solver',
    startedAt,
  }));
  assert.equal(result.run.id, 'run_persisted_before_solver');
  assert.equal(result.run.started_at, startedAt);
});

test('reuses device model knowledge and records a real knowledge event', () => {
  const result = new DeterministicConstraintScheduler().solveJobPlanning(makeInput());
  const knowledgeEvent = result.run.events.find((event) => event.knowledge_item_id === 'know_model_test');
  assert.equal(knowledgeEvent?.source_type, 'lokale_kennis');
  assert.match(knowledgeEvent?.message || '', /hergebruikt/i);
});

test('applies the company duration estimate per indoor unit only when no stronger duration exists', () => {
  const base = makeInput();
  const companyRule = {
    ...base.knowledgeItems[0],
    id: 'know_duration_per_indoor_unit',
    scope: 'bedrijf' as const,
    title: 'Richtduur per binnenunit',
    structured_rule: { duration_minutes_per_indoor_unit: 60 },
    answer_text: 'Voorlopige richtduur: circa 60 minuten per binnenunit.',
    source_ref: '',
  };
  const estimated = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, indoor_unit_count: 2, estimated_duration_minutes: null },
    knowledgeItems: [companyRule],
  });
  assert.match(estimated.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /Duur: 120 min/);
  assert.match(estimated.createdAppointments[0]?.assumptions.join(' ') || '', /60 minuten per binnenunit × 2 binnenunits = circa 120 minuten/);

  const explicit = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, indoor_unit_count: 2, estimated_duration_minutes: 180 },
    knowledgeItems: [companyRule],
  });
  assert.match(explicit.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /Duur: 180 min/);
  assert.doesNotMatch(explicit.createdAppointments[0]?.assumptions.join(' ') || '', /per binnenunit/);
});

test('uses the configurable provisional duration fallback when no reliable duration source exists', () => {
  const base = makeInput();
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, indoor_unit_count: 2, estimated_duration_minutes: null, suggested_team_size: null },
    devices: base.devices.map((device) => ({ ...device, historical_duration_minutes: null })),
    knowledgeItems: [],
  });

  assert.equal(result.createdAppointments[0]?.end_iso, '2030-01-02T16:30:00');
  assert.match(result.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /Duur: 420 min.*Ploeg: 2 pers\./);
  assert.match(result.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /voorlopige fallback; confidence onbekend/);
  assert.match(result.createdAppointments[0]?.assumptions.join(' ') || '', /60 min vaste werkzaamheden \+ 180 min per binnenunit × 2 BU = 420 min/);
  assert.match(result.createdAppointments[0]?.assumptions.join(' ') || '', /ervaren ploeg van 2; confidence onbekend, geen gemeten FavorCool-resultaat/);
});

test('reads tenant-configured fallback values without overriding known device duration', () => {
  const base = makeInput();
  const rule = (key: string, value: number) => ({
    id: `rule_${key}`, company_id: base.companyId, category: 'Planning' as const, rule_key: key,
    label: key, description: '', rule_type: 'numeriek' as const, value, enabled: true, updated_at: '2030-01-01T00:00:00.000Z',
  });
  const rules = [
    rule('preliminary_duration_fixed_minutes', 45),
    rule('preliminary_duration_per_indoor_unit_minutes', 150),
    rule('preliminary_duration_team_size', 1),
  ];
  const noHistory = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, indoor_unit_count: 1, estimated_duration_minutes: null, suggested_team_size: null },
    devices: base.devices.map((device) => ({ ...device, historical_duration_minutes: null })),
    knowledgeItems: [],
    rules,
  });
  assert.equal(noHistory.createdAppointments[0]?.end_iso, '2030-01-02T12:00:00');
  assert.match(noHistory.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /Duur: 195 min.*Ploeg: 1 pers\./);
  assert.match(noHistory.createdAppointments[0]?.assumptions.join(' ') || '', /45 min vaste werkzaamheden \+ 150 min per binnenunit × 1 BU = 195 min/);

  const withDeviceHistory = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, indoor_unit_count: 1, estimated_duration_minutes: null, suggested_team_size: null },
    devices: base.devices.map((device, index) => ({ ...device, historical_duration_minutes: index === 0 ? 300 : null })),
    knowledgeItems: [],
    rules,
  });
  assert.equal(withDeviceHistory.createdAppointments[0]?.end_iso, '2030-01-02T16:30:00');
  assert.match(withDeviceHistory.createdAppointments[0]?.assumptions.join(' ') || '', /historische toestelduur/);
  assert.doesNotMatch(withDeviceHistory.createdAppointments[0]?.assumptions.join(' ') || '', /Voorlopige duurfallback/);
});

test('one workday can hold separate VM and NM installs while a long install takes the full day', () => {
  const base = makeInput();
  const morning = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, customer_preferences: 'WhatsApp-test: voormiddag' },
  });
  assert.equal(morning.createdAppointments[0]?.start_iso, '2030-01-02T08:00:00');
  assert.equal(morning.createdAppointments[0]?.end_iso, '2030-01-02T12:00:00');

  const afternoon = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, id: 'job_afternoon', reference_code: 'SIM-AFTERNOON', customer_preferences: 'WhatsApp-test: namiddag' },
    existingAppointments: morning.createdAppointments,
  });
  assert.equal(afternoon.createdAppointments[0]?.start_iso, '2030-01-02T12:30:00');
  assert.equal(afternoon.createdAppointments[0]?.end_iso, '2030-01-02T16:30:00');

  const fullDay = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, estimated_duration_minutes: 300 },
  });
  assert.equal(fullDay.createdAppointments[0]?.start_iso, '2030-01-02T08:00:00');
  assert.equal(fullDay.createdAppointments[0]?.end_iso, '2030-01-02T16:30:00');
});

test('blocks planning when BU count is unknown even in simulation mode', () => {
  const base = makeInput();
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, description: 'Airco-installatie op werf', indoor_unit_count: null, estimated_duration_minutes: null },
    devices: base.devices.map((device) => ({ ...device, historical_duration_minutes: null })),
    knowledgeItems: [],
    simulationMode: true,
  });

  assert.equal(result.run.status, 'wacht_op_info');
  assert.equal(result.createdAppointments.length, 0);
  assert.equal(result.run.proposals.length, 0);
  assert.match(result.run.summary_text, /aantal binnenunits.*bekend/i);
  assert.equal(result.createdQuestions.some((question) => /hoeveel binnenunits/i.test(question.question)), true);
});

test('honors the configured scheduling scope up to seven BU', () => {
  const base = makeInput();
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, description: 'Multi-split - 7 - test', indoor_unit_count: 7, estimated_duration_minutes: 900 },
    rules: [{
      id: 'rule_max_indoor_units', company_id: base.companyId, category: 'Planning', rule_key: 'max_indoor_units',
      label: 'Max binnenunits', description: '', rule_type: 'harde_beperking', value: 7, enabled: true, updated_at: '2030-01-01T00:00:00.000Z',
    }],
  });

  assert.match(result.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '', /Duur: 900 min/);
  assert.doesNotMatch(result.run.summary_text, /maximaal 2 binnenunits/i);
});

test('rejects a fixed team when one member lacks a required skill', () => {
  const input = makeInput({
    technicians: [
      { ...makeInput().technicians[0], skills: ['Airco-installatie', 'Single-split montage', 'Montage binnenunit'] },
      { ...makeInput().technicians[1], skills: ['Airco-installatie', 'Montage binnenunit'] },
    ],
  });
  const result = new DeterministicConstraintScheduler().solveJobPlanning(input);
  assert.equal(result.run.status, 'uitzondering');
  assert.equal(result.run.team_combinations[0].feasible, false);
  assert.match(result.run.team_combinations[0].reasons.join(' '), /Mist vereiste competenties/);
});

test('does not treat the same job\'s prior proposal as a calendar conflict on replanning', () => {
  const base = makeInput();
  const priorProposal = {
    id: 'appt_previous_test_proposal',
    company_id: base.companyId,
    job_id: base.job.id,
    title: 'TESTVOORSTEL · SIM-TEST-001',
    start_iso: '2030-01-02T08:00:00',
    end_iso: '2030-01-02T12:00:00',
    technician_ids: ['lead_test', 'helper_test'],
    team_id: 'team_test',
    warehouse_id: 'wh_test',
    status: 'voorstel' as const,
    is_simulation: true,
    assumptions: [],
    notes: '',
    created_by: 'OptiGrid Planner',
    created_at: '2030-01-01T00:00:00.000Z',
    updated_at: '2030-01-01T00:00:00.000Z',
  };
  const oneDayHorizon = {
    id: 'rule_one_day_horizon',
    company_id: base.companyId,
    category: 'Planning' as const,
    rule_key: 'planning_horizon_days',
    label: 'Eén dag testhorizon',
    description: 'Testregel',
    rule_type: 'numeriek' as const,
    value: 1,
    enabled: true,
    updated_at: '2030-01-01T00:00:00.000Z',
  };
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    existingAppointments: [priorProposal],
    rules: [oneDayHorizon],
  });

  assert.equal(result.run.status, 'voltooid');
  assert.equal(result.createdAppointments[0]?.start_iso.startsWith('2030-01-02'), true);
});

test('an unconfirmed WhatsApp proposal does not block another job in the calendar', () => {
  const base = makeInput();
  const waProposal = {
    id: 'appt_whatsapp_unconfirmed',
    company_id: base.companyId,
    job_id: 'job_other',
    title: 'TESTVOORSTEL WhatsApp',
    start_iso: '2030-01-02T08:00:00',
    end_iso: '2030-01-02T12:00:00',
    technician_ids: ['lead_test', 'helper_test'],
    team_id: 'team_test',
    warehouse_id: 'wh_test',
    status: 'voorstel' as const,
    is_simulation: true,
    assumptions: [],
    notes: 'Geen capaciteitsblokkering',
    created_by: 'OptiGrid WhatsApp',
    created_at: '2030-01-01T00:00:00.000Z',
    updated_at: '2030-01-01T00:00:00.000Z',
  };
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    existingAppointments: [waProposal],
    targetStartDate: '2030-01-02',
    rules: [{
      id: 'rule_one_day_horizon', company_id: base.companyId, category: 'Planning', rule_key: 'planning_horizon_days',
      label: 'One day', description: 'Testregel', rule_type: 'numeriek', value: 1, enabled: true, updated_at: '2030-01-01T00:00:00.000Z',
    }],
  });
  assert.equal(result.run.status, 'voltooid');
  assert.equal(result.createdAppointments[0]?.start_iso, '2030-01-02T08:00:00');
});

test('uses multisplit indoor-unit capacity skills when checking a team', () => {
  const base = makeInput();
  const multiSplitJob = {
    ...base.job,
    description: 'Multi-split - 2 - test buitenunit',
    indoor_unit_count: 2,
    required_skills: ['Airco-installatie', 'Multi-split montage'],
  };
  const multiSplitDevices = base.devices.map((device) => ({
    ...device,
    split_type: 'multi-split' as const,
    required_skills: ['Airco-installatie', 'Multi-split montage'],
  }));
  const maxUnitRule = {
    id: 'rule_max_indoor_units',
    company_id: base.companyId,
    category: 'Planning' as const,
    rule_key: 'max_indoor_units',
    label: 'Max binnenunits',
    description: 'Testregel',
    rule_type: 'harde_beperking' as const,
    value: 2,
    enabled: true,
    updated_at: '2026-01-01T00:00:00.000Z',
  };
  const technicianWithCapacity = (technician: typeof base.technicians[number], capacity: number) => ({
    ...technician,
    supported_install_types: ['multi-split'],
    skills: ['Airco-installatie', 'Montage binnenunit', `Multi-split montage tot ${capacity} binnenunits`],
  });

  const limited = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: multiSplitJob,
    devices: multiSplitDevices,
    rules: [maxUnitRule],
    technicians: [
      technicianWithCapacity(base.technicians[0], 2),
      technicianWithCapacity(base.technicians[1], 1),
    ],
  });
  assert.equal(limited.run.status, 'uitzondering');
  assert.match(
    limited.run.candidates.find((candidate) => candidate.technician_id === 'helper_test')?.rejection_reasons.join(' ') || '',
    /Multi-split montage/,
  );

  const capable = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: multiSplitJob,
    devices: multiSplitDevices,
    rules: [maxUnitRule],
    technicians: [
      technicianWithCapacity(base.technicians[0], 2),
      technicianWithCapacity(base.technicians[1], 2),
    ],
  });
  assert.equal(capable.run.status, 'voltooid');
});

test('rejects a team whose warehouse lacks a required material', () => {
  const input = makeInput({
    job: { ...makeInput().job, required_resources: ['NP-MBALK-600'] },
    warehouses: [{ ...makeInput().warehouses[0], available_materials: [] }],
  });
  const result = new DeterministicConstraintScheduler().solveJobPlanning(input);
  assert.equal(result.run.status, 'uitzondering');
  assert.match(result.run.team_combinations[0].reasons.join(' '), /Voorraad ontbreekt: NP-MBALK-600/);
});

test('high installation complexity adds a real skill constraint', () => {
  const base = makeInput();
  const highDevices = base.devices.map((device) => ({
    ...device,
    installation_complexity: 'hoog' as const,
  }));
  const blocked = new DeterministicConstraintScheduler().solveJobPlanning({ ...base, devices: highDevices });
  assert.equal(blocked.run.status, 'uitzondering');
  assert.match(blocked.run.candidates.find((candidate) => candidate.technician_id === 'lead_test')?.rejection_reasons.join(' ') || '', /Complexe installatie/);

  const capable = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    devices: highDevices,
    technicians: base.technicians.map((technician) => ({
      ...technician,
      skills: [...technician.skills, 'Complexe installatie'],
    })),
  });
  assert.equal(capable.run.status, 'voltooid');
});

test('does not enforce provisional AI skill suggestions before expert validation', () => {
  const base = makeInput();
  const analysis = {
    visible_location: 'Testlocatie',
    indoor_mounting_location: 'Binnen',
    outdoor_mounting_location: 'Buiten',
    obstacles: [],
    accessibility: 'Toegankelijk',
    possible_pipe_routes: 'Nog te bepalen',
    possible_wall_penetrations: 'Nog te bepalen',
    potential_height_work: false,
    potential_lifting_equipment: false,
    visible_complexity: 'gemiddeld' as const,
    additional_work: [],
    potential_materials: [],
    missing_information: [],
    proposed_duration_minutes: 180,
    proposed_team_size: 2,
    proposed_skills: ['Elektrotechnische aansluiting'],
    proposed_equipment: [],
    safety_disclaimer: 'Voorlopig',
    questions_for_user: [],
    source_type: 'openai_api' as const,
    analyzed_at: '2030-01-01T00:00:00.000Z',
  };

  const provisional = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, ai_analysis: analysis, ai_analysis_validated: false },
  });
  assert.equal(provisional.run.status, 'voltooid');
  assert.match(
    provisional.run.events.find((event) => event.step_id === 'technische_vereisten_bepalen')?.message || '',
    /nog niet gevalideerd; niet als harde uitsluiting toegepast/,
  );

  const validated = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    job: { ...base.job, ai_analysis: analysis, ai_analysis_validated: true },
  });
  assert.equal(validated.run.status, 'uitzondering');
  assert.match(
    validated.run.candidates.find((candidate) => candidate.technician_id === 'lead_test')?.rejection_reasons.join(' ') || '',
    /Elektrotechnische aansluiting/,
  );
});

test('honors technician unavailability and business team-size rules', () => {
  const base = makeInput();
  const unavailable = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    targetStartDate: '2030-01-02',
    technicians: base.technicians.map((technician) => ({
      ...technician,
      unavailable_dates: ['2030-01-02'],
    })),
  });
  assert.equal(unavailable.createdAppointments[0]?.start_iso.startsWith('2030-01-03'), true);

  const soloRule = {
    id: 'rule_max_team_size', company_id: base.companyId, rule_key: 'max_team_size', category: 'Teams',
    label: 'Maximale ploeggrootte', value: 1, enabled: true, created_at: '', updated_at: '',
  } as any;
  const solo = new DeterministicConstraintScheduler().solveJobPlanning({ ...base, rules: [soloRule] });
  assert.equal(solo.run.status, 'voltooid');
  assert.equal(solo.createdAppointments[0]?.technician_ids.length, 1);
  assert.equal(solo.createdAppointments[0]?.team_id, null);
});

test('searches beyond 14 days through the default planning horizon', () => {
  const base = makeInput({ targetStartDate: '2030-01-02' });
  const blockedDates = Array.from({ length: 24 }, (_, index) => {
    const date = new Date(Date.UTC(2030, 0, 2 + index));
    return date.toISOString().slice(0, 10);
  });
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    technicians: base.technicians.map((technician) => ({
      ...technician,
      unavailable_dates: blockedDates,
    })),
  });

  assert.equal(result.run.status, 'voltooid');
  assert.equal(result.createdAppointments[0]?.start_iso.startsWith('2030-01-28'), true);
  assert.match(
    result.run.events.find((event) => event.step_id === 'beschikbaarheid_controleren')?.message || '',
    /180 kalenderdagen/,
  );
});

test('applies stored WhatsApp customer weekday and time preferences to real slot search', () => {
  const result = new DeterministicConstraintScheduler().solveJobPlanning(makeInput({
    targetStartDate: '2030-01-02',
    job: { ...makeInput().job, customer_preferences: 'WhatsApp-test: bij voorkeur vrijdag na 10u' },
  }));
  assert.equal(result.run.status, 'voltooid');
  assert.equal(result.createdAppointments[0]?.start_iso.startsWith('2030-01-04T12:30:00'), true);
  const availabilityEvent = result.run.events.find((event) => event.step_id === 'beschikbaarheid_controleren');
  assert.match(availabilityEvent?.message || '', /Klantvoorkeur toegepast: voorkeursdagen vr/);
  assert.match(availabilityEvent?.message || '', /12:30/);
});

test('checks explicit Belgian service regions and fails closed on unknown region restrictions', () => {
  assert.equal(evaluateTechnicianServiceRegion("Regio's: Oost-Vlaanderen", '9690', 'Kluisbergen').allowed, true);
  assert.equal(evaluateTechnicianServiceRegion("Regio's: Antwerpen", '9690', 'Kluisbergen').allowed, false);
  assert.equal(evaluateTechnicianServiceRegion("Regio's: Zone West", '9690', 'Kluisbergen').allowed, null);
  assert.equal(evaluateTechnicianServiceRegion('Geen regiobeperking', '9690', 'Kluisbergen').applicable, false);
  assert.equal(evaluateTechnicianServiceRegion('Alleen spoed in regio\'s: Oost-Vlaanderen', '9690', 'Kluisbergen').allowed, false);
  assert.equal(evaluateTechnicianServiceRegion('Alleen spoed in regio\'s: Oost-Vlaanderen', '9690', 'Kluisbergen', true).allowed, true);
  assert.equal(evaluateTechnicianServiceRegion('Alleen spoed in regio\'s: Antwerpen', '9690', 'Kluisbergen', true).allowed, false);
});

test('excludes imported technicians until their real operational data is validated', () => {
  const base = makeInput();
  const result = new DeterministicConstraintScheduler().solveJobPlanning({
    ...base,
    technicians: base.technicians.map((technician) => ({ ...technician, validation_status: 'te_controleren' as const })),
  });

  assert.equal(result.run.status, 'uitzondering');
  assert.equal(result.run.candidates.every((candidate) => !candidate.eligible), true);
  assert.equal(result.run.candidates.every((candidate) => candidate.rejection_reasons.includes('Techniekergegevens zijn nog niet gevalideerd')), true);
});
