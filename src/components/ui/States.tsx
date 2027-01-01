import React from 'react';
import { AlertCircle } from 'lucide-react';

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, secondaryAction, className = '' }) => (
  <div
    className={`rounded-2xl bg-white/90 border border-[#141413]/[0.08] px-6 py-14 text-center flex flex-col items-center justify-center shadow-[0_1px_3px_rgba(20,20,19,0.03)] ${className}`}
  >
    {icon && (
      <div className="w-12 h-12 rounded-2xl bg-[#F4F3EF] border border-[#141413]/[0.07] text-[#76746E] flex items-center justify-center mb-4">
        {icon}
      </div>
    )}
    <h3 className="font-display text-sm sm:text-base font-semibold text-[#141413]">{title}</h3>
    <p className="mt-1.5 text-xs sm:text-sm text-[#76746E] max-w-md leading-relaxed">
      {description}
    </p>
    {(action || secondaryAction) && (
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {action}
        {secondaryAction}
      </div>
    )}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ message, action, className = '' }) => (
  <div
    role="alert"
    className={`rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#991B1B] ${className}`}
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0" aria-hidden="true" />
      <span className="leading-relaxed">{message}</span>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const LoadingSkeleton: React.FC<{
  preset?: 'dashboard' | 'cards' | 'table' | 'split';
}> = ({ preset = 'dashboard' }) => {
  if (preset === 'cards') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true" aria-label="Loading content">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl bg-white/90 border border-[#141413]/[0.07] overflow-hidden">
            <div className="h-48 est-skeleton" />
            <div className="p-5 space-y-2.5">
              <div className="h-4 w-2/3 rounded-full est-skeleton" />
              <div className="h-3 w-1/2 rounded-full est-skeleton" />
              <div className="h-6 w-1/3 rounded-full est-skeleton mt-3" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (preset === 'table') {
    return (
      <div className="rounded-2xl bg-white/90 border border-[#141413]/[0.07] p-5 space-y-3" aria-busy="true" aria-label="Loading table">
        <div className="h-4 w-40 rounded-full est-skeleton" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-12 w-full rounded-xl est-skeleton" />
        ))}
      </div>
    );
  }

  if (preset === 'split') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" aria-busy="true" aria-label="Loading workspace">
        <div className="lg:col-span-5 h-72 rounded-2xl bg-white/90 border border-[#141413]/[0.07] p-5 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-xl est-skeleton" />
          ))}
        </div>
        <div className="lg:col-span-7 h-72 rounded-2xl bg-white/90 border border-[#141413]/[0.07] p-5 space-y-3">
          <div className="h-5 w-1/3 rounded-full est-skeleton" />
          <div className="h-24 w-full rounded-xl est-skeleton" />
          <div className="h-24 w-full rounded-xl est-skeleton" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading overview">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 h-80 rounded-3xl est-skeleton" />
        <div className="lg:col-span-4 h-80 rounded-3xl bg-white/90 border border-[#141413]/[0.07] p-6 space-y-4">
          <div className="h-4 w-32 rounded-full est-skeleton" />
          <div className="h-10 w-3/4 rounded-xl est-skeleton" />
          <div className="h-24 w-full rounded-2xl est-skeleton" />
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-white/90 border border-[#141413]/[0.07] p-5 space-y-3">
            <div className="h-3 w-20 rounded-full est-skeleton" />
            <div className="h-7 w-24 rounded-full est-skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
};
