import { AlertTriangle, Play, Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatDateTimeBE, JOB_STATUS_LABELS } from '../lib/format';
import type { Job, PlanningRun } from '../types';
import { PlanningEstimateCard } from './PlanningEstimateCard';

interface AIPlannerViewProps {
  jobs: Job[];
  runs: PlanningRun[];
  running: boolean;
  onRunBatch: (simulationMode: boolean, startDate?: string) => Promise<void>;
  onRunSingle: (jobId: string, simulationMode: boolean, startDate?: string) => Promise<void>;
  onCreateTestOffer: (templateJobId: string, sequence: number, startDate?: string) => Promise<{ job: Job; run: PlanningRun }>;
  onInspectRunInLive: (runId: string) => void;
}

export const AIPlannerView: React.FC<AIPlannerViewProps> = ({
  jobs,
  runs,
  running,
  onRunBatch,
  onRunSingle,
  onCreateTestOffer,
  onInspectRunInLive,
}) => {
  const [simulationMode, setSimulationMode] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [testTemplateId, setTestTemplateId] = useState('');
  const [testMinIntervalMinutes, setTestMinIntervalMinutes] = useState(1);
  const [testMaxIntervalMinutes, setTestMaxIntervalMinutes] = useState(5);
  const [testOfferLimit, setTestOfferLimit] = useState(3);
  const [testCycleActive, setTestCycleActive] = useState(false);
  const [testCycleBusy, setTestCycleBusy] = useState(false);
  const [testCycleStatus, setTestCycleStatus] = useState('');
  const [testCycleResults, setTestCycleResults] = useState<{ sequence: number; job: Job; run: PlanningRun }[]>([]);
  const testCycleActiveRef = useRef(false);
  const testCycleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const testTemplates = jobs.filter((job) => job.reference_code.startsWith('SIM-') && !job.archived);

  useEffect(() => {
    if (!testTemplateId && testTemplates[0]) setTestTemplateId(testTemplates[0].id);
  }, [testTemplateId, testTemplates]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      testCycleActiveRef.current = false;
      if (testCycleTimerRef.current !== null) window.clearTimeout(testCycleTimerRef.current);
    };
  }, []);

  const stopTestCycle = () => {
    testCycleActiveRef.current = false;
    if (testCycleTimerRef.current !== null) window.clearTimeout(testCycleTimerRef.current);
    testCycleTimerRef.current = null;
    setTestCycleActive(false);
    setTestCycleStatus(testCycleBusy ? 'Stop aangevraagd; de huidige planning wordt afgemaakt.' : 'Testinstroom gestopt.');
  };

  const runTestCycleItem = async (
    sequence: number,
    config: { templateJobId: string; minIntervalMinutes: number; maxIntervalMinutes: number; offerLimit: number; startDate?: string },
  ) => {
    if (!testCycleActiveRef.current) return;
    setTestCycleBusy(true);
    setTestCycleStatus(`Testofferte ${sequence}/${config.offerLimit} wordt in MySQL aangemaakt en direct door de planner verwerkt.`);
    try {
      const result = await onCreateTestOffer(config.templateJobId, sequence, config.startDate);
      if (!mountedRef.current) return;
      setTestCycleResults((current) => [{ sequence, ...result }, ...current].slice(0, 8));
      setTestCycleBusy(false);

      if (!testCycleActiveRef.current) {
        setTestCycleActive(false);
        setTestCycleStatus('Gestopt na de lopende planning.');
        return;
      }
      if (sequence >= config.offerLimit) {
        testCycleActiveRef.current = false;
        setTestCycleActive(false);
        setTestCycleStatus(`${sequence} testofferte(s) verwerkt; automatische instroom is klaar.`);
        return;
      }

      const intervalMinutes = config.minIntervalMinutes + Math.floor(Math.random() * (config.maxIntervalMinutes - config.minIntervalMinutes + 1));
      setTestCycleStatus(`Testofferte ${sequence} verwerkt. De volgende komt over ${intervalMinutes} minuut/minuten binnen.`);
      testCycleTimerRef.current = window.setTimeout(
        () => void runTestCycleItem(sequence + 1, config),
        intervalMinutes * 60_000,
      );
    } catch (error: any) {
      if (!mountedRef.current) return;
      testCycleActiveRef.current = false;
      setTestCycleActive(false);
      setTestCycleBusy(false);
      setTestCycleStatus(`Testinstroom gestopt door fout: ${error?.message || 'onbekende fout'}`);
    }
  };

  const startTestCycle = () => {
    if (!testTemplateId || testTemplates.length === 0 || running) return;
    if (testCycleTimerRef.current !== null) window.clearTimeout(testCycleTimerRef.current);
    testCycleActiveRef.current = true;
    setTestCycleActive(true);
    setTestCycleResults([]);
    setTestCycleStatus('Eerste testofferte wordt nu aangemaakt.');
    void runTestCycleItem(1, {
      templateJobId: testTemplateId,
      minIntervalMinutes: testMinIntervalMinutes,
      maxIntervalMinutes: testMaxIntervalMinutes,
      offerLimit: testOfferLimit,
      startDate: startDate || undefined,
    });
  };

  const candidateJobs = jobs.filter((j) =>
    ['ongepland', 'wacht_op_info', 'uitzondering'].includes(j.planning_status)
  );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">AI Planner</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Deterministische constraint-gebaseerde planning gecombineerd met multimodale AI-analyse en lokale kennisregels.
            </p>
          </div>
          <button
            type="button"
            disabled={running || candidateJobs.length === 0}
            onClick={() => onRunBatch(simulationMode, startDate || undefined)}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#36D9AE] hover:bg-[#2cc49b] disabled:opacity-50 text-[#0B1220] text-sm font-bold"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{running ? 'Bezig met plannen...' : `Plan alle ongeplande (${candidateJobs.length})`}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <label className="font-semibold text-slate-500 mr-2">Startdatum vanaf:</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
            />
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={simulationMode}
              onChange={(e) => setSimulationMode(e.target.checked)}
              className="accent-[#36D9AE]"
            />
            <span>Voorlopige simulatie toestaan bij ontbrekende gegevens</span>
          </label>
        </div>

        {simulationMode && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Simulatiemodus actief: voorstellen worden gemarkeerd als voorlopige simulatie met expliciete aannames en nooit als bevestigde afspraak.
            </span>
          </div>
        )}
      </div>

      <PlanningEstimateCard />

      <section className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/20 p-5 space-y-4" aria-label="Automatische testoffertes">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">Automatische testinstroom</h2>
            <p className="mt-1 max-w-3xl text-xs text-slate-600 dark:text-slate-300">
              Maakt een nieuwe SIM-testofferte aan in MySQL en roept meteen de echte planner aan. Voorstellen blijven herkenbaar als test en onbevestigd; er gaan geen klantberichten uit.
            </p>
          </div>
          {testCycleActive ? (
            <button type="button" onClick={stopTestCycle} className="rounded-lg border border-rose-300 px-3.5 py-2 text-xs font-bold text-rose-700 dark:border-rose-800 dark:text-rose-300">
              Stop na huidige run
            </button>
          ) : (
            <button type="button" onClick={startTestCycle} disabled={!testTemplates.length || running} className="rounded-lg bg-[#17283E] px-3.5 py-2 text-xs font-bold text-[#36D9AE] disabled:opacity-50">
              Start testinstroom
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="grid gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Bron-testofferte
            <select value={testTemplateId} onChange={(event) => setTestTemplateId(event.target.value)} disabled={testCycleActive || !testTemplates.length} className="min-w-[260px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-[#0B1220]">
              {testTemplates.length === 0 && <option value="">Geen SIM-testoffertes beschikbaar</option>}
              {testTemplates.map((job) => <option key={job.id} value={job.id}>{job.reference_code} · {job.customer_name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Willekeurig interval vanaf (minuten)
            <input type="number" min={1} max={120} step={1} value={testMinIntervalMinutes} onChange={(event) => setTestMinIntervalMinutes(Math.max(1, Math.min(testMaxIntervalMinutes, Number(event.target.value) || 1)))} disabled={testCycleActive} className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-[#0B1220]" />
          </label>
          <label className="grid gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Tot (minuten)
            <input type="number" min={testMinIntervalMinutes} max={120} step={1} value={testMaxIntervalMinutes} onChange={(event) => setTestMaxIntervalMinutes(Math.max(testMinIntervalMinutes, Math.min(120, Number(event.target.value) || testMinIntervalMinutes)))} disabled={testCycleActive} className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-[#0B1220]" />
          </label>
          <label className="grid gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Aantal offertes
            <input type="number" min={1} max={20} step={1} value={testOfferLimit} onChange={(event) => setTestOfferLimit(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} disabled={testCycleActive} className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-[#0B1220]" />
          </label>
          <span className="pb-2 text-slate-500">Eerste offerte direct; daarna willekeurig tussen {testMinIntervalMinutes} en {testMaxIntervalMinutes} min. Automatische stop na {testOfferLimit} offertes.</span>
        </div>

        {testCycleStatus && <p role="status" className="rounded-lg border border-sky-200 bg-white/70 px-3 py-2 text-xs text-slate-700 dark:border-sky-900 dark:bg-[#0B1220] dark:text-slate-200">{testCycleStatus}</p>}
        {testCycleResults.length > 0 && (
          <ol className="space-y-2">
            {testCycleResults.map(({ sequence, job, run }) => (
              <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#111C30]">
                <div className="min-w-0 text-xs">
                  <div className="font-semibold">#{sequence} · {job.reference_code} · {run.status}</div>
                  <div className="truncate text-slate-500 dark:text-slate-400">{run.summary_text}</div>
                </div>
                <button type="button" onClick={() => onInspectRunInLive(run.id)} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold dark:border-slate-700">Bekijk echte run</button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold">
          Te plannen opdrachten ({candidateJobs.length})
        </div>
        {candidateJobs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Alle actieve opdrachten hebben al een voorstel of zijn ingepland.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {candidateJobs.map((j) => (
              <div key={j.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
                    {j.reference_code} · {j.customer_name}
                  </div>
                  <div className="text-slate-500">
                    {j.postal_code} {j.city} · Status: {JOB_STATUS_LABELS[j.planning_status]} · BU: {j.indoor_unit_count ?? 'onbekend'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => onRunSingle(j.id, simulationMode, startDate || undefined)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] font-semibold hover:bg-[#1f3552]"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Bereken voorstel</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Run History */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold">
          Recente planningsberekeningen ({runs.length})
        </div>
        {runs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Nog geen berekeningen uitgevoerd.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {runs.map((r) => (
              <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{r.summary_text}</div>
                  <div className="text-slate-400 font-mono mt-0.5">
                    {formatDateTimeBE(r.started_at)} · Status: {r.status}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectRunInLive(r.id)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:border-[#36D9AE]"
                >
                  Open in OptiGrid Live
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
