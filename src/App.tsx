import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityLogView,
  AISettingsView,
  CompaniesAdminView,
  IntegrationsView,
} from './components/AdminViews';
import { AIPlannerView } from './components/AIPlannerView';
import { AIQuestionsView } from './components/AIQuestionsView';
import { BusinessRulesView } from './components/BusinessRulesView';
import { CalendarView } from './components/CalendarView';
import { DashboardView } from './components/DashboardView';
import { DocsView } from './components/DocsView';
import { ExceptionsView } from './components/ExceptionsView';
import { ImportCenterView, type ImportEntityType } from './components/ImportCenterView';
import { JobsView } from './components/JobsView';
import { KnowledgeBasesView, type KnowledgeSection } from './components/KnowledgeBasesView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { OptiGridLiveView } from './components/OptiGridLiveView';
import { PlanningWorkflowView } from './components/PlanningWorkflowView';
import { SelfLearningView } from './components/SelfLearningView';
import { WhatsAppConnectView } from './components/WhatsAppConnectView';
import { Sidebar, type NavRoute } from './components/Sidebar';
import { ChangePasswordScreen, LoginScreen } from './components/AuthGate';
import { api, type AuthSession } from './lib/api';
import type {
  Appointment,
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
} from './types';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('optigrid_theme');
    return saved ? saved === 'dark' : true;
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [route, setRoute] = useState<NavRoute>(() => window.location.pathname === '/docs' ? 'docs' : 'dashboard');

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
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [runs, setRuns] = useState<PlanningRun[]>([]);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedWhatsAppJobId, setSelectedWhatsAppJobId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeWorkflowJobId, setActiveWorkflowJobId] = useState<string | null>(null);
  const [planningRunning, setPlanningRunning] = useState(false);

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

  const loadCompanies = useCallback(async () => {
    if (auth?.user?.role === 'tenant_user') {
      const list = auth.company ? [auth.company] : [];
      setCompanies(list);
      setActiveCompanyId(auth.user.company_id || '');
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

  const refreshCompanyData = useCallback(async (cid?: string) => {
    const targetId = cid || activeCompanyId;
    if (!targetId) return;
    setLoading(true);
    try {
      const [sum, techs, tms, devs, whs, vehs, tls, know, jbs, appts, rns] = await Promise.all([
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
    } catch (err: any) {
      setBannerMsg({ type: 'err', text: err.message || 'Kon gegevens niet laden.' });
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    let active = true;
    api.getAuthSession().then((session) => {
      if (active) { setAuth(session); setAuthLoaded(true); }
    }).catch(() => { if (active) setAuthLoaded(true); });
    const expire = () => { setAuth({ user: null, company: null }); setCompanies([]); setActiveCompanyId(''); };
    window.addEventListener('og-auth-required', expire);
    return () => { active = false; window.removeEventListener('og-auth-required', expire); };
  }, []);

  useEffect(() => { if (auth?.user) loadCompanies().catch((err) => setBannerMsg({ type: 'err', text: err.message || 'Bedrijven laden mislukt.' })); }, [auth, loadCompanies]);

  const handleLogout = async () => {
    try { await api.logout(); } catch { /* clear client state even if the session already expired */ }
    setAuth({ user: null, company: null }); setCompanies([]); setActiveCompanyId('');
  };

  useEffect(() => {
    if (activeCompanyId) {
      setSelectedJobId(null);
      setActiveRunId(null);
      refreshCompanyData(activeCompanyId);
    }
  }, [activeCompanyId, refreshCompanyData]);

  useEffect(() => {
    if (route !== 'optigrid-live' || !activeCompanyId) return;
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
      } catch { /* Keep the last observed Live snapshot if a poll fails. */ }
    };
    const timer = window.setInterval(() => void refreshLiveData(), 2500);
    return () => { active = false; window.clearInterval(timer); };
  }, [activeCompanyId, route]);

  const handleRunPlanning = async (jobId?: string, simulationMode = false, targetStartDate?: string) => {
    if (!activeCompanyId) return;
    setActiveWorkflowJobId(null);
    setActiveRunId(null);
    setRoute('optigrid-live');
    setPlanningRunning(true);
    setBannerMsg(null);
    try {
      const res = await api.runPlanner({
        company_id: activeCompanyId,
        job_id: jobId,
        simulation_mode: simulationMode,
        target_start_date: targetStartDate,
        trigger_source: jobId ? 'Handmatige opdrachtplanning' : 'Start intelligente planning',
      });
      await refreshCompanyData();
      if (res.latestRun) {
        setActiveRunId(res.latestRun.id);
      }
      setRoute('optigrid-live');
      const warnText = res.codexWarnings?.length ? ` (${res.codexWarnings[0]})` : '';
      setBannerMsg({
        type: res.latestRun?.status === 'uitzondering' ? 'err' : 'ok',
        text: `${res.latestRun?.summary_text || 'Planningsberekening voltooid.'}${warnText}`,
      });
    } catch (err: any) {
      setBannerMsg({ type: 'err', text: err.message || 'Geen ongeplande opdrachten of planningsfout.' });
    } finally {
      setPlanningRunning(false);
    }
  };

  const handleStartWorkflowAdvice = async (jobId: string) => {
    if (!activeCompanyId) throw new Error('Er is geen actief bedrijf geselecteerd.');
    setActiveWorkflowJobId(jobId);
    setActiveRunId(null);
    setRoute('optigrid-live');
    setPlanningRunning(true);
    setBannerMsg(null);
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/planning-advice`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: activeCompanyId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Analyse mislukt (${response.status})`);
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
      setBannerMsg({ type: 'err', text: `Testofferte kon niet volledig worden ingepland: ${error?.message || 'onbekende fout'}` });
      throw error;
    } finally {
      setPlanningRunning(false);
    }
  };

  const handleQuickAction = (action: 'new-tech' | 'new-job' | 'new-device' | 'analyze-photos' | 'import-csv' | 'open-live') => {
    if (action === 'new-tech') {
      setRoute('techniekers');
      setTriggerCreateKB(true);
    } else if (action === 'new-device') {
      setRoute('toestellen');
      setTriggerCreateKB(true);
    } else if (action === 'new-job') {
      setRoute('opdrachten');
      setSelectedJobId(null);
      setTriggerCreateJob(true);
    } else if (action === 'analyze-photos') {
      setRoute('opdrachten');
      if (jobs[0]) setSelectedJobId(jobs[0].id);
      else setTriggerCreateJob(true);
    } else if (action === 'import-csv') {
      setImportInitialEntity('jobs');
      setRoute('importcentrum');
    } else if (action === 'open-live') {
      setRoute('optigrid-live');
    }
  };

  const activeCompany = companies.find((c) => c.id === activeCompanyId);
  const isPlatformAdmin = auth?.user?.role === 'platform_admin';
  useEffect(() => { if (!isPlatformAdmin && route === 'bedrijven') setRoute('dashboard'); }, [isPlatformAdmin, route]);

  useEffect(() => {
    const syncDocsRoute = () => {
      if (window.location.pathname === '/docs') setRoute('docs');
      else if (route === 'docs') setRoute('dashboard');
    };
    window.addEventListener('popstate', syncDocsRoute);
    return () => window.removeEventListener('popstate', syncDocsRoute);
  }, [route]);

  if (!authLoaded) return <div className="min-h-screen grid place-items-center bg-[#0B1220] text-[#36D9AE]">OptiGrid laden…</div>;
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
    techniekers: 'Techniekers',
    teams: 'Teams',
    toestellen: 'Toestellen',
    magazijnen: 'Magazijnen',
    voertuigen: 'Voertuigen',
    gereedschappen: 'Gereedschappen',
    'technische-kennis': 'Technische kennis',
    'optigrid-live': 'OptiGrid Live',
    whatsapp: 'WhatsApp Connect',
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
    <div className="min-h-screen flex bg-[#F0F5F9] dark:bg-[#0B1220] text-[#0B1220] dark:text-[#F0F5F9]">
      <Sidebar
        activeRoute={route}
        onNavigate={(r) => {
          setRoute(r);
          const nextPath = r === 'docs' ? '/docs' : '/';
          if (window.location.pathname !== nextPath) window.history.pushState({}, '', nextPath);
          if (r !== 'optigrid-live') setActiveWorkflowJobId(null);
          if (r !== 'opdrachten') setSelectedJobId(null);
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        companies={companies}
        activeCompanyId={activeCompanyId}
        onSelectCompany={(id) => setActiveCompanyId(id)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        openQuestionsCount={summary?.open_ai_questions ?? 0}
        openExceptionsCount={summary?.open_exceptions ?? 0}
        isPlatformAdmin={isPlatformAdmin}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Header */}
        <header className="h-14 shrink-0 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#0B1220]/90 backdrop-blur px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
            <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9] whitespace-nowrap">
              {activeCompany?.name || 'OptiGrid'}
            </span>
            <span aria-hidden="true">/</span>
            <span className="whitespace-nowrap">{routeTitles[route]}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-400 tabular-nums whitespace-nowrap">
              {new Intl.DateTimeFormat('nl-BE', {
                timeZone: 'Europe/Brussels',
                weekday: 'short',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }).format(new Date())}
            </span>
            <button
              type="button"
              onClick={() => handleRunPlanning(undefined, false)}
              disabled={planningRunning || !activeCompanyId}
              className="px-3.5 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-semibold hover:bg-[#1e3552] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {planningRunning ? 'Bezig...' : 'Start planning'}
            </button>
            <button type="button" onClick={handleLogout} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
              {auth.user.display_name} · Afmelden
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {bannerMsg && (
          <div
            className={`mx-6 mt-4 rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
              bannerMsg.type === 'ok'
                ? 'border-emerald-200 dark:border-[#36D9AE]/35 bg-emerald-50/80 dark:bg-[#36D9AE]/10 text-emerald-900 dark:text-[#F0F5F9]'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[#36D9AE] shrink-0" />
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

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1600px] w-full mx-auto">
          {route === 'docs' && <DocsView />}
          {route === 'dashboard' && (
            <DashboardView
              company={activeCompany}
              summary={summary}
              loading={loading}
              planningRunning={planningRunning}
              onStartPlanning={() => handleRunPlanning(undefined, false)}
              onNavigate={setRoute}
              onQuickAction={handleQuickAction}
            />
          )}

          {route === 'optigrid-live' && (
            <OptiGridLiveView
              companyId={activeCompanyId}
              initialJobId={activeWorkflowJobId}
              workflowMode={Boolean(activeWorkflowJobId)}
              jobs={jobs}
              technicians={technicians}
              warehouses={warehouses}
              appointments={appointments}
              runs={runs}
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
                await api.updateAppointment(apptId, { status: 'bevestigd' });
                await refreshCompanyData();
              }}
              onOpenJobDossier={(jid) => {
                setSelectedJobId(jid);
                setRoute('opdrachten');
              }}
              onOpenQuestions={() => setRoute('ai-vragen')}
              onOpenWhatsApp={(jobId) => { setSelectedWhatsAppJobId(jobId); setRoute('whatsapp'); }}
              running={planningRunning}
            />
          )}

          {route === 'planning-workflow' && (
            <PlanningWorkflowView
              companyId={activeCompanyId}
              onStartAdvice={handleStartWorkflowAdvice}
              onOpenJob={(jobId) => {
                setSelectedJobId(jobId);
                setRoute('opdrachten');
              }}
              onOpenLive={(jobId) => {
                const latestRun = runs.find((run) => run.job_id === jobId);
                setActiveRunId(latestRun?.id || null);
                setActiveWorkflowJobId(jobId);
                setRoute('optigrid-live');
              }}
              onWorkflowChanged={async (jobId, showLive) => {
                await refreshCompanyData();
                if (showLive) {
                  const updatedRuns = await api.getPlanningRuns(activeCompanyId);
                  setRuns(updatedRuns);
                  setActiveRunId(updatedRuns.find((run) => run.job_id === jobId)?.id || null);
                  setActiveWorkflowJobId(jobId);
                  setRoute('optigrid-live');
                }
              }}
            />
          )}

          {route === 'whatsapp' && <WhatsAppConnectView
            companyId={activeCompanyId}
            initialJobId={selectedWhatsAppJobId}
            onDataChanged={refreshCompanyData}
            onOpenLive={() => { setActiveWorkflowJobId(null); setActiveRunId(null); setRoute('optigrid-live'); }}
          />}

          {route === 'kalender' && (
            <CalendarView
              appointments={appointments}
              jobs={jobs}
              technicians={technicians}
              teams={teams}
              warehouses={warehouses}
              onMoveAppointment={async (id, s, e, tIds) => {
                await api.updateAppointment(id, { start_iso: s, end_iso: e, technician_ids: tIds });
                await refreshCompanyData();
              }}
              onCreateAppointment={async (job, ymd, tIds) => {
                const dur = job.estimated_duration_minutes || 240;
                const endMin = 480 + dur;
                const eh = String(Math.floor(endMin / 60)).padStart(2, '0');
                const em = String(endMin % 60).padStart(2, '0');
                await api.createAppointment({
                  company_id: activeCompanyId,
                  job_id: job.id,
                  title: `${job.reference_code} · ${job.customer_name}`,
                  start_iso: `${ymd}T08:00:00`,
                  end_iso: `${ymd}T${eh}:${em}:00`,
                  technician_ids: tIds,
                  status: 'gereserveerd',
                });
                await refreshCompanyData();
              }}
              onUpdateStatus={async (id, status) => {
                await api.updateAppointment(id, { status });
                await refreshCompanyData();
              }}
              onDeleteAppointment={async (id) => {
                await api.deleteAppointment(id);
                await refreshCompanyData();
              }}
              onOpenJobDossier={(jid) => {
                setSelectedJobId(jid);
                setRoute('opdrachten');
              }}
            />
          )}

          {route === 'opdrachten' && (
            <JobsView
              companyId={activeCompanyId}
              jobs={jobs}
              devices={devices}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
              onRefresh={() => refreshCompanyData()}
              onRunPlannerForJob={(jid) => handleRunPlanning(jid, false)}
              onGoToImport={() => {
                setImportInitialEntity('jobs');
                setRoute('importcentrum');
              }}
              openNewModalTrigger={triggerCreateJob}
              onConsumeNewModalTrigger={() => setTriggerCreateJob(false)}
            />
          )}

          {route === 'ai-planner' && (
            <AIPlannerView
              jobs={jobs}
              runs={runs}
              running={planningRunning}
              onRunBatch={(sim, date) => handleRunPlanning(undefined, sim, date)}
              onRunSingle={(jid, sim, date) => handleRunPlanning(jid, sim, date)}
              onCreateTestOffer={handleCreateTestOffer}
              onInspectRunInLive={(runId) => {
                setActiveRunId(runId);
                setRoute('optigrid-live');
              }}
            />
          )}

          {route === 'uitzonderingen' && (
            <ExceptionsView
              companyId={activeCompanyId}
              onRefresh={() => refreshCompanyData()}
              onOpenJobDossier={(jid) => {
                setSelectedJobId(jid);
                setRoute('opdrachten');
              }}
            />
          )}

          {knowledgeSections.includes(route as KnowledgeSection) && (
            <KnowledgeBasesView
              section={route as KnowledgeSection}
              companyId={activeCompanyId}
              technicians={technicians}
              teams={teams}
              devices={devices}
              warehouses={warehouses}
              vehicles={vehicles}
              tools={tools}
              knowledge={knowledge}
              onRefresh={() => refreshCompanyData()}
              onGoToImport={() => {
                const mapSec: Record<string, ImportEntityType> = {
                  techniekers: 'technicians',
                  toestellen: 'devices',
                  magazijnen: 'warehouses',
                };
                setImportInitialEntity(mapSec[route] || 'technicians');
                setRoute('importcentrum');
              }}
              openCreateTrigger={triggerCreateKB}
              onConsumeCreateTrigger={() => setTriggerCreateKB(false)}
            />
          )}

          {route === 'ai-vragen' && (
            <AIQuestionsView
              companyId={activeCompanyId}
              onRefresh={() => refreshCompanyData()}
              onOpenJobDossier={(jid) => {
                setSelectedJobId(jid);
                setRoute('opdrachten');
              }}
              onPlanJobAfterAnswer={(jid) => handleRunPlanning(jid, false)}
            />
          )}

          {route === 'zelflerend-systeem' && <SelfLearningView companyId={activeCompanyId} />}

          {route === 'bedrijven' && (
            <CompaniesAdminView
              companies={companies}
              activeCompanyId={activeCompanyId}
              onSelectCompany={(id) => {
                setActiveCompanyId(id);
                setRoute('dashboard');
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
              onNavigateJobs={() => setRoute('opdrachten')}
              onStartPlanning={() => handleRunPlanning(undefined, false)}
            />
          )}

          {route === 'integraties' && <IntegrationsView companyId={activeCompanyId} />}

          {route === 'ai-instellingen' && <AISettingsView companyId={activeCompanyId} />}

          {route === 'activiteitenlog' && <ActivityLogView companyId={activeCompanyId} />}

          {route === 'onboarding' && (
            <OnboardingWizard
              company={activeCompany}
              warehouses={warehouses}
              technicians={technicians}
              teams={teams}
              devices={devices}
              onRefresh={() => refreshCompanyData()}
              onCompanyUpdated={() => loadCompanies()}
              onOpenImportCenter={() => setRoute('importcentrum')}
              onFinish={async (startPlanningAfter) => {
                if (startPlanningAfter) {
                  await handleRunPlanning(undefined, false);
                } else {
                  setRoute('dashboard');
                }
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
