import {
  CheckCircle2,
  Compass,
  Play,
  ShieldAlert,
  Sparkles,
  Users,
  UsersRound,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatDateTimeBE, formatDuration, SOURCE_LABELS } from '../lib/format';
import type {
  BusinessRule,
  Job,
  KnowledgeItem,
  PlanningRun,
  Team,
  Technician,
} from '../types';
import {
  BentoCard,
  EmptyState,
  HeroCard,
  SourceReference,
  StatusIndicator,
} from './ui/OptiGridUI';

interface DecisionExplorerViewProps {
  runs: PlanningRun[];
  jobs: Job[];
  technicians: Technician[];
  teams: Team[];
  knowledge: KnowledgeItem[];
  rules: BusinessRule[];
  onOpenRunInLive: (runId: string) => void;
  onOpenJobDossier: (jobId: string) => void;
  onStartPlanning: () => void;
}

export const DecisionExplorerView: React.FC<DecisionExplorerViewProps> = ({
  runs,
  jobs,
  technicians,
  teams,
  knowledge,
  rules,
  onOpenRunInLive,
  onOpenJobDossier,
  onStartPlanning,
}) => {
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id || '');
  const [candidateFilter, setCandidateFilter] = useState<'alle' | 'geschikt' | 'uitgesloten'>('alle');

  const activeRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) || runs[0] || null,
    [runs, selectedRunId],
  );

  const activeJob = useMemo(
    () => (activeRun ? jobs.find((j) => j.id === activeRun.job_id) || null : null),
    [activeRun, jobs],
  );

  const filteredCandidates = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.candidates.filter((c) => {
      if (candidateFilter === 'geschikt') return c.eligible;
      if (candidateFilter === 'uitgesloten') return !c.eligible;
      return true;
    });
  }, [activeRun, candidateFilter]);

  const activeRules = useMemo(() => rules.filter((r) => r.enabled), [rules]);

  if (runs.length === 0) {
    return (
      <div className="space-y-6">
        <HeroCard>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-[#0EA57A] dark:text-[#54E1B5] font-semibold">
                <Compass className="w-4 h-4" />
                <span>Decision Explorer</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
                Transparante planningsbeslissingen
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#A7B0C5] max-w-2xl">
                Inspecteer exact welke techniekers en ploegen geschikt waren, welke beperkingen zijn getoetst en welke kennisregels gebruikt zijn.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartPlanning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start AI Planner</span>
            </button>
          </div>
        </HeroCard>
        <EmptyState
          title="Nog geen planningsruns beschikbaar"
          description="Zodra er een deterministische planningsrun is uitgevoerd, verschijnen hier alle kandidaatcontroles, teamcombinaties en toegepaste bedrijfsregels."
          icon={Compass}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <HeroCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5]">
              <Compass className="w-4 h-4" />
              <span>Decision Explorer · Deterministische Audit</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF]">
              Waarom OptiGrid deze ploeg en dit tijdslot voorstelt
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#A7B0C5]">
              Volledige herleidbaarheid over echte kandidaatchecks, uitsluitingsredenen, kennisbanktreffers en actieve bedrijfsregels.
            </p>
          </div>
          {activeRun && (
            <div className="flex flex-wrap items-center gap-2">
              {activeJob && (
                <button
                  type="button"
                  onClick={() => onOpenJobDossier(activeJob.id)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40"
                >
                  Open dossier {activeJob.reference_code}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenRunInLive(activeRun.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Bekijk in OptiGrid Live</span>
              </button>
            </div>
          )}
        </div>
      </HeroCard>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Run selector */}
        <BentoCard className="xl:col-span-4 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
              Recente planningsruns ({runs.length})
            </h2>
            <span className="text-[11px] font-mono text-slate-400">Selecteer</span>
          </div>
          <div className="space-y-2 max-h-[600px] overflow-y-auto og-scrollbar pr-1">
            {runs.slice(0, 20).map((run) => {
              const job = jobs.find((j) => j.id === run.job_id);
              const active = activeRun?.id === run.id;
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => setSelectedRunId(run.id)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors ${
                    active
                      ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#0EA57A]/8 dark:bg-[#54E1B5]/10'
                      : 'border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/70 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#0EA57A] dark:text-[#54E1B5]">
                      {job?.reference_code || run.job_id}
                    </span>
                    <StatusIndicator
                      compact
                      label={run.status}
                      tone={
                        run.status === 'voltooid'
                          ? 'mint'
                          : run.status === 'uitzondering' || run.status === 'mislukt'
                            ? 'danger'
                            : 'amber'
                      }
                    />
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] mt-1 truncate">
                    {job?.customer_name || 'Onbekende klant'} · {job?.city || '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] mt-1 line-clamp-2">
                    {run.summary_text}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 dark:text-[#758096] mt-1.5">
                    {formatDateTimeBE(run.started_at)}
                  </div>
                </button>
              );
            })}
          </div>
        </BentoCard>

        {/* Right: Deep inspection */}
        {activeRun && (
          <div className="xl:col-span-8 space-y-5">
            {/* Run Overview */}
            <BentoCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-[#A7B0C5]">
                    {activeJob ? `${activeJob.reference_code} · ${activeJob.customer_name}` : activeRun.job_id} · Trigger: {activeRun.trigger_source}
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F3F5FF] mt-0.5">
                    {activeRun.summary_text}
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span className="text-slate-600 dark:text-[#A7B0C5]">
                    Duur: <strong className="text-slate-900 dark:text-[#F3F5FF]">{formatDuration(activeJob?.estimated_duration_minutes ?? null)}</strong>
                  </span>
                  <span className="text-slate-600 dark:text-[#A7B0C5]">
                    Voorstellen: <strong className="text-slate-900 dark:text-[#F3F5FF]">{activeRun.proposals.length}</strong>
                  </span>
                </div>
              </div>

              {/* Workflow steps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/8">
                {activeRun.workflow_steps.map((step) => (
                  <div
                    key={step.id}
                    className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/70 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">
                        {step.label}
                      </span>
                      <StatusIndicator
                        compact
                        label={step.status}
                        tone={step.status === 'voltooid' ? 'mint' : step.status === 'geblokkeerd' ? 'amber' : 'neutral'}
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-[#A7B0C5] leading-snug">{step.detail}</p>
                    {step.source_type && <SourceReference source={step.source_type} />}
                  </div>
                ))}
              </div>
            </BentoCard>

            {/* Candidate Evaluations */}
            <BentoCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
                  <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                    Technieker-geschiktheidscontrole ({activeRun.candidates.length})
                  </h3>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#151927] border border-slate-200 dark:border-white/10">
                  {([
                    ['alle', `Alle (${activeRun.candidates.length})`],
                    ['geschikt', `Geschikt (${activeRun.candidates.filter((c) => c.eligible).length})`],
                    ['uitgesloten', `Uitgesloten (${activeRun.candidates.filter((c) => !c.eligible).length})`],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCandidateFilter(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        candidateFilter === id
                          ? 'bg-white dark:bg-[#1C2132] text-[#0EA57A] dark:text-[#54E1B5]'
                          : 'text-slate-500 dark:text-[#A7B0C5]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCandidates.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-[#A7B0C5] py-4">
                  Geen techniekers binnen dit filter in deze run.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredCandidates.map((cand) => {
                    const tech = technicians.find((t) => t.id === cand.technician_id);
                    return (
                      <div
                        key={cand.technician_id}
                        className={`rounded-xl border p-4 space-y-2.5 ${
                          cand.selected
                            ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#0EA57A]/6 dark:bg-[#54E1B5]/8'
                            : cand.eligible
                              ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927]/75'
                              : 'border-rose-200 dark:border-[#F46B6B]/25 bg-rose-50/40 dark:bg-[#F46B6B]/6'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: tech?.calendar_color || '#54E1B5' }}
                              />
                              <span className="text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">
                                {cand.technician_name}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] mt-0.5">
                              {cand.warehouse_name} · {cand.availability_label}
                              {cand.estimated_travel_minutes != null ? ` · ~${cand.estimated_travel_minutes} min reistijd` : ''}
                            </div>
                          </div>
                          <StatusIndicator
                            compact
                            label={cand.selected ? 'Gekozen' : cand.eligible ? 'Geschikt' : 'Uitgesloten'}
                            tone={cand.selected ? 'mint' : cand.eligible ? 'cyan' : 'danger'}
                          />
                        </div>

                        {cand.rejection_reasons.length > 0 && (
                          <div className="text-[11px] text-rose-700 dark:text-[#F46B6B] space-y-0.5">
                            {cand.rejection_reasons.map((r, i) => (
                              <div key={i} className="flex items-start gap-1.5">
                                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{r}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {cand.checks.length > 0 && (
                          <div className="space-y-1 pt-2 border-t border-slate-200/70 dark:border-white/8">
                            {cand.checks.map((chk, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-700 dark:text-[#A7B0C5] truncate">{chk.rule}</span>
                                <span className="inline-flex items-center gap-1 font-medium shrink-0">
                                  {chk.passed === true ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
                                  ) : chk.passed === false ? (
                                    <XCircle className="w-3.5 h-3.5 text-rose-500" />
                                  ) : (
                                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                                  )}
                                  <span className="text-slate-500 dark:text-[#758096]">{chk.detail}</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </BentoCard>

            {/* Team Combinations + Knowledge & Rule context */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <BentoCard className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <UsersRound className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF]" />
                  <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                    Getoetste ploegcombinaties ({activeRun.team_combinations.length})
                  </h3>
                </div>
                {activeRun.team_combinations.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#A7B0C5]">
                    Geen teamcombinaties berekend voor deze run (bv. ontbrekende gegevens).
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {activeRun.team_combinations.map((tc) => {
                      const teamRecord = tc.team_id ? teams.find((t) => t.id === tc.team_id) : null;
                      return (
                        <div
                          key={tc.id}
                          className={`rounded-xl border p-3.5 space-y-1.5 ${
                            tc.selected
                              ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#0EA57A]/6 dark:bg-[#54E1B5]/8'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">
                              {tc.label}
                            </span>
                            <StatusIndicator
                              compact
                              label={tc.selected ? 'Geselecteerd' : tc.feasible ? 'Haalbaar' : 'Niet haalbaar'}
                              tone={tc.selected ? 'mint' : tc.feasible ? 'cyan' : 'danger'}
                            />
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5]">
                            {tc.warehouse_name} · {teamRecord ? `Type: ${teamRecord.team_type}` : tc.team_type}
                            {tc.slot_start_iso ? ` · ${formatDateTimeBE(tc.slot_start_iso)}` : ''}
                          </div>
                          {tc.reasons.length > 0 && (
                            <div className="text-[11px] text-slate-600 dark:text-[#A7B0C5]">
                              {tc.reasons.join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </BentoCard>

              <BentoCard className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                    Kennisbank & Actieve Bedrijfsregels
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    {knowledge.length} kennis · {activeRules.length} regels
                  </span>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto og-scrollbar pr-1">
                  {activeRun.events.slice(0, 5).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/70 p-2.5 text-[11px]"
                    >
                      <div className="font-medium text-slate-900 dark:text-[#F3F5FF]">{ev.message}</div>
                      <div className="text-slate-400 dark:text-[#758096] mt-0.5">
                        {SOURCE_LABELS[ev.source_type]} · {formatDateTimeBE(ev.timestamp)}
                      </div>
                    </div>
                  ))}
                  {knowledge.slice(0, 3).map((k) => (
                    <div
                      key={k.id}
                      className="rounded-xl border border-[#54E1B5]/20 bg-[#0EA57A]/5 dark:bg-[#54E1B5]/6 p-2.5 text-[11px]"
                    >
                      <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{k.title}</div>
                      <div className="text-slate-600 dark:text-[#A7B0C5] mt-0.5">{k.answer_text}</div>
                    </div>
                  ))}
                </div>
              </BentoCard>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
