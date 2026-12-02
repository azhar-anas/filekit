import { MoonIcon, SunIcon } from '../icons/ToolIcons';
import type { ThemeMode } from '../../lib/theme';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
    >
      {isDark ? <SunIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <MoonIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
