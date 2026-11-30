import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SearchIcon, ToolIcon } from '../components/icons/ToolIcons';
import { Button } from '../components/ui/Button';
import { TOOL_REGISTRY, type ToolCategory, type ToolMeta } from '../types/tools';

type FilterValue = 'all' | ToolCategory;

function ToolCard({ tool }: { tool: ToolMeta }) {
  const isPdf = tool.category === 'pdf';
  return (
    <Link
      to={tool.path}
      className="group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-control)] p-5 flex flex-col justify-between transition-colors duration-150"
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3.5">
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
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
              isPdf
                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                : 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
            }`}
          >
            {isPdf ? 'PDF' : 'Photo'}
          </span>
        </div>

        <h3
          className={`font-display text-[15px] font-bold text-[var(--ink-primary)] transition-colors ${
            isPdf ? 'group-hover:text-[var(--accent-text)]' : 'group-hover:text-[var(--photo-text)]'
          }`}
        >
          {tool.name}
        </h3>
        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1.5 leading-relaxed">
          {tool.summary}
        </p>
      </div>

      <p className="mt-4 pt-3 border-t border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-secondary)]">
        {tool.formatsLabel}
      </p>
    </Link>
  );
}

function SpotlightCard({ tool }: { tool: ToolMeta }) {
  return (
    <Link
      to={tool.path}
      className="group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)] p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 transition-colors duration-150"
    >
      <span className="w-12 h-12 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
        <ToolIcon id={tool.id} className="w-6 h-6" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-base sm:text-lg font-bold text-[var(--ink-primary)] group-hover:text-[var(--accent-text)] transition-colors">
            {tool.name}
          </h3>
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-secondary)] text-[11px] font-semibold">
            {tool.formatsLabel}
          </span>
        </div>
        <p className="text-sm text-[var(--ink-secondary)] mt-1 leading-relaxed">{tool.summary}</p>
      </div>
    </Link>
  );
}

export function HomePage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterValue>('all');

  const normalizedQuery = query.trim().toLowerCase();
  const isFilteredView = normalizedQuery.length > 0 || filter !== 'all';

  const matchingTools = useMemo(() => {
    return TOOL_REGISTRY.filter((tool) => {
      if (filter !== 'all' && tool.category !== filter) return false;
      if (!normalizedQuery) return true;
      const haystack = `${tool.name} ${tool.summary} ${tool.formatsLabel} ${tool.keywords.join(' ')}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [filter, normalizedQuery]);

  const spotlightTools = TOOL_REGISTRY.filter((t) => t.spotlight);
  const remainingPdfTools = TOOL_REGISTRY.filter((t) => t.category === 'pdf' && !t.spotlight);
  const photoTools = TOOL_REGISTRY.filter((t) => t.category === 'photo');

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
            Compress, merge, split, sign, crop, redact, and strip metadata from private documents without uploading a single byte to any server.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64">
            <SearchIcon className="w-4 h-4 text-[var(--ink-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools (e.g. sign, 3x4, KB)..."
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
                { id: 'all', label: 'All (12)' },
                { id: 'pdf', label: 'PDF (6)' },
                { id: 'photo', label: 'Photo (6)' },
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
                      ? 'bg-[var(--accent)] text-white'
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
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              {matchingTools.length} matching {matchingTools.length === 1 ? 'tool' : 'tools'}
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
                No tools match &quot;{query.trim()}&quot;.
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Try keywords like compress, merge, split, sign, crop, blur, or exif.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                Show All 12 Tools
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {matchingTools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-11">
          <section aria-labelledby="heading-frequent" className="space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="heading-frequent"
                className="font-display text-base font-bold text-[var(--ink-primary)]"
              >
                Most Used Workflows
              </h2>
              <span className="text-xs text-[var(--ink-secondary)]">
                Shrink for upload caps or combine multi-file submissions
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {spotlightTools.map((tool) => (
                <SpotlightCard key={tool.id} tool={tool} />
              ))}
            </div>
          </section>

          <section aria-labelledby="heading-pdf" className="space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="heading-pdf"
                className="font-display text-base font-bold text-[var(--ink-primary)]"
              >
                PDF Studio
              </h2>
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                Split, organize, stamp, and sign
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {remainingPdfTools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </section>

          <section aria-labelledby="heading-photo" className="space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="heading-photo"
                className="font-display text-base font-bold text-[var(--ink-primary)]"
              >
                Photo &amp; Privacy Studio
              </h2>
              <span className="text-xs font-semibold text-[var(--photo-text)]">
                Convert, convert to/from PDF, ID crop, redact, strip EXIF
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {photoTools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
