import React from 'react';

interface OptiGridLogoProps {
  collapsed?: boolean;
}

export const OptiGridLogo: React.FC<OptiGridLogoProps> = ({ collapsed = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-label="OptiGrid logo"
      >
        <rect width="36" height="36" rx="9" className="fill-[#17283E] dark:fill-[#17283E]" />
        <rect
          x="0.75"
          y="0.75"
          width="34.5"
          height="34.5"
          rx="8.25"
          className="stroke-[#36D9AE]/35"
          strokeWidth="1.5"
        />
        {/* Connected intelligent grid lines */}
        <path
          d="M10 10L18 10L26 18L18 26L10 18Z"
          stroke="#36D9AE"
          strokeOpacity="0.45"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M10 10L18 18L26 10M18 18L18 26M10 26L18 18L26 18"
          stroke="#F0F5F9"
          strokeOpacity="0.35"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Grid nodes */}
        <circle cx="10" cy="10" r="2.3" fill="#F0F5F9" />
        <circle cx="18" cy="10" r="2.3" fill="#36D9AE" />
        <circle cx="26" cy="10" r="2.1" fill="#F0F5F9" fillOpacity="0.7" />
        <circle cx="10" cy="18" r="2.1" fill="#F0F5F9" fillOpacity="0.7" />
        <circle cx="18" cy="18" r="2.8" fill="#36D9AE" />
        <circle cx="26" cy="18" r="2.3" fill="#36D9AE" />
        <circle cx="10" cy="26" r="2.1" fill="#F0F5F9" fillOpacity="0.7" />
        <circle cx="18" cy="26" r="2.3" fill="#F0F5F9" />
        <circle cx="26" cy="26" r="2.1" fill="#36D9AE" fillOpacity="0.8" />
      </svg>

      {!collapsed && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-[17px] font-bold tracking-tight text-[#0B1220] dark:text-[#F0F5F9] whitespace-nowrap">
            OptiGrid
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
            by Fourth Grid
          </span>
        </div>
      )}
    </div>
  );
};
