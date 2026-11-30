import { useCallback, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { repairPdfWithQpdf } from '../../engines/pdf/qpdfClient';
import { triggerDownload } from '../../lib/download';
import { formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

export function RepairPdfTool() {
  const tool = getToolById('repair-pdf');
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<{
    blob: Blob;
    name: string;
    exitCode: number;
    warnings: string[];
  } | null>(null);

  const handleLoadFile = useCallback(
    (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      if (first.type !== 'application/pdf' && getExtension(first.name) !== 'pdf') {
        pushToast('Please select a PDF file to repair.', 'warning');
        return;
      }
      setFile(first);
      setErrorMsg(null);
      setReport(null);
    },
    [pushToast],
  );

  const handleRepair = async () => {
    if (!file || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setReport(null);
    try {
      const raw = await file.arrayBuffer();
      const res = await repairPdfWithQpdf(raw);
      const blob = new Blob([res.bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const name = `${getBaseName(file.name)}_repaired.pdf`;
      setReport({ blob, name, exitCode: res.exitCode, warnings: res.warnings });
      triggerDownload(blob, name);
      pushToast('PDF structure reconstructed and downloaded.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to recover this PDF file.';
      setErrorMsg(msg);
      pushToast('PDF repair could not recover this document.', 'error');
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
          if (e.target.files?.length) handleLoadFile(e.target.files);
          e.target.value = '';
        }}
      />

      <ToolWorkspace
        tool={tool}
        hasFiles={Boolean(file)}
        accept=".pdf,application/pdf"
        multiple={false}
        selectLabel="Select Damaged PDF"
        dropHelper="or drag and drop a broken or unreadable PDF to rebuild XREF tables locally"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle="PDF Structural Repair"
        inspectorSubtitle="Rebuilds XREF tables and object streams with QPDF WebAssembly"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    Source size: {formatBytes(file.size)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => changeInputRef.current?.click()}>
                    Change PDF
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setFile(null);
                      setErrorMsg(null);
                      setReport(null);
                    }}
                  >
                    Close
                  </Button>
                </div>
              </div>

              {busy && <ProgressBar percent={65} label="Reconstructing PDF XREF table in Web Worker..." />}

              {errorMsg && (
                <StatusBanner
                  tone="danger"
                  title="Document could not be repaired"
                  description={errorMsg}
                />
              )}

              {report && (
                <>
                  <StatusBanner
                    tone="success"
                    title={
                      report.exitCode === 3
                        ? 'PDF repaired with structural recoveries'
                        : 'PDF structure verified and rebuilt cleanly'
                    }
                    description={`${report.name}: ${formatBytes(file.size)} -> ${formatBytes(report.blob.size)}`}
                    action={
                      <Button variant="success" size="sm" onClick={() => triggerDownload(report.blob, report.name)}>
                        <DownloadIcon className="w-4 h-4" />
                        Download Repaired PDF
                      </Button>
                    }
                  />

                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                      Repair Diagnostics
                    </h2>
                    {report.warnings.length === 0 ? (
                      <p className="text-xs text-[var(--ink-secondary)]">
                        No structural warnings reported. Object streams and XREF table were rewritten cleanly.
                      </p>
                    ) : (
                      <pre className="text-[11px] font-mono bg-[var(--bg-subtle)] text-[var(--ink-primary)] p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">
                        {report.warnings.join('\n')}
                      </pre>
                    )}
                  </div>
                </>
              )}
            </>
          )
        }
        inspectorBody={
          <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
            <p className="font-bold text-[var(--ink-primary)]">What Repair PDF fixes:</p>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>Corrupted or missing cross-reference (XREF) tables</li>
              <li>Truncated trailers and mismatched stream lengths</li>
              <li>Malformed indirect object references rejected by strict PDF viewers</li>
            </ul>
            <p className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3">
              Severely overwritten or zeroed binary files cannot be reconstructed if page streams are missing.
            </p>
          </div>
        }
        inspectorFooter={
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !file} onClick={handleRepair}>
            {busy ? 'Repairing PDF...' : 'Repair & Rebuild PDF'}
          </Button>
        }
      />
    </>
  );
}
