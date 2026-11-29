import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob, loadImageFromUrl } from '../../engines/image/canvas';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import { signPdfBytes } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { createUid, ensureExtension, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { objectUrls } from '../../lib/memory';
import { getToolById } from '../../types/tools';

type SigTab = 'draw' | 'type' | 'upload';

interface PlacedSignature {
  id: string;
  pageNumber: number;
  label: string;
  previewUrl: string;
  pngBytes: Uint8Array;
  aspect: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
}

const SCOPE = 'tool-sign-pdf';
const INK_COLORS = [
  { hex: '#111827', name: 'Black' },
  { hex: '#1E3A8A', name: 'Navy Ink' },
  { hex: '#991B1B', name: 'Crimson Stamp' },
];

export function SignPdfTool() {
  const tool = getToolById('sign-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const uploadSigRef = useRef<HTMLInputElement>(null);
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const padCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderGenRef = useRef(0);
  const drawingRef = useRef(false);
  const draggingStampRef = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const [sigTab, setSigTab] = useState<SigTab>('draw');
  const [inkColor, setInkColor] = useState('#111827');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [hasDrawn, setHasDrawn] = useState(false);

  const [typedName, setTypedName] = useState('');
  const [typedFont, setTypedFont] = useState<'italic' | 'formal'>('italic');

  const [uploadedSig, setUploadedSig] = useState<{
    name: string;
    previewUrl: string;
    bytes: Uint8Array;
    aspect: number;
  } | null>(null);

  const [placements, setPlacements] = useState<PlacedSignature[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outputName, setOutputName] = useState('signed-document.pdf');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  const closeDoc = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    objectUrls.revokeScope(SCOPE);
    setFile(null);
    setPageCount(0);
    setCurrentPage(1);
    setPlacements([]);
    setSelectedId(null);
    setUploadedSig(null);
    setResult(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) void pdfDocRef.current.destroy();
      objectUrls.revokeScope(SCOPE);
    };
  }, []);

  const renderPage = useCallback(async (doc: PdfJsDocument, pageNum: number) => {
    const gen = ++renderGenRef.current;
    const { canvas } = await renderPageToCanvas(doc, pageNum, 1.5, false);
    if (renderGenRef.current !== gen) return;
    const target = pageCanvasRef.current;
    if (!target) return;
    target.width = canvas.width;
    target.height = canvas.height;
    const ctx = target.getContext('2d');
    if (ctx) ctx.drawImage(canvas, 0, 0);
  }, []);

  const handleLoadFile = useCallback(
    async (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      if (first.type !== 'application/pdf' && getExtension(first.name) !== 'pdf') {
        pushToast('Please select a valid PDF file.', 'warning');
        return;
      }

      if (pdfDocRef.current) {
        await pdfDocRef.current.destroy();
        pdfDocRef.current = null;
      }
      objectUrls.revokeScope(SCOPE);

      try {
        const doc = await openPdfJs(first);
        pdfDocRef.current = doc;
        setFile(first);
        setPageCount(doc.numPages);
        setCurrentPage(1);
        setPlacements([]);
        setSelectedId(null);
        setUploadedSig(null);
        setOutputName(`${getBaseName(first.name)}_signed.pdf`);
        setResult(null);
        await renderPage(doc, 1);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read PDF.', 'error');
        closeDoc();
      }
    },
    [closeDoc, pushToast, renderPage],
  );

  const goPage = async (next: number) => {
    if (!pdfDocRef.current || next < 1 || next > pageCount) return;
    setCurrentPage(next);
    try {
      await renderPage(pdfDocRef.current, next);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : `Unable to render page ${next}.`, 'error');
    }
  };

  const getPadPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const clearPad = () => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleUploadSigImage = async (incoming: FileList | null) => {
    const first = incoming?.[0];
    if (!first) return;
    const tempUrl = objectUrls.create(first, SCOPE);
    try {
      const img = await loadImageFromUrl(tempUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      const bytes = new Uint8Array(await pngBlob.arrayBuffer());
      const previewUrl = objectUrls.create(pngBlob, SCOPE);
      setUploadedSig({
        name: first.name,
        previewUrl,
        bytes,
        aspect: Math.max(0.2, img.naturalWidth / Math.max(1, img.naturalHeight)),
      });
    } catch {
      pushToast('Could not read that image. Upload a PNG, WebP, or JPG signature.', 'error');
    } finally {
      objectUrls.revoke(tempUrl, SCOPE);
    }
  };

  const addSignatureToCurrentPage = async () => {
    let pngBlob: Blob | null = null;
    let aspect = 2.6;
    let label = 'Drawn signature';

    if (sigTab === 'draw') {
      const canvas = padCanvasRef.current;
      if (!canvas || !hasDrawn) {
        pushToast('Draw your signature on the pad first.', 'warning');
        return;
      }
      pngBlob = await canvasToBlob(canvas, 'image/png');
      aspect = canvas.width / canvas.height;
      label = 'Drawn signature';
    } else if (sigTab === 'type') {
      const text = typedName.trim();
      if (!text) {
        pushToast('Type your name or initials first.', 'warning');
        return;
      }
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 180;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = inkColor;
      ctx.font =
        typedFont === 'italic'
          ? 'italic 600 72px Georgia, "Times New Roman", serif'
          : '700 54px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, c.width / 2, c.height / 2);
      pngBlob = await canvasToBlob(c, 'image/png');
      aspect = c.width / c.height;
      label = `Typed: ${text.slice(0, 18)}`;
    } else if (uploadedSig) {
      pngBlob = new Blob([uploadedSig.bytes.buffer as ArrayBuffer], { type: 'image/png' });
      aspect = uploadedSig.aspect;
      label = uploadedSig.name;
    } else {
      pushToast('Upload a PNG signature or stamp image first.', 'warning');
      return;
    }

    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    const previewUrl = objectUrls.create(pngBlob, SCOPE);
    const id = createUid('sig');
    const widthRatio = 0.28;

    setPlacements((prev) => [
      ...prev,
      {
        id,
        pageNumber: currentPage,
        label,
        previewUrl,
        pngBytes: bytes,
        aspect,
        xRatio: 0.36,
        yRatio: 0.68,
        widthRatio,
      },
    ]);
    setSelectedId(id);
    setResult(null);
  };

  const handleExport = async () => {
    if (!file || busy || placements.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = await signPdfBytes(
        buf,
        placements.map((p) => ({
          pageNumber: p.pageNumber,
          pngBytes: p.pngBytes,
          xRatio: p.xRatio,
          yRatio: p.yRatio,
          widthRatio: p.widthRatio,
        })),
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'signed-document.pdf');
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Signed PDF saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to sign PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const activePagePlacements = placements.filter((p) => p.pageNumber === currentPage);
  const selectedPlacement = placements.find((p) => p.id === selectedId) || null;

  return (
    <>
      <input
        ref={changeInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLoadFile(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={uploadSigRef}
        type="file"
        accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => {
          void handleUploadSigImage(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={Boolean(file)}
        accept=".pdf,application/pdf"
        multiple={false}
        selectLabel="Select PDF to Sign"
        dropHelper="or drag and drop your contract, letter, or form PDF here"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Signature Studio"
        inspectorSubtitle="Create a signature or stamp, then drag it onto the page"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Page {currentPage} of {pageCount} · {placements.length} placed stamp
                    {placements.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pageCount > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={currentPage <= 1}
                        onClick={() => void goPage(currentPage - 1)}
                      >
                        Prev
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={currentPage >= pageCount}
                        onClick={() => void goPage(currentPage + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change PDF
                  </Button>
                  <Button variant="ghost" size="sm" onClick={closeDoc}>
                    Close
                  </Button>
                </div>
              </div>

              {result && (
                <StatusBanner
                  tone="success"
                  title="Signed PDF saved"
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

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-6 flex items-center justify-center min-h-[460px] overflow-auto">
                <div
                  ref={stageRef}
                  onPointerMove={(e) => {
                    const drag = draggingStampRef.current;
                    const rect = stageRef.current?.getBoundingClientRect();
                    if (!drag || !rect) return;
                    const nextX = Math.max(0, Math.min(0.92, (e.clientX - rect.left) / rect.width - drag.dx));
                    const nextY = Math.max(0, Math.min(0.92, (e.clientY - rect.top) / rect.height - drag.dy));
                    setPlacements((prev) =>
                      prev.map((item) =>
                        item.id === drag.id ? { ...item, xRatio: nextX, yRatio: nextY } : item,
                      ),
                    );
                    setResult(null);
                  }}
                  onPointerUp={() => {
                    draggingStampRef.current = null;
                  }}
                  className="relative inline-block bg-white border border-[var(--border-hairline)] shadow-sm select-none touch-none max-w-full"
                >
                  <canvas ref={pageCanvasRef} className="block max-w-full h-auto max-h-[70dvh]" />

                  {activePagePlacements.map((item) => {
                    const isSelected = item.id === selectedId;
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Placed ${item.label}. Drag to move.`}
                        onClick={() => setSelectedId(item.id)}
                        onKeyDown={(e) => {
                          const step = 0.02;
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            setPlacements((prev) =>
                              prev.map((p) => (p.id === item.id ? { ...p, xRatio: Math.max(0, p.xRatio - step) } : p)),
                            );
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            setPlacements((prev) =>
                              prev.map((p) => (p.id === item.id ? { ...p, xRatio: Math.min(0.92, p.xRatio + step) } : p)),
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setPlacements((prev) =>
                              prev.map((p) => (p.id === item.id ? { ...p, yRatio: Math.max(0, p.yRatio - step) } : p)),
                            );
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setPlacements((prev) =>
                              prev.map((p) => (p.id === item.id ? { ...p, yRatio: Math.min(0.92, p.yRatio + step) } : p)),
                            );
                          } else if (e.key === 'Delete' || e.key === 'Backspace') {
                            setPlacements((prev) => prev.filter((p) => p.id !== item.id));
                          }
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedId(item.id);
                          const rect = stageRef.current?.getBoundingClientRect();
                          if (!rect) return;
                          const pointerX = (e.clientX - rect.left) / rect.width;
                          const pointerY = (e.clientY - rect.top) / rect.height;
                          draggingStampRef.current = {
                            id: item.id,
                            dx: pointerX - item.xRatio,
                            dy: pointerY - item.yRatio,
                          };
                          stageRef.current?.setPointerCapture(e.pointerId);
                        }}
                        style={{
                          left: `${item.xRatio * 100}%`,
                          top: `${item.yRatio * 100}%`,
                          width: `${item.widthRatio * 100}%`,
                        }}
                        className={`absolute cursor-move rounded border-2 p-0.5 ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)]/5'
                            : 'border-dashed border-[#4B5563]/60 hover:border-[var(--accent)]'
                        }`}
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.label}
                          className="w-full h-auto block pointer-events-none"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <SegmentedControl
              ariaLabel="Signature source"
              columns={3}
              value={sigTab}
              onChange={setSigTab}
              options={[
                { value: 'draw', label: 'Draw' },
                { value: 'type', label: 'Type' },
                { value: 'upload', label: 'Upload' },
              ]}
            />

            {sigTab !== 'upload' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">Ink Color</span>
                <div className="flex items-center gap-2">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      aria-label={c.name}
                      onClick={() => setInkColor(c.hex)}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                        inkColor === c.hex ? 'border-[var(--accent)] scale-110' : 'border-[var(--border-control)]'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            {sigTab === 'draw' && (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-[var(--border-control)] bg-white overflow-hidden">
                  <canvas
                    ref={padCanvasRef}
                    width={520}
                    height={200}
                    onPointerDown={(e) => {
                      const canvas = padCanvasRef.current;
                      const ctx = canvas?.getContext('2d');
                      if (!canvas || !ctx) return;
                      drawingRef.current = true;
                      canvas.setPointerCapture(e.pointerId);
                      const pt = getPadPoint(e);
                      ctx.beginPath();
                      ctx.moveTo(pt.x, pt.y);
                      ctx.strokeStyle = inkColor;
                      ctx.lineWidth = strokeWidth;
                      ctx.lineCap = 'round';
                      ctx.lineJoin = 'round';
                      setHasDrawn(true);
                    }}
                    onPointerMove={(e) => {
                      if (!drawingRef.current) return;
                      const ctx = padCanvasRef.current?.getContext('2d');
                      if (!ctx) return;
                      const pt = getPadPoint(e);
                      ctx.lineTo(pt.x, pt.y);
                      ctx.stroke();
                    }}
                    onPointerUp={() => {
                      drawingRef.current = false;
                    }}
                    className="w-full h-32 block touch-none cursor-crosshair"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="sigStroke" className="text-[var(--ink-secondary)] font-semibold">
                      Pen
                    </label>
                    <input
                      id="sigStroke"
                      type="range"
                      min={2}
                      max={8}
                      value={strokeWidth}
                      onChange={(e) => setStrokeWidth(Number(e.target.value))}
                      className="fk-range w-24 cursor-pointer"
                    />
                  </div>
                  <Button variant="ghost" size="sm" onClick={clearPad}>
                    Clear Pad
                  </Button>
                </div>
              </div>
            )}

            {sigTab === 'type' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder="Type your name or initials"
                  aria-label="Signature text"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
                />
                <SegmentedControl
                  ariaLabel="Typed signature style"
                  columns={2}
                  value={typedFont}
                  onChange={setTypedFont}
                  options={[
                    { value: 'italic', label: 'Script Serif' },
                    { value: 'formal', label: 'Formal Stamp' },
                  ]}
                />
              </div>
            )}

            {sigTab === 'upload' && (
              <div className="space-y-2.5">
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full"
                  onClick={() => uploadSigRef.current?.click()}
                >
                  Choose Signature / Stamp Image
                </Button>
                {uploadedSig && (
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-checkerboard p-3 flex items-center justify-center">
                    <img
                      src={uploadedSig.previewUrl}
                      alt={uploadedSig.name}
                      className="max-h-20 object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            <Button variant="secondary" size="md" className="w-full" onClick={addSignatureToCurrentPage}>
              Place on Page {currentPage}
            </Button>

            {selectedPlacement && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--ink-primary)] truncate">
                    Selected: {selectedPlacement.label}
                  </span>
                  <span className="font-bold text-[var(--accent-text)] tabular-nums">
                    {Math.round(selectedPlacement.widthRatio * 100)}% width
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Signature size"
                  min={10}
                  max={65}
                  value={Math.round(selectedPlacement.widthRatio * 100)}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) / 100;
                    setPlacements((prev) =>
                      prev.map((p) => (p.id === selectedPlacement.id ? { ...p, widthRatio: nextW } : p)),
                    );
                    setResult(null);
                  }}
                  className="fk-range w-full cursor-pointer"
                />
              </div>
            )}

            {placements.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Placed Stamps ({placements.length})
                </span>
                <div className="space-y-1.5">
                  {placements.map((item) => (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                        item.id === selectedId
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(item.id);
                          if (item.pageNumber !== currentPage) void goPage(item.pageNumber);
                        }}
                        className="text-left flex-1 min-w-0 truncate font-semibold text-[var(--ink-primary)] cursor-pointer"
                      >
                        Page {item.pageNumber}: {item.label}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.label}`}
                        onClick={() => {
                          setPlacements((prev) => prev.filter((p) => p.id !== item.id));
                          if (selectedId === item.id) setSelectedId(null);
                          setResult(null);
                        }}
                        className="p-1 rounded text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="signOutputName"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Output Filename
              </label>
              <input
                id="signOutputName"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
              />
            </div>
          </>
        }
        inspectorFooter={
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy || placements.length === 0}
            onClick={handleExport}
          >
            {busy
              ? 'Embedding Signatures...'
              : placements.length === 0
                ? 'Place a signature first'
                : 'Save Signed PDF'}
          </Button>
        }
      />
    </>
  );
}
