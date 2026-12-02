import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { CompareSliderModal } from '../../components/ui/CompareSliderModal';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import {
  COMPRESS_LEVELS,
  LEVEL_KEYS,
  analyzeImageEstimates,
  compressImageFile,
  mimeToExt,
  normalizeMonotonicEstimates,
  resolveCompressionMime,
  type CompressLevel,
  type LevelEstimates,
} from '../../engines/image/compressImage';
import { supportsWebPEncode } from '../../engines/image/canvas';
import { analyzePdfEstimates, compressPdfFile } from '../../engines/pdf/compressPdf';
import { downloadBatch, triggerDownload } from '../../lib/download';
import { calcSavings, createUid, formatBytes, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

interface CachedOutput {
  blob: Blob;
  url: string;
  size: number;
  name: string;
  outputExt: string;
  keptOriginal: boolean;
  reachedFloor: boolean;
  statusNote: string;
}

interface CompressQueueItem {
  id: string;
  file: File;
  ext: string;
  kind: 'image' | 'pdf';
  originalSize: number;
  originalUrl: string | null;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  hasAlpha: boolean;
  pageCount: number | null;
  level: CompressLevel;
  analyzed: boolean;
  baseEstimates: LevelEstimates;
  losslessEstimates: LevelEstimates;
  results: Record<string, CachedOutput>;
  status: 'idle' | 'working' | 'done' | 'error';
  progress: number;
  statusText: string;
  errorMessage: string;
}

const SCOPE = 'tool-compress';
const TARGET_PRESETS_KB = [200, 500, 1024];

export function CompressTool() {
  const tool = getToolById('compress');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [items, setItems] = useState<CompressQueueItem[]>([]);
  const [globalLevel, setGlobalLevel] = useState<CompressLevel>('medium');
  const [grayscale, setGrayscale] = useState(false);
  const [portalSafeOnly, setPortalSafeOnly] = useState(false);
  const [pdfMode, setPdfMode] = useState<'raster' | 'lossless'>('raster');
  const [useTargetSize, setUseTargetSize] = useState(false);
  const [targetKbText, setTargetKbText] = useState('500');
  const [busy, setBusy] = useState(false);
  const [compareItemId, setCompareItemId] = useState<string | null>(null);

  const itemsRef = useRef<CompressQueueItem[]>([]);
  itemsRef.current = items;
  const sessionGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const targetKb = Math.max(20, Math.min(25000, Number.parseInt(targetKbText, 10) || 500));
  const isWorking = busy || items.some((it) => it.status === 'working');

  useEffect(() => {
    return () => {
      sessionGenRef.current += 1;
      abortRef.current?.abort();
      objectUrls.revokeScope(SCOPE);
    };
  }, []);

  const resultKeyFor = useCallback(
    (level: CompressLevel) => {
      const targetPart = useTargetSize ? `cap${Math.max(20, targetKb)}` : level;
      return `${targetPart}_${grayscale ? 'gs' : 'rgb'}_${portalSafeOnly ? 'safe' : 'auto'}_${pdfMode}`;
    },
    [grayscale, pdfMode, portalSafeOnly, targetKb, useTargetSize],
  );

  const patchItem = useCallback((id: string, updater: (item: CompressQueueItem) => CompressQueueItem) => {
    setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  }, []);

  const handleAddFiles = useCallback(
    async (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      if (incoming.length === 0) return;

      let skipped = 0;
      const created: CompressQueueItem[] = [];

      for (const file of incoming) {
        const ext = getExtension(file.name);
        const isPdf = file.type === 'application/pdf' || ext === 'pdf';
        const isImg =
          ['image/jpeg', 'image/png', 'image/webp', 'image/bmp'].includes(file.type) ||
          ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(ext);

        if (!isPdf && !isImg) {
          skipped += 1;
          continue;
        }

        const url = isImg ? objectUrls.create(file, SCOPE) : null;
        created.push({
          id: createUid('cmp'),
          file,
          ext: ext || (isPdf ? 'pdf' : 'jpg'),
          kind: isPdf ? 'pdf' : 'image',
          originalSize: file.size,
          originalUrl: url,
          thumbnailUrl: url,
          width: null,
          height: null,
          hasAlpha: false,
          pageCount: null,
          level: globalLevel,
          analyzed: false,
          baseEstimates: {
            low: Math.round(file.size * 0.78),
            medium: Math.round(file.size * 0.52),
            high: Math.round(file.size * 0.30),
            extreme: Math.round(file.size * 0.16),
          },
          losslessEstimates: {
            low: Math.round(file.size * 0.90),
            medium: Math.round(file.size * 0.80),
            high: Math.round(file.size * 0.70),
            extreme: Math.round(file.size * 0.62),
          },
          results: {},
          status: 'idle',
          progress: 0,
          statusText: '',
          errorMessage: '',
        });
      }

      if (skipped > 0) {
        pushToast(`${skipped} unsupported file(s) skipped. Use JPG, PNG, WebP, BMP, or PDF.`, 'warning');
      }
      if (created.length === 0) return;

      setItems((prev) => [...prev, ...created]);

      for (const entry of created) {
        if (entry.kind === 'image' && entry.originalUrl) {
          const analysis = await analyzeImageEstimates(entry.file, entry.originalUrl);
          patchItem(entry.id, (cur) => ({
            ...cur,
            width: analysis.width || null,
            height: analysis.height || null,
            hasAlpha: analysis.hasAlpha,
            baseEstimates: analysis.baseEstimates,
            analyzed: true,
          }));
        } else {
          try {
            const analysis = await analyzePdfEstimates(entry.file);
            patchItem(entry.id, (cur) => ({
              ...cur,
              pageCount: analysis.pageCount,
              thumbnailUrl: analysis.thumbnailUrl,
              baseEstimates: analysis.baseEstimates,
              losslessEstimates: analysis.losslessEstimates,
              analyzed: true,
            }));
          } catch (err) {
            const message = err instanceof Error ? err.message : 'Unable to read this PDF.';
            patchItem(entry.id, (cur) => ({
              ...cur,
              status: 'error',
              errorMessage: message,
              analyzed: true,
            }));
            pushToast(`"${entry.file.name}": ${message}`, 'error');
          }
        }
      }
    },
    [globalLevel, patchItem, pushToast],
  );

  const runItem = useCallback(
    async (item: CompressQueueItem): Promise<boolean> => {
      if (item.status === 'error' || item.status === 'working') return false;
      const key = resultKeyFor(item.level);
      if (item.results[key]) {
        patchItem(item.id, (cur) => ({ ...cur, status: 'done', progress: 100 }));
        return true;
      }

      const gen = sessionGenRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      patchItem(item.id, (cur) => ({
        ...cur,
        status: 'working',
        progress: 12,
        statusText: item.kind === 'pdf' ? 'Reading PDF pages...' : 'Optimizing image...',
      }));

      const targetMaxBytes = useTargetSize ? targetKb * 1024 : null;

      try {
        if (item.kind === 'image' && item.originalUrl) {
          const out = await compressImageFile(item.file, item.originalUrl, {
            level: item.level,
            grayscale,
            hasAlpha: item.hasAlpha,
            portalSafeOnly,
            targetMaxBytes,
          });
          if (sessionGenRef.current !== gen || controller.signal.aborted) return false;
          const outUrl = objectUrls.create(out.blob, SCOPE);
          patchItem(item.id, (cur) => {
            const prevUrl = cur.results[key]?.url;
            if (prevUrl) objectUrls.revoke(prevUrl, SCOPE);
            const statusNote = out.reachedFloor
              ? 'Could not reach target ceiling (smallest output kept)'
              : out.keptOriginal
                ? 'Already optimal (original preserved)'
                : 'Compressed';
            return {
              ...cur,
              status: 'done',
              progress: 100,
              statusText: statusNote,
              results: {
                ...cur.results,
                [key]: {
                  blob: out.blob,
                  url: outUrl,
                  size: out.size,
                  name: out.name,
                  outputExt: out.outputExt,
                  keptOriginal: out.keptOriginal,
                  reachedFloor: out.reachedFloor,
                  statusNote,
                },
              },
            };
          });
          return true;
        }

        const out = await compressPdfFile(
          item.file,
          { level: item.level, grayscale, pdfMode, targetMaxBytes },
          (pct, text) => {
            if (sessionGenRef.current === gen) {
              patchItem(item.id, (cur) => ({ ...cur, progress: pct, statusText: text }));
            }
          },
          controller.signal,
        );
        if (sessionGenRef.current !== gen || controller.signal.aborted) return false;
        const outUrl = objectUrls.create(out.blob, SCOPE);
        patchItem(item.id, (cur) => {
          const prevUrl = cur.results[key]?.url;
          if (prevUrl) objectUrls.revoke(prevUrl, SCOPE);
          const statusNote = out.reachedFloor
            ? 'Could not reach target ceiling (smallest PDF kept)'
            : out.keptOriginal
              ? pdfMode === 'lossless' && !targetMaxBytes
                ? 'Already optimal losslessly (try Raster for smaller size)'
                : 'Already optimal (original preserved)'
              : pdfMode === 'lossless' && !targetMaxBytes
                ? out.recompressedImages && out.recompressedImages > 0
                  ? `Optimized ${out.recompressedImages} embedded image${out.recompressedImages > 1 ? 's' : ''} (text kept sharp)`
                  : 'Optimized streams losslessly (text kept sharp)'
                : 'Compressed';
          return {
            ...cur,
            status: 'done',
            progress: 100,
            statusText: statusNote,
            results: {
              ...cur.results,
              [key]: {
                blob: out.blob,
                url: outUrl,
                size: out.size,
                name: out.name,
                outputExt: 'pdf',
                keptOriginal: out.keptOriginal,
                reachedFloor: out.reachedFloor,
                statusNote,
              },
            },
          };
        });
        return true;
      } catch (err) {
        if (sessionGenRef.current !== gen || controller.signal.aborted) return false;
        const message = err instanceof Error ? err.message : 'Compression failed.';
        patchItem(item.id, (cur) => ({
          ...cur,
          status: 'error',
          errorMessage: message,
          progress: 0,
        }));
        pushToast(`Failed to compress "${item.file.name}".`, 'error');
        return false;
      }
    },
    [grayscale, patchItem, pdfMode, portalSafeOnly, pushToast, resultKeyFor, targetKb, useTargetSize],
  );

  const handleRunAll = async () => {
    if (isWorking) return;
    const targets = itemsRef.current.filter(
      (it) => it.status !== 'error' && it.status !== 'working' && !it.results[resultKeyFor(it.level)],
    );
    if (targets.length === 0) {
      pushToast('All files are already compressed with the active settings.', 'info');
      return;
    }
    setBusy(true);
    let okCount = 0;
    for (const target of targets) {
      const current = itemsRef.current.find((it) => it.id === target.id);
      if (!current || current.status === 'working') continue;
      if (await runItem(current)) okCount += 1;
    }
    setBusy(false);
    if (okCount > 0) {
      pushToast(`Compressed ${okCount} file${okCount > 1 ? 's' : ''}.`, 'success');
    }
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const found = prev.find((it) => it.id === id);
      if (found) {
        if (found.originalUrl) objectUrls.revoke(found.originalUrl, SCOPE);
        Object.values(found.results).forEach((r) => objectUrls.revoke(r.url, SCOPE));
      }
      return prev.filter((it) => it.id !== id);
    });
  };

  const handleClearAll = () => {
    if (isWorking) return;
    sessionGenRef.current += 1;
    abortRef.current?.abort();
    objectUrls.revokeScope(SCOPE);
    setItems([]);
  };

  const handleDownloadAll = async () => {
    const ready = items
      .map((it) => it.results[resultKeyFor(it.level)])
      .filter((r): r is CachedOutput => Boolean(r))
      .map((r) => ({ name: r.name, blob: r.blob }));
    if (ready.length === 0) return;
    await downloadBatch(ready, 'filekit-compressed.zip');
  };

  const summary = useMemo(() => {
    let orig = 0;
    let target = 0;
    let done = 0;
    let pending = 0;
    for (const item of items) {
      orig += item.originalSize;
      const res = item.results[resultKeyFor(item.level)];
      if (res) {
        target += res.size;
        done += 1;
      } else {
        const rawEst =
          item.kind === 'pdf' && pdfMode === 'lossless' ? item.losslessEstimates : item.baseEstimates;
        const est = normalizeMonotonicEstimates(rawEst, item.originalSize, grayscale);
        const planned = useTargetSize
          ? Math.min(item.originalSize, Math.max(20, targetKb) * 1024)
          : est[item.level];
        target += planned;
        if (item.status !== 'error') pending += 1;
      }
    }
    return {
      orig,
      target,
      done,
      pending,
      saved: Math.max(0, orig - target),
      pct: calcSavings(orig, target),
    };
  }, [grayscale, items, pdfMode, resultKeyFor, targetKb, useTargetSize]);

  const compareItem = compareItemId ? items.find((i) => i.id === compareItemId) : null;
  const compareResult = compareItem ? compareItem.results[resultKeyFor(compareItem.level)] : null;
  const hasPdfInQueue = items.some((i) => i.kind === 'pdf');

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.bmp,.pdf,image/jpeg,image/png,image/webp,image/bmp,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={items.length > 0}
        accept=".jpg,.jpeg,.png,.webp,.bmp,.pdf,image/jpeg,image/png,image/webp,image/bmp,application/pdf"
        multiple
        selectLabel="Select Images or PDFs"
        dropHelper="or drag and drop multiple photos and PDF documents here"
        formats={['JPG / JPEG', 'PNG', 'WebP', 'BMP', 'PDF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="Compression Settings"
        inspectorSubtitle="Apply globally or override individual file cards"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  Compression Queue
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  {items.length} file{items.length === 1 ? '' : 's'} queued, {summary.done} compressed
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={isWorking} onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add Files
                </Button>
                <Button variant="ghost" size="sm" disabled={isWorking} onClick={handleClearAll}>
                  Clear All
                </Button>
              </div>
            </div>

            {summary.done > 0 && (
              <StatusBanner
                tone="success"
                title={`${summary.done} of ${items.length} file${items.length > 1 ? 's' : ''} ready to download`}
                description={`${formatBytes(summary.orig)} to ${formatBytes(summary.target)} (saved ${formatBytes(summary.saved)}, -${summary.pct}%)`}
                action={
                  <Button variant="success" size="sm" onClick={handleDownloadAll}>
                    <DownloadIcon className="w-4 h-4" />
                    {summary.done > 1 ? `Download All (.ZIP)` : 'Download File'}
                  </Button>
                }
              />
            )}

            <div className="space-y-3.5">
              {items.map((item) => {
                const key = resultKeyFor(item.level);
                const res = item.results[key];
                const rawEst =
          item.kind === 'pdf' && pdfMode === 'lossless' ? item.losslessEstimates : item.baseEstimates;
        const est = normalizeMonotonicEstimates(rawEst, item.originalSize, grayscale);
                const targetEst = res
                  ? res.size
                  : useTargetSize
                    ? Math.min(item.originalSize, Math.max(20, targetKb) * 1024)
                    : est[item.level];
                const pct = calcSavings(item.originalSize, targetEst);

                const expectedOutExt =
                  item.kind === 'pdf'
                    ? 'pdf'
                    : mimeToExt(
                        resolveCompressionMime({
                          hasAlpha: item.hasAlpha,
                          webpSupported,
                          portalSafeOnly,
                        }),
                      );
                const formatChanged =
                  item.kind === 'image' &&
                  expectedOutExt !== item.ext.replace('jpeg', 'jpg') &&
                  !(res && res.keptOriginal);

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3.5"
                  >
                    <div className="flex items-start gap-3.5">
                      {item.thumbnailUrl ? (
                        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-hairline)] shrink-0">
                          <img
                            src={item.thumbnailUrl}
                            alt={item.file.name}
                            className={`w-full h-full object-cover ${grayscale ? 'grayscale' : ''}`}
                          />
                          {item.kind === 'pdf' && (
                            <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-[var(--accent)] text-white text-[9px] font-bold">
                              PDF
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-soft-text)] flex items-center justify-center text-xs font-bold shrink-0">
                          PDF
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-[var(--ink-primary)] truncate">
                              {item.file.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-[var(--ink-secondary)] tabular-nums">
                              <span>{item.ext.toUpperCase()}</span>
                              {formatChanged && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--photo-soft)] text-[var(--photo-soft-text)] text-[11px] font-bold">
                                  {item.ext.toUpperCase()} to {expectedOutExt.toUpperCase()}
                                </span>
                              )}
                              {item.kind === 'image' && item.width && item.height && (
                                <span>
                                  {item.width} x {item.height}
                                </span>
                              )}
                              {item.kind === 'pdf' && item.pageCount && (
                                <span>
                                  {item.pageCount} page{item.pageCount > 1 ? 's' : ''}
                                </span>
                              )}
                              {grayscale && <span>Grayscale</span>}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={item.status === 'working'}
                            onClick={() => handleRemove(item.id)}
                            aria-label={`Remove ${item.file.name}`}
                            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer disabled:opacity-40 shrink-0"
                          >
                            <CloseIcon className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="mt-2">
                          {item.status === 'error' ? (
                            <p className="text-xs font-semibold text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-2.5 py-1.5 inline-block">
                              {item.errorMessage}
                            </p>
                          ) : res ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm tabular-nums">
                              <span className="text-[var(--ink-secondary)] line-through">
                                {formatBytes(item.originalSize)}
                              </span>
                              <span className="font-extrabold text-[var(--success)]">
                                {formatBytes(res.size)}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[var(--success-bg)] text-[var(--success)] text-xs font-bold">
                                {res.keptOriginal ? 'Optimal' : `-${pct}%`}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm tabular-nums">
                              <span className="font-bold text-[var(--ink-primary)]">
                                {formatBytes(item.originalSize)}
                              </span>
                              <span className="text-[var(--ink-secondary)]">to</span>
                              <span className="font-bold text-[var(--accent-text)]">
                                {item.analyzed ? `~${formatBytes(targetEst)}` : 'Estimating...'}
                              </span>
                              {item.analyzed && (
                                <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-text)] text-xs font-bold">
                                  Est. -{pct}%
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {!useTargetSize && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {LEVEL_KEYS.map((lvl) => {
                          const cfg = COMPRESS_LEVELS[lvl];
                          const active = item.level === lvl;
                          const cached = item.results[resultKeyFor(lvl)];
                          const size = cached ? cached.size : est[lvl];
                          const sv = calcSavings(item.originalSize, size);
                          return (
                            <button
                              key={lvl}
                              type="button"
                              disabled={item.status === 'working'}
                              onClick={() => patchItem(item.id, (cur) => ({ ...cur, level: lvl }))}
                              className={`min-h-[58px] px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-control)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-[var(--ink-primary)]">
                                  {cfg.label}
                                </span>
                                {cached && (
                                  <span className="text-[10px] font-bold text-[var(--success)]">
                                    Ready
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-semibold tabular-nums mt-0.5 text-[var(--ink-primary)]">
                                {item.analyzed ? `${cached ? '' : '~'}${formatBytes(size)}` : '...'}
                              </div>
                              <div className="text-[11px] font-bold tabular-nums text-[var(--success)]">
                                {item.analyzed ? `-${sv}%` : ''}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {item.status === 'working' && (
                      <ProgressBar percent={item.progress} label={item.statusText} />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-hairline)]">
                      <span
                        className={`text-xs font-medium ${
                          res?.reachedFloor
                            ? 'text-[var(--warning)] font-semibold'
                            : res
                              ? 'text-[var(--success)]'
                              : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {res
                          ? res.statusNote
                          : item.status === 'working'
                            ? 'Processing...'
                            : useTargetSize
                              ? `Target ceiling: <= ${formatBytes(targetKb * 1024)}`
                              : `Selected: ${COMPRESS_LEVELS[item.level].label}`}
                      </span>
                      <div className="flex items-center gap-2">
                        {res && item.kind === 'image' && item.originalUrl && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setCompareItemId(item.id)}
                          >
                            Compare
                          </Button>
                        )}
                        {res ? (
                          <Button
                            variant="success"
                            size="sm"
                            onClick={() => triggerDownload(res.blob, res.name)}
                          >
                            Download
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isWorking || item.status === 'error'}
                            onClick={() => void runItem(item)}
                          >
                            {item.status === 'working' ? 'Working...' : 'Compress'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        }
        inspectorBody={
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Compression Mode
              </span>
              <SegmentedControl
                ariaLabel="Compression mode"
                columns={2}
                value={useTargetSize ? 'target' : 'levels'}
                onChange={(v) => setUseTargetSize(v === 'target')}
                options={[
                  { value: 'levels', label: '4 Levels' },
                  { value: 'target', label: 'Target Max KB' },
                ]}
              />
            </div>

            {useTargetSize ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-3">
                <label
                  htmlFor="targetKbInput"
                  className="block text-xs font-bold text-[var(--ink-primary)]"
                >
                  Maximum Output Size (KB)
                </label>
                <input
                  id="targetKbInput"
                  type="number"
                  min={20}
                  max={25000}
                  disabled={isWorking}
                  value={targetKbText}
                  onChange={(e) => setTargetKbText(e.target.value)}
                  onBlur={() => setTargetKbText(String(targetKb))}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-bold text-[var(--ink-primary)] tabular-nums"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {TARGET_PRESETS_KB.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isWorking}
                      onClick={() => setTargetKbText(String(preset))}
                      className={`min-h-[38px] rounded-lg border text-xs font-bold cursor-pointer disabled:opacity-45 ${
                        targetKb === preset
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                          : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {preset >= 1024 ? '1 MB' : `${preset} KB`}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Binary-searches quality and dimensions to stay under your upload cap.
                </p>
              </div>
            ) : (
              <div className="space-y-2" role="radiogroup" aria-label="Global compression level">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Global Level
                </span>
                {LEVEL_KEYS.map((lvl) => {
                  const cfg = COMPRESS_LEVELS[lvl];
                  const active = globalLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setGlobalLevel(lvl);
                        setItems((prev) =>
                          prev.map((it) => (it.status === 'working' ? it : { ...it, level: lvl })),
                        );
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-control)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--ink-primary)]">
                          {cfg.label}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                          {cfg.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)] mt-1">{cfg.description}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {hasPdfInQueue && (
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  PDF Strategy
                </span>
                <SegmentedControl
                  ariaLabel="PDF compression strategy"
                  columns={2}
                  value={pdfMode}
                  onChange={setPdfMode}
                  options={[
                    { value: 'raster', label: 'Raster (Smallest)' },
                    { value: 'lossless', label: 'Keep Text (Lossless)' },
                  ]}
                />
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {pdfMode === 'raster'
                    ? 'Renders each page as a compressed image (158 DPI on Low down to 72 DPI on Extreme). Text becomes pixels.'
                    : 'Keeps text vector and selectable while recompressing embedded images and optimizing streams with QPDF.'}
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-[var(--ink-primary)] block">
                    Grayscale Output
                  </span>
                  <span className="text-xs text-[var(--ink-secondary)] block mt-0.5">
                    Drops color channels for smaller black-and-white document scans.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-[var(--ink-primary)] block">
                    Portal-Safe Formats (JPG/PNG only)
                  </span>
                  <span className="text-xs text-[var(--ink-secondary)] block mt-0.5">
                    Avoids WebP output for upload portals that only accept JPG or PNG.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={portalSafeOnly}
                  onChange={(e) => setPortalSafeOnly(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                />
              </label>
            </div>

            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--ink-secondary)]">Original Total</span>
                <span className="font-bold text-[var(--ink-primary)]">
                  {formatBytes(summary.orig)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-secondary)]">
                  {summary.done === items.length ? 'Compressed Total' : 'Estimated Output'}
                </span>
                <span className="font-bold text-[var(--ink-primary)]">
                  {summary.done === items.length ? '' : '~'}
                  {formatBytes(summary.target)}
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--border-hairline)] flex justify-between items-center">
                <span className="font-bold text-[var(--success)]">Savings</span>
                <span className="font-extrabold text-[var(--success)] bg-[var(--success-bg)] px-2 py-0.5 rounded">
                  {formatBytes(summary.saved)} (-{summary.pct}%)
                </span>
              </div>
            </div>
          </>
        }
        inspectorFooter={
          <>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={isWorking || summary.pending === 0}
              onClick={handleRunAll}
            >
              {isWorking
                ? 'Compressing...'
                : summary.pending === 0
                  ? 'All Files Compressed'
                  : `Compress ${summary.pending} File${summary.pending > 1 ? 's' : ''}`}
            </Button>
            <Button
              variant="success"
              size="md"
              className="w-full"
              disabled={isWorking || summary.done === 0}
              onClick={handleDownloadAll}
            >
              <DownloadIcon className="w-4 h-4" />
              {summary.done > 1 ? `Download All (.ZIP, ${summary.done})` : 'Download File'}
            </Button>
          </>
        }
      />

      {compareItem && compareResult && compareItem.originalUrl && (
        <CompareSliderModal
          open
          filename={compareItem.file.name}
          beforeUrl={compareItem.originalUrl}
          afterUrl={compareResult.url}
          beforeSize={compareItem.originalSize}
          afterSize={compareResult.size}
          onClose={() => setCompareItemId(null)}
          onDownload={() => triggerDownload(compareResult.blob, compareResult.name)}
        />
      )}
    </>
  );
}
