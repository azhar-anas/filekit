import { useCallback, useRef, useState } from 'react';
import { CloseIcon, DownloadIcon, PlusIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import {
  cleanImageMetadata,
  inspectImageMetadata,
  type MetadataField,
} from '../../engines/image/exifStripper';
import { inspectPdfInfo, stripPdfMetadataBytes } from '../../engines/pdf/pdfLib';
import { downloadBatch, triggerDownload } from '../../lib/download';
import { createUid, formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

interface CleanItem {
  id: string;
  file: File;
  kind: 'image' | 'pdf';
  ext: string;
  inspecting: boolean;
  fields: MetadataField[];
  hasGps: boolean;
  needsUprightBake: boolean;
  error: string | null;
  cleaned: {
    blob: Blob;
    name: string;
    methodLabel: string;
    remainingFields: number;
  } | null;
}

export function CleanMetadataTool() {
  const tool = getToolById('clean-metadata');
  const { pushToast } = useToast();
  const addInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<CleanItem[]>([]);
  const [busy, setBusy] = useState(false);

  const handleAddFiles = useCallback(
    async (incomingList: FileList | File[]) => {
      const incoming = Array.from(incomingList || []);
      let skipped = 0;
      const created: CleanItem[] = [];

      for (const file of incoming) {
        const ext = getExtension(file.name);
        const isPdf = file.type === 'application/pdf' || ext === 'pdf';
        const isImg =
          ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          ['jpg', 'jpeg', 'png', 'webp'].includes(ext);

        if (!isPdf && !isImg) {
          skipped += 1;
          continue;
        }
        created.push({
          id: createUid('meta'),
          file,
          kind: isPdf ? 'pdf' : 'image',
          ext: ext || (isPdf ? 'pdf' : 'jpg'),
          inspecting: true,
          fields: [],
          hasGps: false,
          needsUprightBake: false,
          error: null,
          cleaned: null,
        });
      }

      if (skipped > 0) pushToast(`${skipped} unsupported file(s) skipped. Use JPG, PNG, WebP, or PDF.`, 'warning');
      if (created.length === 0) return;

      setItems((prev) => [...prev, ...created]);

      for (const entry of created) {
        try {
          const bytes = new Uint8Array(await entry.file.arrayBuffer());
          if (entry.kind === 'image') {
            const report = inspectImageMetadata(bytes, entry.file.type);
            setItems((prev) =>
              prev.map((it) =>
                it.id === entry.id
                  ? {
                      ...it,
                      inspecting: false,
                      fields: report.fields,
                      hasGps: report.hasGps,
                      needsUprightBake: report.needsUprightBake,
                    }
                  : it,
              ),
            );
          } else {
            const report = await inspectPdfInfo(bytes);
            setItems((prev) =>
              prev.map((it) =>
                it.id === entry.id
                  ? { ...it, inspecting: false, fields: report.fields }
                  : it,
              ),
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to inspect file.';
          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id ? { ...it, inspecting: false, error: msg } : it,
            ),
          );
        }
      }
    },
    [pushToast],
  );

  const handleCleanAll = async () => {
    const targets = items.filter((it) => !it.error && !it.cleaned);
    if (busy || targets.length === 0) return;

    setBusy(true);
    let cleanedCount = 0;

    for (const item of targets) {
      try {
        if (item.kind === 'image') {
          const res = await cleanImageMetadata(item.file);
          const outExt = res.report.format === 'jpeg' ? 'jpg' : item.ext;
          const outName = `${getBaseName(item.file.name)}_clean.${outExt}`;
          const methodLabel =
            res.method === 'upright-baked'
              ? 'Baked upright & EXIF removed'
              : 'Lossless binary strip (ICC preserved)';
          const verifiedBytes = new Uint8Array(await res.blob.arrayBuffer());
          const afterReport = inspectImageMetadata(verifiedBytes, res.blob.type);
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    cleaned: {
                      blob: res.blob,
                      name: outName,
                      methodLabel,
                      remainingFields: afterReport.fields.length,
                    },
                  }
                : it,
            ),
          );
          cleanedCount += 1;
        } else {
          const raw = await item.file.arrayBuffer();
          const bytes = await stripPdfMetadataBytes(raw);
          const afterReport = await inspectPdfInfo(bytes);
          const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
          const outName = `${getBaseName(item.file.name)}_clean.pdf`;
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    cleaned: {
                      blob,
                      name: outName,
                      methodLabel: 'PDF Info & XMP cleared losslessly',
                      remainingFields: afterReport.fields.length,
                    },
                  }
                : it,
            ),
          );
          cleanedCount += 1;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cleaning failed.';
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, error: msg } : it)));
        pushToast(`Failed to clean "${item.file.name}".`, 'error');
      }
    }

    setBusy(false);
    if (cleanedCount > 0) {
      pushToast(`Stripped metadata from ${cleanedCount} file${cleanedCount > 1 ? 's' : ''}.`, 'success');
    }
  };

  const cleanedItems = items.filter((it) => Boolean(it.cleaned));
  const pendingCount = items.filter((it) => !it.error && !it.cleaned).length;

  const handleDownloadAll = async () => {
    await downloadBatch(
      cleanedItems.map((it) => ({ name: it.cleaned!.name, blob: it.cleaned!.blob })),
      'filekit-cleaned-files.zip',
    );
  };

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={items.length > 0}
        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
        multiple
        selectLabel="Select Photos or PDFs"
        dropHelper="or drag and drop photos and PDFs to inspect and scrub hidden metadata"
        formats={['JPG', 'PNG', 'WebP', 'PDF']}
        onFilesAdded={handleAddFiles}
        inspectorTitle="Metadata Scrubbing"
        inspectorSubtitle="Removes hidden GPS, camera tags, and PDF author properties"
        stage={
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  Metadata Inspection Queue
                </h1>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  {items.length} file{items.length === 1 ? '' : 's'} inspected locally
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => addInputRef.current?.click()}>
                  <PlusIcon className="w-4 h-4" />
                  Add Files
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => setItems([])}
                >
                  Clear All
                </Button>
              </div>
            </div>

            {cleanedItems.length > 0 && (
              <StatusBanner
                tone="success"
                title={`${cleanedItems.length} file${cleanedItems.length > 1 ? 's' : ''} scrubbed clean`}
                action={
                  <Button variant="success" size="sm" onClick={handleDownloadAll}>
                    <DownloadIcon className="w-4 h-4" />
                    {cleanedItems.length > 1 ? 'Download All (.ZIP)' : 'Download File'}
                  </Button>
                }
              />
            )}

            <div className="space-y-3.5">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[var(--ink-primary)] truncate">
                          {item.file.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-[11px] font-bold uppercase">
                          {item.ext}
                        </span>
                        {item.hasGps && !item.cleaned && (
                          <span className="px-2 py-0.5 rounded bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger-border)] text-[11px] font-bold">
                            GPS Found
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                        {formatBytes(item.file.size)}
                        {item.cleaned ? ` -> ${formatBytes(item.cleaned.blob.size)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                    >
                      <CloseIcon className="w-4 h-4" />
                    </button>
                  </div>

                  {item.error ? (
                    <p className="text-xs font-semibold text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-3 py-2">
                      {item.error}
                    </p>
                  ) : item.inspecting ? (
                    <p className="text-xs text-[var(--ink-secondary)]">Scanning segments...</p>
                  ) : item.cleaned ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                      <div className="space-y-0.5">
                        <span className="text-xs font-bold text-[var(--success)] block">
                          {item.cleaned.methodLabel}
                        </span>
                        <span className="text-[11px] text-[var(--ink-secondary)] tabular-nums block">
                          Verified tags: {item.fields.length} before -&gt; {item.cleaned.remainingFields} after
                        </span>
                      </div>
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => triggerDownload(item.cleaned!.blob, item.cleaned!.name)}
                      >
                        Download Clean File
                      </Button>
                    </div>
                  ) : item.fields.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)] bg-[var(--bg-subtle)] rounded-lg px-3 py-2">
                      No EXIF, GPS, or standard PDF Info tags detected. Running scrub will still ensure a clean export.
                    </p>
                  ) : (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[var(--bg-subtle)] rounded-lg p-3 text-xs">
                      {item.fields.map((field, idx) => (
                        <div key={`${field.label}-${idx}`} className="min-w-0">
                          <dt className="font-bold text-[var(--ink-secondary)]">{field.label}</dt>
                          <dd className="text-[var(--ink-primary)] truncate" title={field.value}>
                            {field.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </article>
              ))}
            </div>
          </>
        }
        inspectorBody={
          <div className="space-y-4 text-xs text-[var(--ink-secondary)] leading-relaxed">
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span>Files Queued</span>
                <span className="font-bold text-[var(--ink-primary)]">{items.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Metadata Tags Found</span>
                <span className="font-bold text-[var(--ink-primary)]">
                  {items.reduce((sum, it) => sum + it.fields.length, 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cleaned</span>
                <span className="font-bold text-[var(--success)]">{cleanedItems.length}</span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-[var(--ink-primary)]">How files are scrubbed:</p>
              <ul className="list-disc pl-4 space-y-1.5">
                <li>
                  <strong>JPEG:</strong> Removes EXIF, GPS, XMP, IPTC, and comments losslessly while keeping ICC color profiles. Rotated phone photos are baked upright so they never turn sideways.
                </li>
                <li>
                  <strong>PNG &amp; WebP:</strong> Losslessly drops ancillary text/EXIF/XMP chunks without recompressing pixels.
                </li>
                <li>
                  <strong>PDF:</strong> Clears Author, Creator, Producer, dates, and catalog XMP metadata streams without touching page text or vectors.
                </li>
              </ul>
            </div>
          </div>
        }
        inspectorFooter={
          <>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={busy || pendingCount === 0}
              onClick={handleCleanAll}
            >
              {busy
                ? 'Cleaning Metadata...'
                : pendingCount === 0
                  ? 'All Files Cleaned'
                  : `Clean Metadata (${pendingCount} file${pendingCount > 1 ? 's' : ''})`}
            </Button>
            <Button
              variant="success"
              size="md"
              className="w-full"
              disabled={busy || cleanedItems.length === 0}
              onClick={handleDownloadAll}
            >
              <DownloadIcon className="w-4 h-4" />
              {cleanedItems.length > 1 ? `Download All (.ZIP, ${cleanedItems.length})` : 'Download Clean File'}
            </Button>
          </>
        }
      />
    </>
  );
}
