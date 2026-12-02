import { diffLines } from 'diff';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UploadIcon } from '../../components/icons/ToolIcons';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useToast } from '../../components/ui/ToastContext';
import { extractPdfPagesContent, type ExtractedPageContent } from '../../engines/pdf/extractText';
import { openPdfJs, renderPageToCanvas, type PdfJsDocument } from '../../engines/pdf/pdfjs';
import { formatBytes, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

type DiffMode = 'visual' | 'text';

interface LoadedCompareDoc {
  file: File;
  doc: PdfJsDocument;
  pageCount: number;
  pages: ExtractedPageContent[];
}

export function ComparePdfTool() {
  const tool = getToolById('compare-pdf');
  const { pushToast } = useToast();
  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);

  const [docA, setDocA] = useState<LoadedCompareDoc | null>(null);
  const [docB, setDocB] = useState<LoadedCompareDoc | null>(null);
  const [mode, setMode] = useState<DiffMode>('visual');
  const [currentPage, setCurrentPage] = useState(1);
  const [diffPercent, setDiffPercent] = useState<number | null>(null);
  const [rendering, setRendering] = useState(false);

  const docARef = useRef<LoadedCompareDoc | null>(null);
  const docBRef = useRef<LoadedCompareDoc | null>(null);
  docARef.current = docA;
  docBRef.current = docB;

  useEffect(() => {
    return () => {
      void docARef.current?.doc.destroy();
      void docBRef.current?.doc.destroy();
    };
  }, []);

  const loadSlot = useCallback(
    async (slot: 'A' | 'B', file: File | undefined) => {
      if (!file) return;
      if (file.type !== 'application/pdf' && getExtension(file.name) !== 'pdf') {
        pushToast('Please select a valid PDF file.', 'warning');
        return;
      }
      try {
        const pdfDoc = await openPdfJs(file);
        const pages = await extractPdfPagesContent(pdfDoc);
        const loaded: LoadedCompareDoc = { file, doc: pdfDoc, pageCount: pdfDoc.numPages, pages };
        if (slot === 'A') {
          await docARef.current?.doc.destroy();
          setDocA(loaded);
        } else {
          await docBRef.current?.doc.destroy();
          setDocB(loaded);
        }
        setCurrentPage(1);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read PDF.', 'error');
      }
    },
    [pushToast],
  );

  const maxPages = Math.max(docA?.pageCount ?? 0, docB?.pageCount ?? 0);

  useEffect(() => {
    if (mode !== 'visual' || !docA || !docB) return;
    let cancelled = false;
    setRendering(true);

    void (async () => {
      try {
        const hasA = currentPage <= docA.pageCount;
        const hasB = currentPage <= docB.pageCount;
        const [resA, resB] = await Promise.all([
          hasA ? renderPageToCanvas(docA.doc, currentPage, 1.35, false) : Promise.resolve(null),
          hasB ? renderPageToCanvas(docB.doc, currentPage, 1.35, false) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const w = Math.max(resA?.canvas.width ?? 1, resB?.canvas.width ?? 1);
        const h = Math.max(resA?.canvas.height ?? 1, resB?.canvas.height ?? 1);

        const normA = document.createElement('canvas');
        normA.width = w;
        normA.height = h;
        const ctxA = normA.getContext('2d', { willReadFrequently: true })!;
        ctxA.fillStyle = '#FFFFFF';
        ctxA.fillRect(0, 0, w, h);
        if (resA) ctxA.drawImage(resA.canvas, 0, 0);

        const normB = document.createElement('canvas');
        normB.width = w;
        normB.height = h;
        const ctxB = normB.getContext('2d', { willReadFrequently: true })!;
        ctxB.fillStyle = '#FFFFFF';
        ctxB.fillRect(0, 0, w, h);
        if (resB) ctxB.drawImage(resB.canvas, 0, 0);

        const dataA = ctxA.getImageData(0, 0, w, h).data;
        const dataB = ctxB.getImageData(0, 0, w, h).data;
        const outCanvas = diffCanvasRef.current;
        if (!outCanvas) return;
        outCanvas.width = w;
        outCanvas.height = h;
        const outCtx = outCanvas.getContext('2d')!;
        const outImg = outCtx.createImageData(w, h);
        const out = outImg.data;

        let changed = 0;
        const total = w * h;
        for (let i = 0; i < dataA.length; i += 4) {
          const dr = Math.abs(dataA[i] - dataB[i]);
          const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
          const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
          if (dr + dg + db > 38) {
            changed += 1;
            out[i] = 220;
            out[i + 1] = 38;
            out[i + 2] = 38;
            out[i + 3] = 255;
          } else {
            // Soften matching background pixels so red diff highlights stand out clearly.
            out[i] = Math.round(dataB[i] * 0.45 + 140);
            out[i + 1] = Math.round(dataB[i + 1] * 0.45 + 140);
            out[i + 2] = Math.round(dataB[i + 2] * 0.45 + 140);
            out[i + 3] = 255;
          }
        }
        outCtx.putImageData(outImg, 0, 0);
        setDiffPercent(Number(((changed / Math.max(1, total)) * 100).toFixed(2)));
      } catch {
        if (!cancelled) setDiffPercent(null);
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentPage, docA, docB, mode]);

  const textDiffParts = useMemo(() => {
    if (!docA || !docB) return [];
    const txtA = docA.pages[currentPage - 1]?.plainText ?? '';
    const txtB = docB.pages[currentPage - 1]?.plainText ?? '';
    return diffLines(txtA, txtB);
  }, [currentPage, docA, docB]);

  const addedLines = textDiffParts.filter((p) => p.added).reduce((s, p) => s + (p.count ?? 0), 0);
  const removedLines = textDiffParts.filter((p) => p.removed).reduce((s, p) => s + (p.count ?? 0), 0);

  return (
    <div className="flex-1 w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 lg:py-8 space-y-6">
      <input
        ref={inputARef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          void loadSlot('A', e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={inputBRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          void loadSlot('B', e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--ink-primary)]">{tool.name}</h1>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Load two PDF revisions to compare visual pixel differences and extracted text changes.
          </p>
        </div>

        {docA && docB && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-48">
              <SegmentedControl
                ariaLabel="Diff view mode"
                columns={2}
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'visual', label: 'Visual Diff' },
                  { value: 'text', label: 'Text Diff' },
                ]}
              />
            </div>
            {maxPages > 1 && (
              <div className="inline-flex items-center gap-1.5">
                <Button variant="secondary" size="sm" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => p - 1)}>
                  Prev
                </Button>
                <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)] px-1">
                  {currentPage} / {maxPages}
                </span>
                <Button variant="secondary" size="sm" disabled={currentPage >= maxPages} onClick={() => setCurrentPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(
          [
            { slot: 'A' as const, label: 'Original PDF (A)', data: docA, ref: inputARef },
            { slot: 'B' as const, label: 'Revised PDF (B)', data: docB, ref: inputBRef },
          ] as const
        ).map((item) => (
          <div
            key={item.slot}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                {item.label}
              </span>
              {item.data ? (
                <>
                  <p className="text-sm font-bold text-[var(--ink-primary)] truncate mt-0.5">
                    {item.data.file.name}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    {formatBytes(item.data.file.size)} · {item.data.pageCount} page
                    {item.data.pageCount > 1 ? 's' : ''}
                  </p>
                </>
              ) : (
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">No file selected yet</p>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={() => item.ref.current?.click()}>
              <UploadIcon className="w-4 h-4" />
              {item.data ? 'Replace' : `Choose PDF ${item.slot}`}
            </Button>
          </div>
        ))}
      </div>

      {docA && docB && (
        mode === 'visual' ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--ink-primary)]">
                Visual Overlay Diff · Page {currentPage}
              </span>
              <span className="font-semibold text-[var(--ink-secondary)] tabular-nums">
                {rendering
                  ? 'Comparing pixels...'
                  : diffPercent === 0
                    ? '0% pixel difference (identical)'
                    : `${diffPercent ?? 0}% pixels changed (highlighted in red)`}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-4 flex items-center justify-center min-h-[420px] overflow-auto">
              <canvas
                ref={diffCanvasRef}
                className="max-w-full max-h-[70dvh] h-auto border border-[var(--border-hairline)] bg-white shadow-sm"
              />
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--ink-primary)]">
                Extracted Text Diff · Page {currentPage}
              </span>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="px-2 py-0.5 rounded bg-[var(--success-bg)] text-[var(--success)] font-bold">
                  +{addedLines} added
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--danger-bg)] text-[var(--danger)] font-bold">
                  -{removedLines} removed
                </span>
              </div>
            </div>
            {textDiffParts.every((p) => !p.value.trim()) ? (
              <p className="text-xs text-[var(--ink-secondary)] bg-[var(--bg-subtle)] rounded-lg p-4">
                No selectable text layer was found on page {currentPage}. Switch to Visual Diff to inspect scanned pages.
              </p>
            ) : (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-xs overflow-x-auto space-y-0.5 max-h-[65dvh] overflow-y-auto">
                {textDiffParts.map((part, idx) => (
                  <pre
                    key={idx}
                    className={`px-2 py-1 rounded whitespace-pre-wrap break-words ${
                      part.added
                        ? 'bg-[var(--success-bg)] text-[var(--success)]'
                        : part.removed
                          ? 'bg-[var(--danger-bg)] text-[var(--danger)] line-through'
                          : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {(part.added ? '+ ' : part.removed ? '- ' : '  ') + part.value}
                  </pre>
                ))}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
