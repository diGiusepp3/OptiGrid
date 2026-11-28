import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import React from 'react';
import { formatDateTimeBE, formatEur, SOURCE_LABELS } from '../lib/format';
import type { Company, DashboardSummary } from '../types';
import type { NavRoute } from './Sidebar';

interface DashboardViewProps {
  company: Company | undefined;
  summary: DashboardSummary | null;
  loading: boolean;
  planningRunning: boolean;
  onStartPlanning: () => void;
  onNavigate: (route: NavRoute) => void;
  onQuickAction: (action: 'new-tech' | 'new-job' | 'new-device' | 'analyze-photos' | 'import-csv' | 'open-live') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  company,
  summary,
  loading,
  planningRunning,
  onStartPlanning,
  onNavigate,
  onQuickAction,
}) => {
  const aiStatus = planningRunning ? 'bezig' : summary?.ai_status || 'gereed';

  const statusMeta = {
    gereed: {
      label: 'Gereed / Voltooid',
      desc: 'Geen lopende berekeningen. Klaar om nieuwe of ongeplande opdrachten te optimaliseren.',
      color: 'text-emerald-700 dark:text-[#36D9AE]',
      border: 'border-emerald-200 dark:border-[#36D9AE]/30',
      bg: 'bg-emerald-50/70 dark:bg-[#36D9AE]/10',
      icon: CheckCircle2,
    },
    bezig: {
      label: 'AI is bezig',
      desc: 'Beperkingen, competenties, reistijden en ploegcombinaties worden doorgerekend.',
      color: 'text-sky-700 dark:text-sky-300',
      border: 'border-sky-200 dark:border-sky-500/30',
      bg: 'bg-sky-50/70 dark:bg-sky-500/10',
      icon: Loader2,
    },
    wacht_op_info: {
      label: 'Wacht op informatie',
      desc: 'Er staan openstaande AI-vragen klaar voor bevestiging door een expert.',
      color: 'text-amber-700 dark:text-amber-300',
      border: 'border-amber-200 dark:border-amber-500/30',
      bg: 'bg-amber-50/70 dark:bg-amber-500/10',
      icon: Clock,
    },
    uitzondering: {
      label: 'Uitzondering gedetecteerd',
      desc: 'Minstens één opdracht kon niet haalbaar ingepland worden en vraagt manuele opvolging.',
      color: 'text-rose-700 dark:text-rose-300',
      border: 'border-rose-200 dark:border-rose-500/30',
      bg: 'bg-rose-50/70 dark:bg-rose-500/10',
      icon: AlertTriangle,
    },
  }[aiStatus];

  const StatusIcon = statusMeta.icon;

  return (
    <div className="space-y-8">
      {/* Hero Mission Control Header */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{company?.name || 'Werkruimte'}</span>
              <span aria-hidden="true">·</span>
              <span>{company?.sector || 'HVAC en airco-installaties'}</span>
              <span aria-hidden="true">·</span>
              <span>Europe/Brussels</span>
            </div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-[#0B1220] dark:text-[#F0F5F9]">
              Planningscentrum
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Combineer werffoto’s, toestelspecificaties, techniekercompetenties en bedrijfsregels tot realistische, conflict-vrije installatievoorstellen.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onStartPlanning}
              disabled={planningRunning || loading}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#36D9AE] hover:bg-[#2cc49b] disabled:opacity-60 text-[#0B1220] font-display font-bold text-sm tracking-tight transition-colors cursor-pointer whitespace-nowrap"
            >
              {planningRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{planningRunning ? 'Planning berekenen...' : 'Start intelligente planning'}</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAction('open-live')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17283E]/70 hover:bg-slate-50 dark:hover:bg-[#17283E] text-[#0B1220] dark:text-[#F0F5F9] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Activity className="w-4 h-4 text-[#36D9AE]" />
              <span>Open OptiGrid Live</span>
            </button>
          </div>
        </div>

        {/* AI Operational Status Bar */}
        <div className={`mt-6 rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${statusMeta.border} ${statusMeta.bg}`}>
          <div className="flex items-center gap-3">
            <StatusIcon className={`w-4 h-4 shrink-0 ${statusMeta.color} ${aiStatus === 'bezig' ? 'animate-spin' : ''}`} />
            <div className="text-sm">
              <span className={`font-semibold ${statusMeta.color}`}>{statusMeta.label}</span>
              <span className="mx-2 text-slate-400">·</span>
              <span className="text-slate-700 dark:text-slate-300">{statusMeta.desc}</span>
            </div>
          </div>
          {summary?.latest_run && (
            <button
              type="button"
              onClick={() => onNavigate('optigrid-live')}
              className="text-xs font-semibold text-[#17283E] dark:text-[#36D9AE] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Laatste run bekijken</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          Snelle acties
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { id: 'new-tech' as const, label: 'Nieuwe technieker', icon: Users },
            { id: 'new-job' as const, label: 'Nieuwe opdracht', icon: Plus },
            { id: 'new-device' as const, label: 'Toestel toevoegen', icon: Cpu },
            { id: 'analyze-photos' as const, label: "Foto's analyseren", icon: Camera },
            { id: 'import-csv' as const, label: 'CSV importeren', icon: FileSpreadsheet },
            { id: 'open-live' as const, label: 'Open OptiGrid Live', icon: Activity },
          ].map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                onClick={() => onQuickAction(qa.id)}
                className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] hover:border-[#36D9AE]/70 dark:hover:border-[#36D9AE]/50 text-left text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#17283E] dark:text-[#36D9AE] shrink-0" />
                <span className="truncate">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Real Operational Metrics Grid (no invented statistics) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          {
            label: 'Ongeplande opdrachten',
            value: summary?.unplanned_jobs ?? 0,
            sub: `${summary?.waiting_info_jobs ?? 0} wachtend op info`,
            onClick: () => onNavigate('opdrachten'),
          },
          {
            label: 'Geplande opdrachten',
            value: summary?.planned_jobs ?? 0,
            sub: 'Voorstel / gereserveerd / bevestigd',
            onClick: () => onNavigate('kalender'),
          },
          {
            label: 'Beschikbare techniekers',
            value: summary?.available_technicians ?? 0,
            sub: `${summary?.knowledge_stats.teams ?? 0} ploeg(en)`,
            onClick: () => onNavigate('techniekers'),
          },
          {
            label: 'Dagcapaciteit',
            value: `${summary?.total_daily_capacity_hours ?? 0} u`,
            sub: 'Gezamenlijke capaciteit/dag',
            onClick: () => onNavigate('kalender'),
          },
          {
            label: 'Openstaande AI-vragen',
            value: summary?.open_ai_questions ?? 0,
            sub: 'Wachtend op expertantwoord',
            onClick: () => onNavigate('ai-vragen'),
            highlight: (summary?.open_ai_questions ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : undefined,
          },
          {
            label: 'Planningsuitzonderingen',
            value: summary?.open_exceptions ?? 0,
            sub: 'Manuele controle vereist',
            onClick: () => onNavigate('uitzonderingen'),
            highlight: (summary?.open_exceptions ?? 0) > 0 ? 'text-rose-600 dark:text-rose-400' : undefined,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
            <div className={`mt-2 font-display text-2xl font-bold tabular-nums ${kpi.highlight || 'text-[#0B1220] dark:text-[#F0F5F9]'}`}>
              {loading ? '—' : kpi.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">{kpi.sub}</div>
          </button>
        ))}
      </div>

      {/* Onboarding hint when clean FavorCool workspace has 0 technicians, 0 jobs, or incomplete boss onboarding */}
      {summary &&
        (!company?.onboarding_completed ||
          summary.knowledge_stats.technicians === 0 ||
          (summary.unplanned_jobs === 0 && summary.planned_jobs === 0)) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">
                  Werkruimte {company?.name} is klaar voor uw bedrijfsinrichting
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Doorloop de begeleide bedrijfs-onboarding voor zaakvoerders of voeg rechtstreeks uw techniekers, toestellen en eerste opdracht toe.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {!company?.onboarding_completed && (
                  <button
                    type="button"
                    onClick={() => onNavigate('onboarding')}
                    className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold hover:bg-[#2cc49b] transition-colors"
                  >
                    Start bedrijfs-onboarding
                  </button>
                )}
                {summary.knowledge_stats.technicians === 0 && (
                  <button
                    type="button"
                    onClick={() => onQuickAction('new-tech')}
                    className="px-4 py-2 rounded-lg bg-[#17283E] text-[#F0F5F9] text-xs font-semibold hover:bg-[#1f3552] transition-colors"
                  >
                    + Technieker toevoegen
                  </button>
                )}
                {summary.knowledge_stats.devices === 0 && (
                  <button
                    type="button"
                    onClick={() => onQuickAction('new-device')}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    + Toestel toevoegen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onQuickAction('new-job')}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:border-[#36D9AE] transition-colors"
                >
                  + Eerste opdracht aanmaken
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Lower 3-column operational overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Knowledge Base Status */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9]">Status kennisbanken</h2>
            <button
              type="button"
              onClick={() => onNavigate('technische-kennis')}
              className="text-xs font-medium text-[#17283E] dark:text-[#36D9AE] hover:underline"
            >
              Beheren
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
            {[
              { label: 'Techniekers', count: summary?.knowledge_stats.technicians ?? 0, route: 'techniekers' as NavRoute },
              { label: 'Teams & ploegen', count: summary?.knowledge_stats.teams ?? 0, route: 'teams' as NavRoute },
              { label: 'Toestellen', count: summary?.knowledge_stats.devices ?? 0, route: 'toestellen' as NavRoute },
              { label: 'Magazijnen', count: summary?.knowledge_stats.warehouses ?? 0, route: 'magazijnen' as NavRoute },
              { label: 'Voertuigen & gereedschap', count: (summary?.knowledge_stats.vehicles ?? 0) + (summary?.knowledge_stats.tools ?? 0), route: 'voertuigen' as NavRoute },
              { label: 'Geleerde kennisregels', count: summary?.knowledge_stats.knowledge_items ?? 0, route: 'technische-kennis' as NavRoute },
            ].map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigate(row.route)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-[#17283E] dark:hover:text-[#36D9AE] transition-colors"
              >
                <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                <span className="font-mono font-semibold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">{row.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* AI API Costs & Self-learning */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9]">AI API-kosten & hergebruik</h2>
            <button
              type="button"
              onClick={() => onNavigate('zelflerend-systeem')}
              className="text-xs font-medium text-[#17283E] dark:text-[#36D9AE] hover:underline"
            >
              Details
            </button>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">Verbruik deze maand</span>
                <span className="font-display text-xl font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
                  {formatEur(summary?.ai_costs.month_eur ?? 0)}
                </span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#36D9AE] rounded-full transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      summary?.ai_costs.monthly_budget_eur
                        ? (summary.ai_costs.month_eur / summary.ai_costs.monthly_budget_eur) * 100
                        : 0
                    )}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Gem. per opdracht: {formatEur(summary?.ai_costs.avg_cost_per_job_eur ?? 0)}</span>
                <span>Budget: {formatEur(summary?.ai_costs.monthly_budget_eur ?? 25)}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Codex CLI / AI-calls</div>
                <div className="font-mono font-semibold tabular-nums text-[#0B1220] dark:text-[#F0F5F9] mt-0.5">
                  {summary?.ai_costs.codex_calls ?? 0}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Lokaal / Cache hits</div>
                <div className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-[#36D9AE] mt-0.5">
                  {summary?.ai_costs.local_hits ?? 0}
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2 pt-1">
              <Bot className="w-4 h-4 text-[#36D9AE] shrink-0 mt-0.5" />
              <span>OptiGrid raadpleegt eerst lokale kennis, cache en deterministische regels vóór Codex CLI of een lokaal model.</span>
            </div>
          </div>
        </div>

        {/* Recent AI Activity */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9]">Recente activiteit</h2>
            <button
              type="button"
              onClick={() => onNavigate('activiteitenlog')}
              className="text-xs font-medium text-[#17283E] dark:text-[#36D9AE] hover:underline"
            >
              Volledig logboek
            </button>
          </div>
          {!summary?.recent_activity?.length ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nog geen recente activiteiten geregistreerd.
            </div>
          ) : (
            <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
              {summary.recent_activity.slice(0, 7).map((act) => (
                <div key={act.id} className="text-xs border-b border-slate-100 dark:border-slate-800/70 pb-2.5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9] truncate">{act.action}</span>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {formatDateTimeBE(act.created_at)}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">{act.details}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {act.actor} · {SOURCE_LABELS[act.source_type] || act.source_type}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
