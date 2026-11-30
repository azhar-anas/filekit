import { useCallback, useMemo, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import {
  extractPdfPagesContent,
  rowsToCsv,
  type ExtractedPageContent,
} from '../../engines/pdf/extractText';
import { openPdfJs } from '../../engines/pdf/pdfjs';
import { triggerDownload } from '../../lib/download';
import { formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

type ExportTab = 'excel' | 'markdown';

export function PdfToExcelMdTool() {
  const tool = getToolById('pdf-to-excel-md');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<ExtractedPageContent[]>([]);
  const [mode, setMode] = useState<ExportTab>('excel');
  const [excelFormat, setExcelFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleLoadFile = useCallback(
    async (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      if (first.type !== 'application/pdf' && getExtension(first.name) !== 'pdf') {
        pushToast('Please select a valid PDF file.', 'warning');
        return;
      }
      setFile(first);
      setPages([]);
      setLoading(true);
      try {
        const doc = await openPdfJs(first);
        try {
          const extracted = await extractPdfPagesContent(doc);
          setPages(extracted);
        } finally {
          await doc.destroy();
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to extract PDF text.', 'error');
        setFile(null);
      } finally {
        setLoading(false);
      }
    },
    [pushToast],
  );

  const scannedCount = useMemo(() => pages.filter((p) => p.isScannedLikely).length, [pages]);
  const allRows = useMemo(() => {
    const combined: string[][] = [];
    for (const p of pages) {
      if (p.rows.length > 0) {
        if (pages.length > 1) combined.push([`--- Page ${p.pageNumber} ---`]);
        combined.push(...p.rows);
      }
    }
    return combined;
  }, [pages]);

  const combinedMarkdown = useMemo(() => {
    return pages
      .map((p) => {
        if (p.isScannedLikely) return `<!-- Page ${p.pageNumber}: No selectable text layer found -->`;
        return pages.length > 1 ? `<!-- Page ${p.pageNumber} -->\n\n${p.markdown}` : p.markdown;
      })
      .join('\n\n---\n\n');
  }, [pages]);

  const handleExportExcelOrCsv = async () => {
    if (!file || busy || allRows.length === 0) return;
    setBusy(true);
    try {
      const base = getBaseName(file.name);
      if (excelFormat === 'csv') {
        const csv = rowsToCsv(allRows);
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
        triggerDownload(blob, `${base}.csv`);
        pushToast('CSV spreadsheet downloaded.', 'success');
      } else {
        // Lazy-load SheetJS only when exporting an .xlsx workbook.
        const XLSX = await import('xlsx');
        const wb = XLSX.utils.book_new();
        pages.forEach((p) => {
          const sheetRows = p.rows.length > 0 ? p.rows : [['No extractable text layer on this page']];
          const ws = XLSX.utils.aoa_to_sheet(sheetRows);
          XLSX.utils.book_append_sheet(wb, ws, `Page_${p.pageNumber}`.slice(0, 31));
        });
        const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        const blob = new Blob([out], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        triggerDownload(blob, `${base}.xlsx`);
        pushToast('Excel workbook (.xlsx) downloaded.', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to export spreadsheet.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!file) return;
    const blob = new Blob([combinedMarkdown], { type: 'text/markdown;charset=utf-8' });
    triggerDownload(blob, `${getBaseName(file.name)}.md`);
    pushToast('Markdown file (.md) downloaded.', 'success');
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(combinedMarkdown);
      pushToast('Markdown copied to clipboard.', 'success');
    } catch {
      pushToast('Clipboard access denied by browser.', 'warning');
    }
  };

  const previewRows = allRows.slice(0, 40);
  const maxCols = Math.max(1, ...previewRows.map((r) => r.length));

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
        selectLabel="Select Digital PDF"
        dropHelper="or drag and drop a text-based PDF to extract Excel tables or structured Markdown"
        formats={['PDF -> XLSX, CSV, MD']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="Extraction Format"
        inspectorSubtitle="Coordinate-based table and heading extraction"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    {formatBytes(file.size)} · {pages.length} page{pages.length === 1 ? '' : 's'} · {allRows.length} extracted row{allRows.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change PDF
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFile(null);
                      setPages([]);
                    }}
                  >
                    Close
                  </Button>
                </div>
              </div>

              {loading && (
                <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Analyzing text coordinates and font sizes...
                </p>
              )}

              {!loading && scannedCount > 0 && (
                <StatusBanner
                  tone="warning"
                  title={`No extractable text layer found on ${scannedCount} of ${pages.length} page${pages.length > 1 ? 's' : ''}`}
                  description="Scanned image PDFs have no embedded text coordinates. Digital text-based PDFs produce clean tables and Markdown."
                />
              )}

              {!loading && mode === 'excel' && (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--ink-primary)]">
                      Extracted Table Preview (first {previewRows.length} of {allRows.length} rows)
                    </span>
                  </div>
                  {previewRows.length === 0 ? (
                    <p className="p-6 text-xs text-[var(--ink-secondary)]">
                      No text rows extracted from this PDF.
                    </p>
                  ) : (
                    <div className="overflow-x-auto max-h-[62dvh]">
                      <table className="w-full text-left border-collapse text-xs">
                        <tbody>
                          {previewRows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]/50"
                            >
                              {Array.from({ length: maxCols }, (_, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 text-[var(--ink-primary)] whitespace-nowrap max-w-[260px] truncate">
                                  {row[cIdx] ?? ''}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {!loading && mode === 'markdown' && (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--ink-primary)]">Structured Markdown Preview</span>
                    <Button variant="secondary" size="sm" onClick={() => void handleCopyMarkdown()}>
                      Copy Markdown
                    </Button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-[var(--ink-primary)] whitespace-pre-wrap break-words max-h-[62dvh] overflow-y-auto">
                    {combinedMarkdown || 'No extractable text found in this document.'}
                  </pre>
                </div>
              )}
            </>
          )
        }
        inspectorBody={
          <>
            <SegmentedControl
              ariaLabel="Export format category"
              columns={2}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'excel', label: 'Excel / CSV' },
                { value: 'markdown', label: 'Markdown' },
              ]}
            />

            {mode === 'excel' && (
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  Spreadsheet Format
                </span>
                <SegmentedControl
                  ariaLabel="Spreadsheet file format"
                  columns={2}
                  value={excelFormat}
                  onChange={setExcelFormat}
                  options={[
                    { value: 'xlsx', label: 'Excel (.xlsx)' },
                    { value: 'csv', label: 'CSV (.csv)' },
                  ]}
                />
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  In .xlsx mode, each PDF page is placed on its own worksheet tab for easy filtering.
                </p>
              </div>
            )}

            {mode === 'markdown' && (
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Headings are inferred from relative font sizes, bullet lists are normalized, and multi-column lines are formatted as Markdown table rows.
              </p>
            )}
          </>
        }
        inspectorFooter={
          mode === 'excel' ? (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={busy || loading || allRows.length === 0}
              onClick={() => void handleExportExcelOrCsv()}
            >
              <DownloadIcon className="w-4 h-4" />
              {busy ? 'Generating Spreadsheet...' : `Download .${excelFormat.toUpperCase()}`}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={loading || !combinedMarkdown.trim()}
              onClick={handleExportMarkdown}
            >
              <DownloadIcon className="w-4 h-4" />
              Download Markdown (.MD)
            </Button>
          )
        }
      />
    </>
  );
}
