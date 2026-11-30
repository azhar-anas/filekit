import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckIcon, CloseIcon, DownloadIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageThumbnail } from '../../engines/pdf/pdfjs';
import {
  organizePdfBytes,
  splitPdfBytes,
  type SplitGroupSpec,
} from '../../engines/pdf/pdfLib';
import { downloadBatch, triggerDownload } from '../../lib/download';
import {
  createUid,
  ensureExtension,
  formatBytes,
  getBaseName,
  getExtension,
  parseRangeGroups,
  yieldToMainThread,
} from '../../lib/format';
import { getToolById } from '../../types/tools';

type WorkspaceTab = 'split' | 'organize';
type SplitMode = 'extract' | 'ranges' | 'fixed';

interface ManagedPage {
  id: string;
  originalPage: number;
  thumbUrl: string;
  rotation: number;
}

export function SplitOrganizeTool() {
  const tool = getToolById('split-organize');
  const location = useLocation();
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const loadGenRef = useRef(0);

  const initialTab: WorkspaceTab = location.pathname.includes('organize') && !location.pathname.includes('split')
    ? 'organize'
    : 'split';

  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [file, setFile] = useState<File | null>(null);
  const [originalCount, setOriginalCount] = useState(0);
  const [initialPages, setInitialPages] = useState<ManagedPage[]>([]);
  const [pages, setPages] = useState<ManagedPage[]>([]);
  const [loadingProgress, setLoadingProgress] = useState<{ pct: number; text: string } | null>(null);

  // Split tab state
  const [splitMode, setSplitMode] = useState<SplitMode>('extract');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mergeExtracted, setMergeExtracted] = useState(true);
  const [rangesInput, setRangesInput] = useState('1-2');
  const [fixedStep, setFixedStep] = useState(1);
  const [splitOutputs, setSplitOutputs] = useState<Array<{ name: string; blob: Blob; pageCount: number }>>([]);

  // Organize tab state
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [orgOutputName, setOrgOutputName] = useState('organized-document.pdf');
  const [orgResult, setOrgResult] = useState<{ blob: Blob; name: string; pages: number } | null>(null);

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (location.pathname === '/tools/organize-pdf' || location.pathname === '/organize') {
      setTab('organize');
    } else if (location.pathname === '/tools/split-pdf' || location.pathname === '/split') {
      setTab('split');
    }
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      loadGenRef.current += 1;
    };
  }, []);

  const resetAll = useCallback(() => {
    loadGenRef.current += 1;
    setFile(null);
    setOriginalCount(0);
    setInitialPages([]);
    setPages([]);
    setSelected(new Set());
    setLoadingProgress(null);
    setSplitOutputs([]);
    setOrgResult(null);
  }, []);

  const handleLoadFile = useCallback(
    async (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      if (first.type !== 'application/pdf' && getExtension(first.name) !== 'pdf') {
        pushToast('Please select a valid PDF file.', 'warning');
        return;
      }

      const gen = ++loadGenRef.current;
      setFile(first);
      setOriginalCount(0);
      setInitialPages([]);
      setPages([]);
      setSplitOutputs([]);
      setOrgResult(null);
      setOrgOutputName(`${getBaseName(first.name)}_organized.pdf`);
      setLoadingProgress({ pct: 5, text: 'Opening PDF...' });

      try {
        const pdfDoc = await openPdfJs(first);
        try {
          const total = pdfDoc.numPages;
          if (loadGenRef.current !== gen) return;

          setOriginalCount(total);
          setSelected(new Set(Array.from({ length: total }, (_, i) => i + 1)));
          setRangesInput(
            total > 1 ? `1-${Math.ceil(total / 2)}, ${Math.ceil(total / 2) + 1}-${total}` : '1',
          );

          const loaded: ManagedPage[] = [];
          for (let p = 1; p <= total; p++) {
            if (loadGenRef.current !== gen) return;
            setLoadingProgress({
              pct: Math.round((p / total) * 100),
              text: `Rendering page ${p} of ${total}...`,
            });
            const thumb = await renderPageThumbnail(pdfDoc, p, 200);
            loaded.push({
              id: createUid('spg'),
              originalPage: p,
              thumbUrl: thumb.dataUrl,
              rotation: 0,
            });
            if (p % 4 === 0 || p === total) {
              setPages([...loaded]);
              await yieldToMainThread();
            }
          }
          if (loadGenRef.current === gen) {
            setInitialPages(loaded);
            setPages(loaded);
          }
        } finally {
          await pdfDoc.destroy();
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read PDF.', 'error');
        resetAll();
      } finally {
        if (loadGenRef.current === gen) setLoadingProgress(null);
      }
    },
    [pushToast, resetAll],
  );

  const rangeParsed = useMemo(() => {
    if (originalCount <= 0) return { groups: [], flat: [], error: null };
    return parseRangeGroups(rangesInput, originalCount);
  }, [originalCount, rangesInput]);

  const togglePage = (pageNum: number) => {
    if (splitMode !== 'extract') return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      return next;
    });
    setSplitOutputs([]);
  };

  const quickSelect = (kind: 'all' | 'clear' | 'odd' | 'even') => {
    const next = new Set<number>();
    for (let p = 1; p <= originalCount; p++) {
      if (kind === 'all') next.add(p);
      else if (kind === 'odd' && p % 2 === 1) next.add(p);
      else if (kind === 'even' && p % 2 === 0) next.add(p);
    }
    setSelected(next);
    setSplitOutputs([]);
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p)),
    );
    setOrgResult(null);
  };

  const movePage = (index: number, delta: number) => {
    setPages((prev) => {
      const next = index + delta;
      if (next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item);
      return copy;
    });
    setOrgResult(null);
  };

  const reorderById = (srcId: string, dstId: string) => {
    if (!srcId || !dstId || srcId === dstId) return;
    setPages((prev) => {
      const from = prev.findIndex((p) => p.id === srcId);
      const to = prev.findIndex((p) => p.id === dstId);
      if (from === -1 || to === -1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
    setOrgResult(null);
  };

  const deletePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
    setOrgResult(null);
  };

  const handleRunSplit = async () => {
    if (!file || busy || originalCount === 0) return;
    const base = getBaseName(file.name);
    let specs: SplitGroupSpec[] = [];

    if (splitMode === 'extract') {
      const chosen = Array.from(selected).sort((a, b) => a - b);
      if (chosen.length === 0) {
        pushToast('Select at least one page to extract.', 'warning');
        return;
      }
      specs = mergeExtracted
        ? [{ name: `${base}_extracted.pdf`, pages: chosen }]
        : chosen.map((p) => ({ name: `${base}_page_${p}.pdf`, pages: [p] }));
    } else if (splitMode === 'ranges') {
      if (rangeParsed.error || rangeParsed.groups.length === 0) {
        pushToast(rangeParsed.error || 'Enter valid ranges.', 'warning');
        return;
      }
      specs = rangeParsed.groups.map((g, idx) => ({
        name: `${base}_part${idx + 1}_${g.pages[0]}-${g.pages[g.pages.length - 1]}.pdf`,
        pages: g.pages,
      }));
    } else {
      const step = Math.max(1, fixedStep);
      let partIdx = 1;
      for (let start = 1; start <= originalCount; start += step) {
        const end = Math.min(originalCount, start + step - 1);
        const list: number[] = [];
        for (let p = start; p <= end; p++) list.push(p);
        specs.push({ name: `${base}_part${partIdx++}_${start}-${end}.pdf`, pages: list });
      }
    }

    setBusy(true);
    setSplitOutputs([]);
    try {
      const buf = await file.arrayBuffer();
      const parts = await splitPdfBytes(buf, specs);
      const blobs = parts.map((p) => ({
        name: p.name,
        blob: new Blob([p.bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        pageCount: p.pageCount,
      }));
      setSplitOutputs(blobs);
      await downloadBatch(blobs, `${base}_split.zip`);
      pushToast(`Created ${blobs.length} PDF file${blobs.length > 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to split PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOrganized = async () => {
    if (!file || busy || pages.length === 0) return;
    setBusy(true);
    setOrgResult(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = await organizePdfBytes(
        buf,
        pages.map((p) => ({ originalPage: p.originalPage, rotationDelta: p.rotation })),
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(orgOutputName, 'pdf', 'organized-document.pdf');
      setOrgResult({ blob, name, pages: pages.length });
      triggerDownload(blob, name);
      pushToast('Organized PDF saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save organized PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const fixedChunks = originalCount > 0 ? Math.ceil(originalCount / Math.max(1, fixedStep)) : 0;
  const splitDisabled =
    busy ||
    originalCount === 0 ||
    (splitMode === 'extract' && selected.size === 0) ||
    (splitMode === 'ranges' && Boolean(rangeParsed.error));

  const splitActionLabel = busy
    ? 'Splitting PDF...'
    : splitMode === 'extract'
      ? `Extract ${selected.size} Page${selected.size === 1 ? '' : 's'}`
      : splitMode === 'ranges'
        ? `Create ${rangeParsed.groups.length} PDF${rangeParsed.groups.length === 1 ? '' : 's'}`
        : `Split into ${fixedChunks} PDF${fixedChunks === 1 ? '' : 's'}`;

  const deletedCount = Math.max(0, originalCount - pages.length);

  return (
    <>
      <input
        ref={changeInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLoadFile(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={Boolean(file)}
        accept=".pdf,application/pdf"
        multiple={false}
        selectLabel="Select PDF File"
        dropHelper="or drag and drop a PDF document to split, extract, reorder, rotate, or delete pages"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle={tab === 'split' ? 'Split & Extract Controls' : 'Organize & Reorder Controls'}
        inspectorSubtitle={
          tab === 'split'
            ? 'Extract pages, split by ranges, or divide into fixed chunks'
            : 'Reorder, rotate 90 degrees, or delete sheets losslessly'
        }
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    {formatBytes(file.size)} · {originalCount || '...'} page
                    {originalCount === 1 ? '' : 's'} ·{' '}
                    {tab === 'split'
                      ? splitMode === 'extract'
                        ? 'Click pages to include or exclude'
                        : 'Preview of source pages'
                      : 'Drag cards or use buttons below each page to reorder, rotate, or remove'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change PDF
                  </Button>
                  <Button variant="ghost" size="sm" onClick={resetAll}>
                    Close
                  </Button>
                </div>
              </div>

              {loadingProgress && (
                <ProgressBar percent={loadingProgress.pct} label={loadingProgress.text} />
              )}

              {tab === 'split' && splitOutputs.length > 0 && (
                <StatusBanner
                  tone="success"
                  title={`Split complete (${splitOutputs.length} PDF${splitOutputs.length > 1 ? 's' : ''})`}
                  description={
                    splitOutputs.length === 1
                      ? `${splitOutputs[0].name} (${formatBytes(splitOutputs[0].blob.size)})`
                      : `Bundled ${splitOutputs.length} split PDFs as ZIP`
                  }
                  action={
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => downloadBatch(splitOutputs, `${getBaseName(file.name)}_split.zip`)}
                    >
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              {tab === 'organize' && orgResult && (
                <StatusBanner
                  tone="success"
                  title={`Saved ${orgResult.pages} page${orgResult.pages === 1 ? '' : 's'}`}
                  description={`${orgResult.name} (${formatBytes(orgResult.blob.size)})`}
                  action={
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => triggerDownload(orgResult.blob, orgResult.name)}
                    >
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              {tab === 'split' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {initialPages.map((p) => {
                    const isSelected = splitMode === 'extract' && selected.has(p.originalPage);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePage(p.originalPage)}
                        aria-pressed={splitMode === 'extract' ? isSelected : undefined}
                        className={`relative rounded-xl border-2 p-2.5 flex flex-col items-center transition-colors bg-[var(--bg-surface)] ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-hairline)] hover:border-[var(--border-control)]'
                        } ${splitMode === 'extract' ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <div className="relative w-full aspect-[3/4] rounded-lg bg-[var(--bg-subtle)] overflow-hidden flex items-center justify-center border border-[var(--border-hairline)]">
                          <img
                            src={p.thumbUrl}
                            alt={`Page ${p.originalPage}`}
                            className="max-w-full max-h-full object-contain"
                          />
                          {splitMode === 'extract' && (
                            <span
                              className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center border-2 ${
                                isSelected
                                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-control)] text-transparent'
                              }`}
                            >
                              <CheckIcon className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-xs font-bold mt-2 tabular-nums ${
                            isSelected ? 'text-[var(--accent-soft-text)]' : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          Page {p.originalPage}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : pages.length === 0 && !loadingProgress ? (
                <StatusBanner
                  tone="warning"
                  title="All pages removed"
                  description="Restore the original pages to continue editing."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPages(initialPages.map((p) => ({ ...p, rotation: 0 })))}
                    >
                      Restore Pages
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {pages.map((p, idx) => (
                    <article
                      key={p.id}
                      draggable
                      onDragStart={() => setDragId(p.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOverId(p.id);
                      }}
                      onDragLeave={() => setOverId((cur) => (cur === p.id ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragId) reorderById(dragId, p.id);
                        setDragId(null);
                        setOverId(null);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverId(null);
                      }}
                      className={`rounded-xl border bg-[var(--bg-surface)] p-2.5 flex flex-col gap-2 cursor-grab active:cursor-grabbing ${
                        overId === p.id ? 'drag-card-over' : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="relative w-full aspect-[3/4] rounded-lg bg-[var(--bg-subtle)] overflow-hidden flex items-center justify-center border border-[var(--border-hairline)]">
                        <img
                          src={p.thumbUrl}
                          alt={`Page ${p.originalPage}`}
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="max-w-full max-h-full object-contain transition-transform duration-150 pointer-events-none"
                        />
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[var(--bg-surface)]/95 border border-[var(--border-hairline)] text-[10px] font-bold text-[var(--ink-primary)] tabular-nums">
                          #{idx + 1}
                        </span>
                        {p.rotation !== 0 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[var(--accent)] text-white text-[10px] font-bold tabular-nums">
                            {p.rotation}°
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="text-[11px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                          Orig. {p.originalPage}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label={`Move page ${p.originalPage} earlier`}
                            onClick={() => movePage(idx, -1)}
                            className="w-7 h-7 rounded-md border border-[var(--border-control)] text-[11px] font-bold text-[var(--ink-primary)] disabled:opacity-35 cursor-pointer"
                          >
                            &lt;
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            aria-label={`Move page ${p.originalPage} later`}
                            onClick={() => movePage(idx, 1)}
                            className="w-7 h-7 rounded-md border border-[var(--border-control)] text-[11px] font-bold text-[var(--ink-primary)] disabled:opacity-35 cursor-pointer"
                          >
                            &gt;
                          </button>
                          <button
                            type="button"
                            aria-label={`Rotate page ${p.originalPage} clockwise`}
                            onClick={() => rotatePage(p.id, 90)}
                            className="w-7 h-7 rounded-md border border-[var(--border-control)] inline-flex items-center justify-center text-[var(--ink-primary)] cursor-pointer"
                          >
                            <RotateIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete page ${p.originalPage}`}
                            onClick={() => deletePage(p.id)}
                            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                          >
                            <CloseIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )
        }
        inspectorBody={
          <>
            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Workspace Mode
              </span>
              <SegmentedControl
                ariaLabel="Split or Organize mode"
                columns={2}
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'split', label: 'Split / Extract' },
                  { value: 'organize', label: 'Reorder / Remove' },
                ]}
              />
            </div>

            {tab === 'split' ? (
              <>
                <SegmentedControl
                  ariaLabel="Split mode"
                  columns={3}
                  value={splitMode}
                  onChange={(m) => {
                    setSplitMode(m);
                    setSplitOutputs([]);
                  }}
                  options={[
                    { value: 'extract', label: 'Extract' },
                    { value: 'ranges', label: 'Ranges' },
                    { value: 'fixed', label: 'Fixed' },
                  ]}
                />

                {splitMode === 'extract' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--ink-primary)]">Selected Pages</span>
                      <span className="font-bold text-[var(--accent-soft-text)] bg-[var(--accent-soft)] px-2 py-0.5 rounded tabular-nums">
                        {selected.size} of {originalCount}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="secondary" size="sm" onClick={() => quickSelect('all')}>
                        Select All
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => quickSelect('clear')}>
                        Clear
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => quickSelect('odd')}>
                        Odd Pages
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => quickSelect('even')}>
                        Even Pages
                      </Button>
                    </div>
                    <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mergeExtracted}
                        onChange={(e) => setMergeExtracted(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                      />
                      <div>
                        <span className="text-xs font-bold text-[var(--ink-primary)] block">
                          Merge extracted pages into one PDF
                        </span>
                        <span className="text-xs text-[var(--ink-secondary)] block mt-0.5">
                          Uncheck to export each page as a separate PDF inside a ZIP archive.
                        </span>
                      </div>
                    </label>
                  </div>
                )}

                {splitMode === 'ranges' && (
                  <div className="space-y-3">
                    <label
                      htmlFor="splitRangesInput"
                      className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
                    >
                      Custom Page Ranges
                    </label>
                    <input
                      id="splitRangesInput"
                      type="text"
                      value={rangesInput}
                      onChange={(e) => {
                        setRangesInput(e.target.value);
                        setSplitOutputs([]);
                      }}
                      placeholder="e.g. 1-3, 4-6, 8"
                      className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
                    />
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Separate each output PDF with a comma. Single pages (like 5) are valid.
                    </p>
                    {rangeParsed.error ? (
                      <p className="text-xs font-semibold text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-3 py-2">
                        {rangeParsed.error}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {rangeParsed.groups.map((g, i) => (
                          <span
                            key={`${g.label}-${i}`}
                            className="px-2.5 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-text)] text-xs font-bold"
                          >
                            PDF {i + 1}: {g.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {splitMode === 'fixed' && (
                  <div className="space-y-3">
                    <label
                      htmlFor="splitFixedInput"
                      className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
                    >
                      Pages Per Split File
                    </label>
                    <input
                      id="splitFixedInput"
                      type="number"
                      min={1}
                      max={Math.max(1, originalCount)}
                      value={fixedStep}
                      onChange={(e) => {
                        setFixedStep(Math.max(1, Number.parseInt(e.target.value, 10) || 1));
                        setSplitOutputs([]);
                      }}
                      className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-bold text-[var(--ink-primary)] tabular-nums"
                    />
                    <p className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3 text-xs text-[var(--ink-secondary)] tabular-nums">
                      This {originalCount}-page PDF will split into{' '}
                      <strong className="text-[var(--ink-primary)]">
                        {fixedChunks} PDF file{fixedChunks === 1 ? '' : 's'}
                      </strong>{' '}
                      ({fixedStep} page{fixedStep === 1 ? '' : 's'} each).
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Original Pages</span>
                    <span className="font-bold text-[var(--ink-primary)]">{originalCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Remaining Pages</span>
                    <span className="font-bold text-[var(--ink-primary)]">{pages.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-secondary)]">Removed Pages</span>
                    <span className="font-bold text-[var(--danger)]">{deletedCount}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                    Bulk Actions
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 270) % 360 })));
                        setOrgResult(null);
                      }}
                    >
                      Rotate All -90°
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })));
                        setOrgResult(null);
                      }}
                    >
                      Rotate All +90°
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPages((prev) => [...prev].reverse());
                        setOrgResult(null);
                      }}
                    >
                      Reverse Order
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setPages(initialPages.map((p) => ({ ...p, rotation: 0 })));
                        setOrgResult(null);
                      }}
                    >
                      Reset All
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="orgFilename"
                    className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
                  >
                    Output Filename
                  </label>
                  <input
                    id="orgFilename"
                    type="text"
                    value={orgOutputName}
                    onChange={(e) => setOrgOutputName(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
                  />
                </div>
              </>
            )}
          </>
        }
        inspectorFooter={
          tab === 'split' ? (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={splitDisabled}
              onClick={handleRunSplit}
            >
              {splitActionLabel}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={busy || pages.length === 0}
              onClick={handleSaveOrganized}
            >
              {busy ? 'Saving PDF...' : `Save Organized PDF (${pages.length} pages)`}
            </Button>
          )
        }
      />
    </>
  );
}
