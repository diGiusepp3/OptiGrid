import { AlertTriangle, ArrowRight, Bot, HelpCircle, Send, Sparkles, X } from 'lucide-react';
import React, { useState } from 'react';
import { FAVORCOOL_WEEKLY_CAPACITY_MAX_HOURS } from '../lib/capacity';
import type { DashboardSummary, Job, WorkflowJob } from '../types';
import { AIOrb, type AIOrbStatus } from './AIOrb';
import type { NavRoute } from './Sidebar';

interface CopilotPanelProps {
  open: boolean;
  onClose: () => void;
  summary: DashboardSummary | null;
  jobs: Job[];
  workflowJobs: WorkflowJob[];
  activeProvider: string;
  reducedMotion: boolean;
  onNavigate: (route: NavRoute) => void;
  onStartPlanner: () => void;
}

interface CopilotEntry {
  id: string;
  role: 'user' | 'system';
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  open,
  onClose,
  summary,
  jobs,
  workflowJobs,
  activeProvider,
  reducedMotion,
  onNavigate,
  onStartPlanner,
}) => {
  const [input, setInput] = useState('');
  const [entries, setEntries] = useState<CopilotEntry[]>([]);

  if (!open) return null;

  const orbStatus: AIOrbStatus =
    summary?.ai_status === 'bezig'
      ? 'bezig'
      : summary?.ai_status === 'uitzondering'
        ? 'uitzondering'
        : summary?.ai_status === 'wacht_op_info'
          ? 'wacht_op_info'
          : 'gereed';

  const pendingAdvice = workflowJobs.filter(
    (w) => w.workflow_status === 'ai_planner' && w.latest_advice_status === 'pending',
  );
  const missingPhotoJobs = workflowJobs.filter((w) =>
    w.missing_information.some((m) => m.toLowerCase().includes('werffoto')),
  );

  const inspectLocalWorkspace = (prompt: string) => {
    const q = prompt.trim().toLowerCase();
    let answer = '';
    let actionLabel: string | undefined;
    let onAction: (() => void) | undefined;

    if (q.includes('wacht') || q.includes('advies') || q.includes('goedkeur')) {
      answer =
        pendingAdvice.length > 0
          ? `Er staan momenteel ${pendingAdvice.length} werkbons met een open planningsadvies klaar in de kolom AI Planner: ${pendingAdvice
              .slice(0, 3)
              .map((w) => w.reference_code)
              .join(', ')}.`
          : 'Er wachten momenteel geen open planningsadviezen op goedkeuring in AI Planner.';
      actionLabel = 'Open Planning Workflow';
      onAction = () => onNavigate('planning-workflow');
    } else if (q.includes('foto') || q.includes('blokkeer') || q.includes('uitzondering')) {
      answer = `Actuele dossiercontrole: ${missingPhotoJobs.length} dossier(s) missen nog een werffoto, ${summary?.open_ai_questions ?? 0} AI-vraag/vragen staan open en ${summary?.open_exceptions ?? 0} uitzondering(en) vragen aandacht.`;
      actionLabel = missingPhotoJobs.length > 0 ? 'Bekijk Werkbonnen' : 'Open Uitzonderingen';
      onAction = () => onNavigate(missingPhotoJobs.length > 0 ? 'planning-workflow' : 'uitzonderingen');
    } else if (q.includes('capaciteit') || q.includes('technieker')) {
      answer = `Roostercapaciteit volgens de actieve kennisbank: ${summary?.available_technicians ?? 0} techniekers met ${summary?.total_daily_capacity_hours ?? 0} persoonsuren per dag. Voor de weekplanning geldt daarnaast het opgegeven bedrijfsmaximum van ${FAVORCOOL_WEEKLY_CAPACITY_MAX_HOURS} uur per week; dat is een andere tijdsbasis. ${summary?.unplanned_jobs ?? 0} opdrachten zijn nog ongepland.`;
      actionLabel = 'Open Kalender';
      onAction = () => onNavigate('kalender');
    } else {
      answer = `Werkruimteoverzicht: ${jobs.length} actieve opdrachten (${summary?.unplanned_jobs ?? 0} ongepland, ${summary?.planned_jobs ?? 0} ingepland). Actieve AI-providerinstelling: ${activeProvider}. Voor vrije chat-orkestratie wacht deze Copilot op de n8n Copilot-webhook.`;
      actionLabel = 'Start AI Planner';
      onAction = onStartPlanner;
    }

    setEntries((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: prompt },
      { id: `s-${Date.now() + 1}`, role: 'system', text: answer, actionLabel, onAction },
    ]);
  };

  return (
    <aside className="w-80 xl:w-96 shrink-0 border-l border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0E111C]/95 backdrop-blur-xl flex flex-col h-[calc(100vh-4rem)] sticky top-16 z-20">
      <div className="p-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Bot className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF]" />
          <div>
            <div className="font-display font-bold text-xs text-slate-900 dark:text-[#F3F5FF]">
              OptiGrid Copilot
            </div>
            <div className="text-[10px] text-slate-500 dark:text-[#758096]">
              Werkruimte-inspectie · Provider: {activeProvider}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Copilot sluiten"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto og-scrollbar p-4 space-y-4">
        {/* Orb + live summary */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#151927]/80 p-4 space-y-3">
          <AIOrb
            status={orbStatus}
            size="sm"
            reducedMotion={reducedMotion}
            label="Deterministische & AI-assistentie"
            sublabel={`${pendingAdvice.length} advies(en) wachtend · ${summary?.open_exceptions ?? 0} uitzonderingen`}
          />
          <p className="text-[11px] text-slate-500 dark:text-[#A7B0C5] leading-relaxed">
            Deze assistent raadpleegt rechtstreeks uw echte OptiGrid-cijfers zonder verborgen AI-aanroepen. Vrije n8n Copilot-gesprekken vereisen een gekoppeld Copilot-eindpunt.
          </p>
        </div>

        {/* Quick prompts */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-[#758096]">
            Snelle controles
          </div>
          {[
            'Welke adviezen wachten op goedkeuring?',
            'Welke dossiers blokkeren door ontbrekende foto of vragen?',
            'Hoeveel techniekercapaciteit is er beschikbaar?',
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => inspectLocalWorkspace(prompt)}
              className="w-full text-left px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40 text-xs text-slate-700 dark:text-[#F3F5FF] transition-colors flex items-center justify-between gap-2"
            >
              <span className="truncate">{prompt}</span>
              <Sparkles className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5] shrink-0" />
            </button>
          ))}
        </div>

        {/* Live attention alerts */}
        {(pendingAdvice.length > 0 || (summary?.open_ai_questions ?? 0) > 0 || (summary?.open_exceptions ?? 0) > 0) && (
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-[#758096]">
              Directe aandacht
            </div>
            {pendingAdvice.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('planning-workflow')}
                className="w-full p-2.5 rounded-xl border border-[#54E1B5]/30 bg-[#54E1B5]/8 text-left text-xs flex items-center justify-between"
              >
                <span className="font-medium text-slate-900 dark:text-[#F3F5FF]">
                  {pendingAdvice.length} planningsadvies te beoordelen
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
              </button>
            )}
            {(summary?.open_ai_questions ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('ai-vragen')}
                className="w-full p-2.5 rounded-xl border border-amber-400/30 bg-amber-500/8 text-left text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-[#F3F5FF]">
                  <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                  {summary?.open_ai_questions} open AI-vraag/vragen
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-amber-500" />
              </button>
            )}
            {(summary?.open_exceptions ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('uitzonderingen')}
                className="w-full p-2.5 rounded-xl border border-rose-400/30 bg-rose-500/8 text-left text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-[#F3F5FF]">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                  {summary?.open_exceptions} open uitzondering(en)
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-rose-500" />
              </button>
            )}
          </div>
        )}

        {/* Transcript */}
        {entries.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
            {entries.map((e) => (
              <div
                key={e.id}
                className={`rounded-xl p-3 text-xs ${
                  e.role === 'user'
                    ? 'bg-[#635BFF]/12 text-slate-900 dark:text-[#F3F5FF] ml-4'
                    : 'bg-slate-100 dark:bg-[#151927] text-slate-700 dark:text-[#A7B0C5] mr-2 border border-slate-200/80 dark:border-white/8'
                }`}
              >
                <p className="leading-relaxed">{e.text}</p>
                {e.actionLabel && e.onAction && (
                  <button
                    type="button"
                    onClick={e.onAction}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
                  >
                    <span>{e.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim()) return;
          inspectLocalWorkspace(input);
          setInput('');
        }}
        className="p-3 border-t border-slate-200 dark:border-white/10 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Vraag dossier- of capaciteitsstatus..."
          className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-xs text-slate-900 dark:text-[#F3F5FF] placeholder:text-slate-400 dark:placeholder:text-[#758096] focus:outline-none focus:ring-2 focus:ring-[#54E1B5]/40"
        />
        <button
          type="submit"
          aria-label="Controle uitvoeren"
          className="p-2 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] hover:opacity-90"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
};
