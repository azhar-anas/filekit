import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { searchTools, type ToolMeta } from '../../types/tools';
import { CloseIcon, SearchIcon, ToolIcon } from '../icons/ToolIcons';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const results = useMemo(() => searchTools(query, 'all'), [query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = itemRefs.current[activeIndex];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const selectTool = (tool: ToolMeta) => {
    onClose();
    navigate(tool.path);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      selectTool(results[activeIndex]);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search tools"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-start justify-center p-4 sm:pt-[10vh]"
    >
      <div className="w-full max-w-xl rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[78dvh]">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-hairline)]">
          <SearchIcon className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools (e.g. compress, password, redact, excel, blur)..."
            aria-label="Command palette search"
            className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none min-h-[32px]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div
          role="listbox"
          aria-label="Matching tools"
          className="overflow-y-auto p-2 space-y-0.5 flex-1"
        >
          {results.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                No tools found for &quot;{query.trim()}&quot;
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Try keywords like compress, merge, password, redact, blur, excel, or exif.
              </p>
            </div>
          ) : (
            results.map((tool, index) => {
              const isSelected = index === activeIndex;
              const isPhotoPrimary = !tool.categories.includes('pdf');
              return (
                <button
                  key={tool.id}
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectTool(tool)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isPhotoPrimary
                        ? 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                    }`}
                  >
                    <ToolIcon id={tool.id} className="w-4 h-4" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">{tool.name}</span>
                      {tool.dualFormat && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[10px] font-semibold text-[var(--ink-secondary)] shrink-0">
                          PDF + Photo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)] truncate">{tool.summary}</p>
                  </div>

                  <span className="text-[11px] font-semibold text-[var(--ink-secondary)] shrink-0 hidden sm:inline">
                    {tool.dualFormat ? 'Shared' : isPhotoPrimary ? 'Photo' : 'PDF'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px]">
                ↑↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px]">
                Enter
              </kbd>{' '}
              Open
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px]">
                Esc
              </kbd>{' '}
              Close
            </span>
          </div>
          <span className="tabular-nums">{results.length} tools</span>
        </div>
      </div>
    </div>
  );
}
