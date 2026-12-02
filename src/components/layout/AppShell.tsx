import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  PDF_STUDIO_COLUMNS,
  PHOTO_STUDIO_COLUMNS,
  TOOL_REGISTRY,
  getToolsByStudioColumn,
  resolveToolByPathname,
  searchTools,
  type ToolCategory,
  type ToolMeta,
} from '../../types/tools';
import type { ThemeMode } from '../../lib/theme';
import {
  ChevronDownIcon,
  CloseIcon,
  FileKitMark,
  GitHubIcon,
  InstagramIcon,
  LinkedInIcon,
  MenuIcon,
  SearchIcon,
  ToolIcon,
} from '../icons/ToolIcons';
import { CommandPalette } from '../ui/CommandPalette';
import { ThemeToggle } from './ThemeToggle';

interface AppShellProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  children: ReactNode;
}

type OpenStudio = ToolCategory | null;

const HOVER_OPEN_DELAY_MS = 120;
const HOVER_CLOSE_DELAY_MS = 160;

function MegaMenuColumn({
  title,
  tools,
  studio,
  activeToolId,
  onSelect,
}: {
  title: string;
  tools: ToolMeta[];
  studio: ToolCategory;
  activeToolId: string | null;
  onSelect: () => void;
}) {
  const isPdf = studio === 'pdf';
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] px-2.5 pb-1">
        {title}
      </p>
      <div className="space-y-0.5">
        {tools.map((tool) => {
          const isActive = activeToolId === tool.id;
          return (
            <Link
              key={`${studio}-${tool.id}`}
              to={tool.path}
              onClick={onSelect}
              className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? isPdf
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold'
                    : 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)] font-semibold'
                  : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <ToolIcon
                id={tool.id}
                className={`w-4 h-4 shrink-0 ${
                  isPdf ? 'text-[var(--accent-text)]' : 'text-[var(--photo-text)]'
                }`}
              />
              <span className="truncate">{tool.name}</span>
              {tool.dualFormat && (
                <span className="ml-auto px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-semibold text-[var(--ink-secondary)] shrink-0">
                  PDF + Photo
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AppShell({ theme, onToggleTheme, children }: AppShellProps) {
  const location = useLocation();
  const activeTool = useMemo(() => resolveToolByPathname(location.pathname), [location.pathname]);
  const headerRef = useRef<HTMLElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [openStudio, setOpenStudio] = useState<OpenStudio>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileQuery, setMobileQuery] = useState('');
  const [mobileAccordion, setMobileAccordion] = useState<{ pdf: boolean; photo: boolean }>({
    pdf: true,
    photo: true,
  });

  const quickTools = useMemo(() => TOOL_REGISTRY.filter((tool) => tool.quickNav), []);
  const mobileSearchResults = useMemo(() => searchTools(mobileQuery, 'all'), [mobileQuery]);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleOpen = useCallback(
    (studio: ToolCategory) => {
      clearTimers();
      openTimerRef.current = window.setTimeout(() => {
        setOpenStudio(studio);
      }, HOVER_OPEN_DELAY_MS);
    },
    [clearTimers],
  );

  const scheduleClose = useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenStudio(null);
    }, HOVER_CLOSE_DELAY_MS);
  }, [clearTimers]);

  useEffect(() => {
    clearTimers();
    setOpenStudio(null);
    setDrawerOpen(false);
    setMobileQuery('');
    if (typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, [clearTimers, location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenStudio(null);
        setDrawerOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        setOpenStudio(null);
        setDrawerOpen(false);
        setPaletteOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenStudio(null);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      clearTimers();
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [clearTimers]);

  const isHomePage = location.pathname === '/';
  const isPdfStudioActive = Boolean(
    activeTool && activeTool.categories.includes('pdf') && !activeTool.quickNav,
  );
  const isPhotoStudioActive = Boolean(
    activeTool && activeTool.categories.includes('photo') && !activeTool.quickNav,
  );

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header
        ref={headerRef}
        className="sticky top-0 z-40 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]"
      >
        <div className="relative w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 xl:gap-6 min-w-0">
            <Link
              to="/"
              aria-label="FileKit Home"
              className="flex items-center gap-3 shrink-0 min-h-[44px]"
            >
              <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center">
                <FileKitMark className="w-5 h-5 sm:w-6 sm:h-6" />
              </span>
              <span className="font-display font-extrabold text-xl sm:text-[22px] tracking-tight text-[var(--ink-primary)]">
                File<span className="text-[var(--accent-text)]">Kit</span>
              </span>
            </Link>

            <nav aria-label="Primary tools" className="hidden lg:flex items-center gap-1.5 xl:gap-2">
              {quickTools.map((tool) => {
                const active = activeTool?.id === tool.id;
                return (
                  <Link
                    key={tool.id}
                    to={tool.path}
                    onMouseEnter={() => {
                      clearTimers();
                      setOpenStudio(null);
                    }}
                    className={`min-h-[42px] px-3 xl:px-3.5 py-2 rounded-lg text-sm xl:text-[15px] font-semibold inline-flex items-center whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {tool.shortName}
                  </Link>
                );
              })}

              <button
                type="button"
                aria-expanded={openStudio === 'pdf'}
                aria-haspopup="true"
                onMouseEnter={() => scheduleOpen('pdf')}
                onMouseLeave={scheduleClose}
                onFocus={() => {
                  clearTimers();
                  setOpenStudio('pdf');
                }}
                onClick={(e) => e.preventDefault()}
                className={`min-h-[42px] px-3 xl:px-3.5 py-2 rounded-lg text-sm xl:text-[15px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-default select-none transition-colors ${
                  openStudio === 'pdf' || isPdfStudioActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                    : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                PDF Studio
                <ChevronDownIcon
                  className={`w-4 h-4 transition-transform duration-150 ${
                    openStudio === 'pdf' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                aria-expanded={openStudio === 'photo'}
                aria-haspopup="true"
                onMouseEnter={() => scheduleOpen('photo')}
                onMouseLeave={scheduleClose}
                onFocus={() => {
                  clearTimers();
                  setOpenStudio('photo');
                }}
                onClick={(e) => e.preventDefault()}
                className={`min-h-[42px] px-3 xl:px-3.5 py-2 rounded-lg text-sm xl:text-[15px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-default select-none transition-colors ${
                  openStudio === 'photo' || isPhotoStudioActive
                    ? 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
                    : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Photo Studio
                <ChevronDownIcon
                  className={`w-4 h-4 transition-transform duration-150 ${
                    openStudio === 'photo' ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isHomePage && (
              <button
                type="button"
                onClick={() => {
                  setOpenStudio(null);
                  setPaletteOpen(true);
                }}
                aria-label="Open command search"
                className="hidden lg:inline-flex min-h-[44px] px-3.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] text-xs sm:text-sm font-semibold items-center gap-2 cursor-pointer transition-colors"
              >
                <SearchIcon className="w-4 h-4 shrink-0" />
                <span>Search</span>
                <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] font-mono text-[var(--ink-secondary)]">
                  Ctrl+K
                </kbd>
              </button>
            )}

            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open all tools menu"
              className="lg:hidden min-h-[44px] px-3 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MenuIcon className="w-4 h-4" />
              <span>Tools</span>
            </button>
          </div>

          {openStudio && (
            <div
              onMouseEnter={clearTimers}
              onMouseLeave={scheduleClose}
              className="hidden lg:block absolute left-1/2 -translate-x-1/2 top-full pt-1.5 w-[min(980px,calc(100vw-3rem))] z-50"
            >
              <div
                role="region"
                aria-label={openStudio === 'pdf' ? 'PDF Studio tools' : 'Photo Studio tools'}
                className="grid grid-cols-3 gap-6 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl p-6"
              >
                {openStudio === 'pdf'
                  ? PDF_STUDIO_COLUMNS.map((col) => (
                      <MegaMenuColumn
                        key={col.id}
                        title={col.title}
                        studio="pdf"
                        activeToolId={activeTool?.id ?? null}
                        tools={getToolsByStudioColumn('pdf', col.id)}
                        onSelect={() => setOpenStudio(null)}
                      />
                    ))
                  : PHOTO_STUDIO_COLUMNS.map((col) => (
                      <MegaMenuColumn
                        key={col.id}
                        title={col.title}
                        studio="photo"
                        activeToolId={activeTool?.id ?? null}
                        tools={getToolsByStudioColumn('photo', col.id)}
                        onSelect={() => setOpenStudio(null)}
                      />
                    ))}
              </div>
            </div>
          )}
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

            <div className="sticky top-0 z-10 p-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
              <div className="relative">
                <SearchIcon className="w-4 h-4 text-[var(--ink-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={mobileQuery}
                  onChange={(e) => setMobileQuery(e.target.value)}
                  placeholder="Search 24 tools..."
                  aria-label="Search tools in menu"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[var(--border-control)] bg-[var(--bg-canvas)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {mobileQuery.trim() ? (
                mobileSearchResults.length === 0 ? (
                  <p className="text-xs text-[var(--ink-secondary)] text-center py-6">
                    No tools match &quot;{mobileQuery.trim()}&quot;.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {mobileSearchResults.map((tool) => {
                      const isPhotoOnly = !tool.categories.includes('pdf');
                      return (
                        <Link
                          key={tool.id}
                          to={tool.path}
                          className="flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <ToolIcon
                            id={tool.id}
                            className={`w-4 h-4 shrink-0 ${
                              isPhotoOnly ? 'text-[var(--photo-text)]' : 'text-[var(--accent-text)]'
                            }`}
                          />
                          <span className="truncate">{tool.name}</span>
                          {tool.dualFormat && (
                            <span className="ml-auto px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-semibold text-[var(--ink-secondary)]">
                              PDF + Photo
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )
              ) : (
                <>
                  <Link
                    to="/"
                    className={`flex items-center min-h-[42px] px-3 rounded-lg text-sm font-semibold ${
                      location.pathname === '/'
                        ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    Home Hub
                  </Link>

                  <div className="rounded-xl border border-[var(--border-hairline)] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={mobileAccordion.pdf}
                      onClick={() =>
                        setMobileAccordion((cur) => ({ ...cur, pdf: !cur.pdf }))
                      }
                      className="w-full min-h-[44px] px-3.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] bg-[var(--bg-subtle)]/50 cursor-pointer"
                    >
                      <span>PDF Studio</span>
                      <ChevronDownIcon
                        className={`w-4 h-4 transition-transform ${
                          mobileAccordion.pdf ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {mobileAccordion.pdf && (
                      <div className="p-2 space-y-3">
                        {PDF_STUDIO_COLUMNS.map((col) => (
                          <MegaMenuColumn
                            key={col.id}
                            title={col.title}
                            studio="pdf"
                            activeToolId={activeTool?.id ?? null}
                            tools={getToolsByStudioColumn('pdf', col.id)}
                            onSelect={() => setDrawerOpen(false)}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--border-hairline)] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={mobileAccordion.photo}
                      onClick={() =>
                        setMobileAccordion((cur) => ({ ...cur, photo: !cur.photo }))
                      }
                      className="w-full min-h-[44px] px-3.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--photo-text)] bg-[var(--bg-subtle)]/50 cursor-pointer"
                    >
                      <span>Photo Studio</span>
                      <ChevronDownIcon
                        className={`w-4 h-4 transition-transform ${
                          mobileAccordion.photo ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {mobileAccordion.photo && (
                      <div className="p-2 space-y-3">
                        {PHOTO_STUDIO_COLUMNS.map((col) => (
                          <MegaMenuColumn
                            key={col.id}
                            title={col.title}
                            studio="photo"
                            activeToolId={activeTool?.id ?? null}
                            tools={getToolsByStudioColumn('photo', col.id)}
                            onSelect={() => setDrawerOpen(false)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      <main className="flex-1 flex flex-col w-full">{children}</main>

      <footer className="mt-auto border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-4 flex flex-col md:flex-row items-center justify-between gap-3 text-xs sm:text-[13px] text-[var(--ink-secondary)]">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-2.5 gap-y-1">
            <Link
              to="/"
              className="font-display font-bold text-sm text-[var(--ink-primary)] hover:opacity-90 transition-opacity"
            >
              File<span className="text-[var(--accent-text)]">Kit</span>
            </Link>
            <span aria-hidden="true" className="text-[var(--border-control)]">
              &middot;
            </span>
            <span>&copy; 2026 Azhar Anas</span>
            <span aria-hidden="true" className="text-[var(--border-control)]">
              &middot;
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[var(--success)] shrink-0"
              />
              Files processed locally
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3.5">
            <nav aria-label="Legal and support" className="flex items-center gap-5">
              <Link
                to="/privacy"
                className={`transition-colors hover:text-[var(--ink-primary)] ${
                  location.pathname === '/privacy' ? 'text-[var(--ink-primary)] font-semibold' : ''
                }`}
              >
                Privacy
              </Link>
              <Link
                to="/terms"
                className={`transition-colors hover:text-[var(--ink-primary)] ${
                  location.pathname === '/terms' ? 'text-[var(--ink-primary)] font-semibold' : ''
                }`}
              >
                Terms
              </Link>
              <a
                href="https://github.com/azhar-anas/filekit/issues/new"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[var(--ink-primary)]"
              >
                Report Bug
              </a>
            </nav>

            <span aria-hidden="true" className="h-4 w-px bg-[var(--border-hairline)]" />

            <div className="flex items-center gap-1">
              <a
                href="https://github.com/azhar-anas"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                title="GitHub"
                className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <GitHubIcon className="w-[18px] h-[18px]" />
              </a>
              <a
                href="https://www.linkedin.com/in/azhar-anas"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                title="LinkedIn"
                className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <LinkedInIcon className="w-[18px] h-[18px]" />
              </a>
              <a
                href="https://www.instagram.com/azharns_"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                title="Instagram"
                className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <InstagramIcon className="w-[18px] h-[18px]" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
