import { Link } from 'react-router-dom';
import { ChevronLeftIcon } from '../components/icons/ToolIcons';

export function TermsPage() {
  return (
    <article className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="space-y-3 pb-6 border-b border-[var(--border-hairline)]">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
        >
          <ChevronLeftIcon className="w-3.5 h-3.5" />
          Back to Home
        </Link>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink-primary)]">
          Terms of Use
        </h1>
        <p className="text-xs font-medium text-[var(--ink-secondary)]">
          Last updated: December 2, 2026
        </p>
      </div>

      <div className="space-y-7 text-sm text-[var(--ink-secondary)] leading-relaxed">
        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            1. Overview
          </h2>
          <p>
            FileKit is a free, open-source web application created and maintained by Azhar Anas for everyday PDF, photo, and privacy tasks directly in your web browser. By using FileKit, you agree to these terms.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            2. Your Files &amp; Responsibility
          </h2>
          <p>
            All file processing runs locally on your own device. You retain full ownership and responsibility for every document, photo, or HTML snippet you load into FileKit.
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Only process, edit, or unlock documents that you own or have permission to modify.</li>
            <li>Keep backup copies of important original files before compressing, redacting, or editing them.</li>
            <li>Always review exported files before submitting them to official portals, clients, or legal workflows.</li>
          </ul>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            3. Security Tools, Passwords &amp; Redaction
          </h2>
          <p>
            Because FileKit runs strictly in your browser and never stores your data, forgotten passwords used in <strong className="text-[var(--ink-primary)]">Protect &amp; Unlock PDF</strong> (AES-256 encryption) cannot be reset or recovered.
          </p>
          <p>
            <strong className="text-[var(--ink-primary)]">Redact PDF</strong> permanently converts redacted pages to images so covered text cannot be selected, and <strong className="text-[var(--ink-primary)]">Clean Metadata</strong> strips standard EXIF/GPS and PDF metadata fields. Even so, you are responsible for verifying sensitive documents before distributing them.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            4. Local Device Limits
          </h2>
          <p>
            FileKit does not impose artificial server upload limits, because nothing is uploaded. Processing speed and maximum file size depend on your browser and device memory (RAM). Very large multi-hundred-page PDFs or huge image batches may run slower on mobile or low-memory devices.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            5. Open-Source License &amp; Libraries
          </h2>
          <p>
            FileKit&apos;s source code is released under the{' '}
            <a
              href="https://github.com/azhar-anas/filekit/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              MIT License
            </a>
            . Its local processing engines are built with open-source libraries including React, PDF.js, pdf-lib, QPDF WebAssembly, MediaPipe Tasks Vision, JSZip, SheetJS (xlsx), html2canvas-pro, diff, and Fontsource.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            6. Disclaimer of Warranties
          </h2>
          <p>
            FileKit is provided &quot;as is&quot;, without warranty of any kind, express or implied. To the maximum extent permitted by law, the author is not liable for any data loss, formatting differences, or damages resulting from the use of this application.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            7. Bug Reports &amp; Updates
          </h2>
          <p>
            Found a bug or unexpected output? Please report it on{' '}
            <a
              href="https://github.com/azhar-anas/filekit/issues/new"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              GitHub Issues
            </a>
            . These terms may be updated as FileKit evolves, with the revision date shown at the top of this page.
          </p>
        </section>
      </div>

      <div className="pt-6 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ink-secondary)]">
        <Link to="/" className="font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-text)] transition-colors">
          Return to all 24 tools
        </Link>
        <Link to="/privacy" className="font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-text)] transition-colors">
          Read Privacy Policy &rarr;
        </Link>
      </div>
    </article>
  );
}
