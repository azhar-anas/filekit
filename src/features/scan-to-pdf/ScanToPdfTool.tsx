import { PDFDocument } from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { applyGrayscale, canvasToBlob, loadImageFromUrl, renderToCanvas } from '../../engines/image/canvas';
import type { NormalizedRect } from '../../engines/image/cropRedact';
import { triggerDownload } from '../../lib/download';
import { createUid, ensureExtension, formatBytes } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

type ScanFilter = 'original' | 'grayscale' | 'bw';

interface ScannedPage {
  id: string;
  name: string;
  sourceUrl: string;
  filter: ScanFilter;
  rotation: number;
  crop: NormalizedRect;
}

const SCOPE = 'tool-scan-to-pdf';
const FULL_CROP: NormalizedRect = { x: 0, y: 0, width: 1, height: 1 };

function applyHighContrastBw(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  // Estimate document page brightness so paper stays crisp white and ink turns dark.
  let sum = 0;
  const totalPixels = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }
  const mean = sum / Math.max(1, totalPixels);
  const threshold = Math.max(95, Math.min(205, mean * 0.88));

  for (let i = 0; i < d.length; i += 4) {
    const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const boosted = luma > threshold ? 255 : Math.max(0, Math.round((luma / threshold) * 90));
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
  }
  ctx.putImageData(imgData, 0, 0);
}

async function processScannedPage(page: ScannedPage): Promise<HTMLCanvasElement> {
  const img = await loadImageFromUrl(page.sourceUrl);
  const rotated = renderToCanvas(img, { rotation: page.rotation, maxDim: 2200, fillBg: '#FFFFFF' });
  const sx = Math.round(page.crop.x * rotated.width);
  const sy = Math.round(page.crop.y * rotated.height);
  const sw = Math.max(1, Math.min(rotated.width - sx, Math.round(page.crop.width * rotated.width)));
  const sh = Math.max(1, Math.min(rotated.height - sy, Math.round(page.crop.height * rotated.height)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d', { willReadFrequently: page.filter !== 'original' });
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(rotated, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  if (page.filter === 'grayscale') applyGrayscale(out);
  else if (page.filter === 'bw') applyHighContrastBw(out);
  return out;
}

export function ScanToPdfTool() {
  const tool = getToolById('scan-to-pdf');
  const { pushToast } = useToast();
  const uploadRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [defaultFilter, setDefaultFilter] = useState<ScanFilter>('bw');
  const [outputName, setOutputName] = useState('scanned-document.pdf');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; pages: number } | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      objectUrls.revokeScope(SCOPE);
    };
  }, [stopCamera]);

  const activePage = pages.find((p) => p.id === activeId) ?? pages[0] ?? null;

  useEffect(() => {
    if (!activePage || !previewCanvasRef.current) return;
    let cancelled = false;
    void processScannedPage(activePage)
      .then((rendered) => {
        if (cancelled || !previewCanvasRef.current) return;
        const target = previewCanvasRef.current;
        target.width = rendered.width;
        target.height = rendered.height;
        const ctx = target.getContext('2d');
        ctx?.drawImage(rendered, 0, 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activePage]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser or context. Upload local photos instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Camera permission denied or no camera found. You can still upload local photos.');
    }
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const snap = document.createElement('canvas');
    snap.width = video.videoWidth;
    snap.height = video.videoHeight;
    const ctx = snap.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, snap.width, snap.height);
    const blob = await canvasToBlob(snap, 'image/jpeg', 0.92);
    const url = objectUrls.create(blob, SCOPE);
    const page: ScannedPage = {
      id: createUid('scan'),
      name: `Scan ${pages.length + 1}`,
      sourceUrl: url,
      filter: defaultFilter,
      rotation: 0,
      crop: FULL_CROP,
    };
    setPages((prev) => [...prev, page]);
    setActiveId(page.id);
    setResult(null);
    pushToast(`Captured page ${pages.length + 1}.`, 'success');
  };

  const handleUploadPhotos = (files: FileList | null) => {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    const added: ScannedPage[] = list.map((f) => ({
      id: createUid('scan'),
      name: f.name,
      sourceUrl: objectUrls.create(f, SCOPE),
      filter: defaultFilter,
      rotation: 0,
      crop: FULL_CROP,
    }));
    setPages((prev) => [...prev, ...added]);
    setActiveId(added[0].id);
    setResult(null);
  };

  const patchActive = (patch: Partial<ScannedPage>) => {
    if (!activePage) return;
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? { ...p, ...patch } : p)));
    setResult(null);
  };

  const movePage = (idx: number, delta: number) => {
    setPages((prev) => {
      const next = idx + delta;
      if (next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
    setResult(null);
  };

  const handleExport = async () => {
    if (busy || pages.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const doc = await PDFDocument.create();
      for (const page of pages) {
        const rendered = await processScannedPage(page);
        const jpeg = await canvasToBlob(rendered, 'image/jpeg', 0.88);
        const embedded = await doc.embedJpg(new Uint8Array(await jpeg.arrayBuffer()));
        const isLandscape = rendered.width > rendered.height;
        const pageW = isLandscape ? 841.89 : 595.28;
        const pageH = isLandscape ? 595.28 : 841.89;
        const margin = 18;
        const scale = Math.min((pageW - margin * 2) / rendered.width, (pageH - margin * 2) / rendered.height);
        const drawW = rendered.width * scale;
        const drawH = rendered.height * scale;
        const pdfPage = doc.addPage([pageW, pageH]);
        pdfPage.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
      const bytes = await doc.save({ useObjectStreams: true });
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'scanned-document.pdf');
      setResult({ blob, name, pages: pages.length });
      triggerDownload(blob, name);
      pushToast(`Exported ${pages.length}-page scanned PDF.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to build scanned PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col lg:flex-row">
      <input
        ref={uploadRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleUploadPhotos(e.target.files);
          e.target.value = '';
        }}
      />

      <section className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 xl:px-10 2xl:px-12 lg:py-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">{tool.name}</h1>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Capture pages with your local camera or upload document photos, enhance contrast, and export to PDF.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {cameraActive ? (
              <Button variant="danger" size="sm" onClick={stopCamera}>
                Stop Camera
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void startCamera()}>
                Open Camera
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => uploadRef.current?.click()}>
              <PlusIcon className="w-4 h-4" />
              Add Photos
            </Button>
          </div>
        </div>

        {cameraError && (
          <StatusBanner tone="warning" title="Camera unavailable" description={cameraError} />
        )}

        {result && (
          <StatusBanner
            tone="success"
            title={`Scanned PDF ready (${result.pages} page${result.pages > 1 ? 's' : ''})`}
            description={`${result.name} (${formatBytes(result.blob.size)})`}
            action={
              <Button variant="success" size="sm" onClick={() => triggerDownload(result.blob, result.name)}>
                <DownloadIcon className="w-4 h-4" />
                Download Again
              </Button>
            }
          />
        )}

        {cameraActive && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-black overflow-hidden space-y-3 p-3">
            <video ref={videoRef} playsInline muted className="w-full max-h-[420px] object-contain rounded-lg" />
            <div className="flex justify-center gap-2">
              <Button variant="primary" size="md" onClick={() => void captureFromCamera()}>
                Capture Page
              </Button>
              <Button variant="secondary" size="md" onClick={stopCamera}>
                Done Capturing
              </Button>
            </div>
          </div>
        )}

        {activePage ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 flex items-center justify-center min-h-[360px]">
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[54dvh] h-auto rounded-lg border border-[var(--border-hairline)] bg-white shadow-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-3">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => setActiveId(p.id)}
                  className={`rounded-xl border-2 p-2 space-y-2 cursor-pointer bg-[var(--bg-surface)] ${
                    p.id === activePage.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="aspect-[3/4] rounded-lg bg-[var(--bg-subtle)] overflow-hidden flex items-center justify-center">
                    <img
                      src={p.sourceUrl}
                      alt={p.name}
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-[var(--ink-primary)] tabular-nums">Page {idx + 1}</span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move scan ${idx + 1} earlier`}
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, -1);
                        }}
                        className="w-6 h-6 rounded border border-[var(--border-control)] font-bold disabled:opacity-35 cursor-pointer"
                      >
                        &lt;
                      </button>
                      <button
                        type="button"
                        disabled={idx === pages.length - 1}
                        aria-label={`Move scan ${idx + 1} later`}
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, 1);
                        }}
                        className="w-6 h-6 rounded border border-[var(--border-control)] font-bold disabled:opacity-35 cursor-pointer"
                      >
                        &gt;
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete scan ${idx + 1}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          objectUrls.revoke(p.sourceUrl, SCOPE);
                          setPages((prev) => prev.filter((item) => item.id !== p.id));
                        }}
                        className="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          !cameraActive && (
            <div className="rounded-xl border-2 border-dashed border-[var(--border-control)] bg-[var(--bg-surface)] p-10 text-center space-y-4">
              <p className="text-sm font-bold text-[var(--ink-primary)]">No scanned pages yet</p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                Start your device camera to capture receipts, forms, or book pages, or import existing photos from your device.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button variant="primary" size="md" onClick={() => void startCamera()}>
                  Open Device Camera
                </Button>
                <Button variant="secondary" size="md" onClick={() => uploadRef.current?.click()}>
                  Upload Local Photos
                </Button>
              </div>
            </div>
          )
        )}
      </section>

      <aside className="w-full lg:w-[360px] xl:w-[388px] shrink-0 bg-[var(--bg-surface)] border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] flex flex-col lg:sticky lg:top-[72px] lg:h-[calc(100dvh-72px)]">
        <div className="p-5 border-b border-[var(--border-hairline)]">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">Scan Enhancement</h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">Document filter, margin trim, and export</p>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Document Filter
            </span>
            <SegmentedControl
              ariaLabel="Scan filter"
              columns={3}
              value={activePage ? activePage.filter : defaultFilter}
              onChange={(f) => {
                setDefaultFilter(f);
                if (activePage) patchActive({ filter: f });
              }}
              options={[
                { value: 'original', label: 'Original' },
                { value: 'grayscale', label: 'Grayscale' },
                { value: 'bw', label: 'High B&W' },
              ]}
            />
          </div>

          {activePage && (
            <>
              <div className="space-y-2.5">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Manual Crop &amp; Rotate
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => patchActive({ crop: FULL_CROP })}
                  >
                    Full
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => patchActive({ crop: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 } })}
                  >
                    Trim 5%
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => patchActive({ rotation: (activePage.rotation + 90) % 360 })}
                  >
                    <RotateIcon className="w-3.5 h-3.5" />
                    90°
                  </Button>
                </div>

                {(() => {
                  const topPct = Math.round(activePage.crop.y * 100);
                  const leftPct = Math.round(activePage.crop.x * 100);
                  const rightPct = Math.max(0, Math.round((1 - activePage.crop.x - activePage.crop.width) * 100));
                  const bottomPct = Math.max(0, Math.round((1 - activePage.crop.y - activePage.crop.height) * 100));
                  const updateMargins = (t: number, b: number, l: number, r: number) => {
                    const safeT = Math.max(0, Math.min(40, t));
                    const safeB = Math.max(0, Math.min(40, b));
                    const safeL = Math.max(0, Math.min(40, l));
                    const safeR = Math.max(0, Math.min(40, r));
                    patchActive({
                      crop: {
                        x: safeL / 100,
                        y: safeT / 100,
                        width: Math.max(0.2, (100 - safeL - safeR) / 100),
                        height: Math.max(0.2, (100 - safeT - safeB) / 100),
                      },
                    });
                  };
                  return (
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-secondary)]">Top / Bottom Crop</span>
                          <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                            {topPct}% / {bottomPct}%
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="range"
                            aria-label="Crop top margin"
                            min={0}
                            max={40}
                            value={topPct}
                            onChange={(e) => updateMargins(Number(e.target.value), bottomPct, leftPct, rightPct)}
                            className="w-full"
                          />
                          <input
                            type="range"
                            aria-label="Crop bottom margin"
                            min={0}
                            max={40}
                            value={bottomPct}
                            onChange={(e) => updateMargins(topPct, Number(e.target.value), leftPct, rightPct)}
                            className="w-full"
                          />
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-secondary)]">Left / Right Crop</span>
                          <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                            {leftPct}% / {rightPct}%
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="range"
                            aria-label="Crop left margin"
                            min={0}
                            max={40}
                            value={leftPct}
                            onChange={(e) => updateMargins(topPct, bottomPct, Number(e.target.value), rightPct)}
                            className="w-full"
                          />
                          <input
                            type="range"
                            aria-label="Crop right margin"
                            min={0}
                            max={40}
                            value={rightPct}
                            onChange={(e) => updateMargins(topPct, bottomPct, leftPct, Number(e.target.value))}
                            className="w-full"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="scanPdfName"
              className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
            >
              Output Filename
            </label>
            <input
              id="scanPdfName"
              type="text"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
            />
          </div>
        </div>
        <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <Button variant="primary" size="lg" className="w-full" disabled={busy || pages.length === 0} onClick={handleExport}>
            {busy ? 'Creating PDF...' : `Export Scan PDF (${pages.length} page${pages.length === 1 ? '' : 's'})`}
          </Button>
        </div>
      </aside>
    </div>
  );
}
