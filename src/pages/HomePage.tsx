import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
  ToolIcon,
} from '../components/icons/ToolIcons';
import { Button } from '../components/ui/Button';
import {
  TOOL_REGISTRY,
  getToolsForStudio,
  searchTools,
  type ToolCategory,
  type ToolMeta,
} from '../types/tools';

type FilterValue = 'all' | ToolCategory;

function ToolCard({ tool, accentOverride }: { tool: ToolMeta; accentOverride?: ToolCategory }) {
  const visualStudio = accentOverride ?? tool.category;
  const isPdf = visualStudio === 'pdf';
  return (
    <Link
      to={tool.path}
      className="group h-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-control)] p-4 sm:p-5 flex flex-col justify-between transition-colors duration-150"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <span
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              isPdf
                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] group-hover:bg-[var(--accent)] group-hover:text-white'
                : 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)] group-hover:bg-[var(--photo-accent)] group-hover:text-white'
            }`}
          >
            <ToolIcon id={tool.id} className="w-5 h-5" />
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
              tool.dualFormat
                ? 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                : isPdf
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                  : 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
            }`}
          >
            {tool.dualFormat ? 'PDF + Photo' : isPdf ? 'PDF' : 'Photo'}
          </span>
        </div>

        <h3
          className={`font-display text-[15px] font-bold text-[var(--ink-primary)] transition-colors ${
            isPdf ? 'group-hover:text-[var(--accent-text)]' : 'group-hover:text-[var(--photo-text)]'
          }`}
        >
          {tool.name}
        </h3>
        <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed line-clamp-3">
          {tool.summary}
        </p>
      </div>

      <p className="mt-3.5 pt-3 border-t border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--ink-secondary)] truncate">
        {tool.formatsLabel}
      </p>
    </Link>
  );
}

function StudioCarouselRow({
  id,
  title,
  subtitle,
  studio,
  tools,
  onViewAll,
}: {
  id: string;
  title: string;
  subtitle: string;
  studio: ToolCategory;
  tools: ToolMeta[];
  onViewAll: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(true);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [tools.length, updateScrollState]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(280, Math.round(el.clientWidth * 0.85));
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: direction * distance, behavior: 'smooth' });
    } else {
      el.scrollLeft += direction * distance;
    }
  };

  const isPdf = studio === 'pdf';

  return (
    <section aria-labelledby={id} className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id={id} className="font-display text-base sm:text-lg font-bold text-[var(--ink-primary)]">
            {title}
          </h2>
          <span
            className={`text-xs font-semibold ${
              isPdf ? 'text-[var(--accent-text)]' : 'text-[var(--photo-text)]'
            }`}
          >
            {subtitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
          >
            View all ({tools.length})
          </button>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollByPage(-1)}
              disabled={!canLeft}
              aria-label={`Scroll ${title} left`}
              className="w-8 h-8 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByPage(1)}
              disabled={!canRight}
              aria-label={`Scroll ${title} right`}
              className="w-8 h-8 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        onScroll={updateScrollState}
        className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 fk-no-scrollbar"
      >
        {tools.map((tool) => (
          <div
            key={`${studio}-${tool.id}`}
            className="snap-start shrink-0 w-[82%] sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]"
          >
            <ToolCard tool={tool} accentOverride={studio} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterValue>('all');

  const pdfTools = useMemo(() => getToolsForStudio('pdf'), []);
  const photoTools = useMemo(() => getToolsForStudio('photo'), []);

  const normalizedQuery = query.trim();
  const isFilteredView = normalizedQuery.length > 0 || filter !== 'all';

  const matchingTools = useMemo(
    () => searchTools(normalizedQuery, filter),
    [filter, normalizedQuery],
  );

  return (
    <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[var(--border-hairline)]">
        <div className="max-w-2xl">
          <h1
            className="font-display font-extrabold tracking-tight text-[var(--ink-primary)] leading-tight"
            style={{ fontSize: 'clamp(1.625rem, 2.6vw, 2.25rem)' }}
          >
            Document and photo tools, directly in your browser
          </h1>
          <p className="text-sm sm:text-base text-[var(--ink-secondary)] mt-2.5 leading-relaxed">
            Compress, merge, split, protect, redact, compare, convert, and edit private files without uploading a single byte to any server.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64">
            <SearchIcon className="w-4 h-4 text-[var(--ink-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools (e.g. kompres, kunci, blur)..."
              aria-label="Search tools"
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter tool studio"
            className="inline-flex rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-1 gap-1"
          >
            {(
              [
                { id: 'all', label: `All (${TOOL_REGISTRY.length})` },
                { id: 'pdf', label: `PDF (${pdfTools.length})` },
                { id: 'photo', label: `Photo (${photoTools.length})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`flex-1 sm:flex-none min-h-[36px] px-3 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? tab.id === 'photo'
                        ? 'bg-[var(--photo-accent)] text-white'
                        : 'bg-[var(--accent)] text-white'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {isFilteredView ? (
        <section aria-label="Filtered tools" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--ink-secondary)] tabular-nums">
              {matchingTools.length} Matching {matchingTools.length === 1 ? 'Tool' : 'Tools'}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Reset Filter
            </Button>
          </div>

          {matchingTools.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                No tools match &quot;{normalizedQuery}&quot;.
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Try keywords like compress, password, redact, compare, excel, blur, or exif.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                Show All {TOOL_REGISTRY.length} Tools
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {matchingTools.map((tool) => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  accentOverride={filter === 'photo' ? 'photo' : filter === 'pdf' ? 'pdf' : undefined}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-10">
          <StudioCarouselRow
            id="heading-pdf"
            title="PDF Studio"
            subtitle="Organize, edit, convert, and secure PDFs"
            studio="pdf"
            tools={pdfTools}
            onViewAll={() => setFilter('pdf')}
          />

          <StudioCarouselRow
            id="heading-photo"
            title="Photo Studio"
            subtitle="Convert, edit, create, and protect photos"
            studio="photo"
            tools={photoTools}
            onViewAll={() => setFilter('photo')}
          />
        </div>
      )}
    </div>
  );
}
