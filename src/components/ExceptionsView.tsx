import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type { PlanningException } from '../types';

interface ExceptionsViewProps {
  companyId: string;
  onRefresh: () => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
}

export const ExceptionsView: React.FC<ExceptionsViewProps> = ({ companyId, onRefresh, onOpenJobDossier }) => {
  const [exceptions, setExceptions] = useState<(PlanningException & { reference_code?: string; customer_name?: string })[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = async () => {
    const list = await api.getExceptions(companyId);
    setExceptions(list);
  };

  useEffect(() => {
    load();
  }, [companyId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Uitzonderingen</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Opdrachten waarvoor geen haalbare planning gevonden werd, met gedetailleerde beperkingsoorzaken.
        </p>
      </div>

      {exceptions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-12 text-center text-xs text-slate-500">
          Geen openstaande planningsuitzonderingen.
        </div>
      ) : (
        <div className="space-y-4">
          {exceptions.map((ex) => (
            <div key={ex.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${ex.status === 'open' ? 'text-rose-500' : 'text-emerald-500'}`} />
                  <div>
                    <h3 className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{ex.title}</h3>
                    <div className="text-xs text-slate-500">
                      <button type="button" onClick={() => onOpenJobDossier(ex.job_id)} className="hover:underline font-semibold text-[#17283E] dark:text-[#36D9AE]">
                        {ex.reference_code} · {ex.customer_name}
                      </button>{' '}
                      · {formatDateTimeBE(ex.created_at)}
                    </div>
                  </div>
                </div>
                <span className={`text-xs font-semibold uppercase ${ex.status === 'open' ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {ex.status}
                </span>
              </div>

              <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                {ex.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>

              {ex.status === 'open' ? (
                <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <input
                    type="text"
                    value={notes[ex.id] || ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [ex.id]: e.target.value }))}
                    placeholder="Oplossingsnotitie (bv. technieker toegevoegd of duur aangepast)..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await api.resolveException(ex.id, notes[ex.id] || 'Opgelost');
                      await load();
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Markeer als opgelost</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-500 pt-1">Oplossing: {ex.resolution_notes}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
