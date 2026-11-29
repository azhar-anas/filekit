import type { ReactNode } from 'react';
import { CheckIcon } from '../icons/ToolIcons';

interface StatusBannerProps {
  tone: 'success' | 'warning' | 'danger' | 'info';
  title: string;
  description?: string;
  action?: ReactNode;
}

const TONE_STYLES = {
  success:
    'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]',
  warning:
    'bg-[var(--warning-bg)] border-[var(--warning-border)] text-[var(--warning)]',
  danger:
    'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)]',
  info:
    'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-primary)]',
};

export function StatusBanner({ tone, title, description, action }: StatusBannerProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${TONE_STYLES[tone]}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {tone === 'success' && (
          <span className="w-8 h-8 rounded-lg bg-[#047857] text-white flex items-center justify-center shrink-0">
            <CheckIcon className="w-4 h-4" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-bold leading-snug">{title}</p>
          {description && <p className="text-xs opacity-90 mt-0.5 break-words">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
