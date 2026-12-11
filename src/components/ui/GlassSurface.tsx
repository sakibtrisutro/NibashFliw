import React from 'react';

interface GlassSurfaceProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'subtle' | 'header' | 'warm';
  testId?: string;
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  className = '',
  variant = 'default',
  testId,
}) => {
  const variantClass =
    variant === 'subtle'
      ? 'glass-surface-subtle'
      : variant === 'header'
        ? 'glass-surface-header'
        : variant === 'warm'
          ? 'glass-surface-warm'
          : 'glass-surface-default';

  return (
    <div data-testid={testId} className={`${variantClass} ${className}`}>
      {children}
    </div>
  );
};
