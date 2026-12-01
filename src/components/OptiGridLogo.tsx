import React from 'react';

interface OptiGridLogoProps {
  collapsed?: boolean;
  subtitle?: string;
}

export const OptiGridLogo: React.FC<OptiGridLogoProps> = ({
  collapsed = false,
  subtitle = 'by Fourth Grid',
}) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-label="OptiGrid logo"
      >
        <defs>
          <linearGradient id="ogLogoGlow" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#54E1B5" />
            <stop offset="55%" stopColor="#36C9F5" />
            <stop offset="100%" stopColor="#8275FF" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="10" className="fill-[#0E111C] dark:fill-[#151927]" />
        <rect
          x="0.75"
          y="0.75"
          width="34.5"
          height="34.5"
          rx="9.25"
          stroke="url(#ogLogoGlow)"
          strokeOpacity="0.5"
          strokeWidth="1.4"
        />
        <path
          d="M10 10L18 10L26 18L18 26L10 18Z"
          stroke="url(#ogLogoGlow)"
          strokeOpacity="0.65"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M10 10L18 18L26 10M18 18L18 26M10 26L18 18L26 18"
          stroke="#F3F5FF"
          strokeOpacity="0.32"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <circle cx="10" cy="10" r="2.2" fill="#F3F5FF" />
        <circle cx="18" cy="10" r="2.3" fill="#54E1B5" />
        <circle cx="26" cy="10" r="2.1" fill="#8275FF" fillOpacity="0.9" />
        <circle cx="10" cy="18" r="2.1" fill="#F3F5FF" fillOpacity="0.75" />
        <circle cx="18" cy="18" r="3" fill="#54E1B5" />
        <circle cx="26" cy="18" r="2.3" fill="#36C9F5" />
        <circle cx="10" cy="26" r="2.1" fill="#F3F5FF" fillOpacity="0.75" />
        <circle cx="18" cy="26" r="2.3" fill="#F3F5FF" />
        <circle cx="26" cy="26" r="2.1" fill="#8275FF" fillOpacity="0.85" />
      </svg>

      {!collapsed && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-[17px] font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF] whitespace-nowrap">
              OptiGrid
            </span>
            <span className="text-[10px] font-mono font-semibold text-[#0EA57A] dark:text-[#54E1B5]">
              2.0
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-[#A7B0C5] mt-0.5 whitespace-nowrap">
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );
};
