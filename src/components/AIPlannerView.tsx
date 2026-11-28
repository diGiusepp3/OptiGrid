import { AlertTriangle, Play, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { formatDateTimeBE, JOB_STATUS_LABELS } from '../lib/format';
import type { Job, PlanningRun } from '../types';

interface AIPlannerViewProps {
  jobs: Job[];
  runs: PlanningRun[];
  running: boolean;
  onRunBatch: (simulationMode: boolean, startDate?: string) => Promise<void>;
  onRunSingle: (jobId: string, simulationMode: boolean, startDate?: string) => Promise<void>;
  onInspectRunInLive: (runId: string) => void;
}

export const AIPlannerView: React.FC<AIPlannerViewProps> = ({
  jobs,
  runs,
  running,
  onRunBatch,
  onRunSingle,
  onInspectRunInLive,
}) => {
  const [simulationMode, setSimulationMode] = useState(false);
  const [startDate, setStartDate] = useState('');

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
              Deterministische constraint-gebaseerde planning gecombineerd met multimodale Codex CLI-analyse en lokale kennisregels.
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
