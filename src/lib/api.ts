import type {
  ActivityLog,
  AIQuestion,
  Appointment,
  BusinessRule,
  Company,
  DashboardSummary,
  Device,
  ImportHistoryEntry,
  ImportProfile,
  IntegrationConfig,
  Job,
  JobCommunication,
  JobDocument,
  JobPhoto,
  KnowledgeItem,
  PlanningAdviceDecisionResult,
  PlanningException,
  PlanningRun,
  Team,
  Technician,
  ToolItem,
  Vehicle,
  Warehouse,
  WorkflowAdviceDetail,
  WorkflowEventRecord,
  WorkflowJob,
  WorkflowStatus,
  WorkflowStepState,
} from '../types';

export type AuthSession = {
  user: null | {
    id: string;
    username: string;
    display_name: string;
    role: 'platform_admin' | 'tenant_user';
    company_id: string | null;
    must_change_password: boolean;
  };
  company: Company | null;
};

export type UserPreferences = { workspace_screens: 1 | 2 | 3 };

export type WhatsAppConnection = {
  state: 'not_connected' | 'connecting' | 'waiting_for_qr' | 'connected' | 'stopped' | 'error';
  detail: string;
  qr_data_url: string | null;
  planner_number: string;
  client_number: string;
  connected_number: string | null;
  allowed_numbers: string[];
  conversation: {
    selected_job_id: string | null;
    automatic: boolean;
    manual_handoff: boolean;
    phase: 'idle' | 'awaiting_information' | 'awaiting_date' | 'awaiting_confirmation' | 'confirmed' | 'handoff';
    resume_phase: 'awaiting_information' | 'awaiting_date' | 'awaiting_confirmation' | 'confirmed' | null;
    options: { appointment_id: string; start_iso: string; end_iso: string; expires_at?: string }[];
    selected_option_id: string | null;
    current_question_id: string | null;
    processed_message_ids: string[];
    customer_preference: string;
  };
};
export type WhatsAppTestJob = {
  id: string;
  reference_code: string;
  description: string;
  city: string;
  products: { name?: string }[];
  planning_status: string;
};
export type WhatsAppMessage = {
  id: string;
  channel: 'whatsapp';
  sender: string;
  message: string;
  direction: 'inkomend' | 'uitgaand';
  created_at: string;
};
export type WhatsAppInboxState = {
  id: string;
  direction: 'inbound' | 'outbound';
  status: 'pending' | 'processing' | 'processed' | 'sent' | 'failed' | 'uncertain' | string;
  attempts: number;
  available_at: string;
  created_at: string;
  updated_at: string;
  error: string | null;
  message: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    credentials: 'same-origin',
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.code === 'AUTH_REQUIRED') window.dispatchEvent(new Event('og-auth-required'));
    throw new ApiError(data.error || `Serverfout (${res.status})`, res.status, data.code, data);
  }
  return data as T;
}

export const api = {
  getPublicBooking: (token: string) => req<{
    job: {
      reference_code: string;
      city: string;
      service_type: string;
      indoor_unit_count: number | null;
    };
    advice: { duration_minutes: number | null };
    expires_at: string;
  } | {
    confirmed: true;
    appointment: { id: string; start_iso: string; end_iso: string; status: 'bevestigd' };
  }>(`/api/public/booking/${encodeURIComponent(token)}`, { cache: 'no-store' }),
  getPublicBookingSlots: (token: string, from: string, to: string) => req<{
    slots: { start_iso: string; end_iso: string; label: string }[];
  }>(`/api/public/booking/${encodeURIComponent(token)}/slots?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
    cache: 'no-store',
  }),
  confirmPublicBooking: (token: string, body: { start_iso: string; end_iso: string; idempotency_key: string }) =>
    req<{
      confirmed: true;
      appointment: { id: string; start_iso: string; end_iso: string; status: 'bevestigd' };
      confirmation_status?: 'queued' | 'simulation' | 'failed';
      confirmation_error?: string | null;
    }>(
      `/api/public/booking/${encodeURIComponent(token)}/confirm`,
      { method: 'POST', body: JSON.stringify(body), cache: 'no-store' },
    ),
  getAuthSession: () => req<AuthSession>('/api/auth/session'),
  getUserPreferences: () => req<UserPreferences>('/api/users/me/preferences'),
  updateUserPreferences: (body: UserPreferences) => req<UserPreferences>('/api/users/me/preferences', {
    method: 'PUT', body: JSON.stringify(body),
  }),
  login: (username: string, password: string) => req<AuthSession>('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ username, password }),
  }),
  logout: () => req<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }),
  changePassword: (current_password: string, new_password: string) => req<AuthSession>('/api/auth/change-password', {
    method: 'POST', body: JSON.stringify({ current_password, new_password }),
  }),
  getCompanies: () => req<Company[]>('/api/companies'),
  getTenantsOverview: () =>
    req<{
      tenants: import('../types').TenantOverview[];
      security: {
        session_authentication_active: boolean;
        https_active: boolean;
        tenant_isolation_enforced: boolean;
        simulations_locked: boolean;
        codex_configured: boolean;
        codex_auth_method: string;
      };
    }>('/api/admin/tenants'),
  createCompany: (
    body: {
      name: string;
      sector?: string;
      max_indoor_units?: number;
      contact_email?: string;
      initial_warehouse_name?: string;
      initial_warehouse_city?: string;
    }
  ) =>
    req<Company & { tenant_login?: { username: string; initial_password: string } }>('/api/companies', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateCompany: (
    id: string,
    body: {
      name?: string;
      sector?: string;
      max_indoor_units?: number;
      onboarding_completed?: boolean;
      onboarding_step?: number;
      contact_email?: string;
      status?: 'actief' | 'onboarding' | 'opgeschort';
    }
  ) => req<Company>(`/api/companies/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  resetTenantLogin: (id: string) =>
    req<{ ok: boolean; username: string; initial_password: string }>(`/api/admin/tenants/${id}/reset-login`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  resetTenantBlank: (id: string, _adminKey?: string) =>
    req<{ ok: boolean; company: Company }>(`/api/admin/tenants/${id}/reset-blank`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getDashboard: (companyId: string) => req<DashboardSummary>(`/api/dashboard?companyId=${encodeURIComponent(companyId)}`),

  getWarehouses: (companyId: string, archived = false) =>
    req<Warehouse[]>(`/api/warehouses?companyId=${encodeURIComponent(companyId)}${archived ? '&archived=1' : ''}`),
  createWarehouse: (body: Partial<Warehouse> & { company_id: string; name: string }) =>
    req<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify(body) }),
  updateWarehouse: (id: string, body: Partial<Warehouse>) =>
    req<Warehouse>(`/api/warehouses/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getTechnicians: (companyId: string, archived = false) =>
    req<Technician[]>(`/api/technicians?companyId=${encodeURIComponent(companyId)}${archived ? '&archived=1' : ''}`),
  createTechnician: (body: Partial<Technician> & { company_id: string; name: string }) =>
    req<Technician>('/api/technicians', { method: 'POST', body: JSON.stringify(body) }),
  updateTechnician: (id: string, body: Partial<Technician>) =>
    req<Technician>(`/api/technicians/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getTeams: (companyId: string, archived = false) =>
    req<Team[]>(`/api/teams?companyId=${encodeURIComponent(companyId)}${archived ? '&archived=1' : ''}`),
  createTeam: (body: Partial<Team> & { company_id: string; name: string }) =>
    req<Team>('/api/teams', { method: 'POST', body: JSON.stringify(body) }),
  updateTeam: (id: string, body: Partial<Team>) =>
    req<Team>(`/api/teams/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getDevices: (companyId: string, archived = false) =>
    req<Device[]>(`/api/devices?companyId=${encodeURIComponent(companyId)}${archived ? '&archived=1' : ''}`),
  createDevice: (body: Partial<Device> & { company_id: string; brand: string; model: string }) =>
    req<Device>('/api/devices', { method: 'POST', body: JSON.stringify(body) }),
  updateDevice: (id: string, body: Partial<Device>) =>
    req<Device>(`/api/devices/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  extractDeviceSpecs: (body: { company_id: string; filename: string; mime_type?: string; text_content?: string; base64_data?: string }) =>
    req<{ extracted: Record<string, any>; cached: boolean; sourceType: string }>('/api/devices/extract', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getVehicles: (companyId: string) => req<Vehicle[]>(`/api/vehicles?companyId=${encodeURIComponent(companyId)}`),
  createVehicle: (body: Partial<Vehicle> & { company_id: string; name: string }) =>
    req<Vehicle>('/api/vehicles', { method: 'POST', body: JSON.stringify(body) }),
  updateVehicle: (id: string, body: Partial<Vehicle>) =>
    req<Vehicle>(`/api/vehicles/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getTools: (companyId: string) => req<ToolItem[]>(`/api/tools?companyId=${encodeURIComponent(companyId)}`),
  createTool: (body: Partial<ToolItem> & { company_id: string; name: string }) =>
    req<ToolItem>('/api/tools', { method: 'POST', body: JSON.stringify(body) }),
  updateTool: (id: string, body: Partial<ToolItem>) =>
    req<ToolItem>(`/api/tools/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getKnowledge: (companyId: string) => req<KnowledgeItem[]>(`/api/knowledge?companyId=${encodeURIComponent(companyId)}`),
  createKnowledge: (body: Partial<KnowledgeItem> & { company_id: string; title: string; answer_text: string }) =>
    req<KnowledgeItem>('/api/knowledge', { method: 'POST', body: JSON.stringify(body) }),
  updateKnowledge: (id: string, body: Partial<KnowledgeItem>) =>
    req<KnowledgeItem>(`/api/knowledge/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getJobs: (companyId: string, archived = false) =>
    req<Job[]>(`/api/jobs?companyId=${encodeURIComponent(companyId)}${archived ? '&archived=1' : ''}`),
  createJob: (body: Partial<Job> & { company_id: string; customer_name: string }) =>
    req<Job>('/api/jobs', { method: 'POST', body: JSON.stringify(body) }),
  createWonOffer: (body: {
    company_id: string;
    customer_name: string;
    customer_email?: string;
    customer_phone?: string;
    installation_address?: string;
    postal_code?: string;
    city?: string;
    advisor_name?: string;
    description?: string;
    indoor_unit_count?: number | null;
    outdoor_unit_count?: number | null;
    estimated_duration_minutes?: number | null;
    suggested_team_size?: number | null;
    customer_preferences?: string;
    priority?: 'normaal' | 'hoog' | 'dringend';
    products?: { device_id?: string; name: string; quantity: number; unit_type?: string }[];
    signed_offer: { filename: string; mime_type: string; data_url: string; extracted_text?: string };
    photos: { filename: string; mime_type: string; data_url: string }[];
  }) => req<{ job: Job; duplicate: boolean }>('/api/jobs/won-offer', { method: 'POST', body: JSON.stringify(body) }),
  importBloxOffers: (company_id: string, limit = 1) =>
    req<{ imported: number; selected: number; results: Array<{ offer_id: string; status: string; job_id?: string; reference_code?: string; missing?: string[] }> }>(
      '/api/blox-offers/import', { method: 'POST', body: JSON.stringify({ company_id, limit }) }
    ),
  updateJob: (id: string, body: Partial<Job>) =>
    req<Job>(`/api/jobs/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  getJobDetails: (id: string) =>
    req<{
      job: Job;
      photos: JobPhoto[];
      documents: JobDocument[];
      communications: JobCommunication[];
      appointments: Appointment[];
      questions: AIQuestion[];
      runs: PlanningRun[];
      history: ActivityLog[];
    }>(`/api/jobs/${id}/details`),
  uploadJobPhotos: (jobId: string, photos: { filename: string; mime_type: string; data_url: string }[]) =>
    req<{ uploaded: JobPhoto[]; duplicates: number }>(`/api/jobs/${jobId}/photos`, {
      method: 'POST',
      body: JSON.stringify({ photos }),
    }),
  deleteJobPhoto: (jobId: string, photoId: string) =>
    req<{ ok: boolean }>(`/api/jobs/${jobId}/photos/${photoId}`, { method: 'DELETE' }),
  addJobDocument: (jobId: string, body: { filename: string; doc_type: string; content_text: string }) =>
    req<JobDocument>(`/api/jobs/${jobId}/documents`, { method: 'POST', body: JSON.stringify(body) }),
  getJobDocumentContent: (jobId: string, documentId: string) =>
    req<{ filename: string; mime_type: string; data_url: string }>(`/api/jobs/${jobId}/documents/${documentId}/content`),
  addJobCommunication: (jobId: string, body: { channel: string; sender: string; message: string; direction: string }) =>
    req<JobCommunication>(`/api/jobs/${jobId}/communications`, { method: 'POST', body: JSON.stringify(body) }),
  analyzeJob: (jobId: string, forceRefresh = false) =>
    req<{ analysis: any; cached: boolean; sourceType: string; createdQuestions: AIQuestion[] }>(`/api/jobs/${jobId}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ forceRefresh }),
    }),
  validateJobAnalysis: (jobId: string, body: Record<string, any>) =>
    req<{ job: Job }>(`/api/jobs/${jobId}/validate-analysis`, { method: 'POST', body: JSON.stringify(body) }),

  runPlanner: async (
    body: { company_id: string; job_id?: string; simulation_mode?: boolean; target_start_date?: string; trigger_source?: string },
    onStepProgress?: (step: WorkflowStepState) => void,
  ) => {
    const response = await fetch('/api/planner/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (data.code === 'AUTH_REQUIRED') window.dispatchEvent(new Event('og-auth-required'));
      throw new ApiError(data.error || `Serverfout (${response.status})`, response.status, data.code, data);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !response.body) {
      return response.json() as Promise<{
        runs: PlanningRun[];
        latestRun: PlanningRun;
        createdAppointments: Appointment[];
        codexWarnings?: string[];
      }>;
    }

    type RunResponse = {
      runs: PlanningRun[];
      latestRun: PlanningRun;
      createdAppointments: Appointment[];
      codexWarnings?: string[];
    };
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result: RunResponse | null = null;
    let streamError: { error?: string; code?: string; run_id?: string } | null = null;
    const consumeEvent = (block: string) => {
      const lines = block.split(/\r?\n/);
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
      const dataLine = lines.find((line) => line.startsWith('data:'))?.slice(5).trim();
      if (!event || !dataLine) return;
      const data = JSON.parse(dataLine);
      if (event === 'step') onStepProgress?.(data as WorkflowStepState);
      if (event === 'complete') result = data as RunResponse;
      if (event === 'error') streamError = data;
    };

    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || '';
      blocks.forEach(consumeEvent);
      if (done) break;
    }
    if (buffer.trim()) consumeEvent(buffer);
    if (streamError) {
      const error = streamError as { error?: string; code?: string; run_id?: string };
      throw new ApiError(error.error || 'De planningrun is mislukt.', 500, error.code, error);
    }
    if (!result) throw new ApiError('De planner heeft geen eindresultaat teruggestuurd.', 502, 'PLANNER_STREAM_INCOMPLETE');
    return result;
  },
  getPlanningRuns: (companyId: string) => req<PlanningRun[]>(`/api/planner/runs?companyId=${encodeURIComponent(companyId)}`),
  getPlannerQueue: (companyId: string) => req<{ paused: boolean; active_job_id: string | null; locked_at: string | null; queued: Pick<Job, 'id' | 'reference_code' | 'customer_name' | 'created_at'>[] }>(`/api/planner/queue?companyId=${encodeURIComponent(companyId)}`),
  setPlannerQueuePaused: (company_id: string, paused: boolean) => req<{ paused: boolean }>('/api/planner/queue/pause', { method: 'POST', body: JSON.stringify({ company_id, paused }) }),

  getAppointments: (companyId: string) => req<Appointment[]>(`/api/appointments?companyId=${encodeURIComponent(companyId)}`),
  createAppointment: (body: Partial<Appointment> & { company_id: string; job_id: string; start_iso: string; end_iso: string }) =>
    req<Appointment>('/api/appointments', { method: 'POST', body: JSON.stringify(body) }),
  updateAppointment: (id: string, body: Partial<Appointment>) =>
    req<Appointment>(`/api/appointments/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteAppointment: (id: string) => req<{ ok: boolean }>(`/api/appointments/${id}`, { method: 'DELETE' }),

  getAIQuestions: (companyId: string, status?: string, jobId?: string) =>
    req<(AIQuestion & { job_reference?: string; job_customer?: string })[]>(
      `/api/ai-questions?companyId=${encodeURIComponent(companyId)}${status ? `&status=${encodeURIComponent(status)}` : ''}${jobId ? `&jobId=${encodeURIComponent(jobId)}` : ''}`
    ),
  answerAIQuestion: (id: string, body: { answer: string; scope: string; apply_duration_minutes?: number; apply_team_size?: number; apply_indoor_units?: number }) =>
    req<{ ok: boolean; knowledge_id: string }>(`/api/ai-questions/${id}/answer`, { method: 'POST', body: JSON.stringify(body) }),
  archiveAIQuestion: (id: string) => req<{ ok: boolean }>(`/api/ai-questions/${id}/archive`, { method: 'POST' }),

  getExceptions: (companyId: string, jobId?: string) =>
    req<(PlanningException & { reference_code?: string; customer_name?: string })[]>(
      `/api/exceptions?companyId=${encodeURIComponent(companyId)}${jobId ? `&jobId=${encodeURIComponent(jobId)}` : ''}`
    ),
  resolveException: (id: string, resolution_notes: string) =>
    req<{ ok: boolean }>(`/api/exceptions/${id}/resolve`, { method: 'POST', body: JSON.stringify({ resolution_notes }) }),

  getSelfLearningMetrics: (companyId: string) =>
    req<any>(`/api/self-learning/metrics?companyId=${encodeURIComponent(companyId)}`),

  parseImport: (body: {
    company_id: string;
    entity_type: string;
    filename: string;
    format: string;
    text_content?: string;
    base64_data?: string;
    delimiter?: string;
    sheet_name?: string;
    header_row_index?: number;
  }) =>
    req<{
      filename: string;
      headers: string[];
      rows: Record<string, any>[];
      total_rows: number;
      suggestedMapping: Record<string, string>;
      sheet_names?: string[];
      selected_sheet?: string | null;
      detected_header_row?: number;
      detected_delimiter?: string | null;
      raw_preview_rows?: string[][];
    }>('/api/import/parse', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  suggestImportMapping: (body: {
    company_id: string;
    entity_type: string;
    headers: string[];
    sample_rows: Record<string, any>[];
  }) =>
    req<{ mapping: Record<string, string> }>('/api/import/suggest-mapping', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  commitImport: (body: { company_id: string; entity_type: string; filename: string; rows: Record<string, any>[]; mapping: Record<string, string>; source_type?: string }) =>
    req<{ imported: number; duplicates: number; skipped: number; warnings: string[] }>('/api/import/commit', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getImportProfiles: (companyId: string) => req<ImportProfile[]>(`/api/import/profiles?companyId=${encodeURIComponent(companyId)}`),
  saveImportProfile: (body: { company_id: string; name: string; entity_type: string; mapping: Record<string, string>; delimiter: string }) =>
    req<ImportProfile>('/api/import/profiles', { method: 'POST', body: JSON.stringify(body) }),
  getImportHistory: (companyId: string) => req<ImportHistoryEntry[]>(`/api/import/history?companyId=${encodeURIComponent(companyId)}`),

  getBusinessRules: (companyId: string) => req<BusinessRule[]>(`/api/business-rules?companyId=${encodeURIComponent(companyId)}`),
  updateBusinessRule: (id: string, body: { value?: unknown; enabled?: boolean }) =>
    req<BusinessRule>(`/api/business-rules/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getIntegrations: (companyId: string) => req<IntegrationConfig[]>(`/api/integrations?companyId=${encodeURIComponent(companyId)}`),
  updateIntegration: (id: string, body: { mode?: string; config?: Record<string, unknown> }) =>
    req<IntegrationConfig>(`/api/integrations/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  simulateIntegration: (id: string, body: { action: string; payload_summary: string }) =>
    req<IntegrationConfig>(`/api/integrations/${id}/simulate`, { method: 'POST', body: JSON.stringify(body) }),

  getActivityLogs: (companyId: string) => req<ActivityLog[]>(`/api/activity-logs?companyId=${encodeURIComponent(companyId)}`),
  getAdaptersStatus: (companyId?: string) => req<Record<string, any>>(`/api/adapters/status${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  getWhatsAppStatus: (companyId: string) => req<WhatsAppConnection>(`/api/whatsapp/status?companyId=${encodeURIComponent(companyId)}`),
  getWhatsAppTestJobs: (companyId: string) => req<WhatsAppTestJob[]>(`/api/whatsapp/test-jobs?companyId=${encodeURIComponent(companyId)}`),
  connectWhatsApp: (company_id: string) => req<WhatsAppConnection>('/api/whatsapp/connect', { method: 'POST', body: JSON.stringify({ company_id }) }),
  disconnectWhatsApp: (company_id: string) => req<WhatsAppConnection>('/api/whatsapp/disconnect', { method: 'POST', body: JSON.stringify({ company_id }) }),
  selectWhatsAppTestJob: (company_id: string, job_id: string) => req<{ ok: boolean }>('/api/whatsapp/select-job', { method: 'POST', body: JSON.stringify({ company_id, job_id }) }),
  getWhatsAppMessages: (companyId: string, jobId: string) => req<WhatsAppMessage[]>(`/api/whatsapp/messages?companyId=${encodeURIComponent(companyId)}&jobId=${encodeURIComponent(jobId)}`),
  getWhatsAppInboxState: (companyId: string, jobId: string) => req<WhatsAppInboxState[]>(`/api/whatsapp/inbox?companyId=${encodeURIComponent(companyId)}&jobId=${encodeURIComponent(jobId)}`),
  sendWhatsAppMessage: (company_id: string, job_id: string, message: string) => req<WhatsAppMessage>('/api/whatsapp/send', { method: 'POST', body: JSON.stringify({ company_id, job_id, message }) }),
  startWhatsAppAutomation: (company_id: string, job_id: string) => req<{ ok: boolean; conversation: WhatsAppConnection['conversation'] }>('/api/whatsapp/automation/start', { method: 'POST', body: JSON.stringify({ company_id, job_id }) }),
  stopWhatsAppAutomation: (company_id: string) => req<{ ok: boolean; conversation: WhatsAppConnection['conversation'] }>('/api/whatsapp/automation/stop', { method: 'POST', body: JSON.stringify({ company_id }) }),
  setWhatsAppHandoff: (company_id: string, active: boolean) => req<{ ok: boolean; conversation: WhatsAppConnection['conversation'] }>('/api/whatsapp/handoff', { method: 'POST', body: JSON.stringify({ company_id, active }) }),

  getWorkflowJobs: (companyId: string) =>
    req<{ jobs: WorkflowJob[] }>(`/api/workflow/jobs?companyId=${encodeURIComponent(companyId)}`),
  getWorkflowJobEvents: (jobId: string, companyId: string, runId?: string) =>
    req<{ events: WorkflowEventRecord[] }>(
      `/api/workflow/jobs/${encodeURIComponent(jobId)}/events?companyId=${encodeURIComponent(companyId)}${runId ? `&run_id=${encodeURIComponent(runId)}` : ''}`,
    ),
  transitionJobWorkflow: (
    jobId: string,
    body: { company_id: string; to_status: WorkflowStatus; expected_version: number },
  ) =>
    req<{ job: Job; workflow_status: WorkflowStatus; workflow_version: number }>(
      `/api/jobs/${encodeURIComponent(jobId)}/workflow`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  startJobPlanningAdvice: (jobId: string, company_id: string) =>
    req<{
      advice: WorkflowAdviceDetail;
      run_id: string;
      workflow_steps: WorkflowStepState[];
      events: WorkflowEventRecord[];
    }>(`/api/jobs/${encodeURIComponent(jobId)}/planning-advice`, {
      method: 'POST',
      body: JSON.stringify({ company_id }),
    }),
  submitPlanningAdviceDecision: (
    jobId: string,
    adviceId: string,
    body: {
      company_id: string;
      decision: 'approve' | 'reject' | 'return' | 'adjust';
      expected_version: number;
      notes?: string;
      adjustments?: {
        duration_minutes?: number;
        approved_teams?: { team_id: string | null; technician_ids: string[] }[];
      };
    },
  ) =>
    req<PlanningAdviceDecisionResult>(
      `/api/jobs/${encodeURIComponent(jobId)}/planning-advice/${encodeURIComponent(adviceId)}/decision`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
};
