import { useCallback, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { openPdfJs, renderPageThumbnail } from '../../engines/pdf/pdfjs';
import { detectPdfHasAcroForm, mergePdfBytes } from '../../engines/pdf/pdfLib';
import { triggerDownload } from '../../lib/download';
import { createUid, ensureExtension, formatBytes, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

interface MergeItem {
  id: string;
  file: File;
  size: number;
  pageCount: number | null;
  thumbnailUrl: string | null;
  hasAcroForm: boolean;
  error: string | null;
}

export function MergePdfTool() {
  const tool = getToolById('merge-pdf');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<MergeItem[]>([]);
  const [outputName, setOutputName] = useState('filekit-merged.pdf');
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; pages: number; count: number } | null>(
    null,
  );

  const handleAddFiles = useCallback(
    async (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      let skipped = 0;
      const added: MergeItem[] = [];

      for (const file of incoming) {
        if (file.type !== 'application/pdf' && getExtension(file.name) !== 'pdf') {
          skipped += 1;
          continue;
        }
        added.push({
          id: createUid('mrg'),
          file,
          size: file.size,
          pageCount: null,
          thumbnailUrl: null,
          hasAcroForm: false,
          error: null,
        });
      }

      if (skipped > 0) pushToast(`${skipped} non-PDF file(s) skipped.`, 'warning');
      if (added.length === 0) return;

      setResult(null);
      setFiles((prev) => [...prev, ...added]);

      for (const entry of added) {
        try {
          const [pdfDoc, hasForm] = await Promise.all([
            openPdfJs(entry.file),
            entry.file.arrayBuffer().then((buf) => detectPdfHasAcroForm(buf)),
          ]);
          try {
            const thumb = await renderPageThumbnail(pdfDoc, 1, 180);
            const count = pdfDoc.numPages;
            setFiles((prev) =>
              prev.map((item) =>
                item.id === entry.id
                  ? { ...item, pageCount: count, thumbnailUrl: thumb.dataUrl, hasAcroForm: hasForm }
                  : item,
              ),
            );
          } finally {
            await pdfDoc.destroy();
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read PDF.';
          setFiles((prev) =>
            prev.map((item) => (item.id === entry.id ? { ...item, error: msg } : item)),
          );
          pushToast(`"${entry.file.name}": ${msg}`, 'error');
        }
      }
    },
    [pushToast],
  );

  const moveItem = (index: number, delta: number) => {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setResult(null);
  };

  const reorderById = (srcId: string, dstId: string) => {
    if (!srcId || !dstId || srcId === dstId) return;
    setFiles((prev) => {
      const from = prev.findIndex((f) => f.id === srcId);
      const to = prev.findIndex((f) => f.id === dstId);
      if (from === -1 || to === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
    setResult(null);
  };

  const handleMerge = async () => {
    const valid = files.filter((f) => !f.error);
    if (busy || valid.length < 2) {
      if (valid.length < 2) pushToast('Add at least 2 valid PDF files to merge.', 'warning');
      return;
    }

    setBusy(true);
    setResult(null);
    try {
      const buffers = await Promise.all(valid.map((f) => f.file.arrayBuffer()));
      const bytes = await mergePdfBytes(buffers);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = ensureExtension(outputName, 'pdf', 'filekit-merged.pdf');
      const totalPages = valid.reduce((sum, f) => sum + (f.pageCount || 0), 0);
      setResult({ blob, name, pages: totalPages, count: valid.length });
      triggerDownload(blob, name);
      pushToast(`Merged ${valid.length} PDFs successfully.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to merge PDFs.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const validCount = files.filter((f) => !f.error).length;
  const totalPages = files.reduce((s, f) => s + (f.pageCount || 0), 0);
  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const anyAcroForm = files.some((f) => f.hasAcroForm);

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={files.length > 0}
        accept=".pdf,application/pdf"
        multiple
        selectLabel="Select PDF Files"
        dropHelper="or drag and drop multiple PDF documents here"
        formats={['PDF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="Merge Options"
        inspectorSubtitle="Lossless vector page combination"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  PDF Merge Order
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  Drag cards or use Move Up / Move Down buttons to set the exact order
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add PDFs
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setFiles([]);
                    setResult(null);
                  }}
                >
                  Clear All
                </Button>
              </div>
            </div>

            {anyAcroForm && (
              <StatusBanner
                tone="warning"
                title="Interactive PDF form fields detected"
                description="One or more PDFs contain fillable form fields. Page visuals merge losslessly, though duplicate form field names may lose interactive editing."
              />
            )}

            {result && (
              <StatusBanner
                tone="success"
                title={`Merged ${result.count} PDFs (${result.pages} pages)`}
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

            <div className="space-y-3">
              {files.map((item, idx) => (
                <article
                  key={item.id}
                  draggable
                  onDragStart={() => setDragId(item.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverId(item.id);
                  }}
                  onDragLeave={() => setOverId((cur) => (cur === item.id ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) reorderById(dragId, item.id);
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  className={`rounded-xl border bg-[var(--bg-surface)] p-3.5 sm:p-4 flex items-center gap-3.5 cursor-grab active:cursor-grabbing transition-colors ${
                    overId === item.id
                      ? 'drag-card-over'
                      : item.error
                        ? 'border-[var(--danger-border)]'
                        : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <span className="w-7 h-7 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                    {idx + 1}
                  </span>

                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.file.name}
                      className="w-11 h-15 object-cover rounded-md border border-[var(--border-hairline)] shrink-0 pointer-events-none"
                    />
                  ) : (
                    <div className="w-11 h-15 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-text)] text-[10px] font-bold flex items-center justify-center shrink-0">
                      PDF
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-bold text-[var(--ink-primary)] truncate">
                      {item.file.name}
                    </h3>
                    {item.error ? (
                      <p className="text-xs font-semibold text-[var(--danger)] mt-0.5">
                        {item.error}
                      </p>
                    ) : (
                      <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                        {formatBytes(item.size)} ·{' '}
                        <strong className="text-[var(--ink-primary)]">
                          {item.pageCount !== null
                            ? `${item.pageCount} page${item.pageCount > 1 ? 's' : ''}`
                            : 'Reading...'}
                        </strong>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={idx === 0}
                      aria-label={`Move ${item.file.name} up`}
                      onClick={() => moveItem(idx, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={idx === files.length - 1}
                      aria-label={`Move ${item.file.name} down`}
                      onClick={() => moveItem(idx, 1)}
                    >
                      Down
                    </Button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => {
                        setFiles((prev) => prev.filter((f) => f.id !== item.id));
                        setResult(null);
                      }}
                      className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                    >
                      <CloseIcon className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        }
        inspectorBody={
          <>
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--ink-secondary)]">PDF Documents</span>
                <span className="font-bold text-[var(--ink-primary)]">{files.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-secondary)]">Total Combined Pages</span>
                <span className="font-bold text-[var(--ink-primary)]">{totalPages || '0'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-secondary)]">Combined Input Size</span>
                <span className="font-bold text-[var(--ink-primary)]">{formatBytes(totalSize)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mergeFilename"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Output Filename
              </label>
              <input
                id="mergeFilename"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)]"
              />
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Pages copy losslessly with original vector text and dimensions intact. PDF bookmark trees are not carried across merged files.
            </p>
          </>
        }
        inspectorFooter={
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy || validCount < 2}
            onClick={handleMerge}
          >
            {busy
              ? 'Merging PDFs...'
              : validCount < 2
                ? 'Add at least 2 PDFs'
                : `Merge ${validCount} PDFs`}
          </Button>
        }
      />
    </>
  );
}
