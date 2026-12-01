import {
  AlertTriangle,
  Bell,
  Bot,
  Eye,
  HelpCircle,
  LogOut,
  Moon,
  Play,
  Radio,
  Search,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import React, { useState } from 'react';
import type { DashboardSummary } from '../types';
import type { NavRoute } from './Sidebar';
import { StatusIndicator } from './ui/OptiGridUI';

interface TopbarProps {
  companyName: string;
  routeTitle: string;
  aiStatus: DashboardSummary['ai_status'] | undefined;
  openQuestionsCount: number;
  openExceptionsCount: number;
  planningRunning: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  previewMode: boolean;
  onTogglePreviewMode: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  onOpenCommandPalette: () => void;
  onStartPlanner: () => void;
  onNavigate: (route: NavRoute) => void;
  userName: string;
  onLogout: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  companyName,
  routeTitle,
  aiStatus,
  openQuestionsCount,
  openExceptionsCount,
  planningRunning,
  darkMode,
  onToggleDarkMode,
  reducedMotion,
  onToggleReducedMotion,
  previewMode,
  onTogglePreviewMode,
  copilotOpen,
  onToggleCopilot,
  onOpenCommandPalette,
  onStartPlanner,
  onNavigate,
  userName,
  onLogout,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const alertTotal = openQuestionsCount + openExceptionsCount;

  const statusTone =
    planningRunning || aiStatus === 'bezig'
      ? 'violet'
      : aiStatus === 'uitzondering'
        ? 'danger'
        : aiStatus === 'wacht_op_info'
          ? 'amber'
          : 'mint';
  const statusLabel =
    planningRunning || aiStatus === 'bezig'
      ? 'Planner actief'
      : aiStatus === 'uitzondering'
        ? 'Uitzondering'
        : aiStatus === 'wacht_op_info'
          ? 'Wacht op info'
          : 'Systeem gereed';

  return (
    <header className="h-16 shrink-0 border-b border-slate-200/80 dark:border-white/8 bg-white/85 dark:bg-[#080B14]/88 backdrop-blur-xl px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
      {/* Left: Breadcrumbs + Workspace tag */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-display font-bold text-slate-900 dark:text-[#F3F5FF] whitespace-nowrap truncate">
            {companyName || 'OptiGrid'}
          </span>
          <span className="text-slate-300 dark:text-white/20" aria-hidden="true">/</span>
          <span className="text-slate-600 dark:text-[#A7B0C5] font-medium whitespace-nowrap truncate">
            {routeTitle}
          </span>
        </div>
        <div className="hidden xl:block">
          <StatusIndicator
            label={statusLabel}
            tone={statusTone}
            pulse={planningRunning || aiStatus === 'bezig'}
            compact
          />
        </div>
      </div>

      {/* Center: Command Palette trigger */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        className="hidden md:flex items-center justify-between gap-4 w-72 lg:w-80 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#151927]/90 text-xs text-slate-500 dark:text-[#A7B0C5] hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40 transition-colors"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-[#758096]" />
          <span className="truncate">Zoek opdrachten, techniekers, navigatie...</span>
        </span>
        <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0E111C] border border-slate-200 dark:border-white/10 font-mono text-[10px] text-slate-500 dark:text-[#A7B0C5] shrink-0">
          ⌘K
        </kbd>
      </button>

      {/* Right: Actions & Toggles */}
      <div className="flex items-center gap-2 shrink-0 relative">
        {/* Preview / Live Data Mode Switch */}
        <button
          type="button"
          onClick={onTogglePreviewMode}
          title={previewMode ? 'Schakel terug naar echte API-data' : 'Open geïsoleerde voorbeeldmodus voor UI-evaluatie'}
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            previewMode
              ? 'border-[#635BFF]/40 bg-[#635BFF]/12 text-[#5046E5] dark:text-[#A99EFF]'
              : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5'
          }`}
        >
          {previewMode ? <Eye className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />}
          <span>{previewMode ? 'Voorbeeldmodus' : 'Live data'}</span>
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setUserOpen(false);
            }}
            aria-label="Meldingen"
            className="relative p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {alertTotal > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-[#080B14] font-mono text-[10px] font-bold flex items-center justify-center">
                {alertTotal}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] shadow-2xl p-4 z-40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-xs text-slate-900 dark:text-[#F3F5FF]">
                  Operationele aandachtspunten
                </span>
                <span className="text-[11px] font-mono text-slate-400">{alertTotal} open</span>
              </div>
              <div className="space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('ai-vragen');
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E111C] hover:border-[#54E1B5]/40 border border-slate-200/80 dark:border-white/8"
                >
                  <span className="flex items-center gap-2 text-slate-700 dark:text-[#F3F5FF]">
                    <HelpCircle className="w-4 h-4 text-amber-500" />
                    Open AI Vragen
                  </span>
                  <span className="font-mono font-bold tabular-nums">{openQuestionsCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('uitzonderingen');
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E111C] hover:border-[#54E1B5]/40 border border-slate-200/80 dark:border-white/8"
                >
                  <span className="flex items-center gap-2 text-slate-700 dark:text-[#F3F5FF]">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    Planningsuitzonderingen
                  </span>
                  <span className="font-mono font-bold tabular-nums">{openExceptionsCount}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Light/Dark */}
        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? 'Lichte modus' : 'Donkere modus'}
          title={darkMode ? 'Lichte modus' : 'Donkere modus'}
          className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4 text-[#54E1B5]" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Copilot Drawer Button */}
        <button
          type="button"
          onClick={onToggleCopilot}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            copilotOpen
              ? 'border-[#8275FF] bg-[#635BFF]/15 text-[#5046E5] dark:text-[#F3F5FF]'
              : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5'
          }`}
        >
          <Bot className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF]" />
          <span className="hidden lg:inline">Copilot</span>
        </button>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onStartPlanner}
          disabled={planningRunning}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold shadow-sm hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{planningRunning ? 'Bezig...' : 'Start AI Planner'}</span>
        </button>

        {/* User Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setUserOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
          >
            <User className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
            <span className="hidden xl:inline max-w-[120px] truncate">{userName}</span>
          </button>

          {userOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] shadow-2xl p-3 z-40 space-y-2 text-xs">
              <div className="px-2 py-1.5 border-b border-slate-200 dark:border-white/10">
                <div className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">{userName}</div>
                <div className="text-[11px] text-slate-500 dark:text-[#758096]">{companyName} · Europe/Brussels</div>
              </div>
              <button
                type="button"
                onClick={onToggleReducedMotion}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-[#A7B0C5]"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  Minder animaties
                </span>
                <span className="font-mono text-[10px] font-bold">{reducedMotion ? 'AAN' : 'UIT'}</span>
              </button>
              <button
                type="button"
                onClick={onTogglePreviewMode}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-[#A7B0C5]"
              >
                <span className="flex items-center gap-2">
                  <Eye className="w-3.5 h-3.5" />
                  Voorbeeldmodus
                </span>
                <span className="font-mono text-[10px] font-bold">{previewMode ? 'AAN' : 'UIT'}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-rose-600 dark:text-[#F46B6B] hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" />
                Afmelden
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
