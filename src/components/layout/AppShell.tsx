import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { TOOL_REGISTRY } from '../../types/tools';
import type { ThemeMode } from '../../lib/theme';
import {
  ChevronDownIcon,
  CloseIcon,
  FileKitMark,
  ToolIcon,
} from '../icons/ToolIcons';
import { ThemeToggle } from './ThemeToggle';

interface AppShellProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  children: ReactNode;
}

export function AppShell({ theme, onToggleTheme, children }: AppShellProps) {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const quickTools = TOOL_REGISTRY.filter((tool) => tool.quickNav);
  const pdfTools = TOOL_REGISTRY.filter((tool) => tool.category === 'pdf');
  const photoTools = TOOL_REGISTRY.filter((tool) => tool.category === 'photo');

  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
    if (typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setDrawerOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header className="sticky top-0 z-40 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 lg:gap-6 min-w-0">
            <Link
              to="/"
              aria-label="FileKit Home"
              className="flex items-center gap-2.5 shrink-0 min-h-[44px]"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center">
                <FileKitMark className="w-5 h-5" />
              </span>
              <span className="font-display font-extrabold text-lg tracking-tight text-[var(--ink-primary)]">
                File<span className="text-[var(--accent-text)]">Kit</span>
              </span>
            </Link>

            <nav aria-label="Primary tools" className="hidden lg:flex items-center gap-1">
              {quickTools.map((tool) => {
                const active = location.pathname === tool.path;
                return (
                  <Link
                    key={tool.id}
                    to={tool.path}
                    className={`min-h-[40px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {tool.shortName}
                  </Link>
                );
              })}

              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={menuOpen}
                  aria-haspopup="true"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="min-h-[40px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                >
                  All Tools
                  <ChevronDownIcon
                    className={`w-4 h-4 transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {menuOpen && (
                  <div className="absolute left-0 top-full mt-2 w-[540px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg p-4 grid grid-cols-2 gap-4 z-50">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] px-2 pb-2">
                        PDF Studio
                      </p>
                      <div className="space-y-0.5">
                        {pdfTools.map((tool) => (
                          <Link
                            key={tool.id}
                            to={tool.path}
                            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                              location.pathname === tool.path
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold'
                                : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <ToolIcon id={tool.id} className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                            <span className="truncate">{tool.name}</span>
                          </Link>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[var(--photo-text)] px-2 pb-2">
                        Photo Studio
                      </p>
                      <div className="space-y-0.5">
                        {photoTools.map((tool) => (
                          <Link
                            key={tool.id}
                            to={tool.path}
                            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                              location.pathname === tool.path
                                ? 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)] font-semibold'
                                : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <ToolIcon id={tool.id} className="w-4 h-4 shrink-0 text-[var(--photo-text)]" />
                            <span className="truncate">{tool.name}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open all tools menu"
              className="lg:hidden min-h-[44px] px-3.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              Tools
              <ChevronDownIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All FileKit Tools"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end lg:hidden"
        >
          <div className="w-full max-w-sm h-full bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <span className="font-display font-bold text-base text-[var(--ink-primary)]">
                All Tools
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close tools menu"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] cursor-pointer"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <Link
                to="/"
                className={`flex items-center min-h-[44px] px-3 rounded-lg text-sm font-semibold ${
                  location.pathname === '/'
                    ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Home Hub
              </Link>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] px-3 pb-2">
                  PDF Studio
                </p>
                <div className="space-y-1">
                  {pdfTools.map((tool) => (
                    <Link
                      key={tool.id}
                      to={tool.path}
                      className={`flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium ${
                        location.pathname === tool.path
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <ToolIcon id={tool.id} className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                      {tool.name}
                    </Link>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--photo-text)] px-3 pb-2">
                  Photo Studio
                </p>
                <div className="space-y-1">
                  {photoTools.map((tool) => (
                    <Link
                      key={tool.id}
                      to={tool.path}
                      className={`flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium ${
                        location.pathname === tool.path
                          ? 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)] font-semibold'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <ToolIcon id={tool.id} className="w-4 h-4 shrink-0 text-[var(--photo-text)]" />
                      {tool.name}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col w-full">{children}</main>

      <footer className="mt-auto border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
          <p>Processed locally in your browser. Files stay on your device with zero server uploads.</p>
          <p className="font-display font-bold text-[var(--ink-primary)]">
            File<span className="text-[var(--accent-text)]">Kit</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
