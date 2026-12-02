import { PDFDocument } from 'pdf-lib';
import { useCallback, useMemo, useRef, useState } from 'react';
import { DownloadIcon, UploadIcon } from '../../components/icons/ToolIcons';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import {
  DEFAULT_HTML_SNIPPET,
  renderHtmlToCanvas,
  sanitizeLocalHtml,
} from '../../engines/html/renderHtml';
import { canvasToBlob } from '../../engines/image/canvas';
import { triggerDownload } from '../../lib/download';
import { ensureExtension, formatBytes, getBaseName } from '../../lib/format';
import { getToolById } from '../../types/tools';

type PaperPreset = 'a4' | 'letter' | 'fit';

export function HtmlToPdfTool() {
  const tool = getToolById('html-to-pdf');
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [html, setHtml] = useState(DEFAULT_HTML_SNIPPET);
  const [sourceName, setSourceName] = useState('document.html');
  const [paper, setPaper] = useState<PaperPreset>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [marginPt, setMarginPt] = useState<'0' | '24' | '48'>('24');
  const [viewportWidth, setViewportWidth] = useState<'800' | '1024'>('800');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; pages: number } | null>(null);

  const sanitizedPreview = useMemo(() => sanitizeLocalHtml(html), [html]);

  const handleFileUpload = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const text = await file.text();
      setHtml(text);
      setSourceName(file.name);
      setResult(null);
      pushToast(`Loaded "${file.name}" locally.`, 'success');
    },
    [pushToast],
  );

  const handleExportPdf = async () => {
    if (busy || !html.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const fullCanvas = await renderHtmlToCanvas(html, {
        width: Number(viewportWidth),
        scale: 2,
        backgroundColor: '#FFFFFF',
      });

      const doc = await PDFDocument.create();
      const margin = Number(marginPt);

      if (paper === 'fit') {
        const ptW = fullCanvas.width * 0.5;
        const ptH = fullCanvas.height * 0.5;
        const blob = await canvasToBlob(fullCanvas, 'image/jpeg', 0.92);
        const embedded = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        const page = doc.addPage([ptW + margin * 2, ptH + margin * 2]);
        page.drawImage(embedded, { x: margin, y: margin, width: ptW, height: ptH });
      } else {
        const baseW = paper === 'letter' ? 612 : 595.28;
        const baseH = paper === 'letter' ? 792 : 841.89;
        const pageW = orientation === 'landscape' ? baseH : baseW;
        const pageH = orientation === 'landscape' ? baseW : baseH;
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;

        // Slice tall rendered canvas cleanly across PDF pages.
        const sliceHeightPx = Math.max(100, Math.floor((availH / availW) * fullCanvas.width));
        let offsetY = 0;

        while (offsetY < fullCanvas.height) {
          const curSliceH = Math.min(sliceHeightPx, fullCanvas.height - offsetY);
          const slice = document.createElement('canvas');
          slice.width = fullCanvas.width;
          slice.height = curSliceH;
          const sCtx = slice.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#FFFFFF';
            sCtx.fillRect(0, 0, slice.width, slice.height);
            sCtx.drawImage(
              fullCanvas,
              0,
              offsetY,
              fullCanvas.width,
              curSliceH,
              0,
              0,
              fullCanvas.width,
              curSliceH,
            );
          }

          const blob = await canvasToBlob(slice, 'image/jpeg', 0.92);
          const embedded = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
          const drawH = (curSliceH / fullCanvas.width) * availW;
          const page = doc.addPage([pageW, pageH]);
          page.drawImage(embedded, {
            x: margin,
            y: pageH - margin - drawH,
            width: availW,
            height: drawH,
          });
          offsetY += curSliceH;
        }
      }

      const bytes = await doc.save({ useObjectStreams: true });
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(getBaseName(sourceName), 'pdf', 'document.pdf');
      setResult({ blob, name, pages: doc.getPageCount() });
      triggerDownload(blob, name);
      pushToast(`Exported ${doc.getPageCount()}-page PDF.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to convert HTML to PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col lg:flex-row">
      <input
        ref={fileInputRef}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={(e) => {
          void handleFileUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <section className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 xl:px-10 2xl:px-12 lg:py-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">{tool.name}</h1>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Upload a local .html file or paste HTML/CSS. Scripts and remote links are stripped for offline conversion.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <UploadIcon className="w-4 h-4" />
            Load Local .HTML
          </Button>
        </div>

        {result && (
          <StatusBanner
            tone="success"
            title={`PDF created (${result.pages} page${result.pages > 1 ? 's' : ''})`}
            description={`${result.name} (${formatBytes(result.blob.size)})`}
            action={
              <Button variant="success" size="sm" onClick={() => triggerDownload(result.blob, result.name)}>
                <DownloadIcon className="w-4 h-4" />
                Download Again
              </Button>
            }
          />
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="htmlPdfInput" className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              HTML / CSS Source ({sourceName})
            </label>
            <textarea
              id="htmlPdfInput"
              value={html}
              onChange={(e) => {
                setHtml(e.target.value);
                setResult(null);
              }}
              spellCheck={false}
              className="w-full h-[460px] rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] p-3.5 font-mono text-xs text-[var(--ink-primary)] leading-relaxed resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Sandboxed Live Preview ({viewportWidth}px)
            </span>
            <div className="h-[460px] rounded-xl border border-[var(--border-hairline)] bg-white overflow-auto">
              <iframe
                title="Sandboxed HTML to PDF preview"
                sandbox=""
                srcDoc={sanitizedPreview}
                style={{ width: `${viewportWidth}px`, minHeight: '100%' }}
                className="border-0 block"
              />
            </div>
          </div>
        </div>
      </section>

      <aside className="w-full lg:w-[360px] xl:w-[388px] shrink-0 bg-[var(--bg-surface)] border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] flex flex-col lg:sticky lg:top-[72px] lg:h-[calc(100dvh-72px)]">
        <div className="p-5 border-b border-[var(--border-hairline)]">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">PDF Layout</h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">Paper size, orientation, and margins</p>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Page Size
            </span>
            <SegmentedControl
              ariaLabel="PDF page size"
              columns={3}
              value={paper}
              onChange={setPaper}
              options={[
                { value: 'a4', label: 'A4' },
                { value: 'letter', label: 'Letter' },
                { value: 'fit', label: 'Fit' },
              ]}
            />
          </div>

          {paper !== 'fit' && (
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Orientation
              </span>
              <SegmentedControl
                ariaLabel="PDF orientation"
                columns={2}
                value={orientation}
                onChange={setOrientation}
                options={[
                  { value: 'portrait', label: 'Portrait' },
                  { value: 'landscape', label: 'Landscape' },
                ]}
              />
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Margins
            </span>
            <SegmentedControl
              ariaLabel="PDF margins"
              columns={3}
              value={marginPt}
              onChange={setMarginPt}
              options={[
                { value: '0', label: 'None' },
                { value: '24', label: 'Small' },
                { value: '48', label: 'Large' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Layout Width
            </span>
            <SegmentedControl
              ariaLabel="HTML layout width"
              columns={2}
              value={viewportWidth}
              onChange={setViewportWidth}
              options={[
                { value: '800', label: '800 px' },
                { value: '1024', label: '1024 px' },
              ]}
            />
          </div>
        </div>
        <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !html.trim()} onClick={handleExportPdf}>
            {busy ? 'Building PDF...' : 'Export to PDF'}
          </Button>
        </div>
      </aside>
    </div>
  );
}
