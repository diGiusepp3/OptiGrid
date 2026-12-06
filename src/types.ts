export type ValidationStatus = 'gevalideerd' | 'onbekend' | 'te_controleren';

export type ResultSourceType =
  | 'lokale_kennis'
  | 'gevalideerde_analyse'
  | 'deterministische_regels'
  | 'codex_cli'
  | 'openai_api'
  | 'handmatige_invoer'
  | 'csv_import'
  | 'excel_import'
  | 'json_import'
  | 'won_offer';

export interface Company {
  id: string;
  name: string;
  sector: string;
  max_indoor_units: number;
  is_demo: boolean;
  timezone: string;
  onboarding_completed: boolean;
  onboarding_step: number;
  contact_email?: string;
  tenant_slug?: string;
  status?: 'actief' | 'onboarding' | 'opgeschort';
  has_access_token?: boolean;
  created_at: string;
}

export interface TenantOverview extends Company {
  counts: {
    jobs: number;
    technicians: number;
    warehouses: number;
    devices: number;
  };
}

export interface Warehouse {
  id: string;
  company_id: string;
  name: string;
  address: string;
  postal_code: string;
  city: string;
  opening_hours: string;
  logistics_notes: string;
  available_materials: string[];
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkingHoursDay {
  enabled: boolean;
  start: string;
  end: string;
}

export type WorkingHoursMap = Record<'ma' | 'di' | 'wo' | 'do' | 'vr' | 'za' | 'zo', WorkingHoursDay>;

export interface Technician {
  id: string;
  company_id: string;
  name: string;
  calendar_color: string;
  employment_type: 'werknemer' | 'onderaannemer';
  main_warehouse_id: string | null;
  alternative_warehouse_ids: string[];
  start_location: string;
  working_hours: WorkingHoursMap;
  availability_notes: string;
  unavailable_dates: string[]; // YYYY-MM-DD
  skills: string[];
  supported_brands: string[];
  supported_install_types: string[];
  has_driving_license: boolean | null;
  can_work_independently: boolean | null;
  can_work_at_height: boolean | null;
  can_act_as_helper: boolean | null;
  can_lead_team: boolean | null;
  can_join_dynamic_teams: boolean | null;
  daily_capacity_hours: number | null;
  experience_years: number | null;
  operational_restrictions: string;
  notes: string;
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Team {
  id: string;
  company_id: string;
  name: string;
  team_type: 'vast' | 'dynamisch';
  member_ids: string[];
  lead_technician_id: string | null;
  base_warehouse_id: string | null;
  notes: string;
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
}

export interface Device {
  id: string;
  company_id: string;
  brand: string;
  model: string;
  product_category: string;
  unit_type: 'binnenunit' | 'buitenunit' | 'set';
  split_type: 'single-split' | 'multi-split' | 'onbekend';
  capacity_kw: number | null;
  dimensions: string;
  weight_kg: number | null;
  compatible_devices: string[];
  installation_requirements: string[];
  required_skills: string[];
  technical_docs: { filename: string; summary: string; extracted_at: string }[];
  installation_complexity: 'laag' | 'gemiddeld' | 'hoog' | 'onbekend';
  historical_duration_minutes: number | null;
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  company_id: string;
  name: string;
  license_plate: string;
  vehicle_type: string;
  home_warehouse_id: string | null;
  assigned_technician_id: string | null;
  has_ladder_rack: boolean;
  payload_kg: number | null;
  status: 'beschikbaar' | 'in_gebruik' | 'onderhoud';
  notes: string;
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
}

export interface ToolItem {
  id: string;
  company_id: string;
  name: string;
  category: string;
  serial_number: string;
  warehouse_id: string | null;
  requires_certification: boolean;
  status: 'beschikbaar' | 'uitgeleend' | 'keuring_nodig';
  notes: string;
  validation_status: ValidationStatus;
  source: ResultSourceType;
  archived: boolean;
  created_at: string;
}

export type JobPlanningStatus =
  | 'ongepland'
  | 'wacht_op_info'
  | 'voorstel'
  | 'gereserveerd'
  | 'bevestigd'
  | 'uitzondering'
  | 'voltooid'
  | 'gearchiveerd';

export interface JobAIAnalysis {
  visible_location: string;
  indoor_mounting_location: string;
  outdoor_mounting_location: string;
  obstacles: string[];
  accessibility: string;
  possible_pipe_routes: string;
  possible_wall_penetrations: string;
  potential_height_work: boolean | null;
  potential_lifting_equipment: boolean | null;
  visible_complexity: 'laag' | 'gemiddeld' | 'hoog' | 'onbekend';
  additional_work: string[];
  potential_materials: string[];
  missing_information: string[];
  proposed_duration_minutes: number | null;
  proposed_team_size: number | null;
  proposed_skills: string[];
  proposed_equipment: string[];
  safety_disclaimer: string;
  questions_for_user: {
    question: string;
    reason: string;
    suggested_answer: string;
    recommended_scope: 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf';
  }[];
  source_type: ResultSourceType;
  analyzed_at: string;
}

export interface Job {
  id: string;
  company_id: string;
  reference_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  whatsapp_consent: boolean;
  whatsapp_consent_updated_at: string | null;
  whatsapp_consent_updated_by: string | null;
  installation_address: string;
  postal_code: string;
  city: string;
  description: string;
  products: { device_id?: string; name: string; quantity: number; unit_type?: string }[];
  indoor_unit_count: number | null;
  outdoor_unit_count: number | null;
  technical_requirements: string[];
  required_skills: string[];
  required_resources: string[];
  estimated_duration_minutes: number | null;
  suggested_team_size: number | null;
  customer_preferences: string;
  advisor_name?: string;
  planning_status: JobPlanningStatus;
  ai_analysis: JobAIAnalysis | null;
  ai_analysis_validated: boolean;
  priority: 'normaal' | 'hoog' | 'dringend';
  source: ResultSourceType;
  archived: boolean;
  missing_information?: string[];
  created_at: string;
  updated_at: string;
}

export interface JobPhoto {
  id: string;
  company_id: string;
  job_id: string;
  filename: string;
  mime_type: string;
  file_hash: string;
  data_url: string;
  analysis: Partial<JobAIAnalysis> | null;
  analysis_source: ResultSourceType | null;
  validated: boolean;
  created_at: string;
}

export interface JobDocument {
  id: string;
  company_id: string;
  job_id: string;
  filename: string;
  doc_type: 'offerte' | 'werkbon' | 'technische_fiche' | 'overig';
  file_hash: string;
  mime_type?: string;
  has_file?: boolean | number;
  content_text: string;
  extracted: Record<string, unknown> | null;
  created_at: string;
}

export interface JobCommunication {
  id: string;
  company_id: string;
  job_id: string;
  channel: 'intern' | 'email' | 'telefoon' | 'whatsapp_simulatie';
  sender: string;
  message: string;
  direction: 'inkomend' | 'uitgaand' | 'notitie';
  created_at: string;
}

export interface Appointment {
  id: string;
  company_id: string;
  job_id: string;
  title: string;
  start_iso: string;
  end_iso: string;
  technician_ids: string[];
  team_id: string | null;
  warehouse_id: string | null;
  status: 'voorstel' | 'gereserveerd' | 'bevestigd';
  is_simulation: boolean;
  assumptions: string[];
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface AIQuestion {
  id: string;
  company_id: string;
  job_id: string | null;
  question: string;
  reason: string;
  suggested_answer: string;
  answer: string;
  scope: 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf';
  target_ref: string;
  status: 'open' | 'beantwoord' | 'gearchiveerd';
  photo_ids: string[];
  created_at: string;
  answered_at: string | null;
}

export interface KnowledgeItem {
  id: string;
  company_id: string;
  scope: 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf';
  category: string;
  title: string;
  structured_rule: Record<string, unknown>;
  answer_text: string;
  source: ResultSourceType;
  source_ref: string;
  status: 'actief' | 'verouderd' | 'gearchiveerd';
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export type BusinessRuleCategory =
  | 'Planning'
  | 'Personeel'
  | 'Teams'
  | 'Capaciteit'
  | 'Technische vereisten'
  | 'Logistiek'
  | 'Klantcommunicatie'
  | 'AI-autonomie'
  | 'Goedkeuringen'
  | 'Kwaliteit'
  | 'Zelflerend systeem'
  | 'Integraties'
  | 'Budgetten'
  | 'Beveiliging';

export interface BusinessRule {
  id: string;
  company_id: string;
  category: BusinessRuleCategory;
  rule_key: string;
  label: string;
  description: string;
  rule_type: 'harde_beperking' | 'zachte_voorkeur' | 'numeriek' | 'goedkeuring' | 'voorwaardelijk';
  value: unknown;
  enabled: boolean;
  updated_at: string;
}

export interface PlanningException {
  id: string;
  company_id: string;
  job_id: string;
  title: string;
  reasons: string[];
  severity: 'hoog' | 'midden' | 'laag';
  status: 'open' | 'opgelost';
  resolution_notes: string;
  created_at: string;
  resolved_at: string | null;
}

export type WorkflowNodeStatus = 'wachtend' | 'actief' | 'voltooid' | 'geblokkeerd' | 'mislukt';

export interface WorkflowStepState {
  id: string;
  label: string;
  status: WorkflowNodeStatus;
  started_at: string | null;
  ended_at: string | null;
  detail: string;
  source_type?: ResultSourceType;
}

export interface CandidateConstraintCheck {
  rule: string;
  passed: boolean | null; // null = onbekend
  detail: string;
}

export interface CandidateEvaluation {
  technician_id: string;
  technician_name: string;
  warehouse_name: string;
  competencies: string[];
  availability_label: string;
  experience_years: number | null;
  estimated_travel_minutes: number | null;
  travel_note: string;
  estimated_duration_minutes: number | null;
  restrictions: string;
  eligible: boolean;
  selected: boolean;
  rejection_reasons: string[];
  checks: CandidateConstraintCheck[];
}

export interface TeamCombination {
  id: string;
  label: string;
  technician_ids: string[];
  technician_names: string[];
  team_type: 'vast' | 'dynamisch' | 'individueel';
  warehouse_id: string | null;
  warehouse_name: string;
  team_id?: string | null;
  feasible: boolean;
  selected: boolean;
  total_daily_capacity_hours: number | null;
  estimated_travel_minutes: number | null;
  slot_start_iso: string | null;
  slot_end_iso: string | null;
  reasons: string[];
}

export interface WorkflowEvent {
  id: string;
  timestamp: string;
  step_id: string;
  status: WorkflowNodeStatus;
  message: string;
  source_type: ResultSourceType;
  knowledge_item_id?: string;
}

export interface PlanningRun {
  id: string;
  company_id: string;
  job_id: string;
  trigger_source: string;
  status: 'bezig' | 'wacht_op_info' | 'voltooid' | 'uitzondering' | 'mislukt';
  workflow_steps: WorkflowStepState[];
  candidates: CandidateEvaluation[];
  team_combinations: TeamCombination[];
  events: WorkflowEvent[];
  proposals: Appointment[];
  summary_text: string;
  started_at: string;
  completed_at: string | null;
}

export interface AIUsageLog {
  id: string;
  company_id: string;
  job_id: string | null;
  operation: string;
  model: string;
  source_type: ResultSourceType;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_eur: number;
  cached: boolean;
  duration_ms: number;
  created_at: string;
}

export interface ImportProfile {
  id: string;
  company_id: string;
  name: string;
  entity_type: 'technicians' | 'teams' | 'devices' | 'jobs' | 'warehouses' | 'vehicles' | 'tools';
  mapping: Record<string, string>;
  delimiter: string;
  created_at: string;
}

export interface ImportHistoryEntry {
  id: string;
  company_id: string;
  entity_type: string;
  filename: string;
  total_rows: number;
  imported_rows: number;
  skipped_rows: number;
  duplicate_rows: number;
  status: 'voltooid' | 'met_waarschuwingen' | 'mislukt';
  warnings: string[];
  created_at: string;
}

export interface IntegrationConfig {
  id: string;
  company_id: string;
  provider: 'BLOX' | 'Exact Online' | 'Bullswap' | 'WhatsApp' | 'Clearvox' | 'AI Provider Manager';
  mode: 'simulatie' | 'uitgeschakeld' | 'actief';
  config: Record<string, unknown>;
  last_sync_at: string | null;
  simulation_logs: { id: string; action: string; payload_summary: string; timestamp: string }[];
}

export interface ActivityLog {
  id: string;
  company_id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  source_type: ResultSourceType;
  created_at: string;
}

export interface DashboardSummary {
  unplanned_jobs: number;
  planned_jobs: number;
  waiting_info_jobs: number;
  available_technicians: number;
  total_daily_capacity_hours: number;
  open_ai_questions: number;
  open_exceptions: number;
  knowledge_stats: {
    technicians: number;
    teams: number;
    devices: number;
    warehouses: number;
    vehicles: number;
    tools: number;
    knowledge_items: number;
  };
  ai_status: 'gereed' | 'bezig' | 'wacht_op_info' | 'uitzondering';
  latest_run: PlanningRun | null;
  ai_costs: {
    total_eur: number;
    month_eur: number;
    monthly_budget_eur: number;
    codex_calls: number;
    local_hits: number;
    avg_cost_per_job_eur: number;
  };
  recent_activity: ActivityLog[];
}

export type WorkflowStatus =
  | 'nieuw_binnengekomen'
  | 'in_voorbereiding'
  | 'ai_planner'
  | 'in_afwachting'
  | 'ingepland';

export interface WorkflowJob {
  id: string;
  company_id: string;
  reference_code: string;
  customer_name: string;
  city: string;
  advisor_name?: string;
  description: string;
  products: { device_id?: string; name: string; quantity: number; unit_type?: string }[];
  indoor_unit_count: number | null;
  outdoor_unit_count?: number | null;
  estimated_duration_minutes: number | null;
  workflow_status: WorkflowStatus;
  workflow_version: number;
  latest_advice_id: string | null;
  latest_advice_status: string | null;
  booking_url?: string | null;
  booking_link_expires_at?: string | null;
  proposed_team_name: string | null;
  missing_information: string[];
  next_action: string;
  last_activity_at?: string | null;
  updated_at: string;
}

export interface WorkflowAdviceTeam {
  team_id: string | null;
  technician_ids: string[];
  label: string;
  warehouse_id: string | null;
}

export interface WorkflowAdviceDetail {
  id: string;
  version: number;
  status: 'pending' | 'approved' | 'rejected' | 'adjusted';
  summary: string;
  duration_minutes: number | null;
  duration_source?: string;
  duration_uncertainty?: string;
  run_status?: PlanningRun['status'];
  approved_teams: WorkflowAdviceTeam[];
  approved_team_ids?: string[];
  assumptions: string[];
  uncertainty: string[];
  candidate_rejections: { technician_id: string; reasons: string[] }[];
  photo_count: number;
  photo_content_verified: boolean;
}

export interface WorkflowEventRecord {
  id: string;
  timestamp: string;
  step_id: string;
  status: WorkflowNodeStatus;
  message: string;
  source_type: ResultSourceType;
  evidence?: Record<string, unknown>;
}

export interface PlanningAdviceDecisionResult {
  advice: Partial<WorkflowAdviceDetail> & { id: string; version: number; status: string };
  run_id?: string;
  workflow_status: WorkflowStatus;
  booking_url?: string | null;
  expires_at?: string | null;
  invitation_status?: 'not_applicable' | 'simulation' | 'queued' | 'failed';
  invitation_error?: string | null;
}

