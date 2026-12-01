import React from 'react';
import { Sparkles } from 'lucide-react';

export type AIOrbStatus =
  | 'gereed'
  | 'bezig'
  | 'wacht_op_info'
  | 'uitzondering'
  | 'simulatie'
  | 'offline';

interface AIOrbProps {
  status?: AIOrbStatus;
  size?: 'sm' | 'md' | 'lg';
  reducedMotion?: boolean;
  label?: string;
  sublabel?: string;
}

const ORB_PALETTE: Record<
  AIOrbStatus,
  {
    primary: string;
    secondary: string;
    glow: string;
    ring: string;
    statusText: string;
  }
> = {
  gereed: {
    primary: '#54E1B5',
    secondary: '#36C9F5',
    glow: 'rgba(84, 225, 181, 0.34)',
    ring: 'rgba(84, 225, 181, 0.45)',
    statusText: 'Systeem gereed',
  },
  bezig: {
    primary: '#8275FF',
    secondary: '#54E1B5',
    glow: 'rgba(130, 117, 255, 0.45)',
    ring: 'rgba(54, 201, 245, 0.55)',
    statusText: 'Analyse & berekening actief',
  },
  wacht_op_info: {
    primary: '#F5B942',
    secondary: '#EF72BD',
    glow: 'rgba(245, 185, 66, 0.32)',
    ring: 'rgba(245, 185, 66, 0.50)',
    statusText: 'Wacht op menselijke validatie',
  },
  uitzondering: {
    primary: '#F46B6B',
    secondary: '#F5B942',
    glow: 'rgba(244, 107, 107, 0.35)',
    ring: 'rgba(244, 107, 107, 0.50)',
    statusText: 'Aandacht vereist',
  },
  simulatie: {
    primary: '#8275FF',
    secondary: '#EF72BD',
    glow: 'rgba(130, 117, 255, 0.34)',
    ring: 'rgba(130, 117, 255, 0.50)',
    statusText: 'Voorbeeld- of testmodus',
  },
  offline: {
    primary: '#758096',
    secondary: '#A7B0C5',
    glow: 'rgba(117, 128, 150, 0.22)',
    ring: 'rgba(117, 128, 150, 0.35)',
    statusText: 'Niet verbonden',
  },
};

const SIZE_MAP = {
  sm: { box: 'w-11 h-11', core: 'w-5 h-5', icon: 'w-3 h-3' },
  md: { box: 'w-20 h-20', core: 'w-9 h-9', icon: 'w-4 h-4' },
  lg: { box: 'w-28 h-28', core: 'w-12 h-12', icon: 'w-5 h-5' },
};

export const AIOrb: React.FC<AIOrbProps> = ({
  status = 'gereed',
  size = 'md',
  reducedMotion = false,
  label,
  sublabel,
}) => {
  const palette = ORB_PALETTE[status];
  const dims = SIZE_MAP[size];
  const outerAnim = reducedMotion
    ? ''
    : status === 'bezig'
      ? 'og-orb-spin-fast'
      : 'og-orb-spin';
  const innerAnim = reducedMotion ? '' : 'og-orb-spin-reverse';
  const pulseAnim = reducedMotion ? '' : 'og-orb-pulse';

  return (
    <div className="inline-flex items-center gap-4">
      <div
        className={`relative ${dims.box} shrink-0 flex items-center justify-center`}
        aria-label={label || palette.statusText}
      >
        <div
          className={`absolute inset-1 rounded-full blur-xl transition-colors duration-300 ${pulseAnim}`}
          style={{ background: palette.glow }}
        />

        <svg
          viewBox="0 0 120 120"
          className={`absolute inset-0 w-full h-full ${outerAnim}`}
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`og-orb-grad-${status}-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.primary} />
              <stop offset="100%" stopColor={palette.secondary} />
            </linearGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r="53"
            stroke={`url(#og-orb-grad-${status}-${size})`}
            strokeOpacity="0.55"
            strokeWidth="1.5"
            strokeDasharray="10 8 4 8"
          />
          <circle cx="60" cy="7" r="3" fill={palette.primary} />
          <circle cx="107" cy="60" r="2.2" fill={palette.secondary} fillOpacity="0.9" />
        </svg>

        <svg
          viewBox="0 0 120 120"
          className={`absolute inset-0 w-full h-full ${innerAnim}`}
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="41"
            stroke={palette.ring}
            strokeWidth="1.4"
            strokeDasharray="24 14"
          />
          <circle cx="24" cy="40" r="2.2" fill={palette.secondary} />
        </svg>

        <div
          className={`relative ${dims.core} rounded-full flex items-center justify-center border border-white/30 shadow-lg ${pulseAnim}`}
          style={{
            background: `radial-gradient(circle at 32% 28%, #FFFFFF 0%, ${palette.primary} 48%, ${palette.secondary} 100%)`,
            boxShadow: `0 0 24px ${palette.glow}`,
          }}
        >
          <Sparkles className={`${dims.icon} text-[#080B14]`} />
        </div>
      </div>

      {(label || sublabel) && (
        <div className="min-w-0">
          {label && (
            <div className="font-display text-sm font-bold text-slate-900 dark:text-[#F3F5FF] truncate">
              {label}
            </div>
          )}
          {sublabel && (
            <div className="text-xs text-slate-500 dark:text-[#A7B0C5] truncate">
              {sublabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
