import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { LightboxModal } from '../../components/ui/LightboxModal';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { encodeBmp24 } from '../../engines/image/bmpEncoder';
import {
  canvasToBlob,
  loadImageFromUrl,
  renderToCanvas,
  supportsAvifEncode,
  supportsWebPEncode,
} from '../../engines/image/canvas';
import { downloadBatch, triggerDownload } from '../../lib/download';
import { createUid, formatBytes, getBaseName, getExtension, yieldToMainThread } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

type TargetFormat = 'jpg' | 'png' | 'webp' | 'bmp' | 'avif';

interface ConvertItem {
  id: string;
  file: File;
  sourceUrl: string;
  rotation: number;
  width: number | null;
  height: number | null;
  output: { blob: Blob; url: string; name: string; width: number; height: number } | null;
}

const SCOPE = 'tool-convert-img';

const FORMAT_HINTS: Record<TargetFormat, string> = {
  jpg: 'Small file size and universal support for photographs and scans.',
  png: 'Lossless format preserving transparency and crisp text/graphics.',
  webp: 'Modern web format with strong compression and alpha support.',
  bmp: 'Uncompressed 24-bit Windows bitmap encoded natively in browser.',
  avif: 'High-efficiency modern web format when supported natively by your browser.',
};

export function ConvertImageTool() {
  const tool = getToolById('convert-image');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);
  const avifSupported = useMemo(() => supportsAvifEncode(), []);

  const [items, setItems] = useState<ConvertItem[]>([]);
  const [format, setFormat] = useState<TargetFormat>('jpg');
  const [quality, setQuality] = useState(85);
  const [bgFill, setBgFill] = useState('#FFFFFF');
  const [resizePreset, setResizePreset] = useState('original');
  const [customWidthText, setCustomWidthText] = useState('1600');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null);
  const [lightbox, setLightbox] = useState<{ title: string; sub: string; url: string; blob: Blob; name: string } | null>(
    null,
  );
  const itemsRef = useRef<ConvertItem[]>([]);
  itemsRef.current = items;
  const runGenRef = useRef(0);

  useEffect(() => {
    return () => {
      runGenRef.current += 1;
      objectUrls.revokeScope(SCOPE);
    };
  }, []);

  const clearOutputs = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.output?.url) objectUrls.revoke(item.output.url, SCOPE);
        return { ...item, output: null };
      }),
    );
  }, []);

  const handleAddFiles = useCallback(
    async (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      let skipped = 0;
      const created: ConvertItem[] = [];

      for (const file of incoming) {
        const ext = getExtension(file.name);
        const isImg =
          file.type.startsWith('image/') ||
          ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'].includes(ext);
        if (!isImg) {
          skipped += 1;
          continue;
        }
        const sourceUrl = objectUrls.create(file, SCOPE);
        created.push({
          id: createUid('cimg'),
          file,
          sourceUrl,
          rotation: 0,
          width: null,
          height: null,
          output: null,
        });
      }

      if (skipped > 0) pushToast(`${skipped} non-image file(s) skipped.`, 'warning');
      if (created.length === 0) return;

      setItems((prev) => [...prev, ...created]);
      for (const entry of created) {
        try {
          const img = await loadImageFromUrl(entry.sourceUrl);
          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id ? { ...it, width: img.naturalWidth, height: img.naturalHeight } : it,
            ),
          );
        } catch {
          // Ignore dimension read error until conversion reports it clearly.
        }
      }
    },
    [pushToast],
  );

  const handleConvertAll = async () => {
    if (busy || itemsRef.current.length === 0) return;
    const gen = ++runGenRef.current;
    const batchIds = itemsRef.current.map((it) => it.id);
    setBusy(true);
    setProgress({ pct: 5, text: 'Starting batch conversion...' });

    const parsedCustom = Math.max(32, Math.min(12000, Number.parseInt(customWidthText, 10) || 1600));
    setCustomWidthText(String(parsedCustom));
    const maxWidth =
      resizePreset === 'original'
        ? null
        : resizePreset === 'custom'
          ? parsedCustom
          : Number(resizePreset);

    const fillColor = format === 'jpg' || format === 'bmp' ? bgFill : null;
    const mime =
      format === 'png'
        ? 'image/png'
        : format === 'webp'
          ? 'image/webp'
          : format === 'avif'
            ? 'image/avif'
            : 'image/jpeg';

    let ok = 0;

    for (let i = 0; i < batchIds.length; i++) {
      if (runGenRef.current !== gen) return;
      const item = itemsRef.current.find((it) => it.id === batchIds[i]);
      if (!item) continue;
      setProgress({
        pct: Math.round(((i + 0.5) / batchIds.length) * 100),
        text: `Converting ${i + 1} of ${batchIds.length}: ${item.file.name}`,
      });
      await yieldToMainThread();

      try {
        const img = await loadImageFromUrl(item.sourceUrl);
        if (runGenRef.current !== gen) return;
        const canvas = renderToCanvas(img, {
          rotation: item.rotation,
          maxWidth,
          fillBg: fillColor,
        });
        const blob =
          format === 'bmp'
            ? encodeBmp24(canvas)
            : await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality / 100);
        if (runGenRef.current !== gen) return;
        const outUrl = objectUrls.create(blob, SCOPE);
        const outName = `${getBaseName(item.file.name)}.${format}`;
        setItems((prev) =>
          prev.map((cur) => {
            if (cur.id !== item.id) return cur;
            if (cur.output?.url) objectUrls.revoke(cur.output.url, SCOPE);
            return {
              ...cur,
              output: { blob, url: outUrl, name: outName, width: canvas.width, height: canvas.height },
            };
          }),
        );
        ok += 1;
      } catch {
        pushToast(`Could not convert "${item.file.name}".`, 'error');
      }
    }

    if (runGenRef.current === gen) {
      setProgress(null);
      setBusy(false);
      if (ok > 0) pushToast(`Converted ${ok} image${ok > 1 ? 's' : ''} to ${format.toUpperCase()}.`, 'success');
    }
  };

  const doneItems = items.filter((it) => Boolean(it.output));
  const handleDownloadAll = async () => {
    await downloadBatch(
      doneItems.map((it) => ({ name: it.output!.name, blob: it.output!.blob })),
      `filekit-converted-${format}.zip`,
    );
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
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={items.length > 0}
        accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.avif,image/*"
        multiple
        selectLabel="Select Images"
        dropHelper="or drag and drop multiple photos here"
        formats={['JPG', 'PNG', 'WebP', 'BMP', 'GIF', 'AVIF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="Converter Settings"
        inspectorSubtitle="Choose output format, quality, and max width"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  Images to Convert
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  {items.length} image{items.length === 1 ? '' : 's'} queued
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add Images
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    runGenRef.current += 1;
                    objectUrls.revokeScope(SCOPE);
                    setItems([]);
                  }}
                >
                  Clear All
                </Button>
              </div>
            </div>

            {progress && <ProgressBar percent={progress.pct} label={progress.text} />}

            {doneItems.length > 0 && (
              <StatusBanner
                tone="success"
                title={`Converted ${doneItems.length} image${doneItems.length > 1 ? 's' : ''} to ${format.toUpperCase()}`}
                action={
                  <Button variant="success" size="sm" onClick={handleDownloadAll}>
                    <DownloadIcon className="w-4 h-4" />
                    {doneItems.length > 1 ? 'Download All (.ZIP)' : 'Download Image'}
                  </Button>
                }
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const targetUrl = item.output?.url || item.sourceUrl;
                      const targetBlob = item.output?.blob || item.file;
                      const targetName = item.output?.name || item.file.name;
                      setLightbox({
                        title: targetName,
                        sub: `${formatBytes(targetBlob.size)}${
                          item.output ? ` · ${item.output.width} x ${item.output.height}` : ''
                        }`,
                        url: targetUrl,
                        blob: targetBlob,
                        name: targetName,
                      });
                    }}
                    className="h-44 bg-checkerboard flex items-center justify-center p-3 overflow-hidden cursor-zoom-in border-b border-[var(--border-hairline)]"
                  >
                    <img
                      src={item.output?.url || item.sourceUrl}
                      alt={item.file.name}
                      style={{ transform: item.output ? undefined : `rotate(${item.rotation}deg)` }}
                      className="max-w-full max-h-full object-contain transition-transform"
                    />
                  </button>

                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-[var(--ink-primary)] truncate">
                          {item.output?.name || item.file.name}
                        </h3>
                        <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                          {formatBytes(item.file.size)}
                          {item.width && item.height ? ` · ${item.width} x ${item.height}` : ''}
                          {item.output ? ` -> ${formatBytes(item.output.blob.size)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Rotate ${item.file.name} 90 degrees`}
                          onClick={() => {
                            setItems((prev) =>
                              prev.map((it) => {
                                if (it.id !== item.id) return it;
                                if (it.output?.url) objectUrls.revoke(it.output.url, SCOPE);
                                return { ...it, rotation: (it.rotation + 90) % 360, output: null };
                              }),
                            );
                          }}
                          className="w-8 h-8 rounded-lg border border-[var(--border-control)] inline-flex items-center justify-center text-[var(--ink-primary)] cursor-pointer disabled:opacity-40"
                        >
                          <RotateIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${item.file.name}`}
                          onClick={() => {
                            objectUrls.revoke(item.sourceUrl, SCOPE);
                            if (item.output?.url) objectUrls.revoke(item.output.url, SCOPE);
                            setItems((prev) => prev.filter((it) => it.id !== item.id));
                          }}
                          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer disabled:opacity-40"
                        >
                          <CloseIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {item.output && (
                      <Button
                        variant="success"
                        size="sm"
                        className="w-full"
                        onClick={() => triggerDownload(item.output!.blob, item.output!.name)}
                      >
                        Download {format.toUpperCase()}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        }
        inspectorBody={
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Target Format
              </span>
              <SegmentedControl
                ariaLabel="Target image format"
                columns={5}
                value={format}
                onChange={(f) => {
                  setFormat(f);
                  clearOutputs();
                }}
                options={[
                  { value: 'jpg', label: 'JPG' },
                  { value: 'png', label: 'PNG' },
                  {
                    value: 'webp',
                    label: 'WebP',
                    disabled: !webpSupported,
                    title: webpSupported
                      ? 'Export WebP'
                      : 'WebP export requires Chrome, Edge, or Firefox',
                  },
                  { value: 'bmp', label: 'BMP' },
                  {
                    value: 'avif',
                    label: 'AVIF',
                    disabled: !avifSupported,
                    title: avifSupported
                      ? 'Export AVIF'
                      : 'AVIF Canvas export is not supported in this browser',
                  },
                ]}
              />
              <p className="text-xs text-[var(--ink-secondary)]">{FORMAT_HINTS[format]}</p>
              {!webpSupported && (
                <p className="text-xs text-[var(--warning)] bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-lg px-2.5 py-1.5">
                  This browser does not natively encode WebP via Canvas. Use JPG, PNG, or BMP here.
                </p>
              )}
            </div>

            {(format === 'jpg' || format === 'webp' || format === 'avif') && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <label htmlFor="cimgQuality" className="font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                    Quality
                  </label>
                  <span className="font-bold text-[var(--accent-text)]">{quality}%</span>
                </div>
                <input
                  id="cimgQuality"
                  type="range"
                  min={10}
                  max={100}
                  value={quality}
                  onChange={(e) => {
                    setQuality(Number(e.target.value));
                    clearOutputs();
                  }}
                  className="fk-range w-full cursor-pointer"
                />
              </div>
            )}

            {(format === 'jpg' || format === 'bmp') && (
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Transparent Background Fill
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { hex: '#FFFFFF', label: 'White' },
                    { hex: '#000000', label: 'Black' },
                  ].map((opt) => (
                    <button
                      key={opt.hex}
                      type="button"
                      onClick={() => {
                        setBgFill(opt.hex);
                        clearOutputs();
                      }}
                      className={`min-h-[40px] rounded-lg border text-xs font-bold cursor-pointer ${
                        bgFill.toLowerCase() === opt.hex.toLowerCase()
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                          : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <label className="min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] flex items-center justify-center gap-1.5 text-xs font-bold text-[var(--ink-primary)] cursor-pointer">
                    <input
                      type="color"
                      value={bgFill}
                      onChange={(e) => {
                        setBgFill(e.target.value);
                        clearOutputs();
                      }}
                      className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                    />
                    Custom
                  </label>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="cimgResize"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Max Width Resize
              </label>
              <select
                id="cimgResize"
                value={resizePreset}
                onChange={(e) => {
                  setResizePreset(e.target.value);
                  clearOutputs();
                }}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <option value="original">Keep Original Size</option>
                <option value="1920">Full HD (Max 1920 px)</option>
                <option value="1280">Web HD (Max 1280 px)</option>
                <option value="800">Compact (Max 800 px)</option>
                <option value="custom">Custom Width (px)</option>
              </select>
              {resizePreset === 'custom' && (
                <input
                  type="number"
                  min={32}
                  max={12000}
                  disabled={busy}
                  value={customWidthText}
                  onChange={(e) => {
                    setCustomWidthText(e.target.value);
                    clearOutputs();
                  }}
                  onBlur={() => {
                    const clamped = Math.max(32, Math.min(12000, Number.parseInt(customWidthText, 10) || 1600));
                    setCustomWidthText(String(clamped));
                  }}
                  aria-label="Custom max width in pixels"
                  className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--ink-primary)] tabular-nums"
                />
              )}
            </div>
          </>
        }
        inspectorFooter={
          <>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={busy || items.length === 0}
              onClick={handleConvertAll}
            >
              {busy ? 'Converting...' : `Convert ${items.length} Image${items.length > 1 ? 's' : ''} to ${format.toUpperCase()}`}
            </Button>
            <Button
              variant="success"
              size="md"
              className="w-full"
              disabled={busy || doneItems.length === 0}
              onClick={handleDownloadAll}
            >
              <DownloadIcon className="w-4 h-4" />
              {doneItems.length > 1 ? `Download All (.ZIP, ${doneItems.length})` : 'Download Image'}
            </Button>
          </>
        }
      />

      {lightbox && (
        <LightboxModal
          open
          title={lightbox.title}
          subtitle={lightbox.sub}
          imageUrl={lightbox.url}
          onClose={() => setLightbox(null)}
          onDownload={() => triggerDownload(lightbox.blob, lightbox.name)}
        />
      )}
    </>
  );
}
