import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageThumbnail } from '../../engines/pdf/pdfjs';
import { splitPdfBytes, type SplitGroupSpec } from '../../engines/pdf/pdfLib';
import { downloadBatch } from '../../lib/download';
import { formatBytes, getBaseName, getExtension, parseRangeGroups, yieldToMainThread } from '../../lib/format';
import { getToolById } from '../../types/tools';

type SplitMode = 'extract' | 'ranges' | 'fixed';

interface SplitPageThumb {
  pageNum: number;
  thumbUrl: string;
}

export function SplitPdfTool() {
  const tool = getToolById('split-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const loadGenRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pages, setPages] = useState<SplitPageThumb[]>([]);
  const [loadingProgress, setLoadingProgress] = useState<{ pct: number; text: string } | null>(null);
  const [mode, setMode] = useState<SplitMode>('extract');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mergeExtracted, setMergeExtracted] = useState(true);
  const [rangesInput, setRangesInput] = useState('1-2');
  const [fixedStep, setFixedStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [outputs, setOutputs] = useState<Array<{ name: string; blob: Blob; pageCount: number }>>([]);

  useEffect(() => {
    return () => {
      loadGenRef.current += 1;
    };
  }, []);

  const resetAll = useCallback(() => {
    loadGenRef.current += 1;
    setFile(null);
    setPageCount(0);
    setPages([]);
    setSelected(new Set());
    setLoadingProgress(null);
    setOutputs([]);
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
      setPages([]);
      setPageCount(0);
      setOutputs([]);
      setLoadingProgress({ pct: 5, text: 'Opening PDF...' });

      try {
        const pdfDoc = await openPdfJs(first);
        try {
          const total = pdfDoc.numPages;
          if (loadGenRef.current !== gen) return;

          setPageCount(total);
          setSelected(new Set(Array.from({ length: total }, (_, i) => i + 1)));
          setRangesInput(
            total > 1 ? `1-${Math.ceil(total / 2)}, ${Math.ceil(total / 2) + 1}-${total}` : '1',
          );

          const rendered: SplitPageThumb[] = [];
          for (let p = 1; p <= total; p++) {
            if (loadGenRef.current !== gen) return;
            setLoadingProgress({
              pct: Math.round((p / total) * 100),
              text: `Rendering page ${p} of ${total}...`,
            });
            const thumb = await renderPageThumbnail(pdfDoc, p, 200);
            rendered.push({ pageNum: p, thumbUrl: thumb.dataUrl });
            if (p % 4 === 0 || p === total) {
              setPages([...rendered]);
              await yieldToMainThread();
            }
          }
        } finally {
          await pdfDoc.destroy();
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read PDF.', 'error');
        resetAll();
      } finally {
        if (loadGenRef.current === gen) {
          setLoadingProgress(null);
        }
      }
    },
    [pushToast, resetAll],
  );

  const rangeParsed = useMemo(() => {
    if (pageCount <= 0) return { groups: [], flat: [], error: null };
    return parseRangeGroups(rangesInput, pageCount);
  }, [pageCount, rangesInput]);

  const togglePage = (pageNum: number) => {
    if (mode !== 'extract') return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      return next;
    });
    setOutputs([]);
  };

  const quickSelect = (kind: 'all' | 'clear' | 'odd' | 'even') => {
    const next = new Set<number>();
    for (let p = 1; p <= pageCount; p++) {
      if (kind === 'all') next.add(p);
      else if (kind === 'odd' && p % 2 === 1) next.add(p);
      else if (kind === 'even' && p % 2 === 0) next.add(p);
    }
    setSelected(next);
    setOutputs([]);
  };

  const handleRun = async () => {
    if (!file || busy || pageCount === 0) return;
    const base = getBaseName(file.name);
    let specs: SplitGroupSpec[] = [];

    if (mode === 'extract') {
      const chosen = Array.from(selected).sort((a, b) => a - b);
      if (chosen.length === 0) {
        pushToast('Select at least one page to extract.', 'warning');
        return;
      }
      specs = mergeExtracted
        ? [{ name: `${base}_extracted.pdf`, pages: chosen }]
        : chosen.map((p) => ({ name: `${base}_page_${p}.pdf`, pages: [p] }));
    } else if (mode === 'ranges') {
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
      for (let start = 1; start <= pageCount; start += step) {
        const end = Math.min(pageCount, start + step - 1);
        const list: number[] = [];
        for (let p = start; p <= end; p++) list.push(p);
        specs.push({ name: `${base}_part${partIdx++}_${start}-${end}.pdf`, pages: list });
      }
    }

    setBusy(true);
    setOutputs([]);
    try {
      const buf = await file.arrayBuffer();
      const parts = await splitPdfBytes(buf, specs);
      const blobs = parts.map((p) => ({
        name: p.name,
        blob: new Blob([p.bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        pageCount: p.pageCount,
      }));
      setOutputs(blobs);
      await downloadBatch(blobs, `${base}_split.zip`);
      pushToast(`Created ${blobs.length} PDF file${blobs.length > 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to split PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const fixedChunks = pageCount > 0 ? Math.ceil(pageCount / Math.max(1, fixedStep)) : 0;
  const actionDisabled =
    busy ||
    pageCount === 0 ||
    (mode === 'extract' && selected.size === 0) ||
    (mode === 'ranges' && Boolean(rangeParsed.error));

  const actionLabel = busy
    ? 'Splitting PDF...'
    : mode === 'extract'
      ? `Extract ${selected.size} Page${selected.size === 1 ? '' : 's'}`
      : mode === 'ranges'
        ? `Create ${rangeParsed.groups.length} PDF${rangeParsed.groups.length === 1 ? '' : 's'}`
        : `Split into ${fixedChunks} PDF${fixedChunks === 1 ? '' : 's'}`;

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
        dropHelper="or drag and drop a PDF document here"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Split Settings"
        inspectorSubtitle="Choose how to divide this PDF"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    {formatBytes(file.size)} · {pageCount || '...'} page{pageCount === 1 ? '' : 's'}
                    {mode === 'extract' ? ' · Click pages to include or exclude' : ''}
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

              {outputs.length > 0 && (
                <StatusBanner
                  tone="success"
                  title={`Split complete (${outputs.length} PDF${outputs.length > 1 ? 's' : ''})`}
                  description={
                    outputs.length === 1
                      ? `${outputs[0].name} (${formatBytes(outputs[0].blob.size)})`
                      : `Bundled ${outputs.length} split PDFs as ZIP`
                  }
                  action={
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => downloadBatch(outputs, `${getBaseName(file.name)}_split.zip`)}
                    >
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {pages.map((p) => {
                  const isSelected = mode === 'extract' && selected.has(p.pageNum);
                  return (
                    <button
                      key={p.pageNum}
                      type="button"
                      onClick={() => togglePage(p.pageNum)}
                      aria-pressed={mode === 'extract' ? isSelected : undefined}
                      className={`relative rounded-xl border-2 p-2.5 flex flex-col items-center transition-colors bg-[var(--bg-surface)] ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-hairline)] hover:border-[var(--border-control)]'
                      } ${mode === 'extract' ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="relative w-full aspect-[3/4] rounded-lg bg-[var(--bg-subtle)] overflow-hidden flex items-center justify-center border border-[var(--border-hairline)]">
                        <img
                          src={p.thumbUrl}
                          alt={`Page ${p.pageNum}`}
                          className="max-w-full max-h-full object-contain"
                        />
                        {mode === 'extract' && (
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
                        Page {p.pageNum}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <SegmentedControl
              ariaLabel="Split mode"
              columns={3}
              value={mode}
              onChange={(m) => {
                setMode(m);
                setOutputs([]);
              }}
              options={[
                { value: 'extract', label: 'Extract' },
                { value: 'ranges', label: 'Ranges' },
                { value: 'fixed', label: 'Fixed' },
              ]}
            />

            {mode === 'extract' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--ink-primary)]">Selected Pages</span>
                  <span className="font-bold text-[var(--accent-soft-text)] bg-[var(--accent-soft)] px-2 py-0.5 rounded tabular-nums">
                    {selected.size} of {pageCount}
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
                      Uncheck to create a separate PDF per page bundled as ZIP.
                    </span>
                  </div>
                </label>
              </div>
            )}

            {mode === 'ranges' && (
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
                    setOutputs([]);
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

            {mode === 'fixed' && (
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
                  max={Math.max(1, pageCount)}
                  value={fixedStep}
                  onChange={(e) => {
                    setFixedStep(Math.max(1, Number.parseInt(e.target.value, 10) || 1));
                    setOutputs([]);
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-bold text-[var(--ink-primary)] tabular-nums"
                />
                <p className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3 text-xs text-[var(--ink-secondary)] tabular-nums">
                  This {pageCount}-page PDF will split into{' '}
                  <strong className="text-[var(--ink-primary)]">
                    {fixedChunks} PDF file{fixedChunks === 1 ? '' : 's'}
                  </strong>{' '}
                  ({fixedStep} page{fixedStep === 1 ? '' : 's'} each).
                </p>
              </div>
            )}
          </>
        }
        inspectorFooter={
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={actionDisabled}
            onClick={handleRun}
          >
            {actionLabel}
          </Button>
        }
      />
    </>
  );
}
