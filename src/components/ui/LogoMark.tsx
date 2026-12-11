import React from 'react';

interface LogoMarkProps {
  size?: number;
  customLogoUrl?: string;
  showWordmark?: boolean;
  subtitle?: string;
  compact?: boolean;
}

export const LogoMark: React.FC<LogoMarkProps> = ({
  size = 40,
  customLogoUrl,
  showWordmark = false,
  subtitle,
  compact = false,
}) => {
  return (
    <div className="inline-flex items-center gap-2.5 min-w-0">
      <div
        style={{ width: size, height: size }}
        className="rounded-xl overflow-hidden shrink-0 shadow-sm border border-[#234C46]/15 bg-[#DCEEFB] flex items-center justify-center"
      >
        {customLogoUrl ? (
          <img
            src={customLogoUrl}
            alt="নিবাস ফ্লো"
            className="w-full h-full object-cover"
          />
        ) : (
          <img
            src="/icon.svg"
            alt="নিবাস ফ্লো"
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {showWordmark && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span
              className={`${
                compact ? 'text-base' : 'text-lg sm:text-xl'
              } font-extrabold tracking-tight text-[#1E3B63] whitespace-nowrap`}
            >
              নিবাস ফ্লো
            </span>
            <span className="text-[11px] font-bold tracking-wide text-[#234C46]/80 whitespace-nowrap">
              NibashFlow
            </span>
          </div>
          {subtitle && (
            <p className="text-[11px] font-medium text-[#525B57] truncate">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
