import { PDFDocument } from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { canvasToBlob } from '../../engines/image/canvas';
import type { NormalizedRect } from '../../engines/image/cropRedact';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import { openPdfLib } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { createUid, ensureExtension, formatBytes, getBaseName, getExtension, yieldToMainThread } from '../../lib/format';
import { getToolById } from '../../types/tools';

interface PdfRedactionBox extends NormalizedRect {
  id: string;
  pageNumber: number;
  color: string;
}

export function RedactPdfTool() {
  const tool = getToolById('redact-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderGenRef = useRef(0);
  const draftStartRef = useRef<{ x: number; y: number } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [boxes, setBoxes] = useState<PdfRedactionBox[]>([]);
  const [draftBox, setDraftBox] = useState<PdfRedactionBox | null>(null);
  const [maskColor, setMaskColor] = useState('#111827');
  const [outputName, setOutputName] = useState('redacted-document.pdf');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; redactedPages: number } | null>(null);

  const closeDoc = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    setFile(null);
    setPageCount(0);
    setCurrentPage(1);
    setBoxes([]);
    setDraftBox(null);
    setResult(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) void pdfDocRef.current.destroy();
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
    ctx?.drawImage(canvas, 0, 0);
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
      try {
        const doc = await openPdfJs(first);
        pdfDocRef.current = doc;
        setFile(first);
        setPageCount(doc.numPages);
        setCurrentPage(1);
        setBoxes([]);
        setDraftBox(null);
        setOutputName(`${getBaseName(first.name)}_redacted.pdf`);
        setResult(null);
        await renderPage(doc, 1);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to open PDF.', 'error');
        closeDoc();
      }
    },
    [closeDoc, pushToast, renderPage],
  );

  const goPage = async (next: number) => {
    if (!pdfDocRef.current || next < 1 || next > pageCount) return;
    setCurrentPage(next);
    await renderPage(pdfDocRef.current, next);
  };

  const getNormPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleExport = async () => {
    if (!file || !pdfDocRef.current || busy || boxes.length === 0) return;
    setBusy(true);
    setResult(null);
    setProgress({ pct: 5, text: 'Preparing permanent redaction...' });

    try {
      const raw = await file.arrayBuffer();
      const srcDoc = await openPdfLib(raw);
      const outDoc = await PDFDocument.create();
      const total = srcDoc.getPageCount();
      const pagesWithBoxes = new Set(boxes.map((b) => b.pageNumber));

      for (let p = 1; p <= total; p++) {
        setProgress({
          pct: Math.round((p / total) * 92),
          text: pagesWithBoxes.has(p)
            ? `Permanently flattening redacted page ${p} of ${total}...`
            : `Copying untouched page ${p} of ${total}...`,
        });
        await yieldToMainThread();

        if (!pagesWithBoxes.has(p)) {
          const [copied] = await outDoc.copyPages(srcDoc, [p - 1]);
          outDoc.addPage(copied);
          continue;
        }

        // Rasterize redacted page at 2.4x scale and paint opaque masks so underlying text/vectors are destroyed.
        const { canvas, pageWidthPt, pageHeightPt } = await renderPageToCanvas(
          pdfDocRef.current,
          p,
          2.4,
          false,
        );
        const ctx = canvas.getContext('2d');
        if (ctx) {
          for (const box of boxes.filter((b) => b.pageNumber === p)) {
            ctx.fillStyle = box.color;
            ctx.fillRect(
              Math.floor(box.x * canvas.width),
              Math.floor(box.y * canvas.height),
              Math.ceil(box.width * canvas.width),
              Math.ceil(box.height * canvas.height),
            );
          }
        }
        const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        const embedded = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
        const page = outDoc.addPage([pageWidthPt, pageHeightPt]);
        page.drawImage(embedded, { x: 0, y: 0, width: pageWidthPt, height: pageHeightPt });
      }

      setProgress({ pct: 97, text: 'Saving redacted PDF...' });
      const outBytes = await outDoc.save({ useObjectStreams: true });
      const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'redacted-document.pdf');
      setResult({ blob, name, redactedPages: pagesWithBoxes.size });
      triggerDownload(blob, name);
      pushToast(`Permanently redacted ${pagesWithBoxes.size} page(s).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Redaction failed.', 'error');
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  const pageBoxes = boxes.filter((b) => b.pageNumber === currentPage);
  const renderedBoxes = draftBox ? [...pageBoxes, draftBox] : pageBoxes;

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

      <ToolWorkspace
        tool={tool}
        hasFiles={Boolean(file)}
        accept=".pdf,application/pdf"
        multiple={false}
        selectLabel="Select PDF to Redact"
        dropHelper="or drag and drop a sensitive PDF to permanently burn out confidential text"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Permanent Redaction"
        inspectorSubtitle="Redacted pages are rasterized so hidden text is non-selectable"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Page {currentPage} of {pageCount} · Click and drag over text or numbers to redact ({boxes.length} total)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pageCount > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <Button variant="secondary" size="sm" disabled={currentPage <= 1} onClick={() => void goPage(currentPage - 1)}>
                        Prev
                      </Button>
                      <Button variant="secondary" size="sm" disabled={currentPage >= pageCount} onClick={() => void goPage(currentPage + 1)}>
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

              {progress && <ProgressBar percent={progress.pct} label={progress.text} />}

              {result && (
                <StatusBanner
                  tone="success"
                  title={`Permanently flattened ${result.redactedPages} redacted page${result.redactedPages > 1 ? 's' : ''}`}
                  description={`${result.name} (${formatBytes(result.blob.size)})`}
                  action={
                    <Button variant="success" size="sm" onClick={() => triggerDownload(result.blob, result.name)}>
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-6 flex items-center justify-center min-h-[460px] overflow-auto">
                <div
                  ref={stageRef}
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
                      pageNumber: currentPage,
                      color: maskColor,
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
                      const next: PdfRedactionBox = {
                        id: createUid('red'),
                        pageNumber: currentPage,
                        color: maskColor,
                        x: Math.min(start.x, end.x),
                        y: Math.min(start.y, end.y),
                        width: Math.abs(end.x - start.x),
                        height: Math.abs(end.y - start.y),
                      };
                      if (next.width > 0.008 && next.height > 0.008) {
                        setBoxes((prev) => [...prev, next]);
                        setResult(null);
                      }
                    }
                    draftStartRef.current = null;
                    setDraftBox(null);
                  }}
                  className="relative inline-block bg-white border border-[var(--border-hairline)] shadow-sm select-none touch-none cursor-crosshair max-w-full"
                >
                  <canvas ref={pageCanvasRef} className="block max-w-full h-auto max-h-[68dvh]" />
                  {renderedBoxes.map((box) => (
                    <div
                      key={box.id}
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.width * 100}%`,
                        height: `${box.height * 100}%`,
                        backgroundColor: box.color,
                      }}
                      className="absolute pointer-events-none border border-white/40"
                    />
                  ))}
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Mask Color
              </span>
              <div className="flex items-center gap-2">
                {[
                  { hex: '#111827', label: 'Black' },
                  { hex: '#FFFFFF', label: 'White' },
                  { hex: '#991B1B', label: 'Crimson' },
                ].map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setMaskColor(c.hex)}
                    className={`flex-1 min-h-[38px] rounded-lg border text-xs font-bold cursor-pointer ${
                      maskColor === c.hex
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                        : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Redactions ({boxes.length})
                </span>
                {boxes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoxes([]);
                      setResult(null);
                    }}
                    className="font-bold text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
              {boxes.length === 0 ? (
                <p className="text-xs text-[var(--ink-secondary)] bg-[var(--bg-subtle)] rounded-lg p-3">
                  Drag across any sensitive text, ID number, or table cell on the page to create an opaque redaction box.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {boxes.map((b, i) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (b.pageNumber !== currentPage) void goPage(b.pageNumber);
                        }}
                        className="font-semibold text-[var(--ink-primary)] cursor-pointer"
                      >
                        Page {b.pageNumber} · Box #{i + 1}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove redaction ${i + 1}`}
                        onClick={() => setBoxes((prev) => prev.filter((item) => item.id !== b.id))}
                        className="p-1 text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="redactOutName" className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Output Filename
              </label>
              <input
                id="redactOutName"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
              />
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Pages with redactions are permanently rasterized into flat images inside the exported PDF so underlying text cannot be copied or extracted.
            </p>
          </>
        }
        inspectorFooter={
          <Button variant="primary" size="lg" className="w-full" disabled={busy || boxes.length === 0} onClick={handleExport}>
            {busy ? 'Flattening Redactions...' : `Apply Redactions (${boxes.length})`}
          </Button>
        }
      />
    </>
  );
}
