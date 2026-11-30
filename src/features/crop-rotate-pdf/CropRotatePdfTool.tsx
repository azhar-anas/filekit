import { useCallback, useEffect, useRef, useState } from 'react';
import { DownloadIcon, RotateIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import type { NormalizedRect } from '../../engines/image/cropRedact';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import { cropAndRotatePdfBytes } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { ensureExtension, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

const FULL_CROP: NormalizedRect = { x: 0, y: 0, width: 1, height: 1 };

export function CropRotatePdfTool() {
  const tool = getToolById('crop-rotate-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderGenRef = useRef(0);
  const dragRef = useRef<{
    type: 'move' | 'nw' | 'se';
    startX: number;
    startY: number;
    startCrop: NormalizedRect;
  } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagePts, setPagePts] = useState({ width: 595, height: 842 });

  const [applyScope, setApplyScope] = useState<'all' | 'page'>('all');
  const [globalCrop, setGlobalCrop] = useState<NormalizedRect>(FULL_CROP);
  const [pageCrops, setPageCrops] = useState<Record<number, NormalizedRect>>({});
  const [pageRotations, setPageRotations] = useState<Record<number, number>>({});

  const [outputName, setOutputName] = useState('cropped-document.pdf');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  const activeCrop = applyScope === 'all' ? globalCrop : (pageCrops[currentPage] ?? FULL_CROP);
  const activeRotation = pageRotations[currentPage] ?? 0;

  const setActiveCrop = (next: NormalizedRect) => {
    if (applyScope === 'all') {
      setGlobalCrop(next);
    } else {
      setPageCrops((prev) => ({ ...prev, [currentPage]: next }));
    }
    setResult(null);
  };

  const closeDoc = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    setFile(null);
    setPageCount(0);
    setCurrentPage(1);
    setGlobalCrop(FULL_CROP);
    setPageCrops({});
    setPageRotations({});
    setResult(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) void pdfDocRef.current.destroy();
    };
  }, []);

  const renderPage = useCallback(async (doc: PdfJsDocument, pageNum: number) => {
    const gen = ++renderGenRef.current;
    const { canvas, pageWidthPt, pageHeightPt } = await renderPageToCanvas(doc, pageNum, 1.4, false);
    if (renderGenRef.current !== gen) return;
    const target = canvasRef.current;
    if (!target) return;
    target.width = canvas.width;
    target.height = canvas.height;
    const ctx = target.getContext('2d');
    if (ctx) ctx.drawImage(canvas, 0, 0);
    setPagePts({ width: pageWidthPt, height: pageHeightPt });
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
        setGlobalCrop(FULL_CROP);
        setPageCrops({});
        setPageRotations({});
        setOutputName(`${getBaseName(first.name)}_cropped.pdf`);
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

  const rotateCurrent = (delta: number) => {
    setPageRotations((prev) => ({
      ...prev,
      [currentPage]: ((prev[currentPage] ?? 0) + delta + 360) % 360,
    }));
    setResult(null);
  };

  const rotateAll = (delta: number) => {
    setPageRotations((prev) => {
      const next: Record<number, number> = {};
      for (let p = 1; p <= pageCount; p++) {
        next[p] = ((prev[p] ?? 0) + delta + 360) % 360;
      }
      return next;
    });
    setResult(null);
  };

  const applyMarginTrim = (pct: number) => {
    const inset = pct / 100;
    setActiveCrop({
      x: inset,
      y: inset,
      width: Math.max(0.1, 1 - inset * 2),
      height: Math.max(0.1, 1 - inset * 2),
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const s = drag.startCrop;

    if (drag.type === 'move') {
      setActiveCrop({
        ...s,
        x: Math.max(0, Math.min(1 - s.width, s.x + dx)),
        y: Math.max(0, Math.min(1 - s.height, s.y + dy)),
      });
    } else if (drag.type === 'se') {
      setActiveCrop({
        x: s.x,
        y: s.y,
        width: Math.max(0.1, Math.min(1 - s.x, s.width + dx)),
        height: Math.max(0.1, Math.min(1 - s.y, s.height + dy)),
      });
    } else if (drag.type === 'nw') {
      const clampedDx = Math.max(-s.x, Math.min(s.width - 0.1, dx));
      const clampedDy = Math.max(-s.y, Math.min(s.height - 0.1, dy));
      setActiveCrop({
        x: s.x + clampedDx,
        y: s.y + clampedDy,
        width: s.width - clampedDx,
        height: s.height - clampedDy,
      });
    }
  };

  const handleExport = async () => {
    if (!file || busy || pageCount === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const specs = Array.from({ length: pageCount }, (_, i) => {
        const pageNumber = i + 1;
        return {
          pageNumber,
          crop: applyScope === 'all' ? globalCrop : (pageCrops[pageNumber] ?? null),
          rotationDelta: pageRotations[pageNumber] ?? 0,
        };
      });
      const bytes = await cropAndRotatePdfBytes(buf, specs);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'cropped-document.pdf');
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Cropped and rotated PDF saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to crop PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cropPtW = Math.round(activeCrop.width * pagePts.width);
  const cropPtH = Math.round(activeCrop.height * pagePts.height);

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
        selectLabel="Select PDF File"
        dropHelper="or drag and drop a PDF document to crop margins or rotate pages"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Crop & Rotate PDF"
        inspectorSubtitle="Lossless PDF CropBox, MediaBox, and rotation updates"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Page {currentPage} of {pageCount} · Crop: {cropPtW} x {cropPtH} pt · Rotation: +{activeRotation}°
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
                  title="PDF updated and downloaded"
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

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-6 flex items-center justify-center min-h-[440px] overflow-hidden">
                <div
                  ref={stageRef}
                  onPointerMove={handlePointerMove}
                  onPointerUp={() => {
                    dragRef.current = null;
                  }}
                  style={{ transform: `rotate(${activeRotation}deg)` }}
                  className="relative inline-block bg-white border border-[var(--border-hairline)] shadow-sm select-none touch-none max-w-full transition-transform duration-150"
                >
                  <canvas ref={canvasRef} className="block max-w-full h-auto max-h-[64dvh]" />
                  <div
                    role="region"
                    aria-label="PDF crop frame"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragRef.current = {
                        type: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        startCrop: activeCrop,
                      };
                      stageRef.current?.setPointerCapture(e.pointerId);
                    }}
                    style={{
                      left: `${activeCrop.x * 100}%`,
                      top: `${activeCrop.y * 100}%`,
                      width: `${activeCrop.width * 100}%`,
                      height: `${activeCrop.height * 100}%`,
                      boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.42)',
                    }}
                    className="absolute border-2 border-[var(--accent)] cursor-move"
                  >
                    <button
                      type="button"
                      aria-label="Resize PDF crop from top-left"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          type: 'nw',
                          startX: e.clientX,
                          startY: e.clientY,
                          startCrop: activeCrop,
                        };
                        stageRef.current?.setPointerCapture(e.pointerId);
                      }}
                      className="absolute -top-2 -left-2 w-5 h-5 rounded-sm bg-[var(--accent)] border-2 border-white cursor-nwse-resize"
                    />
                    <button
                      type="button"
                      aria-label="Resize PDF crop from bottom-right"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          type: 'se',
                          startX: e.clientX,
                          startY: e.clientY,
                          startCrop: activeCrop,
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
                Crop Scope
              </span>
              <SegmentedControl
                ariaLabel="Crop scope"
                columns={2}
                value={applyScope}
                onChange={setApplyScope}
                options={[
                  { value: 'all', label: 'All Pages' },
                  { value: 'page', label: `Page ${currentPage} Only` },
                ]}
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Quick Margin Trim
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => applyMarginTrim(0)}>
                  Full Page
                </Button>
                <Button variant="secondary" size="sm" onClick={() => applyMarginTrim(5)}>
                  Trim 5%
                </Button>
                <Button variant="secondary" size="sm" onClick={() => applyMarginTrim(10)}>
                  Trim 10%
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Rotate Page {currentPage}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => rotateCurrent(270)}>
                  -90°
                </Button>
                <Button variant="secondary" size="sm" onClick={() => rotateCurrent(90)}>
                  <RotateIcon className="w-3.5 h-3.5" />
                  +90°
                </Button>
                <Button variant="secondary" size="sm" onClick={() => rotateCurrent(180)}>
                  180°
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Rotate All Pages
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => rotateAll(270)}>
                  All -90°
                </Button>
                <Button variant="secondary" size="sm" onClick={() => rotateAll(90)}>
                  All +90°
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cropPdfOutName"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Output Filename
              </label>
              <input
                id="cropPdfOutName"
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
            disabled={busy || !file}
            onClick={handleExport}
          >
            {busy ? 'Applying Changes...' : 'Save Cropped & Rotated PDF'}
          </Button>
        }
      />
    </>
  );
}
