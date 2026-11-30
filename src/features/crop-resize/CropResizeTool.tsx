import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { loadImageFromUrl, renderToCanvas, supportsWebPEncode } from '../../engines/image/canvas';
import { cropAndResizeImage, type NormalizedRect } from '../../engines/image/cropRedact';
import { triggerDownload } from '../../lib/download';
import { formatBytes, getBaseName, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

interface AspectPreset {
  id: string;
  label: string;
  ratio: number | null;
}

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '3x4', label: '3x4 ID', ratio: 3 / 4 },
  { id: '4x6', label: '4x6 ID', ratio: 4 / 6 },
  { id: '2x3', label: '2x3', ratio: 2 / 3 },
  { id: '1x1', label: '1:1', ratio: 1 },
  { id: '16x9', label: '16:9', ratio: 16 / 9 },
  { id: 'a4', label: 'A4', ratio: 210 / 297 },
];

const SCOPE = 'tool-crop-resize';

function fitAspectCrop(imgW: number, imgH: number, ratio: number): NormalizedRect {
  const imgAspect = imgW / Math.max(1, imgH);
  if (ratio > imgAspect) {
    const w = 0.88;
    const h = Math.min(0.88, (w * imgAspect) / ratio);
    return { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h };
  }
  const h = 0.88;
  const w = Math.min(0.88, (h * ratio) / imgAspect);
  return { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h };
}

export function CropResizeTool() {
  const tool = getToolById('crop-resize');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragModeRef = useRef<{
    type: 'move' | 'se' | 'nw';
    startX: number;
    startY: number;
    startCrop: NormalizedRect;
  } | null>(null);

  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [file, setFile] = useState<File | null>(null);
  const [dims, setDims] = useState({ width: 0, height: 0 });
  const [quarterTurn, setQuarterTurn] = useState(0);
  const [fineAngle, setFineAngle] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const rotation = (quarterTurn + fineAngle + 360) % 360;
  const [aspectId, setAspectId] = useState('free');
  const [crop, setCrop] = useState<NormalizedRect>({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 });
  const [useResize, setUseResize] = useState(false);
  const [outWText, setOutWText] = useState('1200');
  const [outHText, setOutHText] = useState('1600');
  const [lockOutAspect, setLockOutAspect] = useState(true);
  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [quality, setQuality] = useState(90);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; width: number; height: number } | null>(
    null,
  );

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  const paintPreview = useCallback((img: HTMLImageElement, rot: number, fx: boolean, fy: boolean) => {
    const transformed = renderToCanvas(img, { rotation: rot, flipX: fx, flipY: fy, maxDim: 1200 });
    const canvas = previewCanvasRef.current;
    if (canvas) {
      canvas.width = transformed.width;
      canvas.height = transformed.height;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(transformed, 0, 0);
    }
    const rad = (rot * Math.PI) / 180;
    const isRight = rot === 90 || rot === 270;
    const isFlat = rot === 0 || rot === 180;
    const w = isFlat
      ? img.naturalWidth
      : isRight
        ? img.naturalHeight
        : Math.max(1, Math.ceil(Math.abs(img.naturalWidth * Math.cos(rad)) + Math.abs(img.naturalHeight * Math.sin(rad))));
    const h = isFlat
      ? img.naturalHeight
      : isRight
        ? img.naturalWidth
        : Math.max(1, Math.ceil(Math.abs(img.naturalWidth * Math.sin(rad)) + Math.abs(img.naturalHeight * Math.cos(rad))));
    setDims({ width: w, height: h });
  }, []);

  useEffect(() => {
    if (imgRef.current && file) {
      paintPreview(imgRef.current, rotation, flipX, flipY);
    }
  }, [file, flipX, flipY, paintPreview, rotation]);

  const handleLoadFile = useCallback(
    async (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      const ext = getExtension(first.name);
      if (!first.type.startsWith('image/') && !['jpg', 'jpeg', 'png', 'webp', 'bmp', 'avif'].includes(ext)) {
        pushToast('Please select a valid image file.', 'warning');
        return;
      }

      objectUrls.revokeScope(SCOPE);
      const url = objectUrls.create(first, SCOPE);
      try {
        const img = await loadImageFromUrl(url);
        imgRef.current = img;
        setFile(first);
        setQuarterTurn(0);
        setFineAngle(0);
        setFlipX(false);
        setFlipY(false);
        setAspectId('free');
        setCrop({ x: 0, y: 0, width: 1, height: 1 });
        setOutWText(String(img.naturalWidth));
        setOutHText(String(img.naturalHeight));
        setUseResize(false);
        setResult(null);
      } catch {
        pushToast('Unable to open that image file.', 'error');
      }
    },
    [pushToast],
  );

  const activePreset = ASPECT_PRESETS.find((p) => p.id === aspectId) ?? ASPECT_PRESETS[0];
  const cropPxW = Math.max(1, Math.round(crop.width * dims.width));
  const cropPxH = Math.max(1, Math.round(crop.height * dims.height));

  const applyAspectPreset = (preset: AspectPreset) => {
    setAspectId(preset.id);
    setResult(null);
    if (!preset.ratio || dims.width === 0 || dims.height === 0) return;
    const fitted = fitAspectCrop(dims.width, dims.height, preset.ratio);
    setCrop(fitted);
    if (useResize) {
      const curW = Math.max(16, Number.parseInt(outWText, 10) || cropPxW);
      setOutHText(String(Math.max(16, Math.round(curW / preset.ratio))));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragModeRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const s = drag.startCrop;

    if (drag.type === 'move') {
      setCrop({
        ...s,
        x: Math.max(0, Math.min(1 - s.width, s.x + dx)),
        y: Math.max(0, Math.min(1 - s.height, s.y + dy)),
      });
    } else if (drag.type === 'se') {
      let nextW = Math.max(0.08, Math.min(1 - s.x, s.width + dx));
      let nextH = Math.max(0.08, Math.min(1 - s.y, s.height + dy));
      if (activePreset.ratio && dims.width > 0 && dims.height > 0) {
        const imgAspect = dims.width / dims.height;
        nextH = (nextW * imgAspect) / activePreset.ratio;
        if (s.y + nextH > 1) {
          nextH = 1 - s.y;
          nextW = (nextH * activePreset.ratio) / imgAspect;
        }
      }
      setCrop({ x: s.x, y: s.y, width: nextW, height: nextH });
    } else if (drag.type === 'nw') {
      const maxDx = s.width - 0.08;
      const maxDy = s.height - 0.08;
      const clampedDx = Math.max(-s.x, Math.min(maxDx, dx));
      let clampedDy = Math.max(-s.y, Math.min(maxDy, dy));
      let nextW = s.width - clampedDx;
      let nextH = s.height - clampedDy;
      if (activePreset.ratio && dims.width > 0 && dims.height > 0) {
        const imgAspect = dims.width / dims.height;
        nextH = (nextW * imgAspect) / activePreset.ratio;
        clampedDy = s.height - nextH;
        if (s.y + clampedDy < 0) {
          nextH = s.y + s.height;
          nextW = (nextH * activePreset.ratio) / imgAspect;
        }
      }
      setCrop({
        x: s.x + s.width - nextW,
        y: s.y + s.height - nextH,
        width: nextW,
        height: nextH,
      });
    }
    setResult(null);
  };

  const handleExport = async () => {
    if (!imgRef.current || !file || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const mime =
        format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const parsedW = Math.max(16, Math.min(12000, Number.parseInt(outWText, 10) || cropPxW));
      const parsedH = Math.max(16, Math.min(12000, Number.parseInt(outHText, 10) || cropPxH));
      const out = await cropAndResizeImage(imgRef.current, {
        crop,
        rotation,
        flipX,
        flipY,
        outputWidth: useResize ? parsedW : null,
        outputHeight: useResize ? parsedH : null,
        format: mime,
        quality: quality / 100,
      });
      const name = `${getBaseName(file.name)}_cropped.${format}`;
      setResult({ ...out, name });
      triggerDownload(out.blob, name);
      pushToast(`Exported ${out.width} x ${out.height} ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to export image.', 'error');
    } finally {
      setBusy(false);
    }
  };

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
        dropHelper="or drag and drop a photo to crop, rotate, or resize"
        formats={['JPG', 'PNG', 'WebP', 'BMP', 'AVIF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Crop & Resize Controls"
        inspectorSubtitle="Preset ID ratios, transform, and exact output dimensions"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Source: {dims.width} x {dims.height} px · Selection: {cropPxW} x {cropPxH} px
                  </p>
                </div>
                <div className="flex items-center gap-2">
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
                  title={`Saved ${result.width} x ${result.height} px`}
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

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-6 flex items-center justify-center min-h-[420px] overflow-hidden">
                <div
                  ref={stageRef}
                  onPointerMove={handlePointerMove}
                  onPointerUp={() => {
                    dragModeRef.current = null;
                  }}
                  className="relative inline-block bg-checkerboard border border-[var(--border-hairline)] select-none touch-none max-w-full"
                >
                  <canvas
                    ref={previewCanvasRef}
                    className="block max-w-full h-auto max-h-[66dvh]"
                  />

                  <div
                    role="region"
                    aria-label="Crop selection area"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragModeRef.current = {
                        type: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        startCrop: crop,
                      };
                      stageRef.current?.setPointerCapture(e.pointerId);
                    }}
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.width * 100}%`,
                      height: `${crop.height * 100}%`,
                      boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.45)',
                    }}
                    className="absolute border-2 border-white cursor-move"
                  >
                    <button
                      type="button"
                      aria-label="Resize crop from top-left"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragModeRef.current = {
                          type: 'nw',
                          startX: e.clientX,
                          startY: e.clientY,
                          startCrop: crop,
                        };
                        stageRef.current?.setPointerCapture(e.pointerId);
                      }}
                      className="absolute -top-2 -left-2 w-5 h-5 rounded-sm bg-[var(--accent)] border-2 border-white cursor-nwse-resize"
                    />
                    <button
                      type="button"
                      aria-label="Resize crop from bottom-right"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragModeRef.current = {
                          type: 'se',
                          startX: e.clientX,
                          startY: e.clientY,
                          startCrop: crop,
                        };
                        stageRef.current?.setPointerCapture(e.pointerId);
                      }}
                      className="absolute -bottom-2 -right-2 w-5 h-5 rounded-sm bg-[var(--accent)] border-2 border-white cursor-nwse-resize"
                    />
                  </div>
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Aspect Ratio Presets
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {ASPECT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyAspectPreset(preset)}
                    className={`min-h-[38px] px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                      aspectId === preset.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                        : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Rotate &amp; Flip
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuarterTurn((r) => (r + 270) % 360);
                    setResult(null);
                  }}
                >
                  <RotateIcon className="w-3.5 h-3.5 -scale-x-100" />
                  Rotate -90°
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuarterTurn((r) => (r + 90) % 360);
                    setResult(null);
                  }}
                >
                  <RotateIcon className="w-3.5 h-3.5" />
                  Rotate +90°
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFlipX((v) => !v);
                    setResult(null);
                  }}
                >
                  Flip Horizontal
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFlipY((v) => !v);
                    setResult(null);
                  }}
                >
                  Flip Vertical
                </Button>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <label htmlFor="cropFineAngle" className="font-semibold text-[var(--ink-secondary)]">
                    Free Angle
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--accent-text)]">{fineAngle}°</span>
                    {fineAngle !== 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFineAngle(0);
                          setResult(null);
                        }}
                        className="text-[11px] font-bold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="cropFineAngle"
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={fineAngle}
                  onChange={(e) => {
                    setFineAngle(Number(e.target.value));
                    setResult(null);
                  }}
                  className="fk-range w-full cursor-pointer"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold text-[var(--ink-primary)]">
                  Resize Output Dimensions
                </span>
                <input
                  type="checkbox"
                  checked={useResize}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseResize(checked);
                    if (checked) {
                      setOutWText(String(cropPxW));
                      setOutHText(String(cropPxH));
                    }
                  }}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>

              {useResize && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="cropOutW" className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                        Width (px)
                      </label>
                      <input
                        id="cropOutW"
                        type="number"
                        min={16}
                        max={12000}
                        value={outWText}
                        onChange={(e) => {
                          setOutWText(e.target.value);
                          const parsed = Number.parseInt(e.target.value, 10);
                          if (lockOutAspect && parsed >= 16) {
                            const r = activePreset.ratio || cropPxW / Math.max(1, cropPxH);
                            setOutHText(String(Math.max(16, Math.round(parsed / r))));
                          }
                        }}
                        onBlur={() => {
                          const clamped = Math.max(16, Math.min(12000, Number.parseInt(outWText, 10) || cropPxW));
                          setOutWText(String(clamped));
                          if (lockOutAspect) {
                            const r = activePreset.ratio || cropPxW / Math.max(1, cropPxH);
                            setOutHText(String(Math.max(16, Math.round(clamped / r))));
                          }
                        }}
                        className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--ink-primary)] tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="cropOutH" className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                        Height (px)
                      </label>
                      <input
                        id="cropOutH"
                        type="number"
                        min={16}
                        max={12000}
                        value={outHText}
                        onChange={(e) => {
                          setOutHText(e.target.value);
                          const parsed = Number.parseInt(e.target.value, 10);
                          if (lockOutAspect && parsed >= 16) {
                            const r = activePreset.ratio || cropPxW / Math.max(1, cropPxH);
                            setOutWText(String(Math.max(16, Math.round(parsed * r))));
                          }
                        }}
                        onBlur={() => {
                          const clamped = Math.max(16, Math.min(12000, Number.parseInt(outHText, 10) || cropPxH));
                          setOutHText(String(clamped));
                          if (lockOutAspect) {
                            const r = activePreset.ratio || cropPxW / Math.max(1, cropPxH);
                            setOutWText(String(Math.max(16, Math.round(clamped * r))));
                          }
                        }}
                        className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--ink-primary)] tabular-nums"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lockOutAspect}
                      onChange={(e) => setLockOutAspect(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    Lock aspect ratio
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Output Format
              </span>
              <SegmentedControl
                ariaLabel="Export image format"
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
                    title: webpSupported ? 'Export WebP' : 'Requires Chrome, Edge, or Firefox',
                  },
                ]}
              />
            </div>

            {format !== 'png' && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs tabular-nums">
                  <label htmlFor="cropQuality" className="font-semibold text-[var(--ink-secondary)]">
                    Quality
                  </label>
                  <span className="font-bold text-[var(--accent-text)]">{quality}%</span>
                </div>
                <input
                  id="cropQuality"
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
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy || !file}
            onClick={handleExport}
          >
            {busy ? 'Exporting Photo...' : 'Crop & Download Photo'}
          </Button>
        }
      />
    </>
  );
}
