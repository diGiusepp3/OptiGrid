import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileSpreadsheet,
  HelpCircle,
  LayoutDashboard,
  Moon,
  MessageCircle,
  Plug,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Truck,
  Users,
  UsersRound,
  Warehouse as WarehouseIcon,
  Wrench,
  Briefcase,
  Rocket,
  Workflow,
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
  | 'techniekers'
  | 'teams'
  | 'toestellen'
  | 'magazijnen'
  | 'voertuigen'
  | 'gereedschappen'
  | 'technische-kennis'
  | 'optigrid-live'
  | 'whatsapp'
  | 'ai-vragen'
  | 'zelflerend-systeem'
  | 'bedrijven'
  | 'bedrijfsregels'
  | 'importcentrum'
  | 'integraties'
  | 'ai-instellingen'
  | 'activiteitenlog'
  | 'onboarding'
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
}

interface NavSection {
  title: string;
  items: { id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }>; badgeCount?: number }[];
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
}) => {
  const sections: NavSection[] = [
    {
      title: 'Werkruimte',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'ai-planner', label: 'AI Planner', icon: Sparkles },
        { id: 'kalender', label: 'Kalender', icon: Calendar },
        { id: 'opdrachten', label: 'Opdrachten', icon: Briefcase },
        { id: 'planning-workflow', label: 'Planning Workflow', icon: Workflow },
        { id: 'uitzonderingen', label: 'Uitzonderingen', icon: AlertTriangle, badgeCount: openExceptionsCount },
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
      ],
    },
    {
      title: 'Intelligentie',
      items: [
        { id: 'optigrid-live', label: 'OptiGrid Live', icon: Activity },
        { id: 'whatsapp', label: 'WhatsApp Connect', icon: MessageCircle },
        { id: 'ai-vragen', label: 'AI Vragen', icon: HelpCircle, badgeCount: openQuestionsCount },
        { id: 'zelflerend-systeem', label: 'Zelflerend systeem', icon: Bot },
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

  const visibleSections = isPlatformAdmin ? sections : sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.id !== 'bedrijven'),
  }));
  const activeCompany = companies.find((c) => c.id === activeCompanyId);

  return (
    <aside
      className={`flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0B1220] transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[256px]'
      } h-screen sticky top-0 z-30`}
    >
      {/* Top logo + collapse button */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200/80 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="text-left focus-visible:outline-2 focus-visible:outline-[#36D9AE] rounded-lg"
        >
          <OptiGridLogo collapsed={collapsed} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Zijbalk uitklappen' : 'Zijbalk inklappen'}
          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0B1220] dark:hover:text-[#F0F5F9] hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Company selector */}
      {!collapsed ? (
        <div className="px-3 py-3 border-b border-slate-200/80 dark:border-slate-800/80">
          <label htmlFor="company-selector" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 px-1">
            Bedrijfsomgeving
          </label>
          <div className="relative">
            <select
              id="company-selector"
              value={activeCompanyId}
              onChange={(e) => onSelectCompany(e.target.value)}
              disabled={!isPlatformAdmin}
              className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700/80 bg-[#F0F5F9]/70 dark:bg-[#17283E]/60 px-3 py-2 pr-8 text-sm font-semibold text-[#0B1220] dark:text-[#F0F5F9] focus:outline-none focus:ring-2 focus:ring-[#36D9AE]/60 cursor-pointer"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
          {activeCompany && (
            <div className="mt-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeCompany.is_demo ? 'Voorbeelddata · gescheiden demo' : `${activeCompany.sector} · max ${activeCompany.max_indoor_units} BU`}
            </div>
          )}
        </div>
      ) : (
        <div className="py-3 flex justify-center border-b border-slate-200/80 dark:border-slate-800/80" title={activeCompany?.name || 'Bedrijf'}>
          <div className="w-9 h-9 rounded-lg bg-[#17283E] text-[#36D9AE] flex items-center justify-center font-display font-bold text-sm">
            {(activeCompany?.name || 'F').slice(0, 2).toUpperCase()}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="og-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-5">
        {visibleSections.map((section) => (
          <div key={section.title}>
            {!collapsed && (
              <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500 uppercase">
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
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#17283E] text-[#F0F5F9] dark:bg-[#17283E] dark:text-[#36D9AE]'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-[#0B1220] dark:hover:text-[#F0F5F9]'
                    } ${collapsed ? 'justify-center px-0' : ''}`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#36D9AE]' : 'text-slate-400 dark:text-slate-400'
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left truncate">{item.label}</span>
                        {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              active ? 'text-[#36D9AE]' : 'text-amber-600 dark:text-amber-400'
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

      {/* Bottom theme toggle */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80">
        <button
          type="button"
          onClick={onLogout}
          title="Afmelden"
          className={`mb-2 w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50 ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <span className="w-4 h-4 shrink-0">↪</span>{!collapsed && <span>Afmelden</span>}
        </button>
        <button
          type="button"
          onClick={onToggleDarkMode}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50 transition-colors ${
            collapsed ? 'justify-center px-0' : ''
          }`}
          title={darkMode ? 'Schakel naar lichte modus' : 'Schakel naar donkere modus'}
        >
          {darkMode ? <Sun className="w-4 h-4 text-[#36D9AE] shrink-0" /> : <Moon className="w-4 h-4 text-slate-500 shrink-0" />}
          {!collapsed && <span>{darkMode ? 'Lichte modus' : 'Donkere modus'}</span>}
        </button>
      </div>
    </aside>
  );
};
