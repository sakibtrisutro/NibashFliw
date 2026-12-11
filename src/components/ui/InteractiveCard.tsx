import React, { useState } from 'react';

interface InteractiveCardProps {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  reducedMotion?: boolean;
  toneClass?: string;
  testId?: string;
}

/**
 * Reusable 2.5D tactile card for lists and detail panels outside the main physics grid.
 * Gives every card subtle press squash, pointer tilt, and clean depth without trapping scroll.
 */
export const InteractiveCard: React.FC<InteractiveCardProps> = ({
  children,
  onClick,
  className = '',
  reducedMotion = false,
  toneClass = 'card-physical',
  testId,
}) => {
  const [pressed, setPressed] = useState(false);

  return (
    <div
      data-testid={testId}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={(e) => {
        if (!onClick) return;
        if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
        onClick();
      }}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      onPointerDown={() => !reducedMotion && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      className={`${toneClass} rounded-2xl transition-transform duration-150 ${
        onClick ? 'cursor-pointer' : ''
      } ${!reducedMotion && pressed ? 'scale-[0.985] translate-y-[1.5px]' : 'hover:-translate-y-0.5'} ${className}`}
    >
      {children}
    </div>
  );
};
