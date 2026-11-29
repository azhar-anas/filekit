interface ProgressBarProps {
  percent: number;
  label: string;
}

export function ProgressBar({ percent, label }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ink-primary)] truncate">{label}</span>
        <span className="font-bold text-[var(--accent-text)] tabular-nums shrink-0">{clamped}%</span>
      </div>
      <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-150"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
