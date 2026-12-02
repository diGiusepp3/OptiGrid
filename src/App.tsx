import { AlertCircle, CheckCircle2, Eye, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityLogView,
  AISettingsView,
  CompaniesAdminView,
  IntegrationsView,
} from './components/AdminViews';
import { AIPlannerView } from './components/AIPlannerView';
import { AIQuestionsView } from './components/AIQuestionsView';
import { ChangePasswordScreen, LoginScreen } from './components/AuthGate';
import { BusinessRulesView } from './components/BusinessRulesView';
import { CalendarView } from './components/CalendarView';
import { CommandPalette } from './components/CommandPalette';
import { CopilotPanel } from './components/CopilotPanel';
import { DashboardView } from './components/DashboardView';
import { DecisionExplorerView } from './components/DecisionExplorerView';
import { DocsView } from './components/DocsView';
import { ExceptionsView } from './components/ExceptionsView';
import { ImportCenterView, type ImportEntityType } from './components/ImportCenterView';
import {
  AIRuntimeView,
  DigitalTwinView,
  DispatchMapView,
  KnowledgeNetworkView,
  MissionControlView,
  ModelFactoryView,
} from './components/IntelligenceConceptsView';
import { JobsView } from './components/JobsView';
import { KnowledgeBasesView, type KnowledgeSection } from './components/KnowledgeBasesView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { OptiGridLiveView } from './components/OptiGridLiveView';
import { PlanningWorkflowView } from './components/PlanningWorkflowView';
import { SelfLearningView } from './components/SelfLearningView';
import { Sidebar, type NavRoute } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { WhatsAppConnectView } from './components/WhatsAppConnectView';
import { api, type AuthSession } from './lib/api';
import { buildPreviewDataset } from './lib/previewMockData';
import type {
  Appointment,
  BusinessRule,
  Company,
  DashboardSummary,
  Device,
  Job,
  KnowledgeItem,
  PlanningRun,
  Team,
  Technician,
  ToolItem,
  Vehicle,
  Warehouse,
  WorkflowJob,
} from './types';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('optigrid_theme');
    return saved ? saved === 'dark' : true;
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    const saved = localStorage.getItem('optigrid_reduced_motion');
    return saved === '1';
  });
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [route, setRoute] = useState<NavRoute>(() => (window.location.pathname === '/docs' ? 'docs' : 'dashboard'));

  const [companies, setCompanies] = useState<Company[]>([]);
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [workflowJobs, setWorkflowJobs] = useState<WorkflowJob[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [runs, setRuns] = useState<PlanningRun[]>([]);
  const [rules, setRules] = useState<BusinessRule[]>([]);
  const [activeProvider, setActiveProvider] = useState<string>('openai');
  const [activeRuntimeProvider, setActiveRuntimeProvider] = useState<string | undefined>(undefined);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedWhatsAppJobId, setSelectedWhatsAppJobId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeWorkflowJobId, setActiveWorkflowJobId] = useState<string | null>(null);
  const [planningRunning, setPlanningRunning] = useState(false);
  const planningRunLock = useRef(false);

  const [triggerCreateJob, setTriggerCreateJob] = useState(false);
  const [triggerCreateKB, setTriggerCreateKB] = useState(false);
  const [importInitialEntity, setImportInitialEntity] = useState<ImportEntityType>('jobs');
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('optigrid_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('og-reduced-motion', reducedMotion);
    localStorage.setItem('optigrid_reduced_motion', reducedMotion ? '1' : '0');
  }, [reducedMotion]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadCompanies = useCallback(async () => {
    if (auth?.user?.role === 'tenant_user') {
      // Refresh the tenant's company record rather than reusing the login-time
      // snapshot. Settings such as the FavorCool installation limit can change
      // while this browser session stays open.
      const session = await api.getAuthSession();
      const list = session.company ? [session.company] : [];
      setCompanies(list);
      setActiveCompanyId(session.user?.company_id || auth.user.company_id || '');
      return;
    }
    if (auth?.user?.role !== 'platform_admin') return;
    const list = await api.getCompanies();
    setCompanies(list);
    setActiveCompanyId((prev) => {
      if (prev && list.some((c) => c.id === prev)) return prev;
      const favorCool = list.find((c) => c.name === 'FavorCool');
      return favorCool?.id || list[0]?.id || '';
    });
  }, [auth]);

  const refreshCompanyData = useCallback(
    async (cid?: string) => {
      const targetId = cid || activeCompanyId;
      if (!targetId) return;
      setLoading(true);
      try {
        const [
          sum,
          techs,
          tms,
          devs,
          whs,
          vehs,
          tls,
          know,
          jbs,
          appts,
          rns,
          wfRes,
          rulesRes,
          integrationsRes,
          adaptersRes,
        ] = await Promise.all([
          api.getDashboard(targetId),
          api.getTechnicians(targetId),
          api.getTeams(targetId),
          api.getDevices(targetId),
          api.getWarehouses(targetId),
          api.getVehicles(targetId),
          api.getTools(targetId),
          api.getKnowledge(targetId),
          api.getJobs(targetId),
          api.getAppointments(targetId),
          api.getPlanningRuns(targetId),
          api.getWorkflowJobs(targetId).catch(() => ({ jobs: [] as WorkflowJob[] })),
          api.getBusinessRules(targetId).catch(() => [] as BusinessRule[]),
          api.getIntegrations(targetId).catch(() => []),
          api.getAdaptersStatus(targetId).catch(() => ({} as Record<string, any>)),
        ]);
        setSummary(sum);
        setTechnicians(techs);
        setTeams(tms);
        setDevices(devs);
        setWarehouses(whs);
        setVehicles(vehs);
        setTools(tls);
        setKnowledge(know);
        setJobs(jbs);
        setAppointments(appts);
        setRuns(rns);
        setWorkflowJobs(wfRes.jobs || []);
        setRules(rulesRes);

        const aiCfg = integrationsRes.find((i) => i.provider === 'AI Provider Manager');
        const configuredProvider =
          typeof aiCfg?.config?.active_provider === 'string' && aiCfg.config.active_provider.trim()
            ? aiCfg.config.active_provider.trim()
            : 'openai';
        setActiveProvider(configuredProvider);
        const runtimeProvider =
          typeof adaptersRes?.ai_provider?.active_provider === 'string'
            ? adaptersRes.ai_provider.active_provider
            : typeof adaptersRes?.active_provider === 'string'
              ? adaptersRes.active_provider
              : undefined;
        setActiveRuntimeProvider(runtimeProvider);
      } catch (err: any) {
        setBannerMsg({ type: 'err', text: err.message || 'Kon gegevens niet laden.' });
      } finally {
        setLoading(false);
      }
    },
    [activeCompanyId],
  );

  useEffect(() => {
    let active = true;
    api
      .getAuthSession()
      .then((session) => {
        if (active) {
          setAuth(session);
          setAuthLoaded(true);
        }
      })
      .catch(() => {
        if (active) setAuthLoaded(true);
      });
    const expire = () => {
      setAuth({ user: null, company: null });
      setCompanies([]);
      setActiveCompanyId('');
    };
    window.addEventListener('og-auth-required', expire);
    return () => {
      active = false;
      window.removeEventListener('og-auth-required', expire);
    };
  }, []);

  useEffect(() => {
    if (auth?.user) {
      loadCompanies().catch((err) => setBannerMsg({ type: 'err', text: err.message || 'Bedrijven laden mislukt.' }));
    }
  }, [auth, loadCompanies]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* clear client state even if the session already expired */
    }
    setAuth({ user: null, company: null });
    setCompanies([]);
    setActiveCompanyId('');
  };

  useEffect(() => {
    if (activeCompanyId) {
      setSelectedJobId(null);
      setActiveRunId(null);
      void refreshCompanyData(activeCompanyId);
    }
  }, [activeCompanyId, refreshCompanyData]);

  useEffect(() => {
    if (route !== 'optigrid-live' || !activeCompanyId || previewMode) return;
    let active = true;
    const refreshLiveData = async () => {
      try {
        const [nextJobs, nextAppointments, nextRuns] = await Promise.all([
          api.getJobs(activeCompanyId),
          api.getAppointments(activeCompanyId),
          api.getPlanningRuns(activeCompanyId),
        ]);
        if (active) {
          setJobs(nextJobs);
          setAppointments(nextAppointments);
          setRuns(nextRuns);
        }
      } catch {
        /* Keep the last observed Live snapshot if a poll fails. */
      }
    };
    const timer = window.setInterval(() => void refreshLiveData(), 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeCompanyId, previewMode, route]);

  const navigateTo = useCallback((nextRoute: NavRoute) => {
    setRoute(nextRoute);
    const nextPath = nextRoute === 'docs' ? '/docs' : '/';
    if (window.location.pathname !== nextPath) window.history.pushState({}, '', nextPath);
    if (nextRoute !== 'optigrid-live') setActiveWorkflowJobId(null);
    if (nextRoute !== 'opdrachten') setSelectedJobId(null);
  }, []);

  const handleRunPlanning = async (jobId?: string, simulationMode = false, targetStartDate?: string) => {
    if (!activeCompanyId) return;
    if (planningRunLock.current) return;
    if (previewMode) {
      setBannerMsg({
        type: 'err',
        text: 'Voorbeeldmodus is actief. Schakel naar Live data om de echte AI Planner uit te voeren.',
      });
      return;
    }
    planningRunLock.current = true;
    setActiveWorkflowJobId(null);
    setActiveRunId(null);
    navigateTo('optigrid-live');
    setPlanningRunning(true);
    setBannerMsg(null);
    try {
      const batchJobs = jobId
        ? jobs.filter((job) => job.id === jobId)
        : jobs.filter((job) => !job.archived && ['ongepland', 'wacht_op_info', 'uitzondering'].includes(job.planning_status));

      // Keep requests short. A single request for the whole queue can exceed proxy/browser
      // timeouts while photo analysis calls OpenAI sequentially for every job.
      const jobsToRun = batchJobs.length > 0 ? batchJobs : [undefined];
      let completed = 0;
      let proposalCount = 0;
      let latestRun: PlanningRun | undefined;
      const warnings = new Set<string>();
      const statusCounts: Record<string, number> = {};

      for (const job of jobsToRun) {
        const res = await api.runPlanner({
          company_id: activeCompanyId,
          job_id: job?.id || jobId,
          simulation_mode: simulationMode,
          target_start_date: targetStartDate,
          trigger_source: jobId ? 'Handmatige opdrachtplanning' : 'Start intelligente planning',
        });
        completed += 1;
        latestRun = res.latestRun || latestRun;
        proposalCount += res.createdAppointments.length;
        res.codexWarnings?.forEach((warning) => warnings.add(warning));
        if (res.latestRun) {
          statusCounts[res.latestRun.status] = (statusCounts[res.latestRun.status] || 0) + 1;
          setActiveRunId(res.latestRun.id);
        }
        if (completed % 5 === 0 || completed === jobsToRun.length) {
          const updatedRuns = await api.getPlanningRuns(activeCompanyId);
          setRuns(updatedRuns);
        }
        if (jobsToRun.length > 1) {
          setBannerMsg({
            type: 'ok',
            text: `Planning bezig: ${completed}/${jobsToRun.length} opdrachten verwerkt${job ? ` · ${job.reference_code}` : ''}.`,
          });
        }
      }

      await refreshCompanyData();
      navigateTo('optigrid-live');
      const warnText = warnings.size ? ` (${warnings.values().next().value})` : '';
      const summaryText = jobsToRun.length > 1
        ? `${completed} opdrachten verwerkt: ${proposalCount} voorstellen, ${statusCounts.wacht_op_info || 0} wachten op informatie, ${statusCounts.uitzondering || 0} uitzonderingen.`
        : latestRun?.summary_text || 'Planningsberekening voltooid.';
      setBannerMsg({
        type: latestRun?.status === 'uitzondering' && jobsToRun.length === 1 ? 'err' : 'ok',
        text: `${summaryText}${warnText}`,
      });
    } catch (err: any) {
      setBannerMsg({ type: 'err', text: err.message || 'Geen ongeplande opdrachten of planningsfout.' });
    } finally {
      planningRunLock.current = false;
      setPlanningRunning(false);
    }
  };

  const handleStartWorkflowAdvice = async (jobId: string) => {
    if (!activeCompanyId) throw new Error('Er is geen actief bedrijf geselecteerd.');
    if (previewMode) {
      setBannerMsg({
        type: 'err',
        text: 'Voorbeeldmodus gebruikt statische voorbeelddata. Schakel naar Live data om planningsadvies te genereren.',
      });
      return;
    }
    setActiveWorkflowJobId(jobId);
    setActiveRunId(null);
    navigateTo('optigrid-live');
    setPlanningRunning(true);
    setBannerMsg(null);
    try {
      const payload = await api.startJobPlanningAdvice(jobId, activeCompanyId);
      const [updatedRuns] = await Promise.all([api.getPlanningRuns(activeCompanyId), refreshCompanyData()]);
      setRuns(updatedRuns);
      setActiveRunId(payload.run_id || updatedRuns.find((run) => run.job_id === jobId)?.id || null);
    } catch (err: any) {
      setBannerMsg({ type: 'err', text: err.message || 'Analyse kon niet worden gestart.' });
      setActiveWorkflowJobId(null);
      throw err;
    } finally {
      setPlanningRunning(false);
    }
  };

  const handleCreateTestOffer = async (templateJobId: string, sequence: number, targetStartDate?: string) => {
    if (!activeCompanyId) throw new Error('Er is geen actief bedrijf geselecteerd.');
    const template = jobs.find((job) => job.id === templateJobId && job.reference_code.startsWith('SIM-') && !job.archived);
    if (!template) throw new Error('De gekozen SIM-testofferte is niet meer beschikbaar.');

    const token = `${Date.now().toString(36).toUpperCase()}-${String(sequence).padStart(2, '0')}`;
    setPlanningRunning(true);
    setBannerMsg(null);
    try {
      const testJob = await api.createJob({
        company_id: activeCompanyId,
        reference_code: `SIM-AUTO-${token}`,
        customer_name: `Proefklant ${token}`,
        customer_email: '',
        customer_phone: '',
        installation_address: 'Proefadres 13',
        postal_code: '9041',
        city: 'Oostakker',
        description: `Nieuwe testofferte op basis van ${template.reference_code}. Technische opdrachtgegevens gekopieerd; geen echt klantdossier.`,
        products: template.products,
        indoor_unit_count: template.indoor_unit_count,
        outdoor_unit_count: template.outdoor_unit_count,
        technical_requirements: template.technical_requirements,
        required_skills: template.required_skills,
        required_resources: template.required_resources,
        estimated_duration_minutes: template.estimated_duration_minutes,
        suggested_team_size: template.suggested_team_size,
        customer_preferences: 'TESTDATA · geen externe klantcommunicatie',
        priority: template.priority,
        source: 'handmatige_invoer',
      });

      const result = await api.runPlanner({
        company_id: activeCompanyId,
        job_id: testJob.id,
        simulation_mode: true,
        target_start_date: targetStartDate,
        trigger_source: 'Automatische testinstroom',
      });
      await refreshCompanyData();
      if (result.latestRun) setActiveRunId(result.latestRun.id);
      return { job: testJob, run: result.latestRun };
    } catch (error: any) {
      setBannerMsg({
        type: 'err',
        text: `Testofferte kon niet volledig worden ingepland: ${error?.message || 'onbekende fout'}`,
      });
      throw error;
    } finally {
      setPlanningRunning(false);
    }
  };

  const handleQuickAction = (
    action: 'new-tech' | 'new-job' | 'new-device' | 'analyze-photos' | 'import-csv' | 'open-live',
  ) => {
    if (action === 'new-tech') {
      navigateTo('techniekers');
      setTriggerCreateKB(true);
    } else if (action === 'new-device') {
      navigateTo('toestellen');
      setTriggerCreateKB(true);
    } else if (action === 'new-job') {
      navigateTo('opdrachten');
      setSelectedJobId(null);
      setTriggerCreateJob(true);
    } else if (action === 'analyze-photos') {
      navigateTo('opdrachten');
      if (effectiveJobs[0]) setSelectedJobId(effectiveJobs[0].id);
      else setTriggerCreateJob(true);
    } else if (action === 'import-csv') {
      setImportInitialEntity('jobs');
      navigateTo('importcentrum');
    } else if (action === 'open-live') {
      navigateTo('optigrid-live');
    }
  };

  const activeCompany = companies.find((c) => c.id === activeCompanyId);
  const isPlatformAdmin = auth?.user?.role === 'platform_admin';

  useEffect(() => {
    if (!isPlatformAdmin && route === 'bedrijven') setRoute('dashboard');
  }, [isPlatformAdmin, route]);

  useEffect(() => {
    const syncDocsRoute = () => {
      if (window.location.pathname === '/docs') setRoute('docs');
      else if (route === 'docs') setRoute('dashboard');
    };
    window.addEventListener('popstate', syncDocsRoute);
    return () => window.removeEventListener('popstate', syncDocsRoute);
  }, [route]);

  const previewDataset = useMemo(
    () => (previewMode ? buildPreviewDataset(activeCompanyId || 'preview-favorcool') : null),
    [activeCompanyId, previewMode],
  );

  const effectiveSummary = previewMode && previewDataset ? previewDataset.summary : summary;
  const effectiveTechnicians = previewMode && previewDataset ? previewDataset.technicians : technicians;
  const effectiveTeams = previewMode && previewDataset ? previewDataset.teams : teams;
  const effectiveDevices = previewMode && previewDataset ? previewDataset.devices : devices;
  const effectiveWarehouses = previewMode && previewDataset ? previewDataset.warehouses : warehouses;
  const effectiveVehicles = previewMode && previewDataset ? previewDataset.vehicles : vehicles;
  const effectiveTools = previewMode && previewDataset ? previewDataset.tools : tools;
  const effectiveKnowledge = previewMode && previewDataset ? previewDataset.knowledge : knowledge;
  const effectiveJobs = previewMode && previewDataset ? previewDataset.jobs : jobs;
  const effectiveWorkflowJobs = previewMode && previewDataset ? previewDataset.workflowJobs : workflowJobs;
  const effectiveAppointments = previewMode && previewDataset ? previewDataset.appointments : appointments;
  const effectiveRuns = previewMode && previewDataset ? previewDataset.runs : runs;
  const effectiveRules = previewMode && previewDataset ? previewDataset.rules : rules;

  if (!authLoaded) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#080B14] text-[#54E1B5] font-display text-sm">
        OptiGrid 2.0 laden…
      </div>
    );
  }
  if (!auth?.user) return <LoginScreen onLogin={setAuth} />;
  if (auth.user.must_change_password) return <ChangePasswordScreen onChanged={setAuth} onLogout={handleLogout} />;

  const knowledgeSections: KnowledgeSection[] = [
    'techniekers',
    'teams',
    'toestellen',
    'magazijnen',
    'voertuigen',
    'gereedschappen',
    'technische-kennis',
  ];

  const routeTitles: Record<NavRoute, string> = {
    dashboard: 'Dashboard',
    'ai-planner': 'AI Planner',
    kalender: 'Kalender',
    opdrachten: 'Opdrachten',
    'planning-workflow': 'Planning Workflow',
    uitzonderingen: 'Uitzonderingen',
    'mission-control': 'Mission Control',
    techniekers: 'Techniekers',
    teams: 'Teams',
    toestellen: 'Toestellen',
    magazijnen: 'Magazijnen',
    voertuigen: 'Voertuigen',
    gereedschappen: 'Gereedschappen',
    'technische-kennis': 'Technische kennis',
    'knowledge-network': 'Knowledge Network',
    'optigrid-live': 'OptiGrid Live',
    'decision-explorer': 'Decision Explorer',
    'ai-runtime': 'AI Runtime',
    'model-factory': 'Model Factory',
    whatsapp: 'WhatsApp Connect',
    'dispatch-map': 'Dispatch Map',
    'digital-twin': 'Digital Twin',
    'ai-vragen': 'AI Vragen',
    'zelflerend-systeem': 'Zelflerend systeem',
    bedrijven: 'Bedrijven',
    bedrijfsregels: 'Bedrijfsregels',
    importcentrum: 'Importcentrum',
    integraties: 'Integraties',
    'ai-instellingen': 'AI-instellingen',
    activiteitenlog: 'Activiteitenlog',
    onboarding: 'Bedrijfs-onboarding',
    docs: 'Documentatie',
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6FB] dark:bg-[#080B14] text-[#0F172A] dark:text-[#F3F5FF]">
      <Sidebar
        activeRoute={route}
        onNavigate={navigateTo}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        companies={companies}
        activeCompanyId={activeCompanyId}
        onSelectCompany={(id) => setActiveCompanyId(id)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        openQuestionsCount={effectiveSummary?.open_ai_questions ?? 0}
        openExceptionsCount={effectiveSummary?.open_exceptions ?? 0}
        isPlatformAdmin={isPlatformAdmin}
        onLogout={handleLogout}
        previewMode={previewMode}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar
          companyName={activeCompany?.name || 'OptiGrid'}
          routeTitle={routeTitles[route]}
          aiStatus={effectiveSummary?.ai_status}
          openQuestionsCount={effectiveSummary?.open_ai_questions ?? 0}
          openExceptionsCount={effectiveSummary?.open_exceptions ?? 0}
          planningRunning={planningRunning}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((v) => !v)}
          reducedMotion={reducedMotion}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          previewMode={previewMode}
          onTogglePreviewMode={() => setPreviewMode((v) => !v)}
          copilotOpen={copilotOpen}
          onToggleCopilot={() => setCopilotOpen((v) => !v)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onStartPlanner={() => void handleRunPlanning(undefined, false)}
          onNavigate={navigateTo}
          userName={auth.user.display_name}
          onLogout={handleLogout}
        />

        {/* Explicit Preview Mode Banner (only when toggled on by user) */}
        {previewMode && (
          <div className="mx-4 lg:mx-6 mt-4 rounded-2xl border border-[#635BFF]/35 bg-[#635BFF]/10 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-800 dark:text-[#F3F5FF]">
              <Eye className="w-4 h-4 text-[#635BFF] dark:text-[#A99EFF] shrink-0" />
              <span>
                <strong>Voorbeeldmodus actief:</strong> u bekijkt geïsoleerde FavorCool-voorbeelddata. Werkelijke database-opdrachten blijven ongewijzigd.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className="px-3 py-1 rounded-lg bg-[#635BFF] text-white font-semibold hover:opacity-90"
            >
              Terug naar Live data
            </button>
          </div>
        )}

        {/* Feedback Banner */}
        {bannerMsg && (
          <div
            className={`mx-4 lg:mx-6 mt-4 rounded-2xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
              bannerMsg.type === 'ok'
                ? 'border-emerald-200 dark:border-[#54E1B5]/35 bg-emerald-50/80 dark:bg-[#54E1B5]/10 text-emerald-900 dark:text-[#F3F5FF]'
                : 'border-rose-200 dark:border-[#F46B6B]/35 bg-rose-50 dark:bg-[#F46B6B]/10 text-rose-800 dark:text-[#F46B6B]'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5] shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
              <span>{bannerMsg.text}</span>
            </div>
            <button type="button" onClick={() => setBannerMsg(null)} aria-label="Melding sluiten">
              <X className="w-4 h-4 opacity-60 hover:opacity-100" />
            </button>
          </div>
        )}

        <div className="flex-1 flex min-w-0">
          <main className="flex-1 min-w-0 p-4 lg:p-6 max-w-[1680px] w-full mx-auto">
            {route === 'docs' && <DocsView />}

            {route === 'dashboard' && (
              <DashboardView
                company={activeCompany}
                summary={effectiveSummary}
                loading={!previewMode && loading}
                planningRunning={planningRunning}
                onStartPlanning={() => void handleRunPlanning(undefined, false)}
                onNavigate={navigateTo}
                onQuickAction={handleQuickAction}
                jobs={effectiveJobs}
                appointments={effectiveAppointments}
                workflowJobs={effectiveWorkflowJobs}
                activeProvider={activeProvider}
                reducedMotion={reducedMotion}
                previewMode={previewMode}
              />
            )}

            {route === 'mission-control' && (
              <MissionControlView
                companyName={activeCompany?.name || 'OptiGrid'}
                summary={effectiveSummary}
                jobs={effectiveJobs}
                appointments={effectiveAppointments}
                runs={effectiveRuns}
                workflowJobs={effectiveWorkflowJobs}
                technicians={effectiveTechnicians}
                activeProvider={activeProvider}
                reducedMotion={reducedMotion}
                onStartPlanning={() => void handleRunPlanning(undefined, false)}
                onNavigate={navigateTo}
                onOpenJob={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
              />
            )}

            {route === 'optigrid-live' && (
              <OptiGridLiveView
                companyId={activeCompanyId}
                initialJobId={activeWorkflowJobId}
                workflowMode={Boolean(activeWorkflowJobId)}
                jobs={effectiveJobs}
                technicians={effectiveTechnicians}
                warehouses={effectiveWarehouses}
                appointments={effectiveAppointments}
                runs={effectiveRuns}
                activeRunId={activeRunId}
                onSelectRun={setActiveRunId}
                onRunPlanning={(jid, sim) => handleRunPlanning(jid, sim)}
                onWorkflowAdviceComplete={async (jobId, runId) => {
                  await refreshCompanyData();
                  const updatedRuns = await api.getPlanningRuns(activeCompanyId);
                  setRuns(updatedRuns);
                  setActiveRunId(runId || updatedRuns.find((run) => run.job_id === jobId)?.id || null);
                  setActiveWorkflowJobId(jobId);
                }}
                onConfirmAppointment={async (apptId) => {
                  if (previewMode) return;
                  await api.updateAppointment(apptId, { status: 'bevestigd' });
                  await refreshCompanyData();
                }}
                onOpenJobDossier={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
                onOpenQuestions={() => navigateTo('ai-vragen')}
                onOpenWhatsApp={(jobId) => {
                  setSelectedWhatsAppJobId(jobId);
                  navigateTo('whatsapp');
                }}
                running={planningRunning}
              />
            )}

            {route === 'decision-explorer' && (
              <DecisionExplorerView
                runs={effectiveRuns}
                jobs={effectiveJobs}
                technicians={effectiveTechnicians}
                teams={effectiveTeams}
                knowledge={effectiveKnowledge}
                rules={effectiveRules}
                onOpenRunInLive={(runId) => {
                  setActiveRunId(runId);
                  navigateTo('optigrid-live');
                }}
                onOpenJobDossier={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
                onStartPlanning={() => void handleRunPlanning(undefined, false)}
              />
            )}

            {route === 'planning-workflow' && (
              <PlanningWorkflowView
                companyId={activeCompanyId}
                previewJobs={previewMode ? effectiveWorkflowJobs : null}
                onStartAdvice={handleStartWorkflowAdvice}
                onOpenJob={(jobId) => {
                  setSelectedJobId(jobId);
                  navigateTo('opdrachten');
                }}
                onOpenLive={(jobId) => {
                  const latestRun = effectiveRuns.find((run) => run.job_id === jobId);
                  setActiveRunId(latestRun?.id || null);
                  setActiveWorkflowJobId(jobId);
                  navigateTo('optigrid-live');
                }}
                onWorkflowChanged={async (jobId, showLive) => {
                  await refreshCompanyData();
                  if (showLive) {
                    const updatedRuns = await api.getPlanningRuns(activeCompanyId);
                    setRuns(updatedRuns);
                    setActiveRunId(updatedRuns.find((run) => run.job_id === jobId)?.id || null);
                    setActiveWorkflowJobId(jobId);
                    navigateTo('optigrid-live');
                  }
                }}
              />
            )}

            {route === 'whatsapp' && (
              <WhatsAppConnectView
                companyId={activeCompanyId}
                initialJobId={selectedWhatsAppJobId}
                onDataChanged={() => refreshCompanyData()}
                onOpenLive={() => {
                  setActiveWorkflowJobId(null);
                  setActiveRunId(null);
                  navigateTo('optigrid-live');
                }}
              />
            )}

            {route === 'kalender' && (
              <CalendarView
                companyId={activeCompanyId}
                appointments={effectiveAppointments}
                jobs={effectiveJobs}
                technicians={effectiveTechnicians}
                teams={effectiveTeams}
                warehouses={effectiveWarehouses}
                onMoveAppointment={async (id, s, e, tIds) => {
                  if (previewMode) return;
                  await api.updateAppointment(id, { start_iso: s, end_iso: e, technician_ids: tIds });
                  await refreshCompanyData();
                }}
                onCreateAppointment={async (job, ymd, tIds, daypart) => {
                  if (previewMode) return;
                  const dur = job.estimated_duration_minutes || 240;
                  const reservedDaypart = daypart && dur > 4 * 60 ? 'DAG' : daypart;
                  const startMin = reservedDaypart === 'NM' ? 13 * 60 : 8 * 60;
                  const endMin = reservedDaypart === 'VM' ? 12 * 60 : reservedDaypart === 'NM' ? 17 * 60 : reservedDaypart === 'DAG' ? 17 * 60 : startMin + dur;
                  const startHour = String(Math.floor(startMin / 60)).padStart(2, '0');
                  const startMinute = String(startMin % 60).padStart(2, '0');
                  const eh = String(Math.floor(endMin / 60)).padStart(2, '0');
                  const em = String(endMin % 60).padStart(2, '0');
                  await api.createAppointment({
                    company_id: activeCompanyId,
                    job_id: job.id,
                    title: `${job.reference_code} · ${job.customer_name}`,
                    start_iso: `${ymd}T${startHour}:${startMinute}:00`,
                    end_iso: `${ymd}T${eh}:${em}:00`,
                    technician_ids: tIds,
                    status: 'gereserveerd',
                  });
                  await refreshCompanyData();
                }}
                onUpdateStatus={async (id, status) => {
                  if (previewMode) return;
                  await api.updateAppointment(id, { status });
                  await refreshCompanyData();
                }}
                onDeleteAppointment={async (id) => {
                  if (previewMode) return;
                  await api.deleteAppointment(id);
                  await refreshCompanyData();
                }}
                onOpenJobDossier={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
              />
            )}

            {route === 'opdrachten' && (
              <JobsView
                companyId={activeCompanyId}
                jobs={effectiveJobs}
                devices={effectiveDevices}
                selectedJobId={selectedJobId}
                onSelectJob={setSelectedJobId}
                onRefresh={() => refreshCompanyData()}
                onRunPlannerForJob={(jid) => handleRunPlanning(jid, false)}
                onGoToImport={() => {
                  setImportInitialEntity('jobs');
                  navigateTo('importcentrum');
                }}
                openNewModalTrigger={triggerCreateJob}
                onConsumeNewModalTrigger={() => setTriggerCreateJob(false)}
              />
            )}

            {route === 'ai-planner' && (
              <AIPlannerView
                jobs={effectiveJobs}
                runs={effectiveRuns}
                running={planningRunning}
                selectedProvider={activeProvider}
                activeRuntimeProvider={activeRuntimeProvider}
                onRunBatch={(sim, date) => handleRunPlanning(undefined, sim, date)}
                onRunSingle={(jid, sim, date) => handleRunPlanning(jid, sim, date)}
                onCreateTestOffer={handleCreateTestOffer}
                onInspectRunInLive={(runId) => {
                  setActiveRunId(runId);
                  navigateTo('optigrid-live');
                }}
              />
            )}

            {route === 'uitzonderingen' && (
              <ExceptionsView
                companyId={activeCompanyId}
                previewExceptions={previewMode ? previewDataset?.exceptions : null}
                onRefresh={() => refreshCompanyData()}
                onOpenJobDossier={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
              />
            )}

            {knowledgeSections.includes(route as KnowledgeSection) && (
              <KnowledgeBasesView
                section={route as KnowledgeSection}
                companyId={activeCompanyId}
                technicians={effectiveTechnicians}
                teams={effectiveTeams}
                devices={effectiveDevices}
                warehouses={effectiveWarehouses}
                vehicles={effectiveVehicles}
                tools={effectiveTools}
                knowledge={effectiveKnowledge}
                onRefresh={() => refreshCompanyData()}
                onGoToImport={() => {
                  const mapSec: Record<string, ImportEntityType> = {
                    techniekers: 'technicians',
                    toestellen: 'devices',
                    magazijnen: 'warehouses',
                  };
                  setImportInitialEntity(mapSec[route] || 'technicians');
                  navigateTo('importcentrum');
                }}
                openCreateTrigger={triggerCreateKB}
                onConsumeCreateTrigger={() => setTriggerCreateKB(false)}
              />
            )}

            {route === 'ai-vragen' && (
              <AIQuestionsView
                companyId={activeCompanyId}
                previewQuestions={previewMode ? previewDataset?.questions : null}
                onRefresh={() => refreshCompanyData()}
                onOpenJobDossier={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
                onPlanJobAfterAnswer={(jid) => handleRunPlanning(jid, false)}
              />
            )}

            {route === 'zelflerend-systeem' && <SelfLearningView companyId={activeCompanyId} />}

            {route === 'ai-runtime' && (
              <AIRuntimeView activeProvider={activeProvider} summary={effectiveSummary} />
            )}

            {route === 'model-factory' && <ModelFactoryView activeProvider={activeProvider} />}

            {route === 'knowledge-network' && (
              <KnowledgeNetworkView
                technicians={effectiveTechnicians}
                teams={effectiveTeams}
                devices={effectiveDevices}
                warehouses={effectiveWarehouses}
                knowledge={effectiveKnowledge}
              />
            )}

            {route === 'dispatch-map' && (
              <DispatchMapView
                jobs={effectiveJobs}
                warehouses={effectiveWarehouses}
                onOpenJob={(jid) => {
                  setSelectedJobId(jid);
                  navigateTo('opdrachten');
                }}
              />
            )}

            {route === 'digital-twin' && (
              <DigitalTwinView technicians={effectiveTechnicians} jobs={effectiveJobs} />
            )}

            {route === 'bedrijven' && (
              <CompaniesAdminView
                companies={companies}
                activeCompanyId={activeCompanyId}
                onSelectCompany={(id) => {
                  setActiveCompanyId(id);
                  navigateTo('dashboard');
                }}
                onRefreshCompanies={loadCompanies}
              />
            )}

            {route === 'bedrijfsregels' && (
              <BusinessRulesView companyId={activeCompanyId} companyName={activeCompany?.name || ''} />
            )}

            {route === 'importcentrum' && (
              <ImportCenterView
                companyId={activeCompanyId}
                initialEntityType={importInitialEntity}
                onRefresh={() => refreshCompanyData()}
                onNavigateJobs={() => navigateTo('opdrachten')}
                onStartPlanning={() => handleRunPlanning(undefined, false)}
              />
            )}

            {route === 'integraties' && <IntegrationsView companyId={activeCompanyId} />}

            {route === 'ai-instellingen' && <AISettingsView companyId={activeCompanyId} />}

            {route === 'activiteitenlog' && <ActivityLogView companyId={activeCompanyId} />}

            {route === 'onboarding' && (
              <OnboardingWizard
                company={activeCompany}
                warehouses={effectiveWarehouses}
                technicians={effectiveTechnicians}
                teams={effectiveTeams}
                devices={effectiveDevices}
                onRefresh={() => refreshCompanyData()}
                onCompanyUpdated={() => loadCompanies()}
                onOpenImportCenter={() => navigateTo('importcentrum')}
                onFinish={async (startPlanningAfter) => {
                  if (startPlanningAfter) {
                    await handleRunPlanning(undefined, false);
                  } else {
                    navigateTo('dashboard');
                  }
                }}
              />
            )}
          </main>

          <CopilotPanel
            open={copilotOpen}
            onClose={() => setCopilotOpen(false)}
            summary={effectiveSummary}
            jobs={effectiveJobs}
            workflowJobs={effectiveWorkflowJobs}
            activeProvider={activeProvider}
            reducedMotion={reducedMotion}
            onNavigate={navigateTo}
            onStartPlanner={() => void handleRunPlanning(undefined, false)}
          />
        </div>
      </div>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        jobs={effectiveJobs}
        technicians={effectiveTechnicians}
        teams={effectiveTeams}
        devices={effectiveDevices}
        knowledge={effectiveKnowledge}
        onNavigate={navigateTo}
        onOpenJob={(jid) => {
          setSelectedJobId(jid);
          navigateTo('opdrachten');
        }}
        onStartPlanning={() => void handleRunPlanning(undefined, false)}
      />
    </div>
  );
}
