import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  FileSpreadsheet,
  HelpCircle,
  Play,
  Plus,
  Radar,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import React from 'react';
import { FAVORCOOL_WEEKLY_CAPACITY_MAX_HOURS } from '../lib/capacity';
import { formatDateBE, formatDateTimeBE, formatEur } from '../lib/format';
import type {
  Appointment,
  Company,
  DashboardSummary,
  Job,
  WorkflowJob,
  WorkflowStatus,
} from '../types';
import { AIOrb, type AIOrbStatus } from './AIOrb';
import type { NavRoute } from './Sidebar';
import {
  BentoCard,
  CapacityMeter,
  HeroCard,
  LoadingSkeleton,
  MetricCard,
  StatusIndicator,
} from './ui/OptiGridUI';

interface DashboardViewProps {
  company: Company | undefined;
  summary: DashboardSummary | null;
  loading: boolean;
  planningRunning: boolean;
  onStartPlanning: () => void;
  onNavigate: (route: NavRoute) => void;
  onQuickAction: (action: 'new-tech' | 'new-job' | 'new-device' | 'analyze-photos' | 'import-csv' | 'open-live') => void;
  jobs?: Job[];
  appointments?: Appointment[];
  workflowJobs?: WorkflowJob[];
  activeProvider?: string;
  reducedMotion?: boolean;
  previewMode?: boolean;
}

const KANBAN_SUMMARY_META: { key: WorkflowStatus; label: string; accent: string }[] = [
  { key: 'nieuw_binnengekomen', label: 'Nieuw', accent: 'text-slate-600 dark:text-[#A7B0C5]' },
  { key: 'in_voorbereiding', label: 'Voorbereiding', accent: 'text-[#0284C7] dark:text-[#36C9F5]' },
  { key: 'ai_planner', label: 'AI Planner', accent: 'text-[#635BFF] dark:text-[#8275FF]' },
  { key: 'in_afwachting', label: 'In afwachting', accent: 'text-[#D97706] dark:text-[#F5B942]' },
  { key: 'ingepland', label: 'Ingepland', accent: 'text-[#0EA57A] dark:text-[#54E1B5]' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  company,
  summary,
  loading,
  planningRunning,
  onStartPlanning,
  onNavigate,
  onQuickAction,
  jobs = [],
  appointments = [],
  workflowJobs = [],
  activeProvider = 'openai',
  reducedMotion = false,
  previewMode = false,
}) => {
  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-3xl bg-slate-200/70 dark:bg-[#151927] animate-pulse" />
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  const aiOrbStatus: AIOrbStatus = previewMode
    ? 'simulatie'
    : planningRunning || summary?.ai_status === 'bezig'
      ? 'bezig'
      : summary?.ai_status === 'uitzondering'
        ? 'uitzondering'
        : summary?.ai_status === 'wacht_op_info'
          ? 'wacht_op_info'
          : 'gereed';

  const statusMeta = {
    gereed: { label: 'Systeem gereed', tone: 'mint' as const },
    bezig: { label: 'AI-berekening actief', tone: 'violet' as const },
    wacht_op_info: { label: 'Wacht op validering', tone: 'amber' as const },
    uitzondering: { label: 'Uitzondering open', tone: 'danger' as const },
  }[summary?.ai_status || 'gereed'];

  // Real capacity calculation over upcoming 5 workdays based on confirmed/reserved appointments
  const next5Days = Array.from({ length: 5 }).map((_, offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const ymd = d.toISOString().slice(0, 10);
    const dayAppts = appointments.filter((a) => a.start_iso.startsWith(ymd));
    const minutesBooked = dayAppts.reduce((acc, a) => {
      const diff = (Date.parse(a.end_iso) - Date.parse(a.start_iso)) / 60000;
      return acc + (Number.isFinite(diff) && diff > 0 ? diff : 0);
    }, 0);
    return {
      ymd,
      label: new Intl.DateTimeFormat('nl-BE', { weekday: 'short', day: '2-digit', month: '2-digit' }).format(d),
      appointments: dayAppts,
      hoursBooked: minutesBooked / 60,
    };
  });

  const dailyCapacity = summary?.total_daily_capacity_hours ?? 0;
  const weekBookedHours = next5Days.reduce((acc, d) => acc + d.hoursBooked, 0);
  // Weekly occupancy uses the stated company ceiling; roster capacity is
  // displayed separately because it is summed per technician per day.
  const weekTotalCapacity = FAVORCOOL_WEEKLY_CAPACITY_MAX_HOURS;
  const todayBookedHours = next5Days[0]?.hoursBooked ?? 0;

  const kanbanCounts: Record<WorkflowStatus, number> = {
    nieuw_binnengekomen: 0,
    in_voorbereiding: 0,
    ai_planner: 0,
    in_afwachting: 0,
    ingepland: 0,
  };
  for (const w of workflowJobs) {
    if (w.workflow_status in kanbanCounts) kanbanCounts[w.workflow_status] += 1;
  }

  return (
    <div className="og-nuova-dashboard space-y-6">
      {/* Welcome & Workspace Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A7B0C5]">
            <span className="font-semibold text-[#0EA57A] dark:text-[#54E1B5]">
              {company?.name || 'FavorCool'}
            </span>
            <span>·</span>
            <span>{company?.sector || 'HVAC & Airco'}</span>
            <span>·</span>
            <span className="font-mono">
              {new Intl.DateTimeFormat('nl-BE', {
                timeZone: 'Europe/Brussels',
                weekday: 'long',
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              }).format(new Date())}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF] mt-1">
            Planning Control Center
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('mission-control')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40 whitespace-nowrap"
          >
            <Radar className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
            Mission Control
          </button>
          <button
            type="button"
            onClick={() => onNavigate('planning-workflow')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40 whitespace-nowrap"
          >
            <Workflow className="w-3.5 h-3.5 text-[#635BFF] dark:text-[#8275FF]" />
            Kanban Workflow
          </button>
        </div>
      </div>

      {/* Onboarding CTA Banner if needed */}
      {company && !company.onboarding_completed && (
        <BentoCard className="p-4 flex flex-wrap items-center justify-between gap-4 border-[#0EA57A]/35 dark:border-[#54E1B5]/35">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#54E1B5]/15 flex items-center justify-center text-[#0EA57A] dark:text-[#54E1B5]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                Bedrijfs-onboarding afronden (stap {company.onboarding_step || 1}/7)
              </div>
              <div className="text-xs text-slate-500 dark:text-[#A7B0C5]">
                Vervolledig magazijnen, techniekers en toestelkennis voor nauwkeurige teamvoorstellen.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('onboarding')}
            className="px-4 py-2 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] text-xs font-bold whitespace-nowrap"
          >
            Onboarding openen
          </button>
        </BentoCard>
      )}

      {/* ASYMMETRIC HERO + CAPACITEIT BENTO GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Hero Control Card (8 cols) */}
        <HeroCard className="og-dash-hero xl:col-span-8 flex flex-col justify-between gap-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start gap-5">
              <AIOrb status={aiOrbStatus} size="lg" reducedMotion={reducedMotion} />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusIndicator
                    label={previewMode ? 'Voorbeeldmodus actief' : statusMeta.label}
                    tone={previewMode ? 'violet' : statusMeta.tone}
                    pulse={planningRunning || summary?.ai_status === 'bezig'}
                    compact
                  />
                  <span className="text-[11px] font-mono text-slate-500 dark:text-[#758096]">
                    Actieve provider: {activeProvider}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF]">
                  Deterministische & AI-ondersteunde planning
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A7B0C5] max-w-2xl leading-relaxed">
                  {summary?.latest_run?.summary_text ||
                    'Klaar om ongeplande airco- en HVAC-opdrachten door te rekenen op basis van uw werkelijke certificaten, ploegen, magazijnen en bedrijfsregels.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200/70 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onStartPlanning}
                disabled={planningRunning}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold shadow-sm hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {planningRunning ? 'Planning draait...' : 'Start AI Planner'}
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('open-live')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white/80 dark:bg-[#151927]/80 text-xs font-semibold text-slate-800 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40 whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
                OptiGrid Live
              </button>
              <button
                type="button"
                onClick={() => onNavigate('decision-explorer')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white/80 dark:bg-[#151927]/80 text-xs font-semibold text-slate-800 dark:text-[#F3F5FF] hover:border-[#8275FF]/40 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#635BFF] dark:text-[#8275FF]" />
                Decision Explorer
              </button>
            </div>

            {summary?.latest_run && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#758096]">
                Laatste run: {formatDateTimeBE(summary.latest_run.started_at)}
              </div>
            )}
          </div>
        </HeroCard>

        {/* Capacity Meter Bento Card (4 cols) */}
        <BentoCard className="xl:col-span-4 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                Capaciteitsbalans
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#758096]">
                Berekend op werkelijke techniekeruren & afspraken
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('kalender')}
              className="text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
            >
              Kalender →
            </button>
          </div>

          <div className="space-y-4">
            <CapacityMeter
              label="Vandaag ingeboekt"
              used={todayBookedHours}
              total={dailyCapacity}
              unit="u"
              subtitle={`${summary?.available_technicians ?? 0} actieve technieker(s) · ${dailyCapacity.toFixed(1)} u/dag totaal`}
            />
            <CapacityMeter
              label="Komende 5 werkdagen"
              used={weekBookedHours}
              total={weekTotalCapacity}
              unit="u"
              subtitle={`${appointments.length} kalenderafspraken · rooster: ${summary?.available_technicians ?? 0} tech, ${dailyCapacity.toFixed(1)} persoonsuren/dag`}
            />
          </div>

          <div className="pt-2 border-t border-slate-200/70 dark:border-white/8 flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A7B0C5]">
            <span>Max binnenunits (scope): {company?.max_indoor_units ?? 2} BU</span>
            <span className="font-mono text-[#0EA57A] dark:text-[#54E1B5]">
              {summary?.knowledge_stats.knowledge_items ?? 0} geleerde regels
            </span>
          </div>
        </BentoCard>
      </div>

      {/* 4 REAL KPI METRIC CARDS */}
      <div className="og-dash-kpi-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Ongeplande opdrachten"
          value={summary?.unplanned_jobs ?? 0}
          meta={`${summary?.waiting_info_jobs ?? 0} wachtend op info`}
          icon={Briefcase}
          tone="amber"
          onClick={() => onNavigate('opdrachten')}
        />
        <MetricCard
          label="Ingeplande opdrachten"
          value={summary?.planned_jobs ?? 0}
          meta={`Op ${jobs.length} actieve werkbonnen`}
          icon={CheckCircle2}
          tone="mint"
          onClick={() => onNavigate('kalender')}
        />
        <MetricCard
          label="Open AI-vragen"
          value={summary?.open_ai_questions ?? 0}
          meta="Wacht op vakinhoudelijke input"
          icon={HelpCircle}
          tone={summary?.open_ai_questions ? 'violet' : 'neutral'}
          onClick={() => onNavigate('ai-vragen')}
        />
        <MetricCard
          label="Planningsuitzonderingen"
          value={summary?.open_exceptions ?? 0}
          meta="Handmatige interventie nodig"
          icon={AlertTriangle}
          tone={summary?.open_exceptions ? 'danger' : 'mint'}
          onClick={() => onNavigate('uitzonderingen')}
        />
      </div>

      {/* WEEK OVERVIEW + KANBAN SUMMARY */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Compact Week Planning Overview */}
        <BentoCard className="xl:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
                Weekoverzicht planning (komende 5 dagen)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#758096]">
                Klik op een dag om het Dispatch Center te openen
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('kalender')}
              className="text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline whitespace-nowrap"
            >
              Volledige kalender →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {next5Days.map((day) => (
              <button
                key={day.ymd}
                type="button"
                onClick={() => onNavigate('kalender')}
                className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/75 hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40 p-3 text-left transition-all flex flex-col justify-between gap-2 min-h-[108px]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-800 dark:text-[#F3F5FF] capitalize">
                    {day.label}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 dark:text-[#758096]">
                    {day.hoursBooked.toFixed(1)}u
                  </span>
                </div>
                <div className="space-y-1">
                  {day.appointments.length === 0 ? (
                    <div className="text-[10px] text-slate-400 dark:text-[#758096]">Vrij</div>
                  ) : (
                    day.appointments.slice(0, 2).map((a) => (
                      <div
                        key={a.id}
                        className="text-[10px] px-1.5 py-1 rounded bg-white dark:bg-[#0E111C] border border-slate-200/80 dark:border-white/8 truncate text-slate-700 dark:text-[#A7B0C5]"
                      >
                        {a.title}
                      </div>
                    ))
                  )}
                  {day.appointments.length > 2 && (
                    <div className="text-[10px] font-mono text-[#0EA57A] dark:text-[#54E1B5]">
                      +{day.appointments.length - 2} meer
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </BentoCard>

        {/* Kanban Workflow 5-Column Summary */}
        <BentoCard className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] flex items-center gap-2">
                <Workflow className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF]" />
                Kanban Workflow Status
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#758096]">
                5 verplichte fasen van offerte tot installatie
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('planning-workflow')}
              className="text-xs font-semibold text-[#635BFF] dark:text-[#8275FF] hover:underline whitespace-nowrap"
            >
              Open bord →
            </button>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {KANBAN_SUMMARY_META.map((col) => (
              <button
                key={col.key}
                type="button"
                onClick={() => onNavigate('planning-workflow')}
                className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/75 hover:border-[#8275FF]/40 p-2.5 text-center transition-colors"
              >
                <div className={`font-display text-xl font-bold tabular-nums ${col.accent}`}>
                  {kanbanCounts[col.key]}
                </div>
                <div className="text-[10px] font-medium text-slate-500 dark:text-[#A7B0C5] truncate mt-1">
                  {col.label}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onQuickAction('new-job')}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40"
            >
              <Plus className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
              Nieuwe werkbon
            </button>
            <button
              type="button"
              onClick={() => onQuickAction('analyze-photos')}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40"
            >
              <Camera className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#36C9F5]" />
              Foto analyseren
            </button>
          </div>
        </BentoCard>
      </div>

      {/* LOWER BENTO ROW: KNOWLEDGEBASE / AI COSTS / RECENT ACTIVITY */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Knowledgebase Readiness */}
        <BentoCard className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
              Bedrijfskennisbanken
            </h3>
            <button
              type="button"
              onClick={() => onQuickAction('import-csv')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              { label: 'Techniekers', val: summary?.knowledge_stats.technicians ?? 0, route: 'techniekers' as NavRoute, icon: Users },
              { label: 'Teams', val: summary?.knowledge_stats.teams ?? 0, route: 'teams' as NavRoute, icon: Users },
              { label: 'Toestellen', val: summary?.knowledge_stats.devices ?? 0, route: 'toestellen' as NavRoute, icon: Cpu },
              { label: 'Magazijnen', val: summary?.knowledge_stats.warehouses ?? 0, route: 'magazijnen' as NavRoute, icon: Briefcase },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigate(item.route)}
                className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50/80 dark:bg-[#151927]/80 border border-slate-200/70 dark:border-white/8 hover:border-[#54E1B5]/40 text-left"
              >
                <span className="text-slate-600 dark:text-[#A7B0C5]">{item.label}</span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#F3F5FF]">
                  {item.val}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#758096] pt-1">
            <span>Voertuigen: {summary?.knowledge_stats.vehicles ?? 0}</span>
            <span>Gereedschappen: {summary?.knowledge_stats.tools ?? 0}</span>
            <span>Kennisregels: {summary?.knowledge_stats.knowledge_items ?? 0}</span>
          </div>
        </BentoCard>

        {/* AI Provider & Costs Card */}
        <BentoCard className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF]" />
              AI Provider & Kostenbewaking
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('ai-instellingen')}
              className="text-xs font-semibold text-[#635BFF] dark:text-[#8275FF] hover:underline"
            >
              Instellingen →
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-[#151927]/80 border border-slate-200/70 dark:border-white/8">
              <div className="text-[11px] text-slate-500 dark:text-[#758096]">Maandverbruik</div>
              <div className="font-mono font-bold text-base tabular-nums text-slate-900 dark:text-[#F3F5FF] mt-0.5">
                {formatEur(summary?.ai_costs.month_eur ?? 0)}
              </div>
              <div className="text-[10px] text-slate-400">
                Plafond: {formatEur(summary?.ai_costs.monthly_budget_eur ?? 0)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-[#151927]/80 border border-slate-200/70 dark:border-white/8">
              <div className="text-[11px] text-slate-500 dark:text-[#758096]">Lokale kennis-hits</div>
              <div className="font-mono font-bold text-base tabular-nums text-[#0EA57A] dark:text-[#54E1B5] mt-0.5">
                {summary?.ai_costs.local_hits ?? 0}×
              </div>
              <div className="text-[10px] text-slate-400">
                Externe calls: {summary?.ai_costs.codex_calls ?? 0}×
              </div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/8">
            <span>Geselecteerde provider: <strong className="text-slate-800 dark:text-[#F3F5FF]">{activeProvider}</strong></span>
            <span>Gem./job: {formatEur(summary?.ai_costs.avg_cost_per_job_eur ?? 0)}</span>
          </div>
        </BentoCard>

        {/* Recent Activity Feed */}
        <BentoCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0284C7] dark:text-[#36C9F5]" />
              Recente activiteit
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('activiteitenlog')}
              className="text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
            >
              Alles →
            </button>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto og-scrollbar pr-1">
            {(summary?.recent_activity || []).slice(0, 6).map((act) => (
              <div
                key={act.id}
                className="p-2.5 rounded-xl bg-slate-50/75 dark:bg-[#151927]/75 border border-slate-200/60 dark:border-white/6 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">
                    {act.action}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {formatDateBE(act.created_at)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] truncate mt-0.5">
                  {act.actor} · {act.details}
                </div>
              </div>
            ))}
            {(!summary?.recent_activity || summary.recent_activity.length === 0) && (
              <div className="py-6 text-center text-xs text-slate-400 dark:text-[#758096]">
                Nog geen recente logboekregels.
              </div>
            )}
          </div>
        </BentoCard>
      </div>
    </div>
  );
};
