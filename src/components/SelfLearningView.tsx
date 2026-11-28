import { Bot, Database, DollarSign, Layers } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE, formatEur, SOURCE_LABELS } from '../lib/format';

interface SelfLearningViewProps {
  companyId: string;
}

export const SelfLearningView: React.FC<SelfLearningViewProps> = ({ companyId }) => {
  const [metrics, setMetrics] = useState<any>(null);

  useEffect(() => {
    api.getSelfLearningMetrics(companyId).then(setMetrics).catch(() => {});
  }, [companyId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Zelflerend systeem & API-kosten</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Gemeten hergebruik van lokale kennis, bestandshash-caching en deterministische regels versus Codex CLI of lokale modelaanroepen.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Gemeten totale AI-kost</span>
            <DollarSign className="w-4 h-4 text-[#36D9AE]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
            {formatEur(metrics?.total_cost_eur ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cache-entries & hits</span>
            <Database className="w-4 h-4 text-[#36D9AE]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
            {metrics?.cache_entries ?? 0} <span className="text-sm font-normal text-slate-500">({metrics?.total_cache_hits ?? 0} hits)</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Geleerde kennisregels</span>
            <Bot className="w-4 h-4 text-[#36D9AE]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
            {metrics?.knowledge_count ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Externe AI vs lokale kennis en cache</span>
            <Layers className="w-4 h-4 text-[#36D9AE]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
            {(metrics?.by_source?.codex_cli ?? 0) + (metrics?.by_source?.openai_api ?? 0)} /{' '}
            {(metrics?.by_source?.lokale_kennis ?? 0) +
              (metrics?.by_source?.gevalideerde_analyse ?? 0) +
              (metrics?.by_source?.deterministische_regels ?? 0)}
          </div>
        </div>
      </div>

      {/* Breakdown by source */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5">
        <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9] mb-4">Hergebruik per bron</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {[
            ['lokale_kennis', 'Lokale kennis'],
            ['gevalideerde_analyse', 'Eerdere gevalideerde analyse'],
            ['deterministische_regels', 'Deterministische regels'],
            ['codex_cli', 'Codex CLI'],
            ['openai_api', 'OpenAI API'],
            ['handmatige_invoer', 'Handmatige invoer'],
          ].map(([k, label]) => (
            <div key={k} className="rounded-lg bg-slate-50 dark:bg-[#0B1220] border border-slate-100 dark:border-slate-800 p-3">
              <div className="text-slate-500">{label}</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">{metrics?.by_source?.[k] ?? 0}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Measured Usage Log */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold">
          Gemeten verwerkingshistoriek
        </div>
        {!metrics?.usage?.length ? (
          <div className="p-8 text-center text-xs text-slate-500">Nog geen AI- of planningsverwerkingen geregistreerd.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1728] text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Tijdstip</th>
                  <th className="py-2.5 px-4 font-semibold">Bewerking</th>
                  <th className="py-2.5 px-4 font-semibold">Bron</th>
                  <th className="py-2.5 px-4 font-semibold">Model / Engine</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Tokens</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Kost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.usage.map((u: any) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{formatDateTimeBE(u.created_at)}</td>
                    <td className="py-2.5 px-4 font-medium">{u.operation}</td>
                    <td className="py-2.5 px-4">{SOURCE_LABELS[u.source_type as keyof typeof SOURCE_LABELS] || u.source_type}</td>
                    <td className="py-2.5 px-4 font-mono">{u.model}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {u.input_tokens + u.output_tokens}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatEur(u.estimated_cost_eur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
