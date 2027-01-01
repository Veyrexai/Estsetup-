import React from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description: string;
  nextStep?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  eyebrow,
  title,
  description,
  nextStep,
  actions,
  className = '',
}) => (
  <div
    className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#141413]/[0.08] ${className}`}
  >
    <div className="space-y-1 min-w-0 max-w-2xl">
      {eyebrow && (
        <div className="text-[11px] font-medium text-[#8A6D46] tracking-tight">{eyebrow}</div>
      )}
      <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#141413] leading-tight">
        {title}
      </h1>
      <p className="text-sm text-[#52514D] leading-relaxed">{description}</p>
      {nextStep && (
        <p className="text-xs text-[#76746E] pt-0.5">
          <span className="font-medium text-[#141413]">Suggested next step:</span> {nextStep}
        </p>
      )}
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
    )}
  </div>
);
