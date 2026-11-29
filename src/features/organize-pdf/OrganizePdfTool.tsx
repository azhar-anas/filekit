import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageThumbnail } from '../../engines/pdf/pdfjs';
import { organizePdfBytes } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import {
  createUid,
  ensureExtension,
  formatBytes,
  getBaseName,
  getExtension,
  yieldToMainThread,
} from '../../lib/format';
import { getToolById } from '../../types/tools';

interface OrganizedPageItem {
  id: string;
  originalPage: number;
  thumbUrl: string;
  rotation: number;
}

export function OrganizePdfTool() {
  const tool = getToolById('organize-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const loadGenRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [originalCount, setOriginalCount] = useState(0);
  const [initialPages, setInitialPages] = useState<OrganizedPageItem[]>([]);
  const [pages, setPages] = useState<OrganizedPageItem[]>([]);
  const [loadingProgress, setLoadingProgress] = useState<{ pct: number; text: string } | null>(null);
  const [outputName, setOutputName] = useState('organized-document.pdf');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; pages: number } | null>(null);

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
    setLoadingProgress(null);
    setResult(null);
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
      setOutputName(`${getBaseName(first.name)}_organized.pdf`);
      setPages([]);
      setInitialPages([]);
      setOriginalCount(0);
      setResult(null);
      setLoadingProgress({ pct: 5, text: 'Opening PDF...' });

      try {
        const pdfDoc = await openPdfJs(first);
        try {
          const total = pdfDoc.numPages;
          if (loadGenRef.current !== gen) return;
          setOriginalCount(total);

          const loaded: OrganizedPageItem[] = [];
          for (let p = 1; p <= total; p++) {
            if (loadGenRef.current !== gen) return;
            setLoadingProgress({
              pct: Math.round((p / total) * 100),
              text: `Rendering page ${p} of ${total}...`,
            });
            const thumb = await renderPageThumbnail(pdfDoc, p, 200);
            loaded.push({
              id: createUid('org'),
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

  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p)),
    );
    setResult(null);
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
    setResult(null);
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
    setResult(null);
  };

  const deletePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
    setResult(null);
  };

  const handleSave = async () => {
    if (!file || busy || pages.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = await organizePdfBytes(
        buf,
        pages.map((p) => ({ originalPage: p.originalPage, rotationDelta: p.rotation })),
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'organized-document.pdf');
      setResult({ blob, name, pages: pages.length });
      triggerDownload(blob, name);
      pushToast('Organized PDF saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save organized PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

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
        dropHelper="or drag and drop a PDF document here"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Organize Controls"
        inspectorSubtitle="Bulk actions and lossless export"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Drag cards or use controls below each page to reorder, rotate, or delete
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

              {result && (
                <StatusBanner
                  tone="success"
                  title={`Saved ${result.pages} page${result.pages === 1 ? '' : 's'}`}
                  description={`${result.name} (${formatBytes(result.blob.size)})`}
                  action={
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => triggerDownload(result.blob, result.name)}
                    >
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              {pages.length === 0 && !loadingProgress ? (
                <StatusBanner
                  tone="warning"
                  title="All pages removed"
                  description="Use Reset All in the sidebar to restore the original document pages."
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
                <span className="text-[var(--ink-secondary)]">Deleted Pages</span>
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
                    setResult(null);
                  }}
                >
                  Rotate All -90°
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })));
                    setResult(null);
                  }}
                >
                  Rotate All +90°
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPages((prev) => [...prev].reverse());
                    setResult(null);
                  }}
                >
                  Reverse Order
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setPages(initialPages.map((p) => ({ ...p, rotation: 0 })));
                    setResult(null);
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
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
              />
            </div>
          </>
        }
        inspectorFooter={
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy || pages.length === 0}
            onClick={handleSave}
          >
            {busy ? 'Saving PDF...' : `Save Organized PDF (${pages.length} pages)`}
          </Button>
        }
      />
    </>
  );
}
