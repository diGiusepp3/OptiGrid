import React from 'react';
import { AlertCircle, BookOpen, RefreshCw, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { SOURCE_LABELS } from '../../lib/format';
import type { ResultSourceType } from '../../types';

export interface BentoCardProps {
  children: React.ReactNode;
  className?: string;
  hoverable?: boolean;
  onClick?: () => void;
  title?: string;
}

export const BentoCard: React.FC<BentoCardProps> = ({
  children,
  className = '',
  hoverable = false,
  onClick,
  title,
}) => {
  const Interactive = onClick ? 'button' : 'div';
  return (
    <Interactive
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      title={title}
      className={`og-bento rounded-2xl transition-all duration-200 ${
        hoverable || onClick
          ? 'hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40 hover:-translate-y-0.5 text-left'
          : ''
      } ${className}`}
    >
      {children}
    </Interactive>
  );
};

export const HeroCard: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <section className={`og-hero-surface rounded-3xl p-6 sm:p-7 ${className}`}>{children}</section>
);

export const GlassPanel: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => <div className={`og-glass rounded-2xl ${className}`}>{children}</div>;

export type StatusTone = 'mint' | 'violet' | 'cyan' | 'amber' | 'danger' | 'neutral' | 'rose';

const TONE_CLASSES: Record<StatusTone, { dot: string; text: string; bg: string; border: string }> = {
  mint: {
    dot: 'bg-[#0EA57A] dark:bg-[#54E1B5]',
    text: 'text-[#0B7A5A] dark:text-[#54E1B5]',
    bg: 'bg-[#0EA57A]/10 dark:bg-[#54E1B5]/12',
    border: 'border-[#0EA57A]/25 dark:border-[#54E1B5]/30',
  },
  violet: {
    dot: 'bg-[#635BFF] dark:bg-[#8275FF]',
    text: 'text-[#5046E5] dark:text-[#A99EFF]',
    bg: 'bg-[#635BFF]/10 dark:bg-[#8275FF]/14',
    border: 'border-[#635BFF]/25 dark:border-[#8275FF]/35',
  },
  cyan: {
    dot: 'bg-[#0284C7] dark:bg-[#36C9F5]',
    text: 'text-[#0369A1] dark:text-[#36C9F5]',
    bg: 'bg-[#0284C7]/10 dark:bg-[#36C9F5]/14',
    border: 'border-[#0284C7]/25 dark:border-[#36C9F5]/30',
  },
  amber: {
    dot: 'bg-[#D97706] dark:bg-[#F5B942]',
    text: 'text-[#B45309] dark:text-[#F5B942]',
    bg: 'bg-[#D97706]/10 dark:bg-[#F5B942]/14',
    border: 'border-[#D97706]/25 dark:border-[#F5B942]/30',
  },
  danger: {
    dot: 'bg-[#DC2626] dark:bg-[#F46B6B]',
    text: 'text-[#B91C1C] dark:text-[#F46B6B]',
    bg: 'bg-[#DC2626]/10 dark:bg-[#F46B6B]/14',
    border: 'border-[#DC2626]/25 dark:border-[#F46B6B]/30',
  },
  rose: {
    dot: 'bg-[#DB2777] dark:bg-[#EF72BD]',
    text: 'text-[#BE185D] dark:text-[#EF72BD]',
    bg: 'bg-[#DB2777]/10 dark:bg-[#EF72BD]/14',
    border: 'border-[#DB2777]/25 dark:border-[#EF72BD]/30',
  },
  neutral: {
    dot: 'bg-slate-400 dark:bg-[#758096]',
    text: 'text-slate-600 dark:text-[#A7B0C5]',
    bg: 'bg-slate-100 dark:bg-white/5',
    border: 'border-slate-200 dark:border-white/10',
  },
};

export const StatusIndicator: React.FC<{
  label: string;
  tone?: StatusTone;
  pulse?: boolean;
  compact?: boolean;
}> = ({ label, tone = 'neutral', pulse = false, compact = false }) => {
  const c = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0 ${c.bg} ${c.border} ${c.text} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot} ${pulse ? 'animate-pulse' : ''}`} />
      <span>{label}</span>
    </span>
  );
};

export const MetricCard: React.FC<{
  label: string;
  value: React.ReactNode;
  meta?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: StatusTone;
  onClick?: () => void;
}> = ({ label, value, meta, icon: Icon, tone = 'mint', onClick }) => {
  const c = TONE_CLASSES[tone];
  return (
    <BentoCard
      onClick={onClick}
      hoverable={Boolean(onClick)}
      className="p-5 flex flex-col justify-between gap-3 w-full"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-[#A7B0C5]">{label}</span>
        {Icon && (
          <div className={`w-8 h-8 rounded-xl border ${c.bg} ${c.border} ${c.text} flex items-center justify-center shrink-0`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      <div>
        <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-[#F3F5FF]">
          {value}
        </div>
        {meta && (
          <div className="text-[11px] text-slate-500 dark:text-[#758096] mt-1 truncate">{meta}</div>
        )}
      </div>
    </BentoCard>
  );
};

export const CapacityMeter: React.FC<{
  label: string;
  used: number;
  total: number;
  unit?: string;
  subtitle?: string;
}> = ({ label, used, total, unit = 'u', subtitle }) => {
  const safeTotal = total > 0 ? total : 1;
  const pct = Math.min(100, Math.round((used / safeTotal) * 100));
  const overloaded = total > 0 && used > total;
  const barColor = overloaded
    ? 'bg-[#F46B6B]'
    : pct >= 85
      ? 'bg-[#F5B942]'
      : 'bg-gradient-to-r from-[#54E1B5] to-[#36C9F5]';

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-[#A7B0C5]">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-[#F3F5FF]">
          {used.toFixed(1)} / {total > 0 ? total.toFixed(1) : '—'} {unit} ({total > 0 ? `${pct}%` : 'n.v.t.'})
        </span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-[#1C2132] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${total > 0 ? pct : 0}%` }}
        />
      </div>
      {subtitle && <div className="text-[11px] text-slate-500 dark:text-[#758096]">{subtitle}</div>}
    </div>
  );
};

export const ProgressRing: React.FC<{
  value: number;
  max?: number;
  size?: number;
  label?: string;
}> = ({ value, max = 100, size = 56, label }) => {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  return (
    <div className="inline-flex items-center gap-3">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-white/10"
            strokeWidth="5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#54E1B5"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-[11px] font-mono font-bold tabular-nums text-slate-900 dark:text-[#F3F5FF]">
          {Math.round(pct)}%
        </span>
      </div>
      {label && <span className="text-xs text-slate-600 dark:text-[#A7B0C5]">{label}</span>}
    </div>
  );
};

export const SourceReference: React.FC<{
  source?: ResultSourceType | string;
  detail?: string;
}> = ({ source, detail }) => {
  if (!source && !detail) return null;
  const label = source && source in SOURCE_LABELS ? SOURCE_LABELS[source as ResultSourceType] : source;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#A7B0C5]">
      <BookOpen className="w-3 h-3 text-[#0EA57A] dark:text-[#54E1B5] shrink-0" />
      <span>{label}</span>
      {detail && <span className="text-slate-400 dark:text-[#758096]">· {detail}</span>}
    </span>
  );
};

export const FilterBar: React.FC<{
  search: string;
  onSearchChange: (val: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
}> = ({ search, onSearchChange, placeholder = 'Zoeken...', children }) => (
  <BentoCard className="p-3.5 flex flex-wrap items-center justify-between gap-3">
    <div className="relative flex-1 min-w-[220px]">
      <Search className="w-4 h-4 text-slate-400 dark:text-[#758096] absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        type="search"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#151927] text-xs text-slate-900 dark:text-[#F3F5FF] placeholder:text-slate-400 dark:placeholder:text-[#758096] focus:outline-none focus:ring-2 focus:ring-[#54E1B5]/40"
      />
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </BentoCard>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}> = ({ title, description, icon: Icon = Sparkles, action }) => (
  <BentoCard className="p-10 text-center flex flex-col items-center justify-center gap-3">
    <div className="w-12 h-12 rounded-2xl bg-[#0EA57A]/10 dark:bg-[#54E1B5]/10 border border-[#0EA57A]/20 dark:border-[#54E1B5]/25 flex items-center justify-center text-[#0EA57A] dark:text-[#54E1B5]">
      <Icon className="w-5 h-5" />
    </div>
    <div className="max-w-md space-y-1">
      <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-[#A7B0C5] leading-relaxed">{description}</p>
    </div>
    {action && <div className="pt-1">{action}</div>}
  </BentoCard>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3 animate-pulse">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-20 rounded-2xl bg-slate-200/70 dark:bg-[#151927] border border-slate-200/50 dark:border-white/5"
      />
    ))}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Gegevens niet beschikbaar', message, onRetry }) => (
  <div className="rounded-2xl border border-rose-200 dark:border-[#F46B6B]/30 bg-rose-50/80 dark:bg-[#F46B6B]/10 p-5 flex items-start justify-between gap-4">
    <div className="flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-[#F46B6B] shrink-0 mt-0.5" />
      <div>
        <div className="font-display font-bold text-sm text-rose-900 dark:text-[#F3F5FF]">{title}</div>
        <p className="text-xs text-rose-700 dark:text-[#A7B0C5] mt-1">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#151927] border border-rose-200 dark:border-white/10 text-xs font-semibold text-rose-700 dark:text-[#F3F5FF] hover:opacity-90 shrink-0"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Opnieuw
      </button>
    )}
  </div>
);

export const DetailDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}> = ({ open, onClose, title, subtitle, children, footer, widthClass = 'max-w-xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm">
      <div className="flex-1" onClick={onClose} />
      <aside
        className={`w-full ${widthClass} h-full bg-white dark:bg-[#0E111C] border-l border-slate-200 dark:border-white/10 flex flex-col shadow-2xl`}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-[#A7B0C5] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Paneel sluiten"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto og-scrollbar p-6 space-y-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className={`w-full ${maxWidth} rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E111C] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col`}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 dark:text-[#A7B0C5] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Venster sluiten"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto og-scrollbar">{children}</div>
      </div>
    </div>
  );
};

export const ConceptNotice: React.FC<{
  title?: string;
  description: string;
}> = ({ title = 'Conceptweergave · niet gekoppeld aan backend-actie', description }) => (
  <div className="rounded-2xl border border-[#635BFF]/25 dark:border-[#8275FF]/35 bg-[#635BFF]/6 dark:bg-[#8275FF]/10 px-4 py-3 flex items-start gap-3">
    <ShieldCheck className="w-4 h-4 text-[#635BFF] dark:text-[#8275FF] shrink-0 mt-0.5" />
    <div className="text-xs">
      <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{title}</div>
      <div className="text-slate-600 dark:text-[#A7B0C5] mt-0.5">{description}</div>
    </div>
  </div>
);
