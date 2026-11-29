import { useCallback, useEffect, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import {
  formatPageNumberLabel,
  stampPdfBytes,
  type PageNumberFormat,
  type PageNumberPosition,
} from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { ensureExtension, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

const SWATCHES = [
  { hex: '#C81E1E', name: 'Crimson' },
  { hex: '#374151', name: 'Slate' },
  { hex: '#1D4ED8', name: 'Cobalt' },
];

export function WatermarkPdfTool() {
  const tool = getToolById('watermark-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderGenRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [previewPage, setPreviewPage] = useState(1);
  const [pagePts, setPagePts] = useState({ width: 595, height: 842 });
  const [canvasDisplayWidth, setCanvasDisplayWidth] = useState(500);

  const [enableWm, setEnableWm] = useState(true);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(30);
  const [wmSize, setWmSize] = useState(52);
  const [wmAngle, setWmAngle] = useState<'45' | '0' | '-45'>('45');
  const [wmColor, setWmColor] = useState('#C81E1E');

  const [enableNum, setEnableNum] = useState(true);
  const [numPos, setNumPos] = useState<PageNumberPosition>('bottom-center');
  const [numFmt, setNumFmt] = useState<PageNumberFormat>('page-of');
  const [numStart, setNumStart] = useState(1);

  const [outputName, setOutputName] = useState('stamped-document.pdf');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  const closeDoc = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    setFile(null);
    setPageCount(0);
    setPreviewPage(1);
    setResult(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) void pdfDocRef.current.destroy();
    };
  }, []);

  const renderPreview = useCallback(async (doc: PdfJsDocument, pageNum: number) => {
    const gen = ++renderGenRef.current;
    const { canvas: rendered, pageWidthPt, pageHeightPt } = await renderPageToCanvas(doc, pageNum, 1.4, false);
    if (renderGenRef.current !== gen) return;
    const target = previewCanvasRef.current;
    if (!target) return;
    target.width = rendered.width;
    target.height = rendered.height;
    const ctx = target.getContext('2d');
    if (ctx) ctx.drawImage(rendered, 0, 0);
    setPagePts({ width: pageWidthPt, height: pageHeightPt });
    requestAnimationFrame(() => {
      if (previewCanvasRef.current) {
        setCanvasDisplayWidth(previewCanvasRef.current.getBoundingClientRect().width || rendered.width);
      }
    });
  }, []);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const updateWidth = () => {
      if (previewCanvasRef.current) {
        const w = previewCanvasRef.current.getBoundingClientRect().width;
        if (w > 0) setCanvasDisplayWidth(w);
      }
    };
    window.addEventListener('resize', updateWidth);
    let observer: ResizeObserver | null = null;
    if (canvas && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateWidth);
      observer.observe(canvas);
    }
    return () => {
      window.removeEventListener('resize', updateWidth);
      observer?.disconnect();
    };
  }, [file]);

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
        setPreviewPage(1);
        setOutputName(`${getBaseName(first.name)}_stamped.pdf`);
        setResult(null);
        await renderPreview(doc, 1);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read PDF.', 'error');
        closeDoc();
      }
    },
    [closeDoc, pushToast, renderPreview],
  );

  const goPage = async (next: number) => {
    if (!pdfDocRef.current || next < 1 || next > pageCount) return;
    setPreviewPage(next);
    try {
      await renderPreview(pdfDocRef.current, next);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : `Unable to render page ${next}.`, 'error');
    }
  };

  const handleApply = async () => {
    if (!file || busy) return;
    if (!enableWm && !enableNum) {
      pushToast('Enable Text Watermark or Page Numbers before exporting.', 'warning');
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = await stampPdfBytes(
        buf,
        {
          enabled: enableWm,
          text: wmText,
          opacity: wmOpacity,
          fontSize: wmSize,
          angle: Number(wmAngle),
          color: wmColor,
        },
        {
          enabled: enableNum,
          position: numPos,
          format: numFmt,
          startNumber: Math.max(1, numStart),
        },
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'stamped-document.pdf');
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Stamped PDF downloaded.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to stamp PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const ptToPxScale = canvasDisplayWidth / Math.max(1, pagePts.width);
  const previewNumLabel = formatPageNumberLabel(
    previewPage - 1,
    Math.max(1, pageCount),
    numFmt,
    Math.max(1, numStart),
  );

  const pageNumPositionStyle: React.CSSProperties =
    numPos === 'bottom-left'
      ? { left: `${32 * ptToPxScale}px`, bottom: `${20 * ptToPxScale}px` }
      : numPos === 'bottom-right'
        ? { right: `${32 * ptToPxScale}px`, bottom: `${20 * ptToPxScale}px` }
        : numPos === 'top-right'
          ? { right: `${32 * ptToPxScale}px`, top: `${20 * ptToPxScale}px` }
          : { left: '50%', transform: 'translateX(-50%)', bottom: `${20 * ptToPxScale}px` };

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
        dropHelper="or drag and drop a PDF document here"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Stamp Settings"
        inspectorSubtitle="Preview updates immediately on the active page"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Live preview: Page {previewPage} of {pageCount} ({formatBytes(file.size)})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pageCount > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={previewPage <= 1}
                        onClick={() => void goPage(previewPage - 1)}
                      >
                        Prev
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={previewPage >= pageCount}
                        onClick={() => void goPage(previewPage + 1)}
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
                  title="PDF stamped and ready"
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

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:p-8 flex items-center justify-center min-h-[420px] overflow-hidden">
                <div className="relative inline-block bg-white border border-[var(--border-hairline)] shadow-sm overflow-hidden select-none max-w-full">
                  <canvas ref={previewCanvasRef} className="block max-w-full h-auto max-h-[68dvh]" />
                  {enableWm && wmText.trim() && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                      <span
                        className="font-bold whitespace-nowrap leading-none"
                        style={{
                          color: wmColor,
                          opacity: wmOpacity / 100,
                          fontSize: `${Math.max(10, wmSize * ptToPxScale)}px`,
                          // CSS rotate is clockwise while pdf-lib degrees() is counter-clockwise.
                          transform: `rotate(${-Number(wmAngle)}deg)`,
                        }}
                      >
                        {wmText.trim()}
                      </span>
                    </div>
                  )}
                  {enableNum && (
                    <span
                      className="pointer-events-none absolute font-medium whitespace-nowrap text-[#374151]"
                      style={{
                        ...pageNumPositionStyle,
                        fontSize: `${Math.max(9, 11 * ptToPxScale)}px`,
                      }}
                    >
                      {previewNumLabel}
                    </span>
                  )}
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Text Watermark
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
                  <div className="space-y-1">
                    <label htmlFor="wmText" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Watermark Text
                    </label>
                    <input
                      id="wmText"
                      type="text"
                      value={wmText}
                      onChange={(e) => setWmText(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--ink-primary)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <label htmlFor="wmOpacity" className="font-semibold text-[var(--ink-secondary)]">
                        Opacity
                      </label>
                      <span className="font-bold text-[var(--accent-text)]">{wmOpacity}%</span>
                    </div>
                    <input
                      id="wmOpacity"
                      type="range"
                      min={5}
                      max={100}
                      value={wmOpacity}
                      onChange={(e) => setWmOpacity(Number(e.target.value))}
                      className="fk-range w-full cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <label htmlFor="wmSize" className="font-semibold text-[var(--ink-secondary)]">
                        Font Size
                      </label>
                      <span className="font-bold text-[var(--accent-text)]">{wmSize} pt</span>
                    </div>
                    <input
                      id="wmSize"
                      type="range"
                      min={18}
                      max={96}
                      value={wmSize}
                      onChange={(e) => setWmSize(Number(e.target.value))}
                      className="fk-range w-full cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-[var(--ink-secondary)] block">
                      Angle
                    </span>
                    <SegmentedControl
                      ariaLabel="Watermark angle"
                      columns={3}
                      value={wmAngle}
                      onChange={setWmAngle}
                      options={[
                        { value: '45', label: 'Up 45°' },
                        { value: '0', label: 'Flat 0°' },
                        { value: '-45', label: 'Down -45°' },
                      ]}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-semibold text-[var(--ink-secondary)]">Color</span>
                    <div className="flex items-center gap-2">
                      {SWATCHES.map((s) => (
                        <button
                          key={s.hex}
                          type="button"
                          aria-label={s.name}
                          onClick={() => setWmColor(s.hex)}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            wmColor.toLowerCase() === s.hex.toLowerCase()
                              ? 'border-[var(--ink-primary)] scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: s.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom watermark color"
                        value={wmColor}
                        onChange={(e) => setWmColor(e.target.value)}
                        className="w-7 h-7 rounded cursor-pointer border border-[var(--border-control)] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  Page Numbers
                </span>
                <input
                  type="checkbox"
                  checked={enableNum}
                  onChange={(e) => setEnableNum(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>

              {enableNum && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="numPos" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Position
                    </label>
                    <select
                      id="numPos"
                      value={numPos}
                      onChange={(e) => setNumPos(e.target.value as PageNumberPosition)}
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-right">Top Right</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="numFmt" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Number Format
                    </label>
                    <select
                      id="numFmt"
                      value={numFmt}
                      onChange={(e) => setNumFmt(e.target.value as PageNumberFormat)}
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      <option value="page-of">Page 1 of N</option>
                      <option value="slash">1 / N</option>
                      <option value="plain">1</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="numStart" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Starting Number
                    </label>
                    <input
                      id="numStart"
                      type="number"
                      min={1}
                      value={numStart}
                      onChange={(e) => setNumStart(Math.max(1, Number.parseInt(e.target.value, 10) || 1))}
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--ink-primary)] tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wmOutputName"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Output Filename
              </label>
              <input
                id="wmOutputName"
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
            disabled={busy || (!enableWm && !enableNum)}
            onClick={handleApply}
          >
            {busy ? 'Applying Stamps...' : 'Apply & Download PDF'}
          </Button>
        }
      />
    </>
  );
}
