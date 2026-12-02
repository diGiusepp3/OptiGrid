import { AppWindow, Monitor, PanelsTopLeft, Save, Sparkles } from 'lucide-react';
import React from 'react';

export type WorkspaceScreens = 1 | 2 | 3;

interface WorkspaceViewProps {
  screens: WorkspaceScreens;
  saving: boolean;
  onSelectScreens: (screens: WorkspaceScreens) => void;
  onSave: () => void;
  onOpen: () => void;
  dashboard: React.ReactNode;
  calendar: React.ReactNode;
}

const OPTIONS: { value: WorkspaceScreens; title: string; detail: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 1, title: '1 scherm', detail: 'Bestaande applicatie met navigatie.', icon: Monitor },
  { value: 2, title: '2 schermen', detail: 'Kanban links · dashboard en agenda rechts.', icon: PanelsTopLeft },
  { value: 3, title: '3 schermen', detail: 'Kanban links · dashboard midden · agenda rechts.', icon: AppWindow },
];

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  screens,
  saving,
  onSelectScreens,
  onSave,
  onOpen,
  dashboard,
  calendar,
}) => (
  <div className="space-y-5">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111C30]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-[#54E1B5]">
            <Sparkles className="h-4 w-4" /> Persoonlijke werkplek
          </div>
          <h1 className="mt-1 text-xl font-bold">Kies uw schermindeling</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Uw keuze wordt veilig aan uw gebruikersaccount gekoppeld.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onSave} disabled={saving} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-white/5">
            <Save className="h-4 w-4" /> {saving ? 'Opslaan…' : 'Profiel opslaan'}
          </button>
          <button type="button" onClick={onOpen} className="inline-flex items-center gap-2 rounded-lg bg-[#36D9AE] px-4 py-2 text-sm font-bold text-[#0B1220] hover:bg-[#2cc49b]">
            <AppWindow className="h-4 w-4" /> Werkplek openen
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {OPTIONS.map(({ value, title, detail, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={screens === value}
            onClick={() => onSelectScreens(value)}
            className={`rounded-xl border p-4 text-left transition-colors ${screens === value ? 'border-emerald-500 bg-emerald-50 dark:border-[#54E1B5] dark:bg-[#54E1B5]/10' : 'border-slate-200 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500'}`}
          >
            <span className="flex items-center gap-2 font-semibold"><Icon className="h-4 w-4 text-emerald-700 dark:text-[#54E1B5]" />{title}</span>
            <span className="mt-2 block text-sm text-slate-500 dark:text-slate-400">{detail}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Vensters krijgen vaste namen en worden hergebruikt. Bij popupblokkering kiest u hierboven Werkplek openen.</p>
    </section>
    <div className="workspace-combined-grid space-y-5">
      <section>{dashboard}</section>
      <section>{calendar}</section>
    </div>
  </div>
);
