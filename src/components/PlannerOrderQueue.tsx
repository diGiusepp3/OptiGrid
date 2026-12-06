import { AlertTriangle, CalendarDays, CheckCircle2, Clock3, Search, Sparkles } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatQueueAge, getActiveJobId, getPlannerQueueBucket, getPlannerQueueCounts, getPlannerQueueType, filterPlannerQueue, PLANNER_QUEUE_BUCKETS, type PlannerQueueBucket } from '../lib/planner-queue';
import type { Job, PlanningRun } from '../types';

interface PlannerOrderQueueProps {
  jobs: Job[];
  runs: PlanningRun[];
  selectedJobId: string;
  onSelectJob: (jobId: string) => void;
  mode?: 'compact' | 'kanban';
}

const STATUS_TONE: Record<string, string> = {
  ongepland: 'border-sky-400/30 bg-sky-400/10 text-sky-700 dark:text-sky-300',
  wacht_op_info: 'border-amber-400/35 bg-amber-400/10 text-amber-700 dark:text-amber-300',
  voorstel: 'border-violet-400/30 bg-violet-400/10 text-violet-700 dark:text-violet-300',
  gereserveerd: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-700 dark:text-cyan-300',
  bevestigd: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300',
  uitzondering: 'border-rose-400/30 bg-rose-400/10 text-rose-700 dark:text-rose-300',
  voltooid: 'border-slate-400/30 bg-slate-400/10 text-slate-600 dark:text-slate-300',
};

const STATUS_LABEL: Record<string, string> = {
  ongepland: 'Te verwerken', wacht_op_info: 'Wacht op info', voorstel: 'Voorstel',
  gereserveerd: 'Gereserveerd', bevestigd: 'Bevestigd', uitzondering: 'Uitzondering', voltooid: 'Afgerond',
};

export const PlannerOrderQueue: React.FC<PlannerOrderQueueProps> = ({ jobs, runs, selectedJobId, onSelectJob, mode = 'compact' }) => {
  const [query, setQuery] = useState('');
  const [bucket, setBucket] = useState<PlannerQueueBucket>('alle');
  const [type, setType] = useState('alle');
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent');
  const counts = useMemo(() => getPlannerQueueCounts(jobs), [jobs]);
  const activeJobId = useMemo(() => getActiveJobId(jobs, runs), [jobs, runs]);
  const types = useMemo(() => [...new Set(jobs.filter((job) => !job.archived).map(getPlannerQueueType))].sort((a, b) => a.localeCompare(b, 'nl-BE')), [jobs]);
  const filtered = useMemo(() => {
    const result = filterPlannerQueue(jobs, { bucket, type, query });
    return sort === 'oldest' ? [...result].sort((a, b) => a.created_at.localeCompare(b.created_at)) : result;
  }, [jobs, bucket, type, query, sort]);
  const waitingCount = counts.wacht_op_info;

  const jobCard = (job: Job) => {
    const isActive = job.id === activeJobId;
    const isSelected = job.id === selectedJobId;
    const bucketId = getPlannerQueueBucket(job.planning_status);
    const description = job.missing_information?.length
      ? `Ontbreekt: ${job.missing_information.join(', ')}`
      : job.description || getPlannerQueueType(job);
    return (
      <button
        key={job.id}
        type="button"
        onClick={() => onSelectJob(job.id)}
        aria-current={isSelected ? 'true' : undefined}
        className={`w-full rounded-xl border p-2.5 text-left transition-colors ${isSelected ? 'border-[#54E1B5] bg-[#54E1B5]/10 ring-1 ring-[#54E1B5]/40' : 'border-slate-200 bg-white hover:border-slate-400 dark:border-white/10 dark:bg-[#111722] dark:hover:border-white/25'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">{job.reference_code || job.id}</span>
          {isActive && <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#54E1B5]/40 bg-[#54E1B5]/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-[#54E1B5]"><Sparkles className="h-3 w-3" />Actief</span>}
        </div>
        <div className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{description}</div>
        <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">{job.customer_name || 'Klantnaam ontbreekt'} · {job.city || 'Locatie onbekend'}</div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className={`truncate rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${STATUS_TONE[job.planning_status] || 'border-slate-300 bg-slate-100 text-slate-600'}`}>{STATUS_LABEL[job.planning_status] || job.planning_status}</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[9px] tabular-nums text-slate-500 dark:text-slate-400">
            {bucketId === 'ingepland' ? <CalendarDays className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />}
            {bucketId === 'afgerond' || bucketId === 'ingepland' ? job.estimated_duration_minutes ? `${Math.round(job.estimated_duration_minutes / 60)} u` : 'Duur onbekend' : formatQueueAge(job.created_at)}
          </span>
        </div>
      </button>
    );
  };

  if (mode === 'kanban') {
    const lanes: { id: PlannerQueueBucket; title: string; icon: React.ReactNode }[] = [
      { id: 'te_verwerken', title: 'Te verwerken', icon: <Sparkles className="h-3.5 w-3.5" /> },
      { id: 'wacht_op_info', title: 'Wacht op info', icon: <AlertTriangle className="h-3.5 w-3.5" /> },
      { id: 'voorstel', title: 'Voorstel', icon: <Clock3 className="h-3.5 w-3.5" /> },
      { id: 'ingepland', title: 'Ingepland', icon: <CalendarDays className="h-3.5 w-3.5" /> },
      { id: 'afgerond', title: 'Afgerond', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    ];
    return (
      <section className="flex h-full min-h-0 flex-col bg-[#080B14] text-[#F3F5FF]">
        <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0 flex-1"><h1 className="text-base font-bold">Opdrachtenbord</h1><p className="mt-0.5 text-[11px] text-slate-400">{counts.alle} actuele opdrachten · de planner verwerkt één dossier tegelijk</p></div>
          <label className="relative"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek opdracht of klant" className="w-56 rounded-lg border border-white/10 bg-[#151927] py-2 pl-8 pr-3 text-xs outline-none focus:border-[#54E1B5]" /></label>
          <select value={type} onChange={(event) => setType(event.target.value)} className="rounded-lg border border-white/10 bg-[#151927] px-2.5 py-2 text-xs"><option value="alle">Alle toesteltypes</option>{types.map((item) => <option key={item} value={item}>{item}</option>)}</select>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-5 gap-2 overflow-x-auto p-3">
          {lanes.map((lane) => {
            const laneJobs = filtered.filter((job) => getPlannerQueueBucket(job.planning_status) === lane.id);
            return <section key={lane.id} className="flex min-w-[220px] min-h-0 flex-col rounded-xl border border-white/8 bg-[#0E111C]">
              <header className="flex items-center gap-2 border-b border-white/8 p-2.5 text-[11px] font-semibold">{lane.icon}<span className="min-w-0 flex-1 truncate">{lane.title}</span><span className="rounded-full bg-white/8 px-1.5 py-0.5 font-mono text-[10px]">{counts[lane.id]}</span></header>
              <div className="og-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto p-2">{laneJobs.length ? laneJobs.map(jobCard) : <p className="px-2 py-4 text-center text-[10px] text-slate-500">Geen opdrachten in deze status.</p>}</div>
            </section>;
          })}
        </div>
      </section>
    );
  }

  return (
    <aside className="flex h-full min-h-0 w-[250px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0E111C]" aria-label="Operationele wachtrij">
      <div className="border-b border-slate-200 p-3 dark:border-white/10">
        <div className="flex items-center justify-between"><h2 className="text-xs font-bold">Opdrachten</h2><span className="rounded-full bg-slate-200 px-2 py-0.5 font-mono text-[10px] dark:bg-white/10">{counts.alle}</span></div>
        <label className="relative mt-2 block"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek bon, klant of plaats" className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-2 text-[10px] outline-none focus:border-[#0EA57A] dark:border-white/10 dark:bg-[#151927]" /></label>
        <select value={bucket} onChange={(event) => setBucket(event.target.value as PlannerQueueBucket)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] dark:border-white/10 dark:bg-[#151927]">{PLANNER_QUEUE_BUCKETS.map((item) => <option key={item.id} value={item.id}>{item.label} · {counts[item.id]}</option>)}</select>
        <div className="mt-2 grid grid-cols-2 gap-1.5"><select value={type} onChange={(event) => setType(event.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[9px] dark:border-white/10 dark:bg-[#151927]"><option value="alle">Alle toesteltypes</option>{types.map((item) => <option key={item} value={item}>{item}</option>)}</select><select value={sort} onChange={(event) => setSort(event.target.value as 'recent' | 'oldest')} className="min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[9px] dark:border-white/10 dark:bg-[#151927]"><option value="recent">Recent actief</option><option value="oldest">Langst wachtend</option></select></div>
        <p className="mt-2 text-[9px] leading-relaxed text-slate-500 dark:text-slate-400">Afdeling staat niet in de huidige opdrachtgegevens. Wachtende dossiers blokkeren de andere opdrachten niet.</p>
      </div>
      {waitingCount > 0 && <div className="mx-2 mt-2 flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1.5 text-[9px] text-amber-800 dark:text-amber-200"><AlertTriangle className="h-3 w-3 shrink-0" />{waitingCount} wacht op info of beoordeling</div>}
      <div className="og-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">{filtered.length ? filtered.map(jobCard) : <p className="p-4 text-center text-[10px] text-slate-500">Geen opdrachten gevonden.</p>}</div>
      <footer className="border-t border-slate-200 px-3 py-2 text-[9px] text-slate-500 dark:border-white/10 dark:text-slate-400">Status en sortering komen uit de actuele opdrachtgegevens.</footer>
    </aside>
  );
};
