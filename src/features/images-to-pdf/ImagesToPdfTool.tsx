import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import {
  convertImagesToPdf,
  type ImagePdfQualityOption,
  type PdfMarginOption,
  type PdfOrientationOption,
  type PdfPageSizeOption,
} from '../../engines/pdf/imagesToPdf';
import { downloadBatch } from '../../lib/download';
import { createUid, formatBytes, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

interface ImgPageItem {
  id: string;
  file: File;
  url: string;
  rotation: number;
}

const SCOPE = 'tool-img-to-pdf';

export function ImagesToPdfTool() {
  const tool = getToolById('images-to-pdf');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<ImgPageItem[]>([]);
  const [mode, setMode] = useState<'merge' | 'separate'>('merge');
  const [filename, setFilename] = useState('filekit-images.pdf');
  const [pageSize, setPageSize] = useState<PdfPageSizeOption>('a4');
  const [orientation, setOrientation] = useState<PdfOrientationOption>('portrait');
  const [margin, setMargin] = useState<PdfMarginOption>('small');
  const [quality, setQuality] = useState<ImagePdfQualityOption>('high');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null);
  const [outputs, setOutputs] = useState<Array<{ name: string; blob: Blob; pageCount: number }>>([]);

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  const handleAddFiles = useCallback(
    (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      let skipped = 0;
      const added: ImgPageItem[] = [];

      for (const file of incoming) {
        const ext = getExtension(file.name);
        const isImg =
          file.type.startsWith('image/') ||
          ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'].includes(ext);
        if (!isImg) {
          skipped += 1;
          continue;
        }
        added.push({
          id: createUid('i2p'),
          file,
          url: objectUrls.create(file, SCOPE),
          rotation: 0,
        });
      }

      if (skipped > 0) pushToast(`${skipped} non-image file(s) skipped.`, 'warning');
      if (added.length > 0) {
        setItems((prev) => [...prev, ...added]);
        setOutputs([]);
      }
    },
    [pushToast],
  );

  const moveItem = (index: number, delta: number) => {
    setItems((prev) => {
      const next = index + delta;
      if (next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item);
      return copy;
    });
    setOutputs([]);
  };

  const reorderById = (srcId: string, dstId: string) => {
    if (!srcId || !dstId || srcId === dstId) return;
    setItems((prev) => {
      const from = prev.findIndex((i) => i.id === srcId);
      const to = prev.findIndex((i) => i.id === dstId);
      if (from === -1 || to === -1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
    setOutputs([]);
  };

  const handleBuild = async () => {
    if (busy || items.length === 0) return;
    setBusy(true);
    setOutputs([]);
    setProgress({ pct: 5, text: 'Preparing images...' });

    try {
      const built = await convertImagesToPdf(
        items.map((it) => ({ name: it.file.name, url: it.url, rotation: it.rotation })),
        { mode, outputFilename: filename, pageSize, orientation, margin, quality },
        (pct, text) => setProgress({ pct, text }),
      );
      setOutputs(built);
      await downloadBatch(built, 'filekit-images-pdf.zip');
      pushToast(`Created ${built.length} PDF file${built.length > 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to build PDF.', 'error');
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.avif,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={items.length > 0}
        accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.avif,image/*"
        multiple
        selectLabel="Select Images"
        dropHelper="or drag and drop scanned documents or photos here"
        formats={['JPG', 'PNG', 'WebP', 'BMP', 'AVIF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="PDF Layout Settings"
        inspectorSubtitle="Customize paper format, orientation, and margins"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  PDF Page Order
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  {items.length} image{items.length === 1 ? '' : 's'} · Drag or use buttons to reorder
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add Images
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    objectUrls.revokeScope(SCOPE);
                    setItems([]);
                    setOutputs([]);
                  }}
                >
                  Clear All
                </Button>
              </div>
            </div>

            {progress && <ProgressBar percent={progress.pct} label={progress.text} />}

            {outputs.length > 0 && (
              <StatusBanner
                tone="success"
                title={
                  outputs.length === 1
                    ? `PDF created (${outputs[0].pageCount} page${outputs[0].pageCount > 1 ? 's' : ''})`
                    : `${outputs.length} separate PDFs created`
                }
                description={
                  outputs.length === 1
                    ? `${outputs[0].name} (${formatBytes(outputs[0].blob.size)})`
                    : 'Bundled as ZIP archive'
                }
                action={
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => downloadBatch(outputs, 'filekit-images-pdf.zip')}
                  >
                    <DownloadIcon className="w-4 h-4" />
                    Download Again
                  </Button>
                }
              />
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {items.map((item, idx) => (
                <article
                  key={item.id}
                  draggable
                  onDragStart={() => setDragId(item.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverId(item.id);
                  }}
                  onDragLeave={() => setOverId((cur) => (cur === item.id ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) reorderById(dragId, item.id);
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  className={`rounded-xl border bg-[var(--bg-surface)] p-2.5 flex flex-col gap-2 cursor-grab active:cursor-grabbing ${
                    overId === item.id ? 'drag-card-over' : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="relative aspect-[3/4] rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden p-2">
                    <img
                      src={item.url}
                      alt={item.file.name}
                      style={{ transform: `rotate(${item.rotation}deg)` }}
                      className="max-w-full max-h-full object-contain transition-transform pointer-events-none"
                    />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[var(--bg-surface)]/95 border border-[var(--border-hairline)] text-[10px] font-bold text-[var(--ink-primary)] tabular-nums">
                      Page {idx + 1}
                    </span>
                  </div>

                  <p className="text-[11px] font-semibold text-[var(--ink-primary)] truncate">
                    {item.file.name}
                  </p>

                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move ${item.file.name} earlier`}
                        onClick={() => moveItem(idx, -1)}
                        className="w-7 h-7 rounded-md border border-[var(--border-control)] text-xs font-bold text-[var(--ink-primary)] disabled:opacity-35 cursor-pointer"
                      >
                        &lt;
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        aria-label={`Move ${item.file.name} later`}
                        onClick={() => moveItem(idx, 1)}
                        className="w-7 h-7 rounded-md border border-[var(--border-control)] text-xs font-bold text-[var(--ink-primary)] disabled:opacity-35 cursor-pointer"
                      >
                        &gt;
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Rotate ${item.file.name}`}
                        onClick={() => {
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id ? { ...it, rotation: (it.rotation + 90) % 360 } : it,
                            ),
                          );
                          setOutputs([]);
                        }}
                        className="w-7 h-7 rounded-md border border-[var(--border-control)] inline-flex items-center justify-center text-[var(--ink-primary)] cursor-pointer"
                      >
                        <RotateIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => {
                          objectUrls.revoke(item.url, SCOPE);
                          setItems((prev) => prev.filter((it) => it.id !== item.id));
                          setOutputs([]);
                        }}
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        }
        inspectorBody={
          <>
            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Output Mode
              </span>
              <SegmentedControl
                ariaLabel="PDF output mode"
                columns={2}
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'merge', label: 'Merge 1 PDF' },
                  { value: 'separate', label: 'Separate PDFs' },
                ]}
              />
            </div>

            {mode === 'merge' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="i2pFilename"
                  className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
                >
                  Output Filename
                </label>
                <input
                  id="i2pFilename"
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="i2pPageSize"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Page Size
              </label>
              <select
                id="i2pPageSize"
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PdfPageSizeOption)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <option value="a4">A4 (210 x 297 mm)</option>
                <option value="letter">US Letter (216 x 279 mm)</option>
                <option value="fit">Fit to Image Size</option>
              </select>
            </div>

            {pageSize !== 'fit' && (
              <div className="space-y-1.5">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Orientation
                </span>
                <SegmentedControl
                  ariaLabel="Page orientation"
                  columns={3}
                  value={orientation}
                  onChange={setOrientation}
                  options={[
                    { value: 'portrait', label: 'Portrait' },
                    { value: 'landscape', label: 'Landscape' },
                    { value: 'auto', label: 'Auto' },
                  ]}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Margin
              </span>
              <SegmentedControl
                ariaLabel="Page margin"
                columns={3}
                value={margin}
                onChange={setMargin}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'small', label: 'Small' },
                  { value: 'large', label: 'Large' },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Image Quality
              </span>
              <SegmentedControl
                ariaLabel="Embedded image quality"
                columns={3}
                value={quality}
                onChange={setQuality}
                options={[
                  { value: 'high', label: 'High' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'light', label: 'Light' },
                ]}
              />
            </div>
          </>
        }
        inspectorFooter={
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy || items.length === 0}
            onClick={handleBuild}
          >
            {busy ? 'Building PDF...' : 'Convert to PDF'}
          </Button>
        }
      />
    </>
  );
}
