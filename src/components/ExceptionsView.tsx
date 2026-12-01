import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type { PlanningException } from '../types';
import { BentoCard, EmptyState, HeroCard, StatusIndicator } from './ui/OptiGridUI';

interface ExceptionsViewProps {
  companyId: string;
  onRefresh: () => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  previewExceptions?: (PlanningException & { reference_code?: string; customer_name?: string })[] | null;
}

export const ExceptionsView: React.FC<ExceptionsViewProps> = ({
  companyId,
  onRefresh,
  onOpenJobDossier,
  previewExceptions = null,
}) => {
  const [exceptions, setExceptions] = useState<
    (PlanningException & { reference_code?: string; customer_name?: string })[]
  >([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'alle' | 'open' | 'opgelost'>('open');
  const [severityFilter, setSeverityFilter] = useState<'alle' | 'hoog' | 'midden' | 'laag'>('alle');

  const load = async () => {
    if (previewExceptions) {
      setExceptions(previewExceptions);
      return;
    }
    const list = await api.getExceptions(companyId);
    setExceptions(list);
  };

  useEffect(() => {
    void load();
  }, [companyId, previewExceptions]);

  const filtered = useMemo(() => {
    return exceptions.filter((ex) => {
      if (statusFilter !== 'alle' && ex.status !== statusFilter) return false;
      if (severityFilter !== 'alle' && ex.severity !== severityFilter) return false;
      return true;
    });
  }, [exceptions, severityFilter, statusFilter]);

  const openCount = exceptions.filter((e) => e.status === 'open').length;

  return (
    <div className="space-y-6">
      <HeroCard>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-[#F46B6B]">
              <ShieldAlert className="w-4 h-4" />
              <span>Planningsuitzonderingen</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
              Beperkingen & uitzonderingsbeheer
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#A7B0C5]">
              Opdrachten waarvoor geen haalbare planning gevonden werd, gegroepeerd met de concrete blokkerende beperkingen.
            </p>
          </div>
          <StatusIndicator
            label={`${openCount} open uitzondering(en)`}
            tone={openCount > 0 ? 'danger' : 'mint'}
          />
        </div>
      </HeroCard>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#151927] border border-slate-200 dark:border-white/10">
          {([
            ['open', 'Openstaand'],
            ['opgelost', 'Opgelost'],
            ['alle', 'Alle'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === id
                  ? 'bg-white dark:bg-[#1C2132] text-[#0EA57A] dark:text-[#54E1B5]'
                  : 'text-slate-500 dark:text-[#A7B0C5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#151927] border border-slate-200 dark:border-white/10">
          {([
            ['alle', 'Alle ernstniveaus'],
            ['hoog', 'Hoog'],
            ['midden', 'Midden'],
            ['laag', 'Laag'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSeverityFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                severityFilter === id
                  ? 'bg-white dark:bg-[#1C2132] text-slate-900 dark:text-[#F3F5FF]'
                  : 'text-slate-500 dark:text-[#A7B0C5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Geen uitzonderingen binnen dit filter"
          description="Alle gecontroleerde opdrachten voldoen aan de actieve capaciteits- en veiligheidsregels."
          icon={CheckCircle2}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((ex) => (
            <BentoCard key={ex.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      ex.status === 'open' ? 'text-rose-500 dark:text-[#F46B6B]' : 'text-[#0EA57A] dark:text-[#54E1B5]'
                    }`}
                  />
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                      {ex.title}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-[#A7B0C5] mt-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenJobDossier(ex.job_id)}
                        className="hover:underline font-mono font-semibold text-[#0EA57A] dark:text-[#54E1B5]"
                      >
                        {ex.reference_code || ex.job_id} · {ex.customer_name || 'Klant'}
                      </button>{' '}
                      · {formatDateTimeBE(ex.created_at)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusIndicator
                    compact
                    label={`Ernst: ${ex.severity}`}
                    tone={ex.severity === 'hoog' ? 'danger' : ex.severity === 'midden' ? 'amber' : 'neutral'}
                  />
                  <StatusIndicator
                    compact
                    label={ex.status === 'open' ? 'Open' : 'Opgelost'}
                    tone={ex.status === 'open' ? 'danger' : 'mint'}
                  />
                </div>
              </div>

              <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-[#A7B0C5] space-y-1">
                {ex.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>

              {ex.status === 'open' ? (
                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200/70 dark:border-white/8">
                  <input
                    type="text"
                    value={notes[ex.id] || ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [ex.id]: e.target.value }))}
                    placeholder="Oplossingsnotitie (bv. technieker toegevoegd of duur aangepast)..."
                    className="flex-1 min-w-[240px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-xs text-slate-900 dark:text-[#F3F5FF]"
                  />
                  <button
                    type="button"
                    disabled={Boolean(previewExceptions)}
                    onClick={async () => {
                      await api.resolveException(ex.id, notes[ex.id] || 'Opgelost');
                      await load();
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] text-xs font-bold hover:opacity-95 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Markeer als opgelost</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-500 dark:text-[#A7B0C5] pt-2 border-t border-slate-200/70 dark:border-white/8">
                  Oplossing: {ex.resolution_notes}
                </div>
              )}
            </BentoCard>
          ))}
        </div>
      )}
    </div>
  );
};
