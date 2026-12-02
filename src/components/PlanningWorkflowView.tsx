import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Columns3,
  Copy,
  ExternalLink,
  Filter,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type { WorkflowJob, WorkflowStatus } from '../types';
import { CustomerJourneyTimeline } from './CustomerJourneyTimeline';
import { BentoCard, DetailDrawer, StatusIndicator, type StatusTone } from './ui/OptiGridUI';

const COLUMNS: { id: WorkflowStatus; label: string; hint: string; tone: StatusTone }[] = [
  { id: 'nieuw_binnengekomen', label: 'Nieuw binnengekomen', hint: 'Wacht op voorbereiding', tone: 'neutral' },
  { id: 'in_voorbereiding', label: 'In voorbereiding', hint: 'Dossiergegevens & werffoto', tone: 'cyan' },
  { id: 'ai_planner', label: 'AI-planner', hint: 'Analyse & adviesbeoordeling', tone: 'violet' },
  { id: 'in_afwachting', label: 'In afwachting', hint: 'Wacht op klantkeuze', tone: 'amber' },
  { id: 'ingepland', label: 'Ingepland', hint: 'Bevestigde afspraak', tone: 'mint' },
];

const STATUS_LABELS: Record<WorkflowStatus, string> = {
  nieuw_binnengekomen: 'Nieuw binnengekomen',
  in_voorbereiding: 'In voorbereiding',
  ai_planner: 'AI-planner',
  in_afwachting: 'In afwachting',
  ingepland: 'Ingepland',
};

const fmtDuration = (minutes: number | null) =>
  minutes == null ? 'Nog onbekend' : `${Math.floor(minutes / 60)}u ${minutes % 60}m`;

interface PlanningWorkflowViewProps {
  companyId: string;
  onOpenJob: (jobId: string) => void;
  onOpenLive: (jobId: string) => void;
  onStartAdvice: (jobId: string) => Promise<void>;
  onWorkflowChanged: (jobId: string, showLive?: boolean) => Promise<void>;
  previewJobs?: WorkflowJob[] | null;
}

export const PlanningWorkflowView: React.FC<PlanningWorkflowViewProps> = ({
  companyId,
  onOpenJob,
  onOpenLive,
  onStartAdvice,
  onWorkflowChanged,
  previewJobs = null,
}) => {
  const [jobs, setJobs] = useState<WorkflowJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<WorkflowStatus | 'alle'>('alle');
  const [sortBy, setSortBy] = useState<'updated' | 'reference' | 'customer'>('updated');
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [transitioning, setTransitioning] = useState<string | null>(null);
  const [decisionJob, setDecisionJob] = useState<string | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [adjustedDuration, setAdjustedDuration] = useState('');
  const [bookingLinks, setBookingLinks] = useState<
    Record<string, { url: string; expiresAt?: string; invitationStatus?: string; invitationError?: string | null }>
  >({});
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);
  const [journeyJob, setJourneyJob] = useState<WorkflowJob | null>(null);

  const loadJobs = useCallback(
    async (background = false) => {
      if (previewJobs) {
        setJobs(previewJobs);
        setLoading(false);
        setError('');
        return;
      }
      if (!companyId) {
        setJobs([]);
        setLoading(false);
        return;
      }
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const payload = await api.getWorkflowJobs(companyId);
        const items = payload.jobs;
        if (!Array.isArray(items)) throw new Error('De server gaf geen geldige workflowlijst terug.');
        setJobs([...new Map(items.map((job) => [job.id, job])).values()]);
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Workflow kon niet worden geladen.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyId, previewJobs],
  );

  useEffect(() => {
    setJobs([]);
    setError('');
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    if (previewJobs) return;
    const timer = window.setInterval(() => void loadJobs(true), 10000);
    return () => window.clearInterval(timer);
  }, [loadJobs, previewJobs]);

  const filteredJobs = useMemo(() => {
    const base = jobs.filter((job) => {
      if (statusFilter !== 'alle' && job.workflow_status !== statusFilter) return false;
      const q = query.trim().toLocaleLowerCase('nl-BE');
      return (
        !q ||
        [job.reference_code, job.customer_name, job.city, job.description, job.proposed_team_name || ''].some((value) =>
          value?.toLocaleLowerCase('nl-BE').includes(q),
        )
      );
    });
    return [...base].sort((a, b) => {
      if (sortBy === 'reference') return a.reference_code.localeCompare(b.reference_code);
      if (sortBy === 'customer') return a.customer_name.localeCompare(b.customer_name);
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });
  }, [jobs, query, sortBy, statusFilter]);

  const requestTransition = async (job: WorkflowJob, toStatus: WorkflowStatus) => {
    if (previewJobs) {
      setError('Voorbeeldmodus is alleen-lezen voor statusovergangen.');
      return;
    }
    setTransitioning(job.id);
    setError('');
    try {
      await api.transitionJobWorkflow(job.id, {
        company_id: companyId,
        to_status: toStatus,
        expected_version: job.workflow_version,
      });
      await loadJobs(true);
      await onWorkflowChanged(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Statusovergang mislukt.');
    } finally {
      setTransitioning(null);
    }
  };

  const startAdvice = async (job: WorkflowJob) => {
    if (previewJobs) {
      onOpenLive(job.id);
      return;
    }
    setTransitioning(job.id);
    setError('');
    try {
      await onStartAdvice(job.id);
      await loadJobs(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analyse kon niet worden gestart.');
    } finally {
      setTransitioning(null);
    }
  };

  const submitDecision = async (job: WorkflowJob, decision: 'approve' | 'reject' | 'return' | 'adjust') => {
    if (previewJobs) {
      setError('Voorbeeldmodus is alleen-lezen voor adviesbeslissingen.');
      return;
    }
    if (!job.latest_advice_id) {
      setError('Er is geen opgeslagen planningsadvies om te beoordelen.');
      return;
    }
    setTransitioning(job.id);
    setError('');
    try {
      const payload = await api.submitPlanningAdviceDecision(job.id, job.latest_advice_id, {
        company_id: companyId,
        decision,
        expected_version: job.workflow_version,
        notes: decisionNotes.trim() || undefined,
        ...(decision === 'adjust' ? { adjustments: { duration_minutes: Number(adjustedDuration) } } : {}),
      });
      if (decision === 'approve' && typeof payload.booking_url === 'string') {
        setBookingLinks((previous) => ({
          ...previous,
          [job.id]: {
            url: payload.booking_url!,
            expiresAt: payload.expires_at || undefined,
            invitationStatus: payload.invitation_status,
            invitationError: payload.invitation_error,
          },
        }));
      }
      setDecisionJob(null);
      setDecisionNotes('');
      setAdjustedDuration('');
      await loadJobs(true);
      await onWorkflowChanged(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beoordeling mislukt.');
    } finally {
      setTransitioning(null);
    }
  };

  const copyBookingLink = async (jobId: string) => {
    const link = bookingLinks[jobId]?.url || jobs.find((job) => job.id === jobId)?.booking_url;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedJobId(jobId);
      window.setTimeout(() => setCopiedJobId((current) => (current === jobId ? null : current)), 2000);
    } catch {
      setError('Kopiëren is niet beschikbaar. Open de link en kopieer deze handmatig.');
    }
  };

  return (
    <div
      className={`space-y-5 ${
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F4F6FB] dark:bg-[#080B14] p-5 overflow-y-auto og-scrollbar'
          : ''
      }`}
    >
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0EA57A] dark:text-[#54E1B5]">
            Werkbonproces · 5 fasen
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF]">
            Planning Workflow
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-[#A7B0C5]">
            Eén werkbonkaart per opdracht met versiegecontroleerde overgangen, adviesbeoordeling en klantboekingslink.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] p-1">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                viewMode === 'board'
                  ? 'bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 text-[#0B7A5A] dark:text-[#54E1B5]'
                  : 'text-slate-500 dark:text-[#A7B0C5]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Bord
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                viewMode === 'table'
                  ? 'bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 text-[#0B7A5A] dark:text-[#54E1B5]'
                  : 'text-slate-500 dark:text-[#A7B0C5]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Tabel
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadJobs(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Vernieuwen
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Volledig scherm sluiten' : 'Volledig scherm'}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] text-slate-600 dark:text-[#A7B0C5]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Filter Toolbar */}
      <BentoCard className="p-3.5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Zoek werkbon, klant, gemeente of ploeg..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-[#F3F5FF] outline-none focus:border-[#54E1B5]"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A7B0C5]">
          <Filter className="h-3.5 w-3.5" />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as WorkflowStatus | 'alle')}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] px-2.5 py-2 text-xs text-slate-800 dark:text-[#F3F5FF] outline-none"
          >
            <option value="alle">Alle fasen ({jobs.length})</option>
            {COLUMNS.map((column) => (
              <option key={column.id} value={column.id}>
                {column.label}
              </option>
            ))}
          </select>
        </label>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          aria-label="Sortering"
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] px-2.5 py-2 text-xs text-slate-800 dark:text-[#F3F5FF]"
        >
          <option value="updated">Laatst bijgewerkt</option>
          <option value="reference">Referentiecode</option>
          <option value="customer">Klantnaam</option>
        </select>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#758096]">
          {filteredJobs.length} werkbon(nen)
        </span>
      </BentoCard>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-[#F46B6B]/30 dark:bg-[#F46B6B]/10 dark:text-[#F3F5FF]"
        >
          <AlertCircle className="h-4 w-4 text-rose-500 dark:text-[#F46B6B] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <BentoCard className="p-10 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
          Workflow laden...
        </BentoCard>
      ) : viewMode === 'table' ? (
        <BentoCard className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70 text-slate-500 dark:text-[#A7B0C5]">
              <tr>
                <th className="px-4 py-3 font-semibold">Referentie</th>
                <th className="px-4 py-3 font-semibold">Klant & Locatie</th>
                <th className="px-4 py-3 font-semibold">Fase</th>
                <th className="px-4 py-3 font-semibold">BU / Duur</th>
                <th className="px-4 py-3 font-semibold">Ploeg / Advies</th>
                <th className="px-4 py-3 font-semibold text-right">Acties</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/6">
              {filteredJobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono font-bold">
                    <button
                      type="button"
                      onClick={() => onOpenJob(job.id)}
                      className="text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
                    >
                      {job.reference_code}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{job.customer_name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#758096]">{job.city || '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusIndicator
                      label={STATUS_LABELS[job.workflow_status]}
                      tone={COLUMNS.find((c) => c.id === job.workflow_status)?.tone || 'neutral'}
                      compact
                    />
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-[#A7B0C5]">
                    {job.indoor_unit_count ?? '—'} BU · {fmtDuration(job.estimated_duration_minutes)}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-[#A7B0C5]">
                    <div>{job.proposed_team_name || 'Nog te bepalen'}</div>
                    {job.latest_advice_status && (
                      <div className="text-[10px] font-mono text-slate-400">Advies: {job.latest_advice_status}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setJourneyJob(job)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold hover:border-[#54E1B5]"
                    >
                      Klantreis
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLive(job.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 text-[#0B7A5A] dark:text-[#54E1B5] text-[11px] font-semibold"
                    >
                      Live Flow
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </BentoCard>
      ) : (
        <div className="grid min-h-[62vh] grid-cols-1 gap-3.5 xl:grid-cols-5">
          {COLUMNS.map((column) => {
            const columnJobs = filteredJobs.filter((job) => job.workflow_status === column.id);
            return (
              <section
                key={column.id}
                aria-label={column.label}
                className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 dark:border-white/8 bg-slate-100/65 dark:bg-[#0E111C]/90 p-3"
              >
                <div className="mb-3 flex items-start justify-between gap-2 px-1">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">
                        {column.label}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#758096]">{column.hint}</p>
                  </div>
                  <span className="min-w-7 rounded-lg bg-white dark:bg-[#151927] border border-slate-200 dark:border-white/10 px-2 py-0.5 text-center font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-[#F3F5FF]">
                    {columnJobs.length}
                  </span>
                </div>

                <div className="space-y-2.5 overflow-y-auto og-scrollbar pb-2">
                  {columnJobs.map((job) => {
                    const nextStatus: WorkflowStatus | null =
                      job.workflow_status === 'nieuw_binnengekomen'
                        ? 'in_voorbereiding'
                        : job.workflow_status === 'in_voorbereiding'
                          ? 'ai_planner'
                          : job.workflow_status === 'in_afwachting'
                            ? 'in_voorbereiding'
                            : null;
                    const nextLabel = nextStatus ? STATUS_LABELS[nextStatus] : null;
                    const pending = transitioning === job.id;

                    return (
                      <article
                        key={job.id}
                        className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#151927] p-3.5 shadow-xs space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenJob(job.id)}
                            className="text-left font-mono text-xs font-bold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
                          >
                            {job.reference_code || 'Werkbon'}
                          </button>
                          <StatusIndicator label={STATUS_LABELS[job.workflow_status]} tone={column.tone} compact />
                        </div>

                        <div>
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-[#F3F5FF]">
                            {job.customer_name || 'Klant niet opgegeven'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-[#A7B0C5] truncate mt-0.5">
                            {job.city || 'Plaats onbekend'} ·{' '}
                            {job.products?.map((p) => p.name).filter(Boolean).join(', ') || 'Airco-installatie'}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-1">Adviseur: {job.advisor_name || 'Niet geregistreerd'}</p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-[#A7B0C5] rounded-xl bg-slate-50 dark:bg-[#0E111C] p-2.5 border border-slate-100 dark:border-white/6">
                          <div>
                            <span className="block text-[10px] text-slate-400 dark:text-[#758096]">Binnenunits</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-[#F3F5FF]">
                              {job.indoor_unit_count ?? 'Onbekend'}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400 dark:text-[#758096]">Geschatte duur</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-[#F3F5FF]">
                              {fmtDuration(job.estimated_duration_minutes)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400 dark:text-[#758096]">Buitenunits</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-[#F3F5FF]">{job.outdoor_unit_count ?? 'Onbekend'}</span>
                          </div>
                          <div className="col-span-2">
                            <span className="block text-[10px] text-slate-400 dark:text-[#758096]">
                              Voorgestelde ploeg
                            </span>
                            <span className="font-medium text-slate-800 dark:text-[#F3F5FF]">
                              {job.proposed_team_name || 'Nog niet bepaald'}
                            </span>
                          </div>
                        </div>

                        {(job.missing_information?.length ?? 0) > 0 && (
                          <p className="rounded-xl border border-amber-300/60 dark:border-[#F5B942]/30 bg-amber-50/80 dark:bg-[#F5B942]/10 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-[#F5B942]">
                            Ontbreekt: {job.missing_information?.join(', ')}
                          </p>
                        )}

                        {job.latest_advice_status && (
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A7B0C5]">
                            <span>Adviesstatus: <strong className="text-slate-800 dark:text-[#F3F5FF]">{job.latest_advice_status}</strong></span>
                            <span className="font-mono text-[10px]">v{job.workflow_version}</span>
                          </div>
                        )}

                        {job.workflow_status === 'in_afwachting' && job.booking_url && (
                          <div className="rounded-xl border border-emerald-300/60 dark:border-[#54E1B5]/25 bg-emerald-50/70 dark:bg-[#54E1B5]/6 p-2.5">
                            <p className="text-[10px] text-slate-600 dark:text-[#A7B0C5]">
                              Persoonlijke klantlink klaar voor de interne test. Er is geen bericht naar de klant verzonden.
                              {job.booking_link_expires_at ? ` Geldig tot ${formatDateTimeBE(job.booking_link_expires_at)}.` : ''}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => window.open(job.booking_url!, '_blank', 'noopener,noreferrer')}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] px-2.5 py-1.5 text-[11px] font-bold text-[#080B14]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Boekingspagina openen
                              </button>
                              <button
                                type="button"
                                onClick={() => void copyBookingLink(job.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#F3F5FF]"
                              >
                                <Copy className="h-3 w-3" />
                                {copiedJobId === job.id ? 'Gekopieerd' : 'Link kopiëren'}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="rounded-lg border border-slate-100 dark:border-white/6 px-2.5 py-2 text-[10px] text-slate-500 dark:text-[#A7B0C5]">
                          <div><strong>Volgende actie:</strong> {job.next_action}</div>
                          <div className="mt-0.5">Laatste activiteit: {job.last_activity_at ? formatDateTimeBE(job.last_activity_at) : 'Nog geen activiteit'}</div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {job.workflow_status === 'ai_planner' && (
                            <button
                              type="button"
                              onClick={() => onOpenLive(job.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0E111C] dark:bg-[#54E1B5]/15 border border-[#54E1B5]/35 px-2.5 py-1.5 text-[11px] font-semibold text-[#54E1B5]"
                            >
                              <Sparkles className="h-3 w-3" />
                              Live Flow
                            </button>
                          )}
                          {job.workflow_status === 'ai_planner' && !job.latest_advice_id && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => void startAdvice(job)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] px-2.5 py-1.5 text-[11px] font-bold text-[#080B14] disabled:opacity-50"
                            >
                              <ArrowRight className="h-3 w-3" />
                              {pending ? 'Analyse loopt...' : 'Analyse starten'}
                            </button>
                          )}
                          {job.workflow_status === 'ai_planner' && job.latest_advice_id && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => {
                                setDecisionJob(decisionJob === job.id ? null : job.id);
                                setDecisionNotes('');
                                setAdjustedDuration(String(job.estimated_duration_minutes ?? ''));
                              }}
                              className="rounded-lg border border-[#0EA57A]/50 dark:border-[#54E1B5]/50 bg-[#0EA57A]/10 dark:bg-[#54E1B5]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#0B7A5A] dark:text-[#54E1B5] disabled:opacity-50"
                            >
                              Beoordeel advies
                            </button>
                          )}
                          {nextStatus && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => void requestTransition(job, nextStatus)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/50 disabled:opacity-50"
                            >
                              {pending ? <Clock3 className="h-3 w-3 animate-pulse" /> : <ArrowRight className="h-3 w-3" />}
                              {pending
                                ? 'Opslaan...'
                                : job.workflow_status === 'in_afwachting'
                                  ? 'Link intrekken'
                                  : `Naar ${nextLabel}`}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setJourneyJob(job)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/6"
                          >
                            <GitCommitHorizontal className="h-3 w-3" />
                            Klantreis
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenJob(job.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/6"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Dossier
                          </button>
                        </div>

                        {decisionJob === job.id && (
                          <div className="mt-2 space-y-2.5 rounded-xl border border-[#0EA57A]/40 dark:border-[#54E1B5]/40 bg-emerald-50/70 dark:bg-[#0E111C] p-3">
                            <div className="text-[11px] font-bold text-slate-900 dark:text-[#F3F5FF]">
                              Menselijke goedkeuring vereist
                            </div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#A7B0C5]">
                              Aangepaste duur (minuten, 60–1440)
                              <input
                                type="number"
                                min={60}
                                max={1440}
                                step={15}
                                value={adjustedDuration}
                                onChange={(event) => setAdjustedDuration(event.target.value)}
                                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] px-2.5 py-1.5 text-xs outline-none focus:border-[#54E1B5]"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#A7B0C5]">
                              Beoordelingsnotitie <span className="font-normal opacity-75">(optioneel)</span>
                              <textarea
                                value={decisionNotes}
                                onChange={(event) => setDecisionNotes(event.target.value)}
                                rows={2}
                                maxLength={1000}
                                className="mt-1 w-full resize-y rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] p-2 text-xs font-normal outline-none focus:border-[#54E1B5]"
                                placeholder="Onderbouwing of opmerking voor planner..."
                              />
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => void submitDecision(job, 'approve')}
                                className="rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] px-2.5 py-1.5 text-[11px] font-bold text-[#080B14] disabled:opacity-50"
                              >
                                Goedkeuren & boekingslink maken
                              </button>
                              <button
                                type="button"
                                disabled={
                                  pending ||
                                  !Number.isInteger(Number(adjustedDuration)) ||
                                  Number(adjustedDuration) < 60 ||
                                  Number(adjustedDuration) > 1440
                                }
                                onClick={() => void submitDecision(job, 'adjust')}
                                className="rounded-lg border border-amber-400/60 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-[#F5B942] disabled:opacity-50"
                              >
                                Duur aanpassen
                              </button>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => void submitDecision(job, 'reject')}
                                className="rounded-lg border border-rose-400/60 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-[#F46B6B] disabled:opacity-50"
                              >
                                Afwijzen
                              </button>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => void submitDecision(job, 'return')}
                                className="rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#A7B0C5] disabled:opacity-50"
                              >
                                Terug naar voorbereiding
                              </button>
                            </div>
                          </div>
                        )}

                        {bookingLinks[job.id] && (
                          <div className="mt-2 rounded-xl border border-[#0EA57A]/40 dark:border-[#54E1B5]/40 bg-emerald-50/80 dark:bg-[#54E1B5]/10 p-3 text-xs space-y-1.5">
                            <p className="font-bold text-emerald-950 dark:text-[#54E1B5]">
                              Beveiligde klantboekingslink aangemaakt
                            </p>
                            <p className="break-all font-mono text-[10px] text-emerald-900 dark:text-[#F3F5FF]">
                              {bookingLinks[job.id].url}
                            </p>
                            {bookingLinks[job.id].expiresAt && (
                              <p className="text-[10px] text-emerald-800 dark:text-[#A7B0C5]">
                                Geldig tot {formatDateTimeBE(bookingLinks[job.id].expiresAt!)}
                              </p>
                            )}
                            {bookingLinks[job.id].invitationStatus && (
                              <p className="text-[10px] text-slate-600 dark:text-[#A7B0C5]">
                                Uitnodigingsstatus: <strong>{bookingLinks[job.id].invitationStatus}</strong>
                                {bookingLinks[job.id].invitationError
                                  ? ` — ${bookingLinks[job.id].invitationError}`
                                  : ''}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void copyBookingLink(job.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] px-2.5 py-1.5 text-[11px] font-bold text-[#080B14]"
                              >
                                <Copy className="w-3 h-3" />
                                {copiedJobId === job.id ? 'Gekopieerd' : 'Link kopiëren'}
                              </button>
                              <a
                                href={bookingLinks[job.id].url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#0EA57A]/40 dark:border-[#54E1B5]/40 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-950 dark:text-[#F3F5FF]"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Openen
                              </a>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}

                  {columnJobs.length === 0 && (
                    <p className="rounded-xl border border-dashed border-slate-300 dark:border-white/12 px-3 py-8 text-center text-xs text-slate-400 dark:text-[#758096]">
                      Geen werkbonnen in deze fase
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Customer Journey Drawer */}
      <DetailDrawer
        open={Boolean(journeyJob)}
        onClose={() => setJourneyJob(null)}
        title={journeyJob ? `Klantreis · ${journeyJob.reference_code}` : ''}
        subtitle={journeyJob ? `${journeyJob.customer_name} · ${journeyJob.city}` : ''}
        widthClass="max-w-2xl"
      >
        {journeyJob && (
          <CustomerJourneyTimeline
            companyId={companyId}
            jobId={journeyJob.id}
            workflowJob={journeyJob}
          />
        )}
      </DetailDrawer>
    </div>
  );
};
