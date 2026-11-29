import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { LightboxModal } from '../../components/ui/LightboxModal';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob, supportsWebPEncode } from '../../engines/image/canvas';
import { openPdfJs, renderPageThumbnail, renderPageToCanvas } from '../../engines/pdf/pdfjs';
import { downloadBatch, triggerDownload } from '../../lib/download';
import {
  createUid,
  formatBytes,
  getBaseName,
  getExtension,
  parseRangeGroups,
  yieldToMainThread,
} from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

interface SourcePdfItem {
  id: string;
  file: File;
  pageCount: number | null;
  thumbUrl: string | null;
  error: string | null;
}

interface RenderedPageOutput {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

const SCOPE = 'tool-pdf-to-img';

export function PdfToImagesTool() {
  const tool = getToolById('pdf-to-images');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [pdfs, setPdfs] = useState<SourcePdfItem[]>([]);
  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [scale, setScale] = useState<'1' | '2' | '3'>('2');
  const [pageMode, setPageMode] = useState<'all' | 'custom'>('all');
  const [rangeText, setRangeText] = useState('1-3');
  const [quality, setQuality] = useState(88);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null);
  const [gallery, setGallery] = useState<RenderedPageOutput[]>([]);
  const [lightbox, setLightbox] = useState<RenderedPageOutput | null>(null);
  const runGenRef = useRef(0);

  useEffect(() => {
    return () => {
      runGenRef.current += 1;
      objectUrls.revokeScope(SCOPE);
    };
  }, []);

  const clearGallery = useCallback(() => {
    objectUrls.revokeScope(SCOPE);
    setGallery([]);
  }, []);

  const handleAddFiles = useCallback(
    async (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      let skipped = 0;
      const created: SourcePdfItem[] = [];

      for (const file of incoming) {
        if (file.type !== 'application/pdf' && getExtension(file.name) !== 'pdf') {
          skipped += 1;
          continue;
        }
        created.push({
          id: createUid('p2i'),
          file,
          pageCount: null,
          thumbUrl: null,
          error: null,
        });
      }

      if (skipped > 0) pushToast(`${skipped} non-PDF file(s) skipped.`, 'warning');
      if (created.length === 0) return;

      clearGallery();
      setPdfs((prev) => [...prev, ...created]);

      for (const entry of created) {
        try {
          const doc = await openPdfJs(entry.file);
          try {
            const count = doc.numPages;
            const thumb = await renderPageThumbnail(doc, 1, 180);
            setPdfs((prev) =>
              prev.map((p) =>
                p.id === entry.id ? { ...p, pageCount: count, thumbUrl: thumb.dataUrl } : p,
              ),
            );
          } finally {
            await doc.destroy();
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read PDF.';
          setPdfs((prev) => prev.map((p) => (p.id === entry.id ? { ...p, error: msg } : p)));
          pushToast(`"${entry.file.name}": ${msg}`, 'error');
        }
      }
    },
    [clearGallery, pushToast],
  );

  const handleRender = async () => {
    const valid = pdfs.filter((p) => !p.error);
    if (busy || valid.length === 0) return;

    const gen = ++runGenRef.current;
    setBusy(true);
    clearGallery();
    setProgress({ pct: 2, text: 'Preparing PDF pages...' });

    const mime =
      format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    const scaleNum = Number(scale);
    const out: RenderedPageOutput[] = [];

    try {
      let totalSteps = 0;
      const plan: Array<{ file: File; pages: number[] }> = [];

      for (const item of valid) {
        if (runGenRef.current !== gen) return;
        let total = item.pageCount ?? 0;
        if (total <= 0) {
          const doc = await openPdfJs(item.file);
          try {
            total = doc.numPages;
          } finally {
            await doc.destroy();
          }
        }
        if (pageMode === 'custom') {
          const parsed = parseRangeGroups(rangeText, total);
          if (parsed.error) {
            pushToast(`"${item.file.name}": ${parsed.error}`, 'warning');
            setBusy(false);
            setProgress(null);
            return;
          }
          plan.push({ file: item.file, pages: parsed.flat });
          totalSteps += parsed.flat.length;
        } else {
          const allPages = Array.from({ length: total }, (_, idx) => idx + 1);
          plan.push({ file: item.file, pages: allPages });
          totalSteps += total;
        }
      }

      let completed = 0;
      for (const job of plan) {
        if (runGenRef.current !== gen) return;
        const doc = await openPdfJs(job.file);
        const base = getBaseName(job.file.name);
        try {
          for (const pageNum of job.pages) {
            if (runGenRef.current !== gen) return;
            completed += 1;
            setProgress({
              pct: Math.round((completed / Math.max(1, totalSteps)) * 100),
              text: `Rendering ${job.file.name} (page ${pageNum})...`,
            });
            await yieldToMainThread();

            const { canvas } = await renderPageToCanvas(doc, pageNum, scaleNum, false);
            const blob = await canvasToBlob(
              canvas,
              mime,
              format === 'png' ? undefined : quality / 100,
            );
            if (runGenRef.current !== gen) return;
            const url = objectUrls.create(blob, SCOPE);
            out.push({
              id: createUid('imgout'),
              name: `${base}_page_${pageNum}.${format}`,
              blob,
              url,
              width: canvas.width,
              height: canvas.height,
            });
          }
        } finally {
          await doc.destroy();
        }
      }

      if (runGenRef.current === gen) {
        setGallery(out);
        pushToast(`Rendered ${out.length} page image${out.length > 1 ? 's' : ''}.`, 'success');
      }
    } catch (err) {
      if (runGenRef.current === gen) {
        pushToast(err instanceof Error ? err.message : 'Failed to extract images.', 'error');
      }
    } finally {
      if (runGenRef.current === gen) {
        setProgress(null);
        setBusy(false);
      }
    }
  };

  const handleDownloadAll = async () => {
    await downloadBatch(
      gallery.map((g) => ({ name: g.name, blob: g.blob })),
      `filekit-pdf-images-${format}.zip`,
    );
  };

  const validPdfs = pdfs.filter((p) => !p.error);

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={pdfs.length > 0}
        accept=".pdf,application/pdf"
        multiple
        selectLabel="Select PDF Files"
        dropHelper="or drag and drop one or more PDFs here"
        formats={['PDF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="Export Settings"
        inspectorSubtitle="Choose image format, DPI scale, and pages"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  Source PDFs
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  {pdfs.length} PDF{pdfs.length === 1 ? '' : 's'} queued
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add PDFs
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    clearGallery();
                    setPdfs([]);
                  }}
                >
                  Clear All
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {pdfs.map((item) => (
                <article
                  key={item.id}
                  className={`rounded-xl border bg-[var(--bg-surface)] p-3.5 flex items-center gap-3 ${
                    item.error ? 'border-[var(--danger-border)]' : 'border-[var(--border-hairline)]'
                  }`}
                >
                  {item.thumbUrl ? (
                    <img
                      src={item.thumbUrl}
                      alt={item.file.name}
                      className="w-11 h-14 object-cover rounded-md border border-[var(--border-hairline)] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-14 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-text)] text-[10px] font-bold flex items-center justify-center shrink-0">
                      PDF
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xs font-bold text-[var(--ink-primary)] truncate">
                      {item.file.name}
                    </h3>
                    {item.error ? (
                      <p className="text-xs text-[var(--danger)] mt-0.5">{item.error}</p>
                    ) : (
                      <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                        {formatBytes(item.file.size)} · {item.pageCount ?? '...'} page
                        {item.pageCount === 1 ? '' : 's'}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => {
                      setPdfs((prev) => prev.filter((p) => p.id !== item.id));
                      clearGallery();
                    }}
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                </article>
              ))}
            </div>

            {progress && <ProgressBar percent={progress.pct} label={progress.text} />}

            {gallery.length > 0 && (
              <section className="space-y-4 pt-3 border-t border-[var(--border-hairline)]">
                <StatusBanner
                  tone="success"
                  title={`${gallery.length} page image${gallery.length > 1 ? 's' : ''} extracted`}
                  description="Click any image to open full preview"
                  action={
                    <Button variant="success" size="sm" onClick={handleDownloadAll}>
                      <DownloadIcon className="w-4 h-4" />
                      {gallery.length > 1 ? 'Download All (.ZIP)' : 'Download Image'}
                    </Button>
                  }
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {gallery.map((img) => (
                    <article
                      key={img.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setLightbox(img)}
                        className="aspect-[3/4] bg-[var(--bg-subtle)] p-2 flex items-center justify-center overflow-hidden cursor-zoom-in border-b border-[var(--border-hairline)]"
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          className="max-w-full max-h-full object-contain"
                        />
                      </button>
                      <div className="p-2.5 space-y-2">
                        <p className="text-[11px] font-bold text-[var(--ink-primary)] truncate">
                          {img.name}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)] tabular-nums">
                          <span>{formatBytes(img.blob.size)}</span>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => triggerDownload(img.blob, img.name)}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        }
        inspectorBody={
          <>
            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Output Format
              </span>
              <SegmentedControl
                ariaLabel="Output image format"
                columns={3}
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'jpg', label: 'JPG' },
                  { value: 'png', label: 'PNG' },
                  {
                    value: 'webp',
                    label: 'WebP',
                    disabled: !webpSupported,
                    title: webpSupported ? 'Export WebP' : 'WebP export requires Chrome, Edge, or Firefox',
                  },
                ]}
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Resolution Scale
              </span>
              {(
                [
                  { val: '1', name: 'Standard (1x)', dpi: '72 DPI' },
                  { val: '2', name: 'High (2x)', dpi: '144 DPI' },
                  { val: '3', name: 'Ultra HD (3x)', dpi: '216 DPI' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setScale(opt.val)}
                  className={`w-full min-h-[42px] px-3.5 py-2 rounded-lg border flex items-center justify-between text-xs font-bold cursor-pointer ${
                    scale === opt.val
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                      : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                  }`}
                >
                  <span>{opt.name}</span>
                  <span className="tabular-nums opacity-85">{opt.dpi}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Pages to Extract
              </span>
              <SegmentedControl
                ariaLabel="Pages selection mode"
                columns={2}
                value={pageMode}
                onChange={setPageMode}
                options={[
                  { value: 'all', label: 'All Pages' },
                  { value: 'custom', label: 'Custom Range' },
                ]}
              />
              {pageMode === 'custom' && (
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder="e.g. 1-3, 5"
                  aria-label="Custom page range"
                  className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                />
              )}
            </div>

            {format !== 'png' && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <label htmlFor="p2iQual" className="font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                    Quality
                  </label>
                  <span className="font-bold text-[var(--accent-text)]">{quality}%</span>
                </div>
                <input
                  id="p2iQual"
                  type="range"
                  min={30}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="fk-range w-full cursor-pointer"
                />
              </div>
            )}
          </>
        }
        inspectorFooter={
          <>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={busy || validPdfs.length === 0}
              onClick={handleRender}
            >
              {busy ? 'Rendering Pages...' : `Convert to ${format.toUpperCase()}`}
            </Button>
            <Button
              variant="success"
              size="md"
              className="w-full"
              disabled={busy || gallery.length === 0}
              onClick={handleDownloadAll}
            >
              <DownloadIcon className="w-4 h-4" />
              {gallery.length > 1 ? `Download All (.ZIP, ${gallery.length})` : 'Download Image'}
            </Button>
          </>
        }
      />

      {lightbox && (
        <LightboxModal
          open
          title={lightbox.name}
          subtitle={`${formatBytes(lightbox.blob.size)} · ${lightbox.width} x ${lightbox.height} px`}
          imageUrl={lightbox.url}
          onClose={() => setLightbox(null)}
          onDownload={() => triggerDownload(lightbox.blob, lightbox.name)}
        />
      )}
    </>
  );
}
