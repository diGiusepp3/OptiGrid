import { AlertCircle, ArrowRight, CheckCircle2, Clock3, Filter, RefreshCw, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

type WorkflowStatus = 'nieuw_binnengekomen' | 'in_voorbereiding' | 'ai_planner' | 'in_afwachting' | 'ingepland';

interface WorkflowJob {
  id: string;
  company_id: string;
  reference_code: string;
  customer_name: string;
  city: string;
  description?: string;
  products?: { name?: string; quantity?: number }[];
  installation_type?: string;
  indoor_unit_count: number | null;
  estimated_duration_minutes: number | null;
  workflow_status: WorkflowStatus;
  workflow_version: number;
  proposed_team_name?: string | null;
  missing_information?: string[];
  next_action?: string;
  latest_advice_status?: string | null;
  latest_advice_id?: string | null;
  updated_at?: string;
}

const COLUMNS: { id: WorkflowStatus; label: string; hint: string }[] = [
  { id: 'nieuw_binnengekomen', label: 'Nieuw binnengekomen', hint: 'Wacht op manuele voorbereiding' },
  { id: 'in_voorbereiding', label: 'In voorbereiding', hint: 'Dossiergegevens controleren' },
  { id: 'ai_planner', label: 'AI-planner', hint: 'Analyse en interne beoordeling' },
  { id: 'in_afwachting', label: 'In afwachting', hint: 'Wacht op klantkeuze' },
  { id: 'ingepland', label: 'Ingepland', hint: 'Bevestigde afspraak' },
];

const STATUS_LABELS: Record<WorkflowStatus, string> = {
  nieuw_binnengekomen: 'Nieuw binnengekomen',
  in_voorbereiding: 'In voorbereiding',
  ai_planner: 'AI-planner',
  in_afwachting: 'In afwachting',
  ingepland: 'Ingepland',
};

const fmtDuration = (minutes: number | null) => minutes == null ? 'Nog onbekend' : `${Math.floor(minutes / 60)}u ${minutes % 60}m`;

interface PlanningWorkflowViewProps {
  companyId: string;
  onOpenJob: (jobId: string) => void;
  onOpenLive: (jobId: string) => void;
  onStartAdvice: (jobId: string) => Promise<void>;
  onWorkflowChanged: (jobId: string, showLive?: boolean) => Promise<void>;
}

export const PlanningWorkflowView: React.FC<PlanningWorkflowViewProps> = ({ companyId, onOpenJob, onOpenLive, onStartAdvice, onWorkflowChanged }) => {
  const [jobs, setJobs] = useState<WorkflowJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<WorkflowStatus | 'alle'>('alle');
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const [decisionJob, setDecisionJob] = useState<string | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [adjustedDuration, setAdjustedDuration] = useState('');
  const [bookingLinks, setBookingLinks] = useState<Record<string, { url: string; expiresAt?: string }>>({});
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  const loadJobs = useCallback(async (background = false) => {
    if (!companyId) { setJobs([]); setLoading(false); return; }
    if (background) setRefreshing(true); else setLoading(true);
    try {
      const response = await fetch(`/api/workflow/jobs?companyId=${encodeURIComponent(companyId)}`, { credentials: 'same-origin', cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Werkbonnen laden mislukt (${response.status})`);
      const items: WorkflowJob[] = payload.jobs;
      if (!Array.isArray(items)) throw new Error('De server gaf geen geldige workflowlijst terug.');
      // The server list should already be unique; dedupe defensively by stable job id.
      setJobs([...new Map(items.map((job) => [job.id, job])).values()]);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow kon niet worden geladen.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId]);

  useEffect(() => {
    setJobs([]);
    setError('');
    void loadJobs();
  }, [loadJobs]);
  useEffect(() => {
    const timer = window.setInterval(() => void loadJobs(true), 10000);
    return () => window.clearInterval(timer);
  }, [loadJobs]);

  const filteredJobs = useMemo(() => jobs.filter((job) => {
    if (statusFilter !== 'alle' && job.workflow_status !== statusFilter) return false;
    const q = query.trim().toLocaleLowerCase('nl-BE');
    return !q || [job.reference_code, job.customer_name, job.city, job.installation_type].some((value) => value?.toLocaleLowerCase('nl-BE').includes(q));
  }), [jobs, query, statusFilter]);

  const requestTransition = async (job: WorkflowJob, toStatus: WorkflowStatus) => {
    setTransitioning(job.id);
    setError('');
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(job.id)}/workflow`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: companyId, to_status: toStatus, expected_version: job.workflow_version }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Statusovergang geweigerd (${response.status})`);
      await loadJobs(true);
      await onWorkflowChanged(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Statusovergang mislukt.');
    } finally {
      setTransitioning(null);
    }
  };

  const startAdvice = async (job: WorkflowJob) => {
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
    if (!job.latest_advice_id) { setError('Er is geen opgeslagen planningsadvies om te beoordelen.'); return; }
    setTransitioning(job.id);
    setError('');
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(job.id)}/planning-advice/${encodeURIComponent(job.latest_advice_id)}/decision`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: companyId,
          decision,
          expected_version: job.workflow_version,
          notes: decisionNotes.trim() || undefined,
          ...(decision === 'adjust' ? { adjustments: { duration_minutes: Number(adjustedDuration) } } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Beoordeling geweigerd (${response.status})`);
      if (decision === 'approve' && typeof payload.booking_url === 'string') {
        setBookingLinks((previous) => ({ ...previous, [job.id]: { url: payload.booking_url, expiresAt: payload.expires_at } }));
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
    const link = bookingLinks[jobId]?.url;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedJobId(jobId);
      window.setTimeout(() => setCopiedJobId((current) => current === jobId ? null : current), 2000);
    } catch {
      setError('Kopiëren is niet beschikbaar. Open de link en kopieer deze handmatig.');
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#16856D] dark:text-[#36D9AE]">Werkbonproces</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Planning Workflow</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Eén kaart per werkbon. Status en aantallen komen uit de tenantgebonden workflow-API.</p>
        </div>
        <button type="button" onClick={() => void loadJobs(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111C30] dark:hover:bg-slate-800">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Vernieuwen
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#111C30]">
        <label className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek werkbon, klant of plaats" className="w-full rounded-lg border border-slate-200 bg-transparent py-2 pl-9 pr-3 text-sm outline-none focus:border-[#36D9AE] dark:border-slate-700" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Filter className="h-4 w-4" />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as WorkflowStatus | 'alle')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800 outline-none dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100">
            <option value="alle">Alle statussen</option>
            {COLUMNS.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}
          </select>
        </label>
        <span className="text-xs tabular-nums text-slate-500">{filteredJobs.length} werkbonnen</span>
      </div>

      {error && <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}

      {loading ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111C30]">Workflow laden…</div> : (
        <div className="grid min-h-[60vh] grid-cols-1 gap-3 xl:grid-cols-5">
          {COLUMNS.map((column, index) => {
            const columnJobs = filteredJobs.filter((job) => job.workflow_status === column.id);
            return <section key={column.id} aria-label={column.label} className="flex min-w-0 flex-col rounded-xl border border-slate-200/80 bg-slate-100/70 p-2.5 dark:border-slate-800 dark:bg-[#0D1627]">
              <div className="mb-2 flex items-start justify-between gap-2 px-1 py-1">
                <div><h2 className="text-sm font-bold">{column.label}</h2><p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{column.hint}</p></div>
                <span className="min-w-7 rounded-full bg-white px-2 py-1 text-center text-xs font-semibold tabular-nums text-slate-600 dark:bg-[#17283E] dark:text-slate-200">{columnJobs.length}</span>
              </div>
              <div className="space-y-2 overflow-y-auto pb-2">
                {columnJobs.map((job) => {
              const nextStatus: WorkflowStatus | null = job.workflow_status === 'nieuw_binnengekomen'
                ? 'in_voorbereiding'
                : job.workflow_status === 'in_voorbereiding'
                  ? 'ai_planner'
                  : job.workflow_status === 'in_afwachting'
                    ? 'in_voorbereiding'
                    : null;
              const nextLabel = nextStatus ? STATUS_LABELS[nextStatus] : null;
                  const pending = transitioning === job.id;
                  return <article key={job.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700/80 dark:bg-[#111C30]">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => onOpenJob(job.id)} className="text-left text-sm font-bold text-[#17283E] hover:underline dark:text-[#F0F5F9]">{job.reference_code || 'Werkbon'}</button>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-[#17283E] dark:text-slate-200">{STATUS_LABELS[job.workflow_status]}</span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium">{job.customer_name || 'Klant niet opgegeven'}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{job.city || 'Plaats onbekend'} · {job.installation_type || job.products?.map((product) => product.name).filter(Boolean).join(', ') || 'Installatietype onbekend'}</p>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <div><span className="block text-slate-400">Binnenunits</span>{job.indoor_unit_count ?? 'Onbekend'}</div>
                      <div><span className="block text-slate-400">Geschatte duur</span>{fmtDuration(job.estimated_duration_minutes)}</div>
                      <div><span className="block text-slate-400">Voorgestelde ploeg</span>{job.proposed_team_name || 'Nog niet bepaald'}</div>
                      <div><span className="block text-slate-400">Volgende actie</span>{job.next_action || 'Details openen'}</div>
                    </div>
                    {(job.missing_information?.length ?? 0) > 0 && <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">Ontbreekt: {job.missing_information?.join(', ')}</p>}
                    {job.latest_advice_status && <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Advies: {job.latest_advice_status}</p>}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.workflow_status === 'ai_planner' && <button type="button" onClick={() => onOpenLive(job.id)} className="inline-flex items-center gap-1 rounded-md bg-[#17283E] px-2.5 py-1.5 text-[11px] font-semibold text-[#36D9AE]">Bekijk Live Flow <ArrowRight className="h-3 w-3" /></button>}
                      {job.workflow_status === 'ai_planner' && !job.latest_advice_id && <button type="button" disabled={pending} onClick={() => void startAdvice(job)} className="inline-flex items-center gap-1 rounded-md bg-[#17283E] px-2.5 py-1.5 text-[11px] font-semibold text-[#36D9AE] disabled:opacity-50"><ArrowRight className="h-3 w-3" />{pending ? 'Analyse wordt uitgevoerd…' : 'Analyse starten'}</button>}
                      {job.workflow_status === 'ai_planner' && job.latest_advice_id && <button type="button" disabled={pending} onClick={() => { setDecisionJob(decisionJob === job.id ? null : job.id); setDecisionNotes(''); setAdjustedDuration(String(job.estimated_duration_minutes ?? '')); }} className="rounded-md border border-[#36D9AE]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#087A64] hover:bg-emerald-50 disabled:opacity-50 dark:text-[#36D9AE] dark:hover:bg-emerald-950/20">Beoordeel advies</button>}
                      {nextStatus && <button type="button" disabled={pending} onClick={() => void requestTransition(job, nextStatus)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#36D9AE] disabled:opacity-50 dark:border-slate-700">
                        {pending ? <Clock3 className="h-3 w-3 animate-pulse" /> : <ArrowRight className="h-3 w-3" />}
                        {pending ? 'Opslaan…' : job.workflow_status === 'in_afwachting' ? 'Link intrekken en terugsturen' : `Naar ${nextLabel}`}
                      </button>}
                      <button type="button" onClick={() => onOpenJob(job.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><CheckCircle2 className="h-3 w-3" /> Dossier</button>
                    </div>
                    {decisionJob === job.id && <div className="mt-3 space-y-2 rounded-lg border border-[#36D9AE]/40 bg-emerald-50/60 p-2.5 dark:bg-emerald-950/20">
                      <label className="block text-[11px] font-semibold">Aangepaste duur (minuten)
                        <input type="number" min={60} max={1440} step={15} value={adjustedDuration} onChange={(event) => setAdjustedDuration(event.target.value)} className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#36D9AE] dark:border-slate-700 dark:bg-[#0B1220]" />
                      </label>
                      <label className="block text-[11px] font-semibold">Beoordelingsnotitie <span className="font-normal text-slate-500">(optioneel)</span>
                        <textarea value={decisionNotes} onChange={(event) => setDecisionNotes(event.target.value)} rows={2} maxLength={1000} className="mt-1 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs font-normal outline-none focus:border-[#36D9AE] dark:border-slate-700 dark:bg-[#0B1220]" placeholder="Onderbouwing of aanpassing die moet worden opgevolgd" />
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" disabled={pending} onClick={() => void submitDecision(job, 'approve')} className="rounded-md bg-[#087A64] px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50">Goedkeuren en boekingslink maken</button>
                        <button type="button" disabled={pending || !Number.isInteger(Number(adjustedDuration)) || Number(adjustedDuration) < 60 || Number(adjustedDuration) > 1440} onClick={() => void submitDecision(job, 'adjust')} className="rounded-md border border-amber-300 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 disabled:opacity-50 dark:border-amber-800 dark:text-amber-100">Duur aanpassen</button>
                        <button type="button" disabled={pending} onClick={() => void submitDecision(job, 'reject')} className="rounded-md border border-rose-300 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-900 dark:text-rose-200">Afwijzen</button>
                        <button type="button" disabled={pending} onClick={() => void submitDecision(job, 'return')} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 dark:border-slate-700">Terug naar voorbereiding</button>
                      </div>
                    </div>}
                    {bookingLinks[job.id] && <div className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                      <p className="font-semibold">Beveiligde boekingslink aangemaakt</p>
                      <p className="mt-0.5 break-all font-mono text-[10px]">{bookingLinks[job.id].url}</p>
                      {bookingLinks[job.id].expiresAt && <p className="mt-1 text-[10px]">Geldig tot {new Intl.DateTimeFormat('nl-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(new Date(bookingLinks[job.id].expiresAt!))}</p>}
                      <div className="mt-2 flex gap-2"><button type="button" onClick={() => void copyBookingLink(job.id)} className="rounded-md bg-emerald-800 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-emerald-700">{copiedJobId === job.id ? 'Gekopieerd' : 'Link kopiëren'}</button><a href={bookingLinks[job.id].url} target="_blank" rel="noreferrer" className="rounded-md border border-emerald-700/30 px-2.5 py-1.5 text-[11px] font-semibold">Boekingspagina openen</a></div>
                    </div>}
                  </article>;
                })}
                {columnJobs.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400 dark:border-slate-700">Geen werkbonnen</p>}
              </div>
            </section>;
          })}
        </div>
      )}
    </div>
  );
};
