import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  FileSpreadsheet,
  GitBranch,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LogOut,
  Map,
  MessageCircle,
  Moon,
  Network,
  Plug,
  Radar,
  Rocket,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Truck,
  Users,
  UsersRound,
  Warehouse as WarehouseIcon,
  Workflow,
  Wrench,
} from 'lucide-react';
import React from 'react';
import type { Company } from '../types';
import { OptiGridLogo } from './OptiGridLogo';

export type NavRoute =
  | 'dashboard'
  | 'ai-planner'
  | 'kalender'
  | 'opdrachten'
  | 'planning-workflow'
  | 'uitzonderingen'
  | 'mission-control'
  | 'techniekers'
  | 'teams'
  | 'toestellen'
  | 'magazijnen'
  | 'voertuigen'
  | 'gereedschappen'
  | 'technische-kennis'
  | 'knowledge-network'
  | 'optigrid-live'
  | 'test-lab'
  | 'decision-explorer'
  | 'ai-runtime'
  | 'model-factory'
  | 'whatsapp'
  | 'dispatch-map'
  | 'digital-twin'
  | 'ai-vragen'
  | 'zelflerend-systeem'
  | 'bedrijven'
  | 'bedrijfsregels'
  | 'importcentrum'
  | 'integraties'
  | 'ai-instellingen'
  | 'activiteitenlog'
  | 'onboarding'
  | 'workspace'
  | 'docs';

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  companies: Company[];
  activeCompanyId: string;
  onSelectCompany: (id: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  openQuestionsCount: number;
  openExceptionsCount: number;
  isPlatformAdmin: boolean;
  onLogout: () => void;
  previewMode?: boolean;
}

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
  isConcept?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  companies,
  activeCompanyId,
  onSelectCompany,
  darkMode,
  onToggleDarkMode,
  openQuestionsCount,
  openExceptionsCount,
  isPlatformAdmin,
  onLogout,
  previewMode = false,
}) => {
  const sections: NavSection[] = [
    {
      title: 'Werkruimte',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'workspace', label: 'Werkplek', icon: Layers },
        { id: 'planning-workflow', label: 'Planning Workflow', icon: Workflow },
        { id: 'kalender', label: 'Kalender', icon: Calendar },
        { id: 'opdrachten', label: 'Opdrachten', icon: Briefcase },
        { id: 'ai-planner', label: 'AI Planner', icon: Sparkles },
        { id: 'uitzonderingen', label: 'Uitzonderingen', icon: AlertTriangle, badgeCount: openExceptionsCount },
        { id: 'mission-control', label: 'Mission Control', icon: Radar },
      ],
    },
    {
      title: 'Intelligentie',
      items: [
        { id: 'optigrid-live', label: 'OptiGrid Live', icon: Activity },
        { id: 'test-lab', label: 'Test Lab', icon: ShieldCheck },
        { id: 'decision-explorer', label: 'Decision Explorer', icon: Compass },
        { id: 'ai-vragen', label: 'AI Vragen', icon: HelpCircle, badgeCount: openQuestionsCount },
        { id: 'zelflerend-systeem', label: 'Zelflerend systeem', icon: Bot },
        { id: 'ai-runtime', label: 'AI Runtime', icon: Cpu, isConcept: true },
        { id: 'model-factory', label: 'Model Factory', icon: GitBranch, isConcept: true },
      ],
    },
    {
      title: 'Kennisbanken',
      items: [
        { id: 'techniekers', label: 'Techniekers', icon: Users },
        { id: 'teams', label: 'Teams', icon: UsersRound },
        { id: 'toestellen', label: 'Toestellen', icon: Cpu },
        { id: 'magazijnen', label: 'Magazijnen', icon: WarehouseIcon },
        { id: 'voertuigen', label: 'Voertuigen', icon: Truck },
        { id: 'gereedschappen', label: 'Gereedschappen', icon: Wrench },
        { id: 'technische-kennis', label: 'Technische kennis', icon: BookOpen },
        { id: 'knowledge-network', label: 'Knowledge Network', icon: Network, isConcept: true },
      ],
    },
    {
      title: 'Communicatie & Ruimte',
      items: [
        { id: 'whatsapp', label: 'WhatsApp Connect', icon: MessageCircle },
        { id: 'dispatch-map', label: 'Dispatch Map', icon: Map, isConcept: true },
        { id: 'digital-twin', label: 'Digital Twin', icon: Layers, isConcept: true },
      ],
    },
    {
      title: 'Beheer',
      items: [
        { id: 'onboarding', label: 'Bedrijfs-onboarding', icon: Rocket },
        { id: 'bedrijven', label: 'Bedrijven', icon: Building2 },
        { id: 'bedrijfsregels', label: 'Bedrijfsregels', icon: ShieldCheck },
        { id: 'importcentrum', label: 'Importcentrum', icon: FileSpreadsheet },
        { id: 'integraties', label: 'Integraties', icon: Plug },
        { id: 'ai-instellingen', label: 'AI-instellingen', icon: Sliders },
        { id: 'activiteitenlog', label: 'Activiteitenlog', icon: Activity },
        { id: 'docs', label: 'Documentatie', icon: BookOpen },
      ],
    },
  ];

  const visibleSections = isPlatformAdmin
    ? sections
    : sections.map((section) => ({
        ...section,
        items: section.items.filter((item) => item.id !== 'bedrijven' && item.id !== 'onboarding'),
      }));
  const activeCompany = companies.find((c) => c.id === activeCompanyId);

  return (
    <aside
      className={`flex flex-col shrink-0 border-r border-slate-200/80 dark:border-white/8 bg-white/95 dark:bg-[#080B14] transition-all duration-200 ${
        collapsed ? 'w-[72px]' : 'w-[264px]'
      } h-screen sticky top-0 z-30`}
    >
      {/* Top logo + collapse button */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200/80 dark:border-white/8">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="text-left focus-visible:outline-2 focus-visible:outline-[#54E1B5] rounded-lg"
        >
          <OptiGridLogo collapsed={collapsed} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Zijbalk uitklappen' : 'Zijbalk inklappen'}
          className="p-1.5 rounded-lg text-slate-500 dark:text-[#A7B0C5] hover:text-slate-900 dark:hover:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/6 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Company selector */}
      {!collapsed ? (
        <div className="px-3.5 py-3 border-b border-slate-200/80 dark:border-white/8">
          <div className="flex items-center justify-between px-1 mb-1.5">
            <label htmlFor="company-selector" className="text-[11px] font-medium text-slate-500 dark:text-[#758096]">
              Werkomgeving
            </label>
            {previewMode && (
              <span className="text-[10px] font-mono font-semibold text-[#635BFF] dark:text-[#8275FF]">
                VOORBEELD
              </span>
            )}
          </div>
          <div className="relative">
            <select
              id="company-selector"
              value={activeCompanyId}
              onChange={(e) => onSelectCompany(e.target.value)}
              disabled={!isPlatformAdmin}
              className="w-full appearance-none rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 pr-8 text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] focus:outline-none focus:ring-2 focus:ring-[#54E1B5]/50 cursor-pointer"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
          {activeCompany && (
            <div className="mt-1.5 px-1 text-[11px] text-slate-500 dark:text-[#758096] truncate">
              {activeCompany.is_demo
                ? 'Pilotomgeving · FavorCool data'
                : `${activeCompany.sector} · max ${activeCompany.max_indoor_units} BU`}
            </div>
          )}
        </div>
      ) : (
        <div
          className="py-3 flex justify-center border-b border-slate-200/80 dark:border-white/8"
          title={activeCompany?.name || 'Bedrijf'}
        >
          <div className="w-9 h-9 rounded-xl bg-[#151927] border border-[#54E1B5]/30 text-[#54E1B5] flex items-center justify-center font-display font-bold text-xs">
            {(activeCompany?.name || 'FC').slice(0, 2).toUpperCase()}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="og-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-5">
        {visibleSections.map((section) => (
          <div key={section.title}>
            {!collapsed && (
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 dark:text-[#758096] uppercase">
                {section.title}
              </div>
            )}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[#0EA57A]/12 dark:bg-[#54E1B5]/12 text-[#0B7A5A] dark:text-[#54E1B5] border border-[#0EA57A]/25 dark:border-[#54E1B5]/30'
                        : 'border border-transparent text-slate-600 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-[#F3F5FF]'
                    } ${collapsed ? 'justify-center px-0' : ''}`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#0EA57A] dark:text-[#54E1B5]' : 'text-slate-400 dark:text-[#758096]'
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left truncate">{item.label}</span>
                        {item.isConcept && (
                          <span className="text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/8 text-slate-500 dark:text-[#758096]">
                            Concept
                          </span>
                        )}
                        {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                          <span
                            className={`text-[11px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                              active
                                ? 'bg-[#0EA57A]/20 dark:bg-[#54E1B5]/20 text-[#0B7A5A] dark:text-[#54E1B5]'
                                : 'bg-amber-500/15 text-amber-700 dark:text-[#F5B942]'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom utilities */}
      <div className="p-3 border-t border-slate-200/80 dark:border-white/8 space-y-1.5">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors ${
            collapsed ? 'justify-center px-0' : ''
          }`}
          title={darkMode ? 'Schakel naar lichte modus' : 'Schakel naar donkere modus'}
        >
          {darkMode ? (
            <Sun className="w-4 h-4 text-[#54E1B5] shrink-0" />
          ) : (
            <Moon className="w-4 h-4 text-slate-500 shrink-0" />
          )}
          {!collapsed && <span>{darkMode ? 'Lichte modus' : 'Donkere modus'}</span>}
        </button>
        <button
          type="button"
          onClick={onLogout}
          title="Afmelden"
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-[#A7B0C5] hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-[#F46B6B] transition-colors ${
            collapsed ? 'justify-center px-0' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Afmelden</span>}
        </button>
      </div>
    </aside>
  );
};
