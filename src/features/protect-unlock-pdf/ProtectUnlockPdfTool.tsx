import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { DownloadIcon, LockIcon } from '../../components/icons/ToolIcons';
import { ToolWorkspace } from '../../components/layout/ToolWorkspace';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { useToast } from '../../components/ui/ToastContext';
import { protectPdfWithQpdf, unlockPdfWithQpdf } from '../../engines/pdf/qpdfClient';
import { triggerDownload } from '../../lib/download';
import { formatBytes, getBaseName, getExtension } from '../../lib/format';
import { getToolById } from '../../types/tools';

type SecurityMode = 'protect' | 'unlock';

export function ProtectUnlockPdfTool() {
  const tool = getToolById('protect-unlock-pdf');
  const location = useLocation();
  const { pushToast } = useToast();
  const changeInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<SecurityMode>(
    location.pathname === '/unlock-pdf' ? 'unlock' : 'protect',
  );
  const [file, setFile] = useState<File | null>(null);
  const [userPassword, setUserPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [allowPrint, setAllowPrint] = useState(true);
  const [allowModify, setAllowModify] = useState(false);
  const [allowExtract, setAllowExtract] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; label: string } | null>(null);

  useEffect(() => {
    if (location.pathname === '/unlock-pdf') setMode('unlock');
    else if (location.pathname === '/protect-pdf') setMode('protect');
  }, [location.pathname]);

  const handleLoadFile = useCallback(
    (incoming: FileList | File[]) => {
      const first = Array.from(incoming || [])[0];
      if (!first) return;
      if (first.type !== 'application/pdf' && getExtension(first.name) !== 'pdf') {
        pushToast('Please select a valid PDF file.', 'warning');
        return;
      }
      setFile(first);
      setErrorMsg(null);
      setResult(null);
    },
    [pushToast],
  );

  const handleRun = async () => {
    if (!file || busy) return;
    setErrorMsg(null);
    setResult(null);

    if (mode === 'protect') {
      if (!userPassword.trim()) {
        setErrorMsg('Enter a password to encrypt this PDF.');
        return;
      }
      if (userPassword !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    } else if (!userPassword) {
      setErrorMsg('Enter the current PDF password to unlock it.');
      return;
    }

    setBusy(true);
    try {
      const raw = await file.arrayBuffer();
      if (mode === 'protect') {
        const res = await protectPdfWithQpdf(raw, {
          userPassword,
          ownerPassword: ownerPassword.trim() || undefined,
          allowPrint,
          allowModify,
          allowExtract,
        });
        const blob = new Blob([res.bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        const name = `${getBaseName(file.name)}_protected.pdf`;
        setResult({ blob, name, label: 'Encrypted with AES-256 locally' });
        triggerDownload(blob, name);
        pushToast('PDF encrypted with AES-256.', 'success');
      } else {
        const res = await unlockPdfWithQpdf(raw, userPassword);
        const blob = new Blob([res.bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        const name = `${getBaseName(file.name)}_unlocked.pdf`;
        setResult({ blob, name, label: 'Password protection removed locally' });
        triggerDownload(blob, name);
        pushToast('PDF unlocked and downloaded.', 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operation failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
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
        selectLabel="Select PDF File"
        dropHelper="or drag and drop a PDF document to encrypt with AES-256 or unlock"
        formats={['PDF']}
        onFilesAdded={handleLoadFile}
        inspectorTitle={mode === 'protect' ? 'Encrypt PDF (AES-256)' : 'Unlock PDF'}
        inspectorSubtitle="Runs QPDF WebAssembly inside a local Web Worker"
        stage={
          file && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold text-[var(--ink-primary)] truncate">
                    {file.name}
                  </h1>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    {formatBytes(file.size)} · Ready for {mode === 'protect' ? 'AES-256 encryption' : 'password removal'}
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
                      setResult(null);
                    }}
                  >
                    Close
                  </Button>
                </div>
              </div>

              {busy && (
                <ProgressBar
                  percent={68}
                  label={mode === 'protect' ? 'Encrypting with QPDF AES-256 in Web Worker...' : 'Decrypting PDF in Web Worker...'}
                />
              )}

              {errorMsg && <StatusBanner tone="danger" title="Action failed" description={errorMsg} />}

              {result && (
                <StatusBanner
                  tone="success"
                  title={result.label}
                  description={`${result.name} (${formatBytes(result.blob.size)})`}
                  action={
                    <Button variant="success" size="sm" onClick={() => triggerDownload(result.blob, result.name)}>
                      <DownloadIcon className="w-4 h-4" />
                      Download Again
                    </Button>
                  }
                />
              )}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-soft-text)] flex items-center justify-center shrink-0">
                    <LockIcon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--ink-primary)] truncate">{file.name}</p>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                      {mode === 'protect'
                        ? 'AES-256 encryption protects your document with a strong key before sharing.'
                        : 'Provide the document password to generate a decrypted, unrestricted copy.'}
                    </p>
                  </div>
                </div>
              </div>
            </>
          )
        }
        inspectorBody={
          <>
            <SegmentedControl
              ariaLabel="PDF security mode"
              columns={2}
              value={mode}
              onChange={(m) => {
                setMode(m);
                setErrorMsg(null);
                setResult(null);
              }}
              options={[
                { value: 'protect', label: 'Protect' },
                { value: 'unlock', label: 'Unlock' },
              ]}
            />

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="pdfUserPass" className="text-xs font-bold text-[var(--ink-primary)]">
                    {mode === 'protect' ? 'Open Password' : 'Current Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {showPass ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  id="pdfUserPass"
                  type={showPass ? 'text' : 'password'}
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder={mode === 'protect' ? 'Enter strong password' : 'Enter PDF password'}
                  className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
                />
              </div>

              {mode === 'protect' && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="pdfConfirmPass" className="text-xs font-bold text-[var(--ink-primary)]">
                      Confirm Password
                    </label>
                    <input
                      id="pdfConfirmPass"
                      type={showPass ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full min-h-[42px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="pdfOwnerPass" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Owner Password (Optional)
                    </label>
                    <input
                      id="pdfOwnerPass"
                      type={showPass ? 'text' : 'password'}
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Defaults to open password"
                      className="w-full min-h-[40px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-primary)]"
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2.5 text-xs">
                    <span className="block font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                      Document Permissions
                    </span>
                    <label className="flex items-center gap-2 text-[var(--ink-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowPrint}
                        onChange={(e) => setAllowPrint(e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                      />
                      Allow printing
                    </label>
                    <label className="flex items-center gap-2 text-[var(--ink-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowExtract}
                        onChange={(e) => setAllowExtract(e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                      />
                      Allow text &amp; image copying
                    </label>
                    <label className="flex items-center gap-2 text-[var(--ink-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowModify}
                        onChange={(e) => setAllowModify(e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                      />
                      Allow document modifications
                    </label>
                  </div>
                </>
              )}
            </div>
          </>
        }
        inspectorFooter={
          <Button variant="primary" size="lg" className="w-full" disabled={busy || !file} onClick={handleRun}>
            {busy
              ? mode === 'protect'
                ? 'Encrypting PDF...'
                : 'Unlocking PDF...'
              : mode === 'protect'
                ? 'Protect PDF (AES-256)'
                : 'Unlock PDF'}
          </Button>
        }
      />
    </>
  );
}
