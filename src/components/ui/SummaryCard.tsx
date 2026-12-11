import React from 'react';

export type SummaryTone = 'indigo' | 'emerald' | 'coral' | 'amber' | 'teal' | 'plum';

interface SummaryCardProps {
  label: string;
  valueText: string;
  subText?: string;
  icon: React.ReactNode;
  tone: SummaryTone;
  onClick?: () => void;
  compact?: boolean;
  testId?: string;
}

const TONE_MAP: Record<SummaryTone, { card: string; iconBg: string; valColor: string }> = {
  indigo: {
    card: 'card-block-indigo',
    iconBg: 'bg-[#355BB8] text-white',
    valColor: 'text-[#1D2E5E]',
  },
  emerald: {
    card: 'card-block-emerald',
    iconBg: 'bg-[#1F8A5B] text-white',
    valColor: 'text-[#103D29]',
  },
  coral: {
    card: 'card-block-coral',
    iconBg: 'bg-[#D65045] text-white',
    valColor: 'text-[#5A1D16]',
  },
  amber: {
    card: 'card-block-amber',
    iconBg: 'bg-[#D48817] text-white',
    valColor: 'text-[#523408]',
  },
  teal: {
    card: 'card-block-teal',
    iconBg: 'bg-[#234C46] text-white',
    valColor: 'text-[#13332E]',
  },
  plum: {
    card: 'card-block-plum',
    iconBg: 'bg-[#7348A3] text-white',
    valColor: 'text-[#391E57]',
  },
};

export const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  valueText,
  subText,
  icon,
  tone,
  onClick,
  compact = false,
  testId,
}) => {
  const styles = TONE_MAP[tone];
  return (
    <div
      data-testid={testId}
      onClick={onClick}
      className={`${styles.card} rounded-2xl w-full h-full ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      } flex flex-col justify-between text-center items-center transition-transform duration-150 ${
        onClick ? 'cursor-pointer active:scale-[0.97]' : ''
      }`}
    >
      <div className={`w-8 h-8 rounded-xl ${styles.iconBg} flex items-center justify-center shadow-sm`}>
        {icon}
      </div>
      <div className="mt-1.5 min-w-0 w-full">
        <p className="text-[11px] sm:text-xs font-semibold text-[#3C4641] truncate">
          {label}
        </p>
        <p className={`${compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'} font-extrabold ${styles.valColor} tabular-nums leading-tight mt-0.5 truncate`}>
          {valueText}
        </p>
      </div>
      {subText && (
        <p className="text-[10px] sm:text-[11px] font-medium text-[#46514C] truncate w-full mt-1">
          {subText}
        </p>
      )}
    </div>
  );
};
