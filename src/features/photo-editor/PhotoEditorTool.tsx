import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob, loadImageFromUrl, supportsWebPEncode } from '../../engines/image/canvas';
import { triggerDownload } from '../../lib/download';
import { createUid, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

type ColorPreset = 'none' | 'grayscale' | 'sepia' | 'warm' | 'cool';
type DrawTool = 'select' | 'text' | 'rect' | 'arrow';

interface EditorAnnotation {
  id: string;
  kind: 'text' | 'rect' | 'arrow';
  x: number;
  y: number;
  x2: number;
  y2: number;
  text?: string;
  color: string;
  size: number;
}

interface EditorSnapshot {
  brightness: number;
  contrast: number;
  saturation: number;
  preset: ColorPreset;
  annotations: EditorAnnotation[];
}

const SCOPE = 'tool-photo-editor';
const INITIAL_SNAP: EditorSnapshot = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  preset: 'none',
  annotations: [],
};

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function applyAdjustmentsPixels(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  brightness: number,
  contrast: number,
  saturation: number,
  preset: ColorPreset,
) {
  if (brightness === 100 && contrast === 100 && saturation === 100 && preset === 'none') {
    return;
  }
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const bScale = brightness / 100;
  const cFactor = contrast / 100;
  const sFactor = saturation / 100;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * bScale;
    let g = d[i + 1] * bScale;
    let b = d[i + 2] * bScale;

    if (cFactor !== 1) {
      r = (r - 128) * cFactor + 128;
      g = (g - 128) * cFactor + 128;
      b = (b - 128) * cFactor + 128;
    }

    if (sFactor !== 1) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma + (r - luma) * sFactor;
      g = luma + (g - luma) * sFactor;
      b = luma + (b - luma) * sFactor;
    }

    if (preset === 'grayscale') {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = luma;
    } else if (preset === 'sepia') {
      const nr = r * 0.393 + g * 0.769 + b * 0.189;
      const ng = r * 0.349 + g * 0.686 + b * 0.168;
      const nb = r * 0.272 + g * 0.534 + b * 0.131;
      r = nr;
      g = ng;
      b = nb;
    } else if (preset === 'warm') {
      r += 16;
      g += 6;
      b -= 14;
    } else if (preset === 'cool') {
      r -= 12;
      g += 2;
      b += 18;
    }

    d[i] = clampByte(r);
    d[i + 1] = clampByte(g);
    d[i + 2] = clampByte(b);
  }

  ctx.putImageData(imgData, 0, 0);
}

function drawAnnotation(ctx: CanvasRenderingContext2D, ann: EditorAnnotation, w: number, h: number) {
  const scale = Math.max(w, h) / 900;
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = Math.max(2, Math.round(ann.size * scale));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const x1 = ann.x * w;
  const y1 = ann.y * h;
  const x2 = ann.x2 * w;
  const y2 = ann.y2 * h;

  if (ann.kind === 'rect') {
    ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (ann.kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, ann.size * 3.5 * scale);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  } else if (ann.kind === 'text' && ann.text) {
    const fontPx = Math.max(16, Math.round(ann.size * 5 * scale));
    ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = Math.max(2, Math.round(fontPx / 12));
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.strokeText(ann.text, x1, y1);
    ctx.fillText(ann.text, x1, y1);
  }
  ctx.restore();
}

export function PhotoEditorTool() {
  const tool = getToolById('photo-editor');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const draftStartRef = useRef<{ x: number; y: number } | null>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [file, setFile] = useState<File | null>(null);
  const [history, setHistory] = useState<EditorSnapshot[]>([INITIAL_SNAP]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const current = history[historyIdx] ?? INITIAL_SNAP;

  const [drawTool, setDrawTool] = useState<DrawTool>('select');
  const [strokeColor, setStrokeColor] = useState('#C81E1E');
  const [strokeSize, setStrokeSize] = useState(5);
  const [textDraft, setTextDraft] = useState('Highlight');
  const [draftAnn, setDraftAnn] = useState<EditorAnnotation | null>(null);

  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [quality, setQuality] = useState(90);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  const commitState = useCallback(
    (updater: (prev: EditorSnapshot) => EditorSnapshot) => {
      setHistory((prev) => {
        const base = prev[historyIdx] ?? INITIAL_SNAP;
        const next = updater(base);
        const sliced = prev.slice(0, historyIdx + 1);
        return [...sliced.slice(-24), next];
      });
      setHistoryIdx((idx) => Math.min(24, idx + 1));
      setResult(null);
    },
    [historyIdx],
  );

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !file) return;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (format === 'jpg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    applyAdjustmentsPixels(ctx, w, h, current.brightness, current.contrast, current.saturation, current.preset);
    for (const ann of current.annotations) {
      drawAnnotation(ctx, ann, w, h);
    }
    if (draftAnn) {
      drawAnnotation(ctx, draftAnn, w, h);
    }
  }, [current, draftAnn, file, format]);

  const handleLoadFile = useCallback(
    async (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      const ext = getExtension(first.name);
      if (!first.type.startsWith('image/') && !['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(ext)) {
        pushToast('Please select a valid image file.', 'warning');
        return;
      }
      objectUrls.revokeScope(SCOPE);
      const url = objectUrls.create(first, SCOPE);
      try {
        const img = await loadImageFromUrl(url);
        imgRef.current = img;
        setFile(first);
        setHistory([INITIAL_SNAP]);
        setHistoryIdx(0);
        setDraftAnn(null);
        setResult(null);
      } catch {
        pushToast('Could not open that image file.', 'error');
      }
    },
    [pushToast],
  );

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleExport = async () => {
    if (!canvasRef.current || !file || busy) return;
    setBusy(true);
    try {
      const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const blob = await canvasToBlob(canvasRef.current, mime, format === 'png' ? undefined : quality / 100);
      const name = `${getBaseName(file.name)}_edited.${format}`;
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast(`Exported edited ${format.toUpperCase()}.`, 'success');
    } catch {
      pushToast('Failed to export photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  return (
    <>
      <input
        ref={changeInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLoadFile(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={Boolean(file)}
        accept="image/*"
        multiple={false}
        selectLabel="Select Photo to Edit"
        dropHelper="or drag and drop a photo to adjust colors, presets, text, rectangles, or arrows"
        formats={['JPG', 'PNG', 'WebP', 'BMP']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Photo Editor"
        inspectorSubtitle="Adjust tone, apply presets, and draw annotations"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    {drawTool === 'select'
                      ? 'Adjust sliders on the right or pick Text, Rectangle, or Arrow to annotate'
                      : drawTool === 'text'
                        ? 'Click anywhere on the photo to place your text overlay'
                        : `Click and drag on the photo to draw a ${drawTool}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canUndo}
                    onClick={() => setHistoryIdx((i) => Math.max(0, i - 1))}
                  >
                    Undo
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canRedo}
                    onClick={() => setHistoryIdx((i) => Math.min(history.length - 1, i + 1))}
                  >
                    Redo
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      objectUrls.revokeScope(SCOPE);
                      imgRef.current = null;
                      setFile(null);
                      setResult(null);
                    }}
                  >
                    Close
                  </Button>
                </div>
              </div>

              {result && (
                <StatusBanner
                  tone="success"
                  title="Edited photo exported"
                  description={`${result.name} (${formatBytes(result.blob.size)})`}
                  action={
                    <Button variant="success" size="sm" onClick={() => triggerDownload(result.blob, result.name)}>
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-6 flex items-center justify-center min-h-[440px] overflow-hidden">
                <canvas
                  ref={canvasRef}
                  onPointerDown={(e) => {
                    if (drawTool === 'select') return;
                    const pt = getNormPoint(e);
                    if (drawTool === 'text') {
                      const label = textDraft.trim();
                      if (!label) {
                        pushToast('Enter overlay text in the sidebar first.', 'warning');
                        return;
                      }
                      commitState((prev) => ({
                        ...prev,
                        annotations: [
                          ...prev.annotations,
                          {
                            id: createUid('ann'),
                            kind: 'text',
                            x: pt.x,
                            y: pt.y,
                            x2: pt.x,
                            y2: pt.y,
                            text: label,
                            color: strokeColor,
                            size: strokeSize,
                          },
                        ],
                      }));
                      return;
                    }
                    draftStartRef.current = pt;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const start = draftStartRef.current;
                    if (!start || (drawTool !== 'rect' && drawTool !== 'arrow')) return;
                    const cur = getNormPoint(e);
                    setDraftAnn({
                      id: 'draft',
                      kind: drawTool,
                      x: start.x,
                      y: start.y,
                      x2: cur.x,
                      y2: cur.y,
                      color: strokeColor,
                      size: strokeSize,
                    });
                  }}
                  onPointerUp={(e) => {
                    const start = draftStartRef.current;
                    if (start && (drawTool === 'rect' || drawTool === 'arrow')) {
                      const end = getNormPoint(e);
                      if (Math.hypot(end.x - start.x, end.y - start.y) > 0.015) {
                        commitState((prev) => ({
                          ...prev,
                          annotations: [
                            ...prev.annotations,
                            {
                              id: createUid('ann'),
                              kind: drawTool,
                              x: start.x,
                              y: start.y,
                              x2: end.x,
                              y2: end.y,
                              color: strokeColor,
                              size: strokeSize,
                            },
                          ],
                        }));
                      }
                    }
                    draftStartRef.current = null;
                    setDraftAnn(null);
                  }}
                  className={`max-w-full max-h-[68dvh] h-auto rounded-lg border border-[var(--border-hairline)] bg-white shadow-sm touch-none ${
                    drawTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                  }`}
                />
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Color &amp; Light
                </span>
                <button
                  type="button"
                  onClick={() =>
                    commitState((prev) => ({
                      ...prev,
                      brightness: 100,
                      contrast: 100,
                      saturation: 100,
                      preset: 'none',
                    }))
                  }
                  className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {(
                [
                  { id: 'edBright', label: 'Brightness', key: 'brightness' as const, min: 50, max: 150 },
                  { id: 'edContrast', label: 'Contrast', key: 'contrast' as const, min: 50, max: 150 },
                  { id: 'edSat', label: 'Saturation', key: 'saturation' as const, min: 0, max: 200 },
                ] as const
              ).map((slider) => (
                <div key={slider.id} className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <label htmlFor={slider.id} className="font-semibold text-[var(--ink-secondary)]">
                      {slider.label}
                    </label>
                    <span className="font-bold text-[var(--photo-text)]">{current[slider.key]}%</span>
                  </div>
                  <input
                    id={slider.id}
                    type="range"
                    min={slider.min}
                    max={slider.max}
                    value={current[slider.key]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      commitState((prev) => ({ ...prev, [slider.key]: val }));
                    }}
                    className="fk-range w-full cursor-pointer"
                  />
                </div>
              ))}

              <div className="grid grid-cols-5 gap-1 pt-1">
                {(
                  [
                    { id: 'none', label: 'Orig' },
                    { id: 'grayscale', label: 'B&W' },
                    { id: 'sepia', label: 'Sepia' },
                    { id: 'warm', label: 'Warm' },
                    { id: 'cool', label: 'Cool' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => commitState((prev) => ({ ...prev, preset: p.id }))}
                    className={`min-h-[34px] rounded-lg border text-[11px] font-bold cursor-pointer ${
                      current.preset === p.id
                        ? 'border-[var(--photo-accent)] bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
                        : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Annotations ({current.annotations.length})
                </span>
                {current.annotations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => commitState((prev) => ({ ...prev, annotations: [] }))}
                    className="text-xs font-bold text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <SegmentedControl
                ariaLabel="Annotation tool"
                columns={4}
                value={drawTool}
                onChange={setDrawTool}
                options={[
                  { value: 'select', label: 'View' },
                  { value: 'text', label: 'Text' },
                  { value: 'rect', label: 'Box' },
                  { value: 'arrow', label: 'Arrow' },
                ]}
              />

              {drawTool === 'text' && (
                <input
                  type="text"
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder="Text to place on click"
                  aria-label="Overlay text"
                  className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                />
              )}

              {drawTool !== 'select' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    {['#C81E1E', '#2563EB', '#16A34A', '#F59E0B', '#FFFFFF', '#111827'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Color ${hex}`}
                        onClick={() => setStrokeColor(hex)}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          strokeColor === hex ? 'border-[var(--ink-primary)] scale-110' : 'border-[var(--border-control)]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Annotation size"
                    min={2}
                    max={14}
                    value={strokeSize}
                    onChange={(e) => setStrokeSize(Number(e.target.value))}
                    className="fk-range w-20 cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Export Format
              </span>
              <SegmentedControl
                ariaLabel="Photo export format"
                columns={3}
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'jpg', label: 'JPG' },
                  { value: 'png', label: 'PNG' },
                  { value: 'webp', label: 'WebP', disabled: !webpSupported },
                ]}
              />
            </div>

            {format !== 'png' && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs tabular-nums">
                  <label htmlFor="edQual" className="font-semibold text-[var(--ink-secondary)]">
                    Quality
                  </label>
                  <span className="font-bold text-[var(--photo-text)]">{quality}%</span>
                </div>
                <input
                  id="edQual"
                  type="range"
                  min={40}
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
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !file} onClick={handleExport}>
            {busy ? 'Exporting Photo...' : `Export Edited ${format.toUpperCase()}`}
          </Button>
        }
      />
    </>
  );
}
