import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon } from '../../components/icons/ToolIcons';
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

interface MemeCaption {
  id: string;
  label: string;
  text: string;
  xRatio: number;
  yRatio: number;
  fontSize: number;
  color: string;
  strokeColor: string;
  uppercase: boolean;
}

const SCOPE = 'tool-meme-generator';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function makeDefaultCaptions(): MemeCaption[] {
  return [
    {
      id: createUid('cap'),
      label: 'Top Caption',
      text: 'TOP TEXT',
      xRatio: 0.5,
      yRatio: 0.1,
      fontSize: 54,
      color: '#FFFFFF',
      strokeColor: '#000000',
      uppercase: true,
    },
    {
      id: createUid('cap'),
      label: 'Bottom Caption',
      text: 'BOTTOM TEXT',
      xRatio: 0.5,
      yRatio: 0.88,
      fontSize: 54,
      color: '#FFFFFF',
      strokeColor: '#000000',
      uppercase: true,
    },
  ];
}

export function MemeGeneratorTool() {
  const tool = getToolById('meme-generator');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [file, setFile] = useState<File | null>(null);
  const [captions, setCaptions] = useState<MemeCaption[]>(makeDefaultCaptions);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  useEffect(() => {
    return () => objectUrls.revokeScope(SCOPE);
  }, []);

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !file) return;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (format === 'jpg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    const scale = Math.max(w, h) / 800;
    for (const cap of captions) {
      const content = cap.uppercase ? cap.text.toUpperCase() : cap.text;
      if (!content.trim()) continue;
      const px = Math.max(18, Math.round(cap.fontSize * scale));
      ctx.save();
      ctx.font = `900 ${px}px Impact, "Arial Black", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = cap.color;
      ctx.strokeStyle = cap.strokeColor;
      ctx.lineWidth = Math.max(3, Math.round(px * 0.12));
      ctx.lineJoin = 'round';

      const lines = wrapLines(ctx, content, w * 0.9);
      const lineHeight = px * 1.14;
      const startY = cap.yRatio * h - ((lines.length - 1) * lineHeight) / 2;
      const cx = cap.xRatio * w;

      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.strokeText(line, cx, ly);
        ctx.fillText(line, cx, ly);
      });
      ctx.restore();
    }
  }, [captions, file, format]);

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
        const fresh = makeDefaultCaptions();
        setFile(first);
        setCaptions(fresh);
        setSelectedId(fresh[0].id);
        setResult(null);
      } catch {
        pushToast('Unable to open that image file.', 'error');
      }
    },
    [pushToast],
  );

  const patchCaption = (id: string, patch: Partial<MemeCaption>) => {
    setCaptions((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    setResult(null);
  };

  const addCustomCaption = () => {
    const next: MemeCaption = {
      id: createUid('cap'),
      label: `Caption ${captions.length + 1}`,
      text: 'CUSTOM TEXT',
      xRatio: 0.5,
      yRatio: 0.5,
      fontSize: 48,
      color: '#FFFFFF',
      strokeColor: '#000000',
      uppercase: true,
    };
    setCaptions((prev) => [...prev, next]);
    setSelectedId(next.id);
    setResult(null);
  };

  const handleExport = async () => {
    if (!canvasRef.current || !file || busy) return;
    setBusy(true);
    try {
      const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const blob = await canvasToBlob(canvasRef.current, mime, format === 'png' ? undefined : 0.92);
      const name = `${getBaseName(file.name)}_meme.${format}`;
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast(`Meme exported as ${format.toUpperCase()}.`, 'success');
    } catch {
      pushToast('Failed to export meme.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const activeCaption = captions.find((c) => c.id === selectedId) ?? captions[0] ?? null;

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
        selectLabel="Select Meme Image"
        dropHelper="or drag and drop a photo or template to add Impact-style captions"
        formats={['JPG', 'PNG', 'WebP']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Meme Captions"
        inspectorSubtitle="Edit captions and drag directly on the preview to reposition"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Click and drag anywhere on the canvas to move the selected caption
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change Image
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
                  title="Meme ready"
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
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = (e.clientX - rect.left) / rect.width;
                    const y = (e.clientY - rect.top) / rect.height;
                    // Pick nearest caption to the pointer.
                    let nearest = captions[0];
                    let bestDist = Infinity;
                    for (const c of captions) {
                      const d = Math.hypot(c.xRatio - x, c.yRatio - y);
                      if (d < bestDist) {
                        bestDist = d;
                        nearest = c;
                      }
                    }
                    if (!nearest) return;
                    setSelectedId(nearest.id);
                    dragIdRef.current = nearest.id;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!dragIdRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const xRatio = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
                    const yRatio = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
                    patchCaption(dragIdRef.current, { xRatio, yRatio });
                  }}
                  onPointerUp={() => {
                    dragIdRef.current = null;
                  }}
                  className="max-w-full max-h-[68dvh] h-auto rounded-lg border border-[var(--border-hairline)] bg-white shadow-sm cursor-move touch-none"
                />
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Caption Layers
                </span>
                <Button variant="secondary" size="sm" onClick={addCustomCaption}>
                  <PlusIcon className="w-3.5 h-3.5" />
                  Add Text
                </Button>
              </div>

              <div className="space-y-2">
                {captions.map((cap) => {
                  const active = activeCaption?.id === cap.id;
                  return (
                    <div
                      key={cap.id}
                      onClick={() => setSelectedId(cap.id)}
                      className={`rounded-xl border p-2.5 space-y-2 cursor-pointer ${
                        active
                          ? 'border-[var(--photo-accent)] bg-[var(--photo-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--ink-secondary)]">{cap.label}</span>
                        {captions.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove ${cap.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCaptions((prev) => prev.filter((c) => c.id !== cap.id));
                            }}
                            className="p-0.5 text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer"
                          >
                            <CloseIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={cap.text}
                        onChange={(e) => patchCaption(cap.id, { text: e.target.value })}
                        placeholder="Type caption text..."
                        aria-label={cap.label}
                        className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--ink-primary)]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {activeCaption && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-3">
                <span className="block text-xs font-bold text-[var(--ink-primary)]">
                  Style: {activeCaption.label}
                </span>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <label htmlFor="memeFontSize" className="font-semibold text-[var(--ink-secondary)]">
                      Font Size
                    </label>
                    <span className="font-bold text-[var(--photo-text)]">{activeCaption.fontSize} px</span>
                  </div>
                  <input
                    id="memeFontSize"
                    type="range"
                    min={20}
                    max={96}
                    value={activeCaption.fontSize}
                    onChange={(e) => patchCaption(activeCaption.id, { fontSize: Number(e.target.value) })}
                    className="fk-range w-full cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-[var(--ink-secondary)] cursor-pointer">
                    <input
                      type="color"
                      value={activeCaption.color}
                      onChange={(e) => patchCaption(activeCaption.id, { color: e.target.value })}
                      className="w-6 h-6 rounded border border-[var(--border-control)] p-0 bg-transparent cursor-pointer"
                    />
                    Fill
                  </label>
                  <label className="flex items-center gap-2 font-semibold text-[var(--ink-secondary)] cursor-pointer">
                    <input
                      type="color"
                      value={activeCaption.strokeColor}
                      onChange={(e) => patchCaption(activeCaption.id, { strokeColor: e.target.value })}
                      className="w-6 h-6 rounded border border-[var(--border-control)] p-0 bg-transparent cursor-pointer"
                    />
                    Outline
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCaption.uppercase}
                      onChange={(e) => patchCaption(activeCaption.id, { uppercase: e.target.checked })}
                      className="w-4 h-4 accent-[var(--photo-accent)] cursor-pointer"
                    />
                    CAPS
                  </label>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Export Format
              </span>
              <SegmentedControl
                ariaLabel="Meme export format"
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
            {busy ? 'Generating Meme...' : `Download Meme (.${format.toUpperCase()})`}
          </Button>
        }
      />
    </>
  );
}
