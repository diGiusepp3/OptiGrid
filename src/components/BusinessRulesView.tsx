import { ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { BusinessRule, BusinessRuleCategory } from '../types';

const CATEGORIES: BusinessRuleCategory[] = [
  'Planning',
  'Personeel',
  'Teams',
  'Capaciteit',
  'Technische vereisten',
  'Logistiek',
  'Klantcommunicatie',
  'AI-autonomie',
  'Goedkeuringen',
  'Kwaliteit',
  'Zelflerend systeem',
  'Integraties',
  'Budgetten',
  'Beveiliging',
];

const RULE_TYPE_LABELS: Record<BusinessRule['rule_type'], string> = {
  harde_beperking: 'Harde beperking',
  zachte_voorkeur: 'Zachte voorkeur',
  numeriek: 'Numerieke instelling',
  goedkeuring: 'Goedkeuringsregel',
  voorwaardelijk: 'Voorwaardelijke regel',
};

interface BusinessRulesViewProps {
  companyId: string;
  companyName: string;
}

export const BusinessRulesView: React.FC<BusinessRulesViewProps> = ({ companyId, companyName }) => {
  const [rules, setRules] = useState<BusinessRule[]>([]);
  const [activeCat, setActiveCat] = useState<BusinessRuleCategory | 'Alle'>('Alle');
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    const list = await api.getBusinessRules(companyId);
    setRules(list);
  };

  useEffect(() => {
    load();
  }, [companyId]);

  const updateRule = async (rule: BusinessRule, patch: { value?: unknown; enabled?: boolean }) => {
    setSavingId(rule.id);
    try {
      const updated = await api.updateBusinessRule(rule.id, patch);
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } finally {
      setSavingId(null);
    }
  };

  const visible = activeCat === 'Alle' ? rules : rules.filter((r) => r.category === activeCat);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">
            Bedrijfsregels & Configuratiestudio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configureer alle planningsregels voor <strong>{companyName}</strong> zonder broncode te wijzigen. AI mag goedgekeurde bedrijfsregels nooit zelfstandig aanpassen.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Category Rail */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-2 space-y-0.5">
          <button
            type="button"
            onClick={() => setActiveCat('Alle')}
            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeCat === 'Alle' ? 'bg-[#17283E] text-[#36D9AE]' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            Alle categorieën ({rules.length})
          </button>
          {CATEGORIES.map((cat) => {
            const cnt = rules.filter((r) => r.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCat(cat)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors ${
                  activeCat === cat ? 'bg-[#17283E] text-[#36D9AE] font-semibold' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <span>{cat}</span>
                <span className="font-mono text-[11px] opacity-65">{cnt}</span>
              </button>
            );
          })}
        </div>

        {/* Rules List */}
        <div className="lg:col-span-9 space-y-3">
          {visible.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#36D9AE]" />
                  <span>{rule.category}</span>
                  <span>·</span>
                  <span>{RULE_TYPE_LABELS[rule.rule_type]}</span>
                </div>
                <div className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{rule.label}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{rule.description}</div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {typeof rule.value === 'boolean' ? (
                  <button
                    type="button"
                    disabled={savingId === rule.id}
                    onClick={() => updateRule(rule, { value: !rule.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      rule.value
                        ? 'border-[#36D9AE] bg-[#36D9AE]/15 text-[#0B1220] dark:text-[#36D9AE]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {rule.value ? 'Actief (Ja)' : 'Uit (Nee)'}
                  </button>
                ) : (
                  <input
                    type="number"
                    value={Number(rule.value ?? 0)}
                    onChange={(e) => updateRule(rule, { value: Number(e.target.value) })}
                    className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-mono text-right"
                  />
                )}

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => updateRule(rule, { enabled: e.target.checked })}
                    className="accent-[#36D9AE]"
                  />
                  <span>Ingeschakeld</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
