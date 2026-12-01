import {
  ArrowRight,
  Briefcase,
  Calendar,
  Cpu,
  LayoutDashboard,
  MessageCircle,
  Play,
  Search,
  Sparkles,
  Users,
  UsersRound,
  Workflow,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Device, Job, KnowledgeItem, Team, Technician } from '../types';
import type { NavRoute } from './Sidebar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  jobs: Job[];
  technicians: Technician[];
  teams: Team[];
  devices: Device[];
  knowledge: KnowledgeItem[];
  onNavigate: (route: NavRoute) => void;
  onOpenJob: (jobId: string) => void;
  onStartPlanning: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Acties' | 'Navigatie' | 'Opdrachten' | 'Techniekers & Teams' | 'Toestellen & Kennis';
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  jobs,
  technicians,
  teams,
  devices,
  knowledge,
  onNavigate,
  onOpenJob,
  onStartPlanning,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      {
        id: 'act-plan',
        group: 'Acties',
        title: 'Start AI Planner (alle ongeplande opdrachten)',
        subtitle: 'Open OptiGrid Live en bereken voorstellen',
        icon: Play,
        onSelect: () => {
          onClose();
          onStartPlanning();
        },
      },
      {
        id: 'nav-dash',
        group: 'Navigatie',
        title: 'Dashboard',
        subtitle: 'Operationeel overzicht & capaciteit',
        icon: LayoutDashboard,
        onSelect: () => {
          onClose();
          onNavigate('dashboard');
        },
      },
      {
        id: 'nav-wf',
        group: 'Navigatie',
        title: 'Planning Workflow (Kanban)',
        subtitle: 'Werkbonnen beoordelen, advies goedkeuren & boekingslinks',
        icon: Workflow,
        onSelect: () => {
          onClose();
          onNavigate('planning-workflow');
        },
      },
      {
        id: 'nav-cal',
        group: 'Navigatie',
        title: 'Kalender & Dispatch Center',
        subtitle: 'Team- en techniekerrooster slepen en beheren',
        icon: Calendar,
        onSelect: () => {
          onClose();
          onNavigate('kalender');
        },
      },
      {
        id: 'nav-live',
        group: 'Navigatie',
        title: 'OptiGrid Live Workflow Canvas',
        subtitle: 'Interactieve workflow-stappen & kandidaatselectie',
        icon: Sparkles,
        onSelect: () => {
          onClose();
          onNavigate('optigrid-live');
        },
      },
      {
        id: 'nav-wa',
        group: 'Navigatie',
        title: 'WhatsApp Connect',
        subtitle: 'QR-sessie, toestemmingsbeleid en gesprekken',
        icon: MessageCircle,
        onSelect: () => {
          onClose();
          onNavigate('whatsapp');
        },
      },
    ];

    const jobItems: PaletteItem[] = jobs.slice(0, 25).map((j) => ({
      id: `job-${j.id}`,
      group: 'Opdrachten',
      title: `${j.reference_code} · ${j.customer_name}`,
      subtitle: `${j.postal_code} ${j.city} · ${j.planning_status}`,
      icon: Briefcase,
      onSelect: () => {
        onClose();
        onOpenJob(j.id);
      },
    }));

    const techItems: PaletteItem[] = technicians.slice(0, 15).map((t) => ({
      id: `tech-${t.id}`,
      group: 'Techniekers & Teams',
      title: t.name,
      subtitle: `${t.employment_type} · ${t.start_location || 'Geen startlocatie'}`,
      icon: Users,
      onSelect: () => {
        onClose();
        onNavigate('techniekers');
      },
    }));

    const teamItems: PaletteItem[] = teams.slice(0, 10).map((tm) => ({
      id: `team-${tm.id}`,
      group: 'Techniekers & Teams',
      title: tm.name,
      subtitle: `${tm.team_type} team · ${tm.member_ids.length} leden`,
      icon: UsersRound,
      onSelect: () => {
        onClose();
        onNavigate('teams');
      },
    }));

    const devItems: PaletteItem[] = devices.slice(0, 12).map((d) => ({
      id: `dev-${d.id}`,
      group: 'Toestellen & Kennis',
      title: `${d.brand} ${d.model}`,
      subtitle: `${d.split_type} · ${d.historical_duration_minutes ?? '—'} min`,
      icon: Cpu,
      onSelect: () => {
        onClose();
        onNavigate('toestellen');
      },
    }));

    const knowItems: PaletteItem[] = knowledge.slice(0, 8).map((k) => ({
      id: `know-${k.id}`,
      group: 'Toestellen & Kennis',
      title: k.title,
      subtitle: `${k.scope} · ${k.category}`,
      icon: Sparkles,
      onSelect: () => {
        onClose();
        onNavigate('technische-kennis');
      },
    }));

    return [...base, ...jobItems, ...techItems, ...teamItems, ...devItems, ...knowItems];
  }, [devices, jobs, knowledge, onClose, onNavigate, onOpenJob, onStartPlanning, teams, technicians]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((item) => `${item.title} ${item.subtitle} ${item.group}`.toLowerCase().includes(q))
      .slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(filtered.length - 1, prev + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered, onClose, open, selectedIndex]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E111C] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-white/10">
          <Search className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Typ een werkbon, technieker, toestel of actie..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-[#F3F5FF] placeholder:text-slate-400 dark:placeholder:text-[#758096] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto og-scrollbar p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
              Geen resultaten gevonden voor “{query}”.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.onSelect}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors ${
                    active
                      ? 'bg-[#0EA57A]/12 dark:bg-[#54E1B5]/12 text-slate-900 dark:text-[#F3F5FF]'
                      : 'text-slate-700 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#151927] border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-[#758096] truncate">
                        {item.group} · {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70 flex items-center justify-between text-[11px] text-slate-500 dark:text-[#758096]">
          <span>↑↓ navigeren · Enter openen · Esc sluiten</span>
          <span className="font-mono">OptiGrid 2.0</span>
        </div>
      </div>
    </div>
  );
};
