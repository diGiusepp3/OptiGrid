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
  collapsible?: boolean;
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
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({});

  const sections: NavSection[] = [
    {
      title: 'Werkplek',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'planning-workflow', label: 'Kanban', icon: Workflow },
        { id: 'kalender', label: 'Planning', icon: Calendar },
        { id: 'opdrachten', label: 'Opdrachten', icon: Briefcase },
        { id: 'uitzonderingen', label: 'Uitzonderingen', icon: AlertTriangle, badgeCount: openExceptionsCount },
      ],
    },
    {
      title: 'Proces & inzichten',
      collapsible: true,
      items: [
        { id: 'ai-vragen', label: 'AI Vragen', icon: HelpCircle, badgeCount: openQuestionsCount },
        { id: 'ai-planner', label: 'AI Planner', icon: Sparkles },
        { id: 'optigrid-live', label: 'OptiGrid Live', icon: Activity },
        { id: 'test-lab', label: 'Test Lab', icon: ShieldCheck },
        { id: 'decision-explorer', label: 'Decision Explorer', icon: Compass },
        { id: 'mission-control', label: 'Mission Control', icon: Radar },
        { id: 'zelflerend-systeem', label: 'Zelflerend systeem', icon: Bot },
      ],
    },
    {
      title: 'Beheer',
      collapsible: true,
      items: [
        { id: 'techniekers', label: 'Techniekers', icon: Users },
        { id: 'teams', label: 'Teams', icon: UsersRound },
        { id: 'toestellen', label: 'Toestellen', icon: Cpu },
        { id: 'magazijnen', label: 'Magazijnen', icon: WarehouseIcon },
        { id: 'voertuigen', label: 'Voertuigen', icon: Truck },
        { id: 'gereedschappen', label: 'Gereedschappen', icon: Wrench },
        { id: 'technische-kennis', label: 'Technische kennis', icon: BookOpen },
        { id: 'bedrijfsregels', label: 'Bedrijfsregels', icon: ShieldCheck },
        { id: 'bedrijven', label: 'Bedrijven', icon: Building2 },
        { id: 'onboarding', label: 'Bedrijfs-onboarding', icon: Rocket },
        { id: 'importcentrum', label: 'Importcentrum', icon: FileSpreadsheet },
        { id: 'integraties', label: 'Integraties', icon: Plug },
        { id: 'ai-instellingen', label: 'AI-instellingen', icon: Sliders },
      ],
    },
    {
      title: 'Meer onderdelen',
      collapsible: true,
      items: [
        { id: 'workspace', label: 'Werkplekprofiel', icon: Layers },
        { id: 'whatsapp', label: 'WhatsApp Connect', icon: MessageCircle },
        { id: 'dispatch-map', label: 'Dispatch Map', icon: Map, isConcept: true },
        { id: 'digital-twin', label: 'Digital Twin', icon: Layers, isConcept: true },
        { id: 'knowledge-network', label: 'Knowledge Network', icon: Network, isConcept: true },
        { id: 'ai-runtime', label: 'AI Runtime', icon: Cpu, isConcept: true },
        { id: 'model-factory', label: 'Model Factory', icon: GitBranch, isConcept: true },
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

  React.useEffect(() => {
    const activeSection = visibleSections.find((section) => section.items.some((item) => item.id === activeRoute));
    if (activeSection?.collapsible) {
      setExpandedSections((current) => ({ ...current, [activeSection.title]: true }));
    }
  }, [activeRoute]);

  return (
    <aside
      className={`flex flex-col shrink-0 border-r border-[#263650] bg-[#101B31] text-[#D4DEEC] transition-all duration-200 ${
        collapsed ? 'w-[72px]' : 'w-[264px]'
      } h-screen sticky top-0 z-30`}
    >
      {/* Top logo + collapse button */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#263650]">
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
          className="p-1.5 rounded-lg text-[#9FB0C6] hover:text-white hover:bg-white/8 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Company selector */}
      {!collapsed ? (
        <div className="px-3.5 py-3 border-b border-[#263650]">
          <div className="flex items-center justify-between px-1 mb-1.5">
            <label htmlFor="company-selector" className="text-[11px] font-medium text-[#95A8C2]">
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
              className="w-full appearance-none rounded-xl border border-[#344862] bg-[#182641] px-3 py-2 pr-8 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#4E8DFF]/60 cursor-pointer disabled:cursor-default"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#95A8C2] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
          {activeCompany && (
            <div className="mt-1.5 px-1 text-[11px] text-[#95A8C2] truncate">
              {activeCompany.is_demo
                ? 'Pilotomgeving · FavorCool data'
                : `${activeCompany.sector} · max ${activeCompany.max_indoor_units} BU`}
            </div>
          )}
        </div>
      ) : (
        <div
          className="py-3 flex justify-center border-b border-[#263650]"
          title={activeCompany?.name || 'Bedrijf'}
        >
          <div className="w-9 h-9 rounded-xl bg-[#1C365A] border border-[#4E8DFF]/45 text-[#BFD6FF] flex items-center justify-center font-display font-bold text-xs">
            {(activeCompany?.name || 'FC').slice(0, 2).toUpperCase()}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="og-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-3">
        {visibleSections.map((section) => (
          <div key={section.title}>
            {!collapsed && (section.collapsible ? (
              <button
                type="button"
                aria-expanded={Boolean(expandedSections[section.title])}
                onClick={() => setExpandedSections((current) => ({ ...current, [section.title]: !current[section.title] }))}
                className="w-full px-2.5 mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-[.12em] text-[#8FA2BD] uppercase hover:text-white"
              >
                <span>{section.title}</span>
                {expandedSections[section.title] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-[.12em] text-[#8FA2BD] uppercase">
                {section.title}
              </div>
            ))}
            {(!section.collapsible || collapsed || expandedSections[section.title]) && <div className="space-y-0.5">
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
                        ? 'bg-[#23436D] text-white border border-[#477DC4]/45 shadow-[inset_3px_0_0_#67A4FF]'
                        : 'border border-transparent text-[#B9C8DC] hover:bg-[#192A43] hover:text-white'
                    } ${collapsed ? 'justify-center px-0' : ''}`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#9CC5FF]' : 'text-[#8FA2BD]'
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left truncate">{item.label}</span>
                        {item.isConcept && (
                          <span className="text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#24354F] text-[#AFC2DC]">
                            Concept
                          </span>
                        )}
                        {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                          <span
                            className={`text-[11px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                              active
                                ? 'bg-[#2C537D] text-[#D8E9FF]'
                                : 'bg-[#694A32] text-[#FFD18B]'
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
            </div>}
          </div>
        ))}
      </nav>

      {/* Bottom utilities */}
      <div className="p-3 border-t border-[#263650] space-y-1.5">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#B9C8DC] hover:bg-[#192A43] transition-colors ${
            collapsed ? 'justify-center px-0' : ''
          }`}
          title={darkMode ? 'Schakel naar lichte modus' : 'Schakel naar donkere modus'}
        >
          {darkMode ? (
            <Sun className="w-4 h-4 text-[#F2C874] shrink-0" />
          ) : (
            <Moon className="w-4 h-4 text-[#AFC2DC] shrink-0" />
          )}
          {!collapsed && <span>{darkMode ? 'Lichte modus' : 'Donkere modus'}</span>}
        </button>
        <button
          type="button"
          onClick={onLogout}
          title="Afmelden"
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#B9C8DC] hover:bg-[#3F2631] hover:text-[#FFB5AB] transition-colors ${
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
