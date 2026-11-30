import {
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import { openPdfLib } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { createUid, ensureExtension, formatBytes, getBaseName, getExtension, hexToRgb01 } from '../../lib/format';
import { getToolById } from '../../types/tools';

type EditMode = 'forms' | 'annotate';
type AnnotateKind = 'text' | 'rect' | 'arrow' | 'draw';

interface DetectedFormField {
  name: string;
  kind: 'text' | 'checkbox' | 'dropdown' | 'radio';
  options?: string[];
  value: string | boolean;
}

interface PdfAnnotation {
  id: string;
  pageNumber: number;
  kind: AnnotateKind;
  color: string;
  strokeWidth: number;
  x: number;
  y: number;
  x2: number;
  y2: number;
  text?: string;
  points?: Array<{ x: number; y: number }>;
}

export function EditFillPdfTool() {
  const tool = getToolById('edit-fill-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderGenRef = useRef(0);
  const draftStartRef = useRef<{ x: number; y: number } | null>(null);
  const freehandRef = useRef<Array<{ x: number; y: number }>>([]);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [mode, setMode] = useState<EditMode>('forms');

  // AcroForm fields
  const [fields, setFields] = useState<DetectedFormField[]>([]);
  const [flattenForm, setFlattenForm] = useState(false);

  // Annotations
  const [annKind, setAnnKind] = useState<AnnotateKind>('text');
  const [annColor, setAnnColor] = useState('#C81E1E');
  const [annSize, setAnnSize] = useState(3);
  const [annText, setAnnText] = useState('Approved');
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [draftAnn, setDraftAnn] = useState<PdfAnnotation | null>(null);

  const [outputName, setOutputName] = useState('edited-document.pdf');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);

  const closeDoc = useCallback(() => {
    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    setFile(null);
    setPageCount(0);
    setCurrentPage(1);
    setFields([]);
    setAnnotations([]);
    setDraftAnn(null);
    setResult(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) void pdfDocRef.current.destroy();
    };
  }, []);

  const renderPage = useCallback(async (doc: PdfJsDocument, pageNum: number) => {
    const gen = ++renderGenRef.current;
    const { canvas } = await renderPageToCanvas(doc, pageNum, 1.45, false);
    if (renderGenRef.current !== gen) return;
    const target = pageCanvasRef.current;
    const overlay = overlayCanvasRef.current;
    if (!target || !overlay) return;
    target.width = canvas.width;
    target.height = canvas.height;
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    const ctx = target.getContext('2d');
    ctx?.drawImage(canvas, 0, 0);
  }, []);

  // Repaint annotations overlay whenever page or annotations change.
  useEffect(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay || !file) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    const w = overlay.width;
    const h = overlay.height;
    ctx.clearRect(0, 0, w, h);

    const list = [
      ...annotations.filter((a) => a.pageNumber === currentPage),
      ...(draftAnn && draftAnn.pageNumber === currentPage ? [draftAnn] : []),
    ];

    for (const ann of list) {
      ctx.save();
      ctx.strokeStyle = ann.color;
      ctx.fillStyle = ann.color;
      ctx.lineWidth = Math.max(2, ann.strokeWidth * 1.4);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (ann.kind === 'text' && ann.text) {
        const px = Math.max(14, ann.strokeWidth * 6);
        ctx.font = `700 ${px}px "Plus Jakarta Sans", sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillText(ann.text, ann.x * w, ann.y * h);
      } else if (ann.kind === 'rect') {
        const x1 = ann.x * w;
        const y1 = ann.y * h;
        const x2 = ann.x2 * w;
        const y2 = ann.y2 * h;
        ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      } else if (ann.kind === 'arrow') {
        const x1 = ann.x * w;
        const y1 = ann.y * h;
        const x2 = ann.x2 * w;
        const y2 = ann.y2 * h;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10, ann.strokeWidth * 4.5);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (ann.kind === 'draw' && ann.points && ann.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(ann.points[0].x * w, ann.points[0].y * h);
        for (let i = 1; i < ann.points.length; i++) {
          ctx.lineTo(ann.points[i].x * w, ann.points[i].y * h);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [annotations, currentPage, draftAnn, file]);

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
        const raw = await first.arrayBuffer();
        const [pdfJsDoc, pdfLibDoc] = await Promise.all([openPdfJs(raw), openPdfLib(raw)]);
        pdfDocRef.current = pdfJsDoc;

        const detected: DetectedFormField[] = [];
        try {
          const form = pdfLibDoc.getForm();
          for (const f of form.getFields()) {
            const name = f.getName();
            if (f instanceof PDFTextField) {
              detected.push({ name, kind: 'text', value: f.getText() || '' });
            } else if (f instanceof PDFCheckBox) {
              detected.push({ name, kind: 'checkbox', value: f.isChecked() });
            } else if (f instanceof PDFDropdown) {
              detected.push({
                name,
                kind: 'dropdown',
                options: f.getOptions(),
                value: f.getSelected()[0] || '',
              });
            } else if (f instanceof PDFRadioGroup) {
              detected.push({
                name,
                kind: 'radio',
                options: f.getOptions(),
                value: f.getSelected() || '',
              });
            } else if (f instanceof PDFOptionList) {
              detected.push({
                name,
                kind: 'dropdown',
                options: f.getOptions(),
                value: f.getSelected()[0] || '',
              });
            }
          }
        } catch {
          // Document without valid AcroForm dictionary defaults to annotation mode.
        }

        setFile(first);
        setPageCount(pdfJsDoc.numPages);
        setCurrentPage(1);
        setFields(detected);
        setMode(detected.length > 0 ? 'forms' : 'annotate');
        setAnnotations([]);
        setDraftAnn(null);
        setOutputName(`${getBaseName(first.name)}_edited.pdf`);
        setResult(null);
        await renderPage(pdfJsDoc, 1);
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

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = overlayCanvasRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleSave = async () => {
    if (!file || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const raw = await file.arrayBuffer();
      const doc = await openPdfLib(raw);

      if (fields.length > 0) {
        const form = doc.getForm();
        for (const item of fields) {
          try {
            const f = form.getField(item.name);
            if (f instanceof PDFTextField && typeof item.value === 'string') {
              f.setText(item.value);
            } else if (f instanceof PDFCheckBox && typeof item.value === 'boolean') {
              if (item.value) f.check();
              else f.uncheck();
            } else if ((f instanceof PDFDropdown || f instanceof PDFOptionList) && typeof item.value === 'string' && item.value) {
              f.select(item.value);
            } else if (f instanceof PDFRadioGroup && typeof item.value === 'string' && item.value) {
              f.select(item.value);
            }
          } catch {
            // Skip read-only or incompatible field gracefully.
          }
        }
        if (flattenForm) {
          form.flatten();
        }
      }

      if (annotations.length > 0) {
        const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
        const pages = doc.getPages();

        for (const ann of annotations) {
          const page = pages[ann.pageNumber - 1];
          if (!page) continue;
          const { width, height } = page.getSize();
          const c = hexToRgb01(ann.color);
          const color = rgb(c.r, c.g, c.b);
          const thickness = Math.max(1, ann.strokeWidth);

          if (ann.kind === 'text' && ann.text) {
            const size = Math.max(10, ann.strokeWidth * 4.5);
            page.drawText(ann.text, {
              x: ann.x * width,
              y: height - ann.y * height - size,
              size,
              font: boldFont,
              color,
            });
          } else if (ann.kind === 'rect') {
            const x1 = Math.min(ann.x, ann.x2) * width;
            const w = Math.abs(ann.x2 - ann.x) * width;
            const h = Math.abs(ann.y2 - ann.y) * height;
            const yTop = Math.min(ann.y, ann.y2) * height;
            page.drawRectangle({
              x: x1,
              y: height - yTop - h,
              width: w,
              height: h,
              borderColor: color,
              borderWidth: thickness,
            });
          } else if (ann.kind === 'arrow') {
            const x1 = ann.x * width;
            const y1 = height - ann.y * height;
            const x2 = ann.x2 * width;
            const y2 = height - ann.y2 * height;
            page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const head = Math.max(8, thickness * 3.5);
            page.drawLine({
              start: { x: x2, y: y2 },
              end: {
                x: x2 - head * Math.cos(angle - Math.PI / 6),
                y: y2 - head * Math.sin(angle - Math.PI / 6),
              },
              color,
              thickness,
            });
            page.drawLine({
              start: { x: x2, y: y2 },
              end: {
                x: x2 - head * Math.cos(angle + Math.PI / 6),
                y: y2 - head * Math.sin(angle + Math.PI / 6),
              },
              color,
              thickness,
            });
          } else if (ann.kind === 'draw' && ann.points && ann.points.length > 1) {
            for (let i = 1; i < ann.points.length; i++) {
              const p0 = ann.points[i - 1];
              const p1 = ann.points[i];
              page.drawLine({
                start: { x: p0.x * width, y: height - p0.y * height },
                end: { x: p1.x * width, y: height - p1.y * height },
                color,
                thickness,
              });
            }
          }
        }
      }

      const bytes = await doc.save({ useObjectStreams: true });
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'edited-document.pdf');
      setResult({ blob, name });
      triggerDownload(blob, name);
      pushToast('Edited PDF saved locally.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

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
        selectLabel="Select PDF Form or Document"
        dropHelper="or drag and drop a PDF to fill interactive AcroForm fields or add annotations"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Edit & Fill Controls"
        inspectorSubtitle="Fill detected form fields or draw annotations onto pages"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Page {currentPage} of {pageCount} · {fields.length} form field{fields.length === 1 ? '' : 's'} · {annotations.length} annotation{annotations.length === 1 ? '' : 's'}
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

              {result && (
                <StatusBanner
                  tone="success"
                  title="Edited PDF saved"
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
                <div className="relative inline-block bg-white border border-[var(--border-hairline)] shadow-sm select-none max-w-full">
                  <canvas ref={pageCanvasRef} className="block max-w-full h-auto max-h-[68dvh]" />
                  <canvas
                    ref={overlayCanvasRef}
                    onPointerDown={(e) => {
                      if (mode !== 'annotate') return;
                      const pt = getNormPoint(e);
                      if (annKind === 'text') {
                        if (!annText.trim()) {
                          pushToast('Enter annotation text in the sidebar first.', 'warning');
                          return;
                        }
                        setAnnotations((prev) => [
                          ...prev,
                          {
                            id: createUid('pann'),
                            pageNumber: currentPage,
                            kind: 'text',
                            color: annColor,
                            strokeWidth: annSize,
                            x: pt.x,
                            y: pt.y,
                            x2: pt.x,
                            y2: pt.y,
                            text: annText.trim(),
                          },
                        ]);
                        setResult(null);
                        return;
                      }
                      draftStartRef.current = pt;
                      freehandRef.current = [pt];
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (mode !== 'annotate' || !draftStartRef.current) return;
                      const cur = getNormPoint(e);
                      if (annKind === 'draw') {
                        freehandRef.current.push(cur);
                        setDraftAnn({
                          id: 'draft',
                          pageNumber: currentPage,
                          kind: 'draw',
                          color: annColor,
                          strokeWidth: annSize,
                          x: cur.x,
                          y: cur.y,
                          x2: cur.x,
                          y2: cur.y,
                          points: [...freehandRef.current],
                        });
                      } else if (annKind === 'rect' || annKind === 'arrow') {
                        setDraftAnn({
                          id: 'draft',
                          pageNumber: currentPage,
                          kind: annKind,
                          color: annColor,
                          strokeWidth: annSize,
                          x: draftStartRef.current.x,
                          y: draftStartRef.current.y,
                          x2: cur.x,
                          y2: cur.y,
                        });
                      }
                    }}
                    onPointerUp={(e) => {
                      if (mode !== 'annotate' || !draftStartRef.current) return;
                      const end = getNormPoint(e);
                      if (annKind === 'draw' && freehandRef.current.length > 1) {
                        setAnnotations((prev) => [
                          ...prev,
                          {
                            id: createUid('pann'),
                            pageNumber: currentPage,
                            kind: 'draw',
                            color: annColor,
                            strokeWidth: annSize,
                            x: freehandRef.current[0].x,
                            y: freehandRef.current[0].y,
                            x2: end.x,
                            y2: end.y,
                            points: [...freehandRef.current],
                          },
                        ]);
                        setResult(null);
                      } else if (
                        (annKind === 'rect' || annKind === 'arrow') &&
                        Math.hypot(end.x - draftStartRef.current.x, end.y - draftStartRef.current.y) > 0.01
                      ) {
                        setAnnotations((prev) => [
                          ...prev,
                          {
                            id: createUid('pann'),
                            pageNumber: currentPage,
                            kind: annKind,
                            color: annColor,
                            strokeWidth: annSize,
                            x: draftStartRef.current!.x,
                            y: draftStartRef.current!.y,
                            x2: end.x,
                            y2: end.y,
                          },
                        ]);
                        setResult(null);
                      }
                      draftStartRef.current = null;
                      freehandRef.current = [];
                      setDraftAnn(null);
                    }}
                    className={`absolute inset-0 w-full h-full touch-none ${
                      mode === 'annotate' ? 'cursor-crosshair' : 'pointer-events-none'
                    }`}
                  />
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <SegmentedControl
              ariaLabel="Edit PDF mode"
              columns={2}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'forms', label: `Form Fields (${fields.length})` },
                { value: 'annotate', label: 'Annotate' },
              ]}
            />

            {mode === 'forms' ? (
              fields.length === 0 ? (
                <p className="text-xs text-[var(--ink-secondary)] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5 leading-relaxed">
                  No interactive AcroForm fields were detected in this PDF. Switch to <strong>Annotate</strong> to type text, check marks, shapes, or freehand notes anywhere on the page.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {fields.map((field) => (
                      <div key={field.name} className="space-y-1">
                        {field.kind === 'checkbox' ? (
                          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)] cursor-pointer p-2 rounded-lg bg-[var(--bg-subtle)]">
                            <input
                              type="checkbox"
                              checked={Boolean(field.value)}
                              onChange={(e) => {
                                setFields((prev) =>
                                  prev.map((f) => (f.name === field.name ? { ...f, value: e.target.checked } : f)),
                                );
                                setResult(null);
                              }}
                              className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                            />
                            <span className="truncate">{field.name}</span>
                          </label>
                        ) : field.kind === 'dropdown' || field.kind === 'radio' ? (
                          <>
                            <label className="block text-[11px] font-bold text-[var(--ink-secondary)] truncate">
                              {field.name}
                            </label>
                            <select
                              value={String(field.value)}
                              onChange={(e) => {
                                setFields((prev) =>
                                  prev.map((f) => (f.name === field.name ? { ...f, value: e.target.value } : f)),
                                );
                                setResult(null);
                              }}
                              className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
                            >
                              <option value="">-- Select --</option>
                              {(field.options || []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </>
                        ) : (
                          <>
                            <label className="block text-[11px] font-bold text-[var(--ink-secondary)] truncate">
                              {field.name}
                            </label>
                            <input
                              type="text"
                              value={String(field.value)}
                              onChange={(e) => {
                                setFields((prev) =>
                                  prev.map((f) => (f.name === field.name ? { ...f, value: e.target.value } : f)),
                                );
                                setResult(null);
                              }}
                              className="w-full min-h-[38px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
                            />
                          </>
                        )}
                      </div>
                    ))}
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={flattenForm}
                      onChange={(e) => setFlattenForm(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>
                      <strong className="text-[var(--ink-primary)] block">Flatten filled form</strong>
                      <span className="text-[var(--ink-secondary)]">Locks form values permanently so fields are no longer editable.</span>
                    </span>
                  </label>
                </div>
              )
            ) : (
              <div className="space-y-3">
                <SegmentedControl
                  ariaLabel="Annotation tool"
                  columns={4}
                  value={annKind}
                  onChange={setAnnKind}
                  options={[
                    { value: 'text', label: 'Text' },
                    { value: 'rect', label: 'Box' },
                    { value: 'arrow', label: 'Arrow' },
                    { value: 'draw', label: 'Draw' },
                  ]}
                />

                {annKind === 'text' && (
                  <input
                    type="text"
                    value={annText}
                    onChange={(e) => setAnnText(e.target.value)}
                    placeholder="Text to stamp on click"
                    aria-label="PDF annotation text"
                    className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {['#C81E1E', '#1D4ED8', '#111827', '#047857'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Ink ${hex}`}
                        onClick={() => setAnnColor(hex)}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          annColor === hex ? 'border-[var(--ink-primary)] scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Annotation stroke size"
                    min={2}
                    max={8}
                    value={annSize}
                    onChange={(e) => setAnnSize(Number(e.target.value))}
                    className="fk-range w-24 cursor-pointer"
                  />
                </div>

                {annotations.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
                    >
                      Undo Last
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setAnnotations([])}
                    >
                      Clear All
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="editFillOut" className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Output Filename
              </label>
              <input
                id="editFillOut"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
              />
            </div>
          </>
        }
        inspectorFooter={
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !file} onClick={handleSave}>
            {busy ? 'Saving PDF...' : 'Save Edited PDF'}
          </Button>
        }
      />
    </>
  );
}
