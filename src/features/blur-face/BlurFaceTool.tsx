import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob, loadImageFromUrl, supportsWebPEncode } from '../../engines/image/canvas';
import { renderProtectedPhoto, type ProtectBox } from '../../engines/image/cropRedact';
import { detectFacesLocally } from '../../engines/image/faceDetector';
import { triggerDownload } from '../../lib/download';
import { createUid, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

type CensorStyle = 'blur' | 'pixelate' | 'solid';
type CensorInput = 'box' | 'brush';

interface BrushStroke {
  id: string;
  mode: CensorStyle;
  radiusNorm: number;
  points: Array<{ x: number; y: number }>;
}

const SCOPE = 'tool-blur-face';

function buildCensoredSource(
  img: HTMLImageElement,
  mode: CensorStyle,
  strength: number,
): HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  renderProtectedPhoto(
    out,
    img,
    [{ id: 'full', mode, x: 0, y: 0, width: 1, height: 1 }],
    strength,
    { enabled: false, text: '', opacity: 0, fontSize: 18, angle: 0, color: '#000', tiled: false },
    false,
  );
  return out;
}

export function BlurFaceTool() {
  const tool = getToolById('blur-face');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const draftStartRef = useRef<{ x: number; y: number } | null>(null);
  const brushPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [file, setFile] = useState<File | null>(null);
  const [inputMode, setInputMode] = useState<CensorInput>('box');
  const [censorStyle, setCensorStyle] = useState<CensorStyle>('blur');
  const [strength, setStrength] = useState(20);
  const [brushSize, setBrushSize] = useState(5);

  const [boxes, setBoxes] = useState<ProtectBox[]>([]);
  const [draftBox, setDraftBox] = useState<ProtectBox | null>(null);
  const [strokes, setStrokes] = useState<BrushStroke[]>([]);
  const [draftStroke, setDraftStroke] = useState<BrushStroke | null>(null);
  const [historyOrder, setHistoryOrder] = useState<Array<'box' | 'stroke'>>([]);

  const [detecting, setDetecting] = useState(false);
  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  const allBoxes = useMemo(() => (draftBox ? [...boxes, draftBox] : boxes), [boxes, draftBox]);
  const allStrokes = useMemo(
    () => (draftStroke ? [...strokes, draftStroke] : strokes),
    [draftStroke, strokes],
  );

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !file) return;

    renderProtectedPhoto(
      canvas,
      img,
      allBoxes,
      strength,
      { enabled: false, text: '', opacity: 0, fontSize: 18, angle: 0, color: '#000', tiled: false },
      format === 'jpg',
    );

    if (allStrokes.length > 0) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const sourceCache = new Map<CensorStyle, HTMLCanvasElement>();

      for (const stroke of allStrokes) {
        if (stroke.points.length === 0) continue;
        const radiusPx = Math.max(8, stroke.radiusNorm * Math.max(w, h));
        if (stroke.mode === 'solid') {
          ctx.save();
          ctx.strokeStyle = '#111827';
          ctx.fillStyle = '#111827';
          ctx.lineWidth = radiusPx * 2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
          stroke.points.forEach((pt) => ctx.lineTo(pt.x * w, pt.y * h));
          ctx.stroke();
          ctx.restore();
          continue;
        }

        let src = sourceCache.get(stroke.mode);
        if (!src) {
          src = buildCensoredSource(img, stroke.mode, strength);
          sourceCache.set(stroke.mode, src);
        }
        for (const pt of stroke.points) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, radiusPx, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(src, 0, 0, w, h);
          ctx.restore();
        }
      }
    }
  }, [allBoxes, allStrokes, file, format, strength]);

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
        setBoxes([]);
        setStrokes([]);
        setHistoryOrder([]);
        setDraftBox(null);
        setDraftStroke(null);
        setResult(null);
      } catch {
        pushToast('Could not open that image file.', 'error');
      }
    },
    [pushToast],
  );

  const handleAutoDetectFaces = async () => {
    if (!imgRef.current || detecting) return;
    setDetecting(true);
    try {
      const detected = await detectFacesLocally(imgRef.current);
      if (detected.length === 0) {
        pushToast('No faces detected automatically. You can draw manual censor boxes or brush strokes.', 'info');
      } else {
        const created: ProtectBox[] = detected.map((rect) => ({
          ...rect,
          id: createUid('face'),
          mode: censorStyle,
        }));
        setBoxes((prev) => [...prev, ...created]);
        setHistoryOrder((prev) => [...prev, ...created.map(() => 'box' as const)]);
        setResult(null);
        pushToast(`Detected and masked ${created.length} face${created.length > 1 ? 's' : ''} locally.`, 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Local face detection model failed to load.',
        'error',
      );
    } finally {
      setDetecting(false);
    }
  };

  const handleUndo = () => {
    const last = historyOrder[historyOrder.length - 1];
    if (!last) return;
    setHistoryOrder((prev) => prev.slice(0, -1));
    if (last === 'box') setBoxes((prev) => prev.slice(0, -1));
    else setStrokes((prev) => prev.slice(0, -1));
    setResult(null);
  };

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
      const blob = await canvasToBlob(canvasRef.current, mime, format === 'png' ? undefined : 0.92);
      const name = `${getBaseName(file.name)}_censored.${format}`;
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Censored photo saved (EXIF stripped).', 'success');
    } catch {
      pushToast('Failed to export photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalMasks = boxes.length + strokes.length;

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
        selectLabel="Select Photo"
        dropHelper="or drag and drop a photo to auto-blur faces or manually censor sensitive details"
        formats={['JPG', 'PNG', 'WebP', 'BMP']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Face & Censor Controls"
        inspectorSubtitle="Local BlazeFace AI detection plus manual box & brush masks"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    {inputMode === 'box'
                      ? 'Drag a rectangle over faces, plates, or text'
                      : 'Paint freely with the censor brush'}{' '}
                    ({totalMasks} mask{totalMasks === 1 ? '' : 's'})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" disabled={totalMasks === 0} onClick={handleUndo}>
                    Undo
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change Photo
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      objectUrls.revokeScope(SCOPE);
                      imgRef.current = null;
                      setFile(null);
                      setBoxes([]);
                      setStrokes([]);
                      setHistoryOrder([]);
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
                  title="Censored photo saved"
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
                    const pt = getNormPoint(e);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (inputMode === 'box') {
                      draftStartRef.current = pt;
                    } else {
                      brushPointsRef.current = [pt];
                      setDraftStroke({
                        id: 'draft-stroke',
                        mode: censorStyle,
                        radiusNorm: brushSize / 160,
                        points: [pt],
                      });
                    }
                  }}
                  onPointerMove={(e) => {
                    const cur = getNormPoint(e);
                    if (inputMode === 'box' && draftStartRef.current) {
                      const s = draftStartRef.current;
                      setDraftBox({
                        id: 'draft-box',
                        mode: censorStyle,
                        x: Math.min(s.x, cur.x),
                        y: Math.min(s.y, cur.y),
                        width: Math.abs(cur.x - s.x),
                        height: Math.abs(cur.y - s.y),
                      });
                    } else if (inputMode === 'brush' && brushPointsRef.current.length > 0) {
                      brushPointsRef.current.push(cur);
                      setDraftStroke({
                        id: 'draft-stroke',
                        mode: censorStyle,
                        radiusNorm: brushSize / 160,
                        points: [...brushPointsRef.current],
                      });
                    }
                  }}
                  onPointerUp={(e) => {
                    if (inputMode === 'box' && draftStartRef.current) {
                      const s = draftStartRef.current;
                      const end = getNormPoint(e);
                      const next: ProtectBox = {
                        id: createUid('cmask'),
                        mode: censorStyle,
                        x: Math.min(s.x, end.x),
                        y: Math.min(s.y, end.y),
                        width: Math.abs(end.x - s.x),
                        height: Math.abs(end.y - s.y),
                      };
                      if (next.width > 0.008 && next.height > 0.008) {
                        setBoxes((prev) => [...prev, next]);
                        setHistoryOrder((prev) => [...prev, 'box']);
                        setResult(null);
                      }
                      draftStartRef.current = null;
                      setDraftBox(null);
                    } else if (inputMode === 'brush' && brushPointsRef.current.length > 0) {
                      const next: BrushStroke = {
                        id: createUid('cbrush'),
                        mode: censorStyle,
                        radiusNorm: brushSize / 160,
                        points: [...brushPointsRef.current],
                      };
                      setStrokes((prev) => [...prev, next]);
                      setHistoryOrder((prev) => [...prev, 'stroke']);
                      setResult(null);
                      brushPointsRef.current = [];
                      setDraftStroke(null);
                    }
                  }}
                  className="max-w-full max-h-[68dvh] h-auto rounded-lg border border-[var(--border-hairline)] bg-white cursor-crosshair touch-none shadow-sm"
                />
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-2.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                Auto Face Detection
              </span>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Runs BlazeFace locally in WebAssembly to detect faces and apply the active mask style.
              </p>
              <Button
                variant="secondary"
                size="md"
                className="w-full"
                disabled={detecting || !file}
                onClick={() => void handleAutoDetectFaces()}
              >
                {detecting ? 'Loading Local Model & Scanning...' : 'Auto-Detect Faces'}
              </Button>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Manual Tool
                </span>
                {totalMasks > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoxes([]);
                      setStrokes([]);
                      setHistoryOrder([]);
                      setResult(null);
                    }}
                    className="text-xs font-bold text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              <SegmentedControl
                ariaLabel="Manual censor shape"
                columns={2}
                value={inputMode}
                onChange={setInputMode}
                options={[
                  { value: 'box', label: 'Rectangle Box' },
                  { value: 'brush', label: 'Freehand Brush' },
                ]}
              />

              <SegmentedControl
                ariaLabel="Censor mask style"
                columns={3}
                value={censorStyle}
                onChange={setCensorStyle}
                options={[
                  { value: 'blur', label: 'Blur' },
                  { value: 'pixelate', label: 'Mosaic' },
                  { value: 'solid', label: 'Solid' },
                ]}
              />

              {censorStyle !== 'solid' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <label htmlFor="bfStrength" className="font-semibold text-[var(--ink-secondary)]">
                      Mask Strength
                    </label>
                    <span className="font-bold text-[var(--photo-text)]">{strength}</span>
                  </div>
                  <input
                    id="bfStrength"
                    type="range"
                    min={6}
                    max={40}
                    value={strength}
                    onChange={(e) => setStrength(Number(e.target.value))}
                    className="fk-range w-full cursor-pointer"
                  />
                </div>
              )}

              {inputMode === 'brush' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <label htmlFor="bfBrush" className="font-semibold text-[var(--ink-secondary)]">
                      Brush Size
                    </label>
                    <span className="font-bold text-[var(--photo-text)]">{brushSize}</span>
                  </div>
                  <input
                    id="bfBrush"
                    type="range"
                    min={2}
                    max={14}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="fk-range w-full cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Export Format
              </span>
              <SegmentedControl
                ariaLabel="Censored photo format"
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
          </>
        }
        inspectorFooter={
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !file} onClick={handleExport}>
            {busy ? 'Exporting Photo...' : `Save Censored ${format.toUpperCase()}`}
          </Button>
        }
      />
    </>
  );
}
