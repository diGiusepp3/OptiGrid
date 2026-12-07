import { AlertTriangle, Cpu, FlaskConical, Pause, Play, Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatDateTimeBE, JOB_STATUS_LABELS } from '../lib/format';
import type { Job, PlanningRun } from '../types';
import { api } from '../lib/api';
import { PlanningEstimateCard } from './PlanningEstimateCard';
import { BentoCard, HeroCard, StatusIndicator } from './ui/OptiGridUI';

interface AIPlannerViewProps {
  companyId: string;
  jobs: Job[];
  runs: PlanningRun[];
  running: boolean;
  onRunBatch: (simulationMode: boolean, startDate?: string) => Promise<void>;
  onRunSingle: (jobId: string, simulationMode: boolean, startDate?: string) => Promise<void>;
  onCreateTestOffer: (templateJobId: string, sequence: number, startDate?: string) => Promise<{ job: Job; run: PlanningRun }>;
  onInspectRunInLive: (runId: string) => void;
  selectedProvider?: string;
  activeRuntimeProvider?: string;
}

export const AIPlannerView: React.FC<AIPlannerViewProps> = ({
  companyId,
  jobs,
  runs,
  running,
  onRunBatch,
  onRunSingle,
  onCreateTestOffer,
  onInspectRunInLive,
  selectedProvider = 'openai',
  activeRuntimeProvider,
}) => {
  const [subTab, setSubTab] = useState<'operationeel' | 'test'>('operationeel');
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
  const [queuePaused, setQueuePaused] = useState(false);
  const [queueCount, setQueueCount] = useState(0);
  const [activeQueueJob, setActiveQueueJob] = useState<{ reference_code: string; customer_name: string } | null>(null);
  const testCycleActiveRef = useRef(false);
  const testCycleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    let active = true;
    const refreshQueue = async () => {
      try {
        const status = await api.getPlannerQueue(companyId);
        if (!active) return;
        setQueuePaused(status.paused);
        setQueueCount(status.queued.length);
        setActiveQueueJob(status.active_job_id && status.active_job_id !== 'queue'
          ? jobs.find((job) => job.id === status.active_job_id) || null
          : null);
      } catch { /* Queue status stays at its last successful read. */ }
    };
    void refreshQueue();
    const timer = window.setInterval(() => void refreshQueue(), 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [companyId, jobs]);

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
    setTestCycleStatus(
      testCycleBusy
        ? 'Stop aangevraagd; de huidige planning wordt afgemaakt.'
        : 'Testinstroom gestopt.',
    );
  };

  const runTestCycleItem = async (
    sequence: number,
    config: {
      templateJobId: string;
      minIntervalMinutes: number;
      maxIntervalMinutes: number;
      offerLimit: number;
      startDate?: string;
    },
  ) => {
    if (!testCycleActiveRef.current) return;
    setTestCycleBusy(true);
    setTestCycleStatus(
      `Testofferte ${sequence}/${config.offerLimit} wordt aangemaakt en direct door de planner verwerkt.`,
    );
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

      const intervalMinutes =
        config.minIntervalMinutes +
        Math.floor(Math.random() * (config.maxIntervalMinutes - config.minIntervalMinutes + 1));
      setTestCycleStatus(
        `Testofferte ${sequence} verwerkt. De volgende komt over ${intervalMinutes} minuut/minuten binnen.`,
      );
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

  const candidateJobs = jobs.filter((job) => job.planning_status === 'ongepland' && !job.archived);

  return (
    <div className="og-nuova-planner space-y-6">
      {/* Hero + Unified Start AI Planner */}
      <HeroCard className="og-planner-hero space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusIndicator label={`Geselecteerde provider: ${selectedProvider}`} tone="mint" compact />
              {activeRuntimeProvider && activeRuntimeProvider !== selectedProvider && (
                <StatusIndicator
                  label={`Werkelijk actief: ${activeRuntimeProvider}`}
                  tone="amber"
                  compact
                />
              )}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
              AI Planner
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#A7B0C5] max-w-2xl">
              Verwerkt één te plannen werkbon per keer. Werkbonnen die op informatie wachten blijven in de wachtrij staan tot hun antwoorden zijn opgeslagen.
            </p>
          </div>
          <button
            type="button"
            disabled={running || queuePaused || candidateJobs.length === 0}
            onClick={() => onRunBatch(simulationMode, startDate || undefined)}
            className="og-planner-primary inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] hover:opacity-95 disabled:opacity-50 text-[#080B14] text-sm font-bold shadow-sm whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{running ? 'Werkbon wordt verwerkt…' : queuePaused ? 'Wachtrij gepauzeerd' : `Volgende werkbon verwerken (${candidateJobs.length})`}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-[#111827] px-4 py-3 text-xs">
          <div className="space-y-1">
            <div className="font-semibold text-slate-800 dark:text-[#F3F5FF]">{queuePaused ? 'Verwerking gepauzeerd' : activeQueueJob ? `Actief: ${activeQueueJob.reference_code} · ${activeQueueJob.customer_name}` : 'Geen actieve werkbon'}</div>
            <div className="text-slate-500 dark:text-[#A7B0C5]">{queueCount} bon(nen) staan op Te plannen. Een actieve berekening wordt veilig afgerond voordat de pauze ingaat.</div>
          </div>
          <button type="button" disabled={running} onClick={async () => {
            const result = await api.setPlannerQueuePaused(companyId, !queuePaused);
            setQueuePaused(result.paused);
          }} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 px-3 py-2 font-semibold disabled:opacity-50">
            <Pause className="w-3.5 h-3.5" />{queuePaused ? 'Wachtrij hervatten' : 'Wachtrij pauzeren'}
          </button>
        </div>

        {/* Controls & Subtab Switch */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200/70 dark:border-white/10 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-[#A7B0C5]">
              <span className="font-semibold">Startdatum vanaf:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-[#F3F5FF]">
              <input
                type="checkbox"
                checked={simulationMode}
                onChange={(e) => setSimulationMode(e.target.checked)}
                className="accent-[#54E1B5]"
              />
              <span>Voorlopige simulatie toestaan bij ontbrekende gegevens</span>
            </label>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] p-1">
            <button
              type="button"
              onClick={() => setSubTab('operationeel')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                subTab === 'operationeel'
                  ? 'bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 text-[#0B7A5A] dark:text-[#54E1B5]'
                  : 'text-slate-500 dark:text-[#A7B0C5]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Operationele wachtrij
            </button>
            <button
              type="button"
              disabled
              title="Testinstroom blijft uitgeschakeld tot een geïsoleerde testomgeving is bevestigd."
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-400 opacity-70"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Testinstroom gepauzeerd
            </button>
          </div>
        </div>

        {simulationMode && (
          <div className="rounded-xl border border-amber-300/70 dark:border-[#F5B942]/30 bg-amber-50/70 dark:bg-[#F5B942]/10 p-3 text-xs text-amber-900 dark:text-[#F5B942] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Simulatiemodus actief: voorstellen worden gemarkeerd als voorlopige simulatie met expliciete aannames en nooit als bevestigde afspraak.
            </span>
          </div>
        )}
      </HeroCard>

      {subTab === 'test' ? (
        <BentoCard className="p-5 space-y-4 border-[#635BFF]/25 dark:border-[#8275FF]/35">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#F3F5FF]">
                  Automatische testinstroom (SIM-offertes)
                </h2>
                <StatusIndicator label="Geen echte klantcommunicatie" tone="violet" compact />
              </div>
              <p className="mt-1 max-w-3xl text-xs text-slate-600 dark:text-[#A7B0C5]">
                Maakt een nieuwe SIM-testofferte aan en roept meteen de echte planner aan. Voorstellen blijven herkenbaar als test en onbevestigd.
              </p>
            </div>
            {testCycleActive ? (
              <button
                type="button"
                onClick={stopTestCycle}
                className="rounded-xl border border-rose-400/50 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-[#F46B6B]"
              >
                Stop na huidige run
              </button>
            ) : (
              <button
                type="button"
                onClick={startTestCycle}
                disabled={!testTemplates.length || running}
                className="rounded-xl bg-[#635BFF] dark:bg-[#8275FF] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Start testinstroom
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="grid gap-1 font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Bron-testofferte
              <select
                value={testTemplateId}
                onChange={(event) => setTestTemplateId(event.target.value)}
                disabled={testCycleActive || !testTemplates.length}
                className="min-w-[260px] rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-slate-900 dark:text-[#F3F5FF]"
              >
                {testTemplates.length === 0 && <option value="">Geen SIM-testoffertes beschikbaar</option>}
                {testTemplates.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.reference_code} · {job.customer_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Interval vanaf (min)
              <input
                type="number"
                min={1}
                max={120}
                step={1}
                value={testMinIntervalMinutes}
                onChange={(event) =>
                  setTestMinIntervalMinutes(Math.max(1, Math.min(testMaxIntervalMinutes, Number(event.target.value) || 1)))
                }
                disabled={testCycleActive}
                className="w-28 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
            <label className="grid gap-1 font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Tot (min)
              <input
                type="number"
                min={testMinIntervalMinutes}
                max={120}
                step={1}
                value={testMaxIntervalMinutes}
                onChange={(event) =>
                  setTestMaxIntervalMinutes(
                    Math.max(testMinIntervalMinutes, Math.min(120, Number(event.target.value) || testMinIntervalMinutes)),
                  )
                }
                disabled={testCycleActive}
                className="w-28 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
            <label className="grid gap-1 font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Aantal offertes
              <input
                type="number"
                min={1}
                max={20}
                step={1}
                value={testOfferLimit}
                onChange={(event) => setTestOfferLimit(Math.max(1, Math.min(20, Number(event.target.value) || 1)))}
                disabled={testCycleActive}
                className="w-28 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
          </div>

          {testCycleStatus && (
            <p
              role="status"
              className="rounded-xl border border-[#36C9F5]/30 bg-[#36C9F5]/8 px-3.5 py-2.5 text-xs text-slate-800 dark:text-[#F3F5FF]"
            >
              {testCycleStatus}
            </p>
          )}
          {testCycleResults.length > 0 && (
            <ol className="space-y-2">
              {testCycleResults.map(({ sequence, job, run }) => (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927] px-3.5 py-2.5"
                >
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">
                      #{sequence} · {job.reference_code} · {run.status}
                    </div>
                    <div className="truncate text-slate-500 dark:text-[#A7B0C5]">{run.summary_text}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectRunInLive(run.id)}
                    className="rounded-lg border border-slate-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    Bekijk echte run
                  </button>
                </li>
              ))}
            </ol>
          )}
        </BentoCard>
      ) : (
        <>
          <PlanningEstimateCard />

          <BentoCard className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-[#F3F5FF]">
                Te plannen opdrachten ({candidateJobs.length})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#758096]">
                Klik “Start AI Planner” per dossier om direct in OptiGrid Live te openen
              </span>
            </div>
            {candidateJobs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
                Alle actieve opdrachten hebben al een voorstel of zijn ingepland.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/6">
                {candidateJobs.map((j) => (
                  <div
                    key={j.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02]"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">
                        <span className="font-mono text-[#0EA57A] dark:text-[#54E1B5] mr-1.5">
                          {j.reference_code}
                        </span>
                        · {j.customer_name}
                      </div>
                      <div className="text-slate-500 dark:text-[#A7B0C5] mt-0.5">
                        {j.postal_code} {j.city} · Status: {JOB_STATUS_LABELS[j.planning_status]} · BU:{' '}
                        {j.indoor_unit_count ?? 'onbekend'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => onRunSingle(j.id, simulationMode, startDate || undefined)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 border border-[#0EA57A]/30 dark:border-[#54E1B5]/35 text-[#0B7A5A] dark:text-[#54E1B5] font-semibold hover:opacity-90"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Bereken voorstel</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </>
      )}

      {/* Run History */}
      <BentoCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 font-display text-sm font-bold text-slate-900 dark:text-[#F3F5FF]">
          Recente planningsberekeningen ({runs.length})
        </div>
        {runs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
            Nog geen berekeningen uitgevoerd.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/6">
            {runs.map((r) => (
              <div key={r.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{r.summary_text}</div>
                  <div className="text-slate-400 dark:text-[#758096] font-mono mt-0.5">
                    {formatDateTimeBE(r.started_at)} · Status: {r.status}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectRunInLive(r.id)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/12 font-semibold text-slate-700 dark:text-[#F3F5FF] hover:border-[#54E1B5]/50 whitespace-nowrap"
                >
                  Open in OptiGrid Live
                </button>
              </div>
            ))}
          </div>
        )}
      </BentoCard>
    </div>
  );
};
