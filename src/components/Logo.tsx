import React from 'react';

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

export const Logo: React.FC<LogoProps> = ({ size = 34, showWordmark = true, subtitle }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-sm"
      >
        <defs>
          <linearGradient id="ctBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#15803D" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#ctBg)" />
        <circle cx="32" cy="32" r="22" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="3.2" />
        <path
          d="M32 10 A22 22 0 1 1 12.5 42.5"
          stroke="#FFFFFF"
          strokeOpacity="0.92"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M44 18 C29.5 18.5 20.5 27 21 40.5 C21 42 21.6 43.2 22.3 44 C36 44 44.5 34.5 44 18 Z"
          fill="#FFFFFF"
        />
        <path
          d="M19 46.5 C24.5 41 31.2 34 40 23.8"
          stroke="#15803D"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <div className="leading-tight">
          <div className="font-bold tracking-tight text-slate-900 dark:text-white text-lg flex items-center gap-1">
            <span>Cal-Track</span>
          </div>
          {subtitle && (
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
