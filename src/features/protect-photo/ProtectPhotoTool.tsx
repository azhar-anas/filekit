import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob, loadImageFromUrl } from '../../engines/image/canvas';
import { renderProtectedPhoto, type ProtectBox } from '../../engines/image/cropRedact';
import { triggerDownload } from '../../lib/download';
import { createUid, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

const SCOPE = 'tool-protect-photo';

export function ProtectPhotoTool() {
  const tool = getToolById('protect-photo');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const draftStartRef = useRef<{ x: number; y: number } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [boxMode, setBoxMode] = useState<'blur' | 'pixelate' | 'solid'>('pixelate');
  const [strength, setStrength] = useState(18);
  const [boxes, setBoxes] = useState<ProtectBox[]>([]);
  const [draftBox, setDraftBox] = useState<ProtectBox | null>(null);

  const [enableWm, setEnableWm] = useState(true);
  const [wmText, setWmText] = useState('FOR VERIFICATION ONLY');
  const [wmTiled, setWmTiled] = useState(true);
  const [wmOpacity, setWmOpacity] = useState(32);
  const [wmSize, setWmSize] = useState(38);
  const [wmAngle, setWmAngle] = useState<'30' | '-30' | '0'>('-30');
  const [wmColor, setWmColor] = useState('#C81E1E');

  const [format, setFormat] = useState<'jpg' | 'png'>('jpg');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  const allBoxes = useMemo(() => (draftBox ? [...boxes, draftBox] : boxes), [boxes, draftBox]);

  useEffect(() => {
    if (!imgRef.current || !canvasRef.current || !file) return;
    renderProtectedPhoto(
      canvasRef.current,
      imgRef.current,
      allBoxes,
      strength,
      {
        enabled: enableWm,
        text: wmText,
        opacity: wmOpacity,
        fontSize: wmSize,
        angle: Number(wmAngle),
        color: wmColor,
        tiled: wmTiled,
      },
      format === 'jpg',
    );
  }, [allBoxes, enableWm, file, format, strength, wmAngle, wmColor, wmOpacity, wmSize, wmText, wmTiled]);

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
        setDraftBox(null);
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
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvasRef.current, mime, format === 'png' ? undefined : 0.92);
      const name = `${getBaseName(file.name)}_protected.${format}`;
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Protected image downloaded (EXIF automatically omitted).', 'success');
    } catch {
      pushToast('Failed to export protected image.', 'error');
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
        selectLabel="Select Photo (ID / Receipt)"
        dropHelper="or drag and drop an ID card, receipt, or screenshot to redact and watermark"
        formats={['JPG', 'PNG', 'WebP', 'BMP']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Privacy Controls"
        inspectorSubtitle="Draw redaction boxes on the photo and configure verification watermark"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Click and drag over sensitive numbers or details to redact ({boxes.length} mask
                    {boxes.length === 1 ? '' : 's'})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={boxes.length === 0}
                    onClick={() => {
                      setBoxes((prev) => prev.slice(0, -1));
                      setResult(null);
                    }}
                  >
                    Undo Mask
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => changeInputRef.current?.click()}
                  >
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
                  title="Protected photo saved"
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
                <canvas
                  ref={canvasRef}
                  onPointerDown={(e) => {
                    const pt = getNormPoint(e);
                    draftStartRef.current = pt;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const start = draftStartRef.current;
                    if (!start) return;
                    const cur = getNormPoint(e);
                    setDraftBox({
                      id: 'draft',
                      mode: boxMode,
                      x: Math.min(start.x, cur.x),
                      y: Math.min(start.y, cur.y),
                      width: Math.abs(cur.x - start.x),
                      height: Math.abs(cur.y - start.y),
                    });
                  }}
                  onPointerUp={(e) => {
                    const start = draftStartRef.current;
                    if (start) {
                      const end = getNormPoint(e);
                      const finalBox: ProtectBox = {
                        id: createUid('mask'),
                        mode: boxMode,
                        x: Math.min(start.x, end.x),
                        y: Math.min(start.y, end.y),
                        width: Math.abs(end.x - start.x),
                        height: Math.abs(end.y - start.y),
                      };
                      if (finalBox.width > 0.01 && finalBox.height > 0.01) {
                        setBoxes((prev) => [...prev, finalBox]);
                        setResult(null);
                      }
                    }
                    draftStartRef.current = null;
                    setDraftBox(null);
                  }}
                  className="max-w-full max-h-[68dvh] h-auto rounded-lg border border-[var(--border-hairline)] bg-white cursor-crosshair touch-none shadow-sm"
                />
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Redaction Brush
                </span>
                {boxes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoxes([]);
                      setResult(null);
                    }}
                    className="text-xs font-bold text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Clear All ({boxes.length})
                  </button>
                )}
              </div>

              <SegmentedControl
                ariaLabel="Redaction style"
                columns={3}
                value={boxMode}
                onChange={setBoxMode}
                options={[
                  { value: 'pixelate', label: 'Pixelate' },
                  { value: 'blur', label: 'Blur' },
                  { value: 'solid', label: 'Solid' },
                ]}
              />

              {boxMode !== 'solid' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <label htmlFor="redactStrength" className="font-semibold text-[var(--ink-secondary)]">
                      Intensity
                    </label>
                    <span className="font-bold text-[var(--accent-text)]">{strength}</span>
                  </div>
                  <input
                    id="redactStrength"
                    type="range"
                    min={6}
                    max={40}
                    value={strength}
                    onChange={(e) => setStrength(Number(e.target.value))}
                    className="fk-range w-full cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Verification Watermark
                </span>
                <input
                  type="checkbox"
                  checked={enableWm}
                  onChange={(e) => setEnableWm(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>

              {enableWm && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    placeholder="FOR VERIFICATION ONLY - 2026"
                    aria-label="Verification watermark text"
                    className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--ink-primary)]"
                  />

                  <SegmentedControl
                    ariaLabel="Watermark layout"
                    columns={2}
                    value={wmTiled ? 'tiled' : 'single'}
                    onChange={(v) => setWmTiled(v === 'tiled')}
                    options={[
                      { value: 'tiled', label: 'Tiled Pattern' },
                      { value: 'single', label: 'Single Center' },
                    ]}
                  />

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <label htmlFor="pwOpacity" className="font-semibold text-[var(--ink-secondary)]">
                        Opacity
                      </label>
                      <span className="font-bold text-[var(--accent-text)]">{wmOpacity}%</span>
                    </div>
                    <input
                      id="pwOpacity"
                      type="range"
                      min={10}
                      max={90}
                      value={wmOpacity}
                      onChange={(e) => setWmOpacity(Number(e.target.value))}
                      className="fk-range w-full cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <label htmlFor="pwSize" className="font-semibold text-[var(--ink-secondary)]">
                        Text Size
                      </label>
                      <span className="font-bold text-[var(--accent-text)]">{wmSize} px</span>
                    </div>
                    <input
                      id="pwSize"
                      type="range"
                      min={18}
                      max={72}
                      value={wmSize}
                      onChange={(e) => setWmSize(Number(e.target.value))}
                      className="fk-range w-full cursor-pointer"
                    />
                  </div>

                  <SegmentedControl
                    ariaLabel="Watermark angle"
                    columns={3}
                    value={wmAngle}
                    onChange={setWmAngle}
                    options={[
                      { value: '-30', label: 'Diag Up' },
                      { value: '0', label: 'Flat' },
                      { value: '30', label: 'Diag Down' },
                    ]}
                  />

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--ink-secondary)]">Color</span>
                    <div className="flex items-center gap-2">
                      {['#C81E1E', '#111827', '#1D4ED8'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() => setWmColor(hex)}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            wmColor === hex ? 'border-[var(--ink-primary)] scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom color"
                        value={wmColor}
                        onChange={(e) => setWmColor(e.target.value)}
                        className="w-7 h-7 rounded cursor-pointer border border-[var(--border-control)] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Export Format
              </span>
              <SegmentedControl
                ariaLabel="Export format"
                columns={2}
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'jpg', label: 'JPG' },
                  { value: 'png', label: 'PNG' },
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
            disabled={busy || !file}
            onClick={handleExport}
          >
            {busy ? 'Saving Protected Photo...' : 'Save Protected Photo'}
          </Button>
        }
      />
    </>
  );
}
