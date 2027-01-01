import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger' | 'accent';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#141413] text-white border border-transparent hover:bg-[#292826] active:scale-[0.985] shadow-[0_2px_8px_rgba(20,20,19,0.14)]',
  accent:
    'bg-[#0F766E] text-white border border-transparent hover:bg-[#0D625B] active:scale-[0.985] shadow-[0_2px_8px_rgba(15,118,110,0.18)]',
  secondary:
    'bg-white/95 text-[#141413] border border-[#141413]/[0.12] hover:bg-white hover:border-[#141413]/[0.22] active:scale-[0.985] shadow-[0_1px_2px_rgba(20,20,19,0.03)]',
  subtle:
    'bg-transparent text-[#52514D] border border-transparent hover:bg-[#141413]/[0.05] hover:text-[#141413]',
  danger:
    'bg-[#B91C1C] text-white border border-transparent hover:bg-[#991B1B] active:scale-[0.985] shadow-[0_2px_8px_rgba(185,28,28,0.18)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[34px] px-3.5 py-1.5 text-xs rounded-full gap-1.5',
  md: 'min-h-[38px] px-4 py-2 text-xs font-medium rounded-full gap-2',
  lg: 'min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-full gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  className = '',
  children,
  type = 'button',
  disabled,
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled}
    className={`inline-flex items-center justify-center font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 disabled:opacity-45 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    {...rest}
  >
    {leadingIcon}
    <span>{children}</span>
    {trailingIcon}
  </button>
);

export const Card: React.FC<
  React.HTMLAttributes<HTMLDivElement> & {
    padding?: 'none' | 'sm' | 'md' | 'lg';
    elevated?: boolean;
  }
> = ({ padding = 'md', elevated = false, className = '', children, ...rest }) => {
  const pad =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6 sm:p-7'
          : 'p-5';
  return (
    <div
      className={`rounded-2xl bg-white/95 border border-[#141413]/[0.08] ${
        elevated
          ? 'shadow-[0_2px_6px_rgba(20,20,19,0.03),0_16px_38px_-14px_rgba(20,20,19,0.09)]'
          : 'shadow-[0_1px_3px_rgba(20,20,19,0.03),0_8px_24px_-12px_rgba(20,20,19,0.04)]'
      } ${pad} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[#F4F3EF] text-[#52514D] border-[#141413]/[0.08]',
  success: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]/70',
  warning: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]/80',
  danger: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]/80',
  accent: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]/80',
};

export const StatusTag: React.FC<{
  tone?: StatusTone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, icon, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium rounded-full border whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${className}`}
  >
    {icon}
    <span>{children}</span>
  </span>
);

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'warning';
  onClick?: () => void;
  className?: string;
}> = ({ label, value, detail, icon, tone = 'default', onClick, className = '' }) => {
  const interactive = Boolean(onClick);
  const valueTone =
    tone === 'accent'
      ? 'text-[#0F766E]'
      : tone === 'warning'
        ? 'text-[#92400E]'
        : 'text-[#141413]';

  const content = (
    <>
      <div className="flex items-center justify-between gap-2 text-xs text-[#76746E]">
        <span className="truncate font-medium">{label}</span>
        {icon && <span className="text-[#8B8982] shrink-0">{icon}</span>}
      </div>
      <div className={`mt-3 font-display text-2xl sm:text-[26px] font-semibold tracking-tight tabular-nums leading-none ${valueTone}`}>
        {value}
      </div>
      {detail && <div className="mt-2 text-xs text-[#76746E] truncate">{detail}</div>}
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`text-left w-full p-5 rounded-2xl bg-white/95 border border-[#141413]/[0.08] shadow-[0_1px_3px_rgba(20,20,19,0.03)] hover:bg-white hover:border-[#141413]/[0.18] hover:-translate-y-0.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`p-5 rounded-2xl bg-white/95 border border-[#141413]/[0.08] shadow-[0_1px_3px_rgba(20,20,19,0.03)] ${className}`}>
      {content}
    </div>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, description, action, className = '' }) => (
  <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
    <div className="min-w-0">
      <h2 className="font-display text-sm sm:text-base font-semibold text-[#141413] tracking-tight">
        {title}
      </h2>
      {description && <p className="text-xs text-[#76746E] mt-0.5 leading-relaxed">{description}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const FieldLabel: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <label className={`block text-xs font-medium text-[#52514D] mb-1.5 ${className}`} {...rest}>
    {children}
  </label>
);

const BASE_CONTROL_CLASSES =
  'w-full bg-white border border-[#141413]/[0.13] rounded-xl px-3.5 text-sm text-[#141413] placeholder:text-[#9A9891] transition-colors focus:outline-none focus:border-[#141413] focus-visible:ring-2 focus-visible:ring-[#141413]/10 disabled:bg-[#F4F3EF] disabled:text-[#76746E]';

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...rest
}) => <input className={`h-10 py-2 ${BASE_CONTROL_CLASSES} ${className}`} {...rest} />;

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <select className={`h-10 py-1.5 ${BASE_CONTROL_CLASSES} pr-9 ${className}`} {...rest}>
    {children}
  </select>
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...rest
}) => <textarea className={`py-2.5 leading-relaxed ${BASE_CONTROL_CLASSES} ${className}`} {...rest} />;

export function SegmentedTabs<T extends string>({
  value,
  options,
  onChange,
  className = '',
  ariaLabel = 'View options',
}: {
  value: T;
  options: Array<{ id: T; label: string; count?: number; icon?: React.ReactNode }>;
  onChange: (next: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#141413]/[0.05] border border-[#141413]/[0.05] ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-all duration-150 whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[#141413] text-white shadow-[0_2px_8px_rgba(20,20,19,0.16)]'
                : 'text-[#52514D] hover:text-[#141413]'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-white/75' : 'text-[#76746E]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
