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
import { canvasToBlob, supportsWebPEncode } from '../../engines/image/canvas';
import { triggerDownload } from '../../lib/download';
import { ensureExtension, formatBytes, getBaseName } from '../../lib/format';
import { getToolById } from '../../types/tools';

export function HtmlToImageTool() {
  const tool = getToolById('html-to-image');
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const webpSupported = useMemo(() => supportsWebPEncode(), []);

  const [html, setHtml] = useState(DEFAULT_HTML_SNIPPET);
  const [sourceName, setSourceName] = useState('snippet.html');
  const [viewportWidth, setViewportWidth] = useState<'640' | '800' | '1024' | '1280'>('800');
  const [scale, setScale] = useState<'1' | '2' | '3'>('2');
  const [format, setFormat] = useState<'png' | 'jpg' | 'webp'>('png');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; width: number; height: number } | null>(
    null,
  );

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

  const handleRender = async () => {
    if (busy || !html.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const canvas = await renderHtmlToCanvas(html, {
        width: Number(viewportWidth),
        scale: Number(scale),
        backgroundColor: '#FFFFFF',
      });
      const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : 0.92);
      const name = ensureExtension(getBaseName(sourceName), format, `render.${format}`);
      setResult({ blob, name, width: canvas.width, height: canvas.height });
      triggerDownload(blob, name);
      pushToast(`Rendered ${canvas.width} x ${canvas.height} ${format.toUpperCase()}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to render HTML.', 'error');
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
              Upload a local .html file or paste HTML/CSS. External URLs and scripts are stripped for sandboxed rendering.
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
            title={`Rendered ${result.width} x ${result.height} px`}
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
            <label htmlFor="htmlImgInput" className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              HTML / CSS Source ({sourceName})
            </label>
            <textarea
              id="htmlImgInput"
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
                title="Sandboxed HTML preview"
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
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">Render Settings</h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">Viewport width, scale, and image format</p>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Viewport Width
            </span>
            <SegmentedControl
              ariaLabel="Viewport width"
              columns={4}
              value={viewportWidth}
              onChange={setViewportWidth}
              options={[
                { value: '640', label: '640' },
                { value: '800', label: '800' },
                { value: '1024', label: '1024' },
                { value: '1280', label: '1280' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Pixel Scale
            </span>
            <SegmentedControl
              ariaLabel="Pixel scale"
              columns={3}
              value={scale}
              onChange={setScale}
              options={[
                { value: '1', label: '1x' },
                { value: '2', label: '2x HD' },
                { value: '3', label: '3x Ultra' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
              Output Format
            </span>
            <SegmentedControl
              ariaLabel="Image output format"
              columns={3}
              value={format}
              onChange={setFormat}
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpg', label: 'JPG' },
                { value: 'webp', label: 'WebP', disabled: !webpSupported },
              ]}
            />
          </div>
        </div>
        <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !html.trim()} onClick={handleRender}>
            {busy ? 'Rendering Image...' : `Export ${format.toUpperCase()}`}
          </Button>
        </div>
      </aside>
    </div>
  );
}
