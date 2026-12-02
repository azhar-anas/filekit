import { Link } from 'react-router-dom';
import { ChevronLeftIcon } from '../components/icons/ToolIcons';

export function PrivacyPage() {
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
          Privacy Policy
        </h1>
        <p className="text-xs font-medium text-[var(--ink-secondary)]">
          Last updated: December 2, 2026
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
        <p className="text-sm font-bold text-[var(--ink-primary)]">
          Short version: your files never leave your device.
        </p>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          FileKit runs all 24 PDF and photo tools locally inside your browser using JavaScript, HTML5 Canvas, Web Workers, and WebAssembly. FileKit has no file upload server, no user accounts, and no document database.
        </p>
      </div>

      <div className="space-y-7 text-sm text-[var(--ink-secondary)] leading-relaxed">
        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            1. Local File Processing &amp; Memory
          </h2>
          <p>
            When you drop or select a PDF, photo, or HTML file in FileKit, the browser reads it directly into temporary memory on your own computer or phone. Compression, merging, encryption, redaction, face detection, and format conversion all execute locally without transmitting file contents over the network.
          </p>
          <p>
            Processed outputs remain only in browser memory while your tab is open and are cleared when you remove items, clear the queue, reload, or close the tab. You can inspect your browser&apos;s Network tab while using any tool to verify that zero file bytes are uploaded.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            2. Browser Storage, Cookies &amp; Tracking
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-[var(--ink-primary)]">Cookies:</strong> FileKit does not set tracking, advertising, or session cookies.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">Local Storage:</strong> FileKit stores a single preference key (<code className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-xs font-mono text-[var(--ink-primary)]">filekit-theme</code>) in <code className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-xs font-mono text-[var(--ink-primary)]">localStorage</code> solely to remember your Light or Dark mode selection.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">Analytics:</strong> FileKit does not embed third-party analytics scripts, ad pixels, or behavioral telemetry.
            </li>
            <li>
              <strong className="text-[var(--ink-primary)]">Static Asset Caching:</strong> Your browser may cache static application files (scripts, self-hosted fonts, WebAssembly modules, and the local BlazeFace face-detection model) using standard HTTP caching so repeat visits load faster.
            </li>
          </ul>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            3. Camera Permission (Scan to PDF)
          </h2>
          <p>
            FileKit only requests camera permission (<code className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-xs font-mono text-[var(--ink-primary)]">getUserMedia</code>, video only and never audio) if you explicitly click to open your camera inside the <strong className="text-[var(--ink-primary)]">Scan to PDF</strong> tool. Captured frames stay strictly in local browser memory, and the camera stream stops immediately when you stop capturing or leave the tool.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            4. Self-Hosted Assets &amp; Cloudflare Hosting
          </h2>
          <p>
            All fonts, PDF workers, QPDF WebAssembly binaries, and the MediaPipe BlazeFace face-detection model are self-hosted on FileKit&apos;s own domain with zero external runtime CDNs.
          </p>
          <p>
            The static web application itself is served via <strong className="text-[var(--ink-primary)]">Cloudflare Workers Static Assets</strong>. As with any website on the internet, Cloudflare&apos;s edge network may transiently process standard HTTP connection metadata (such as IP address, user-agent, and requested static asset URLs) to deliver the app and protect against network abuse. Your personal files and document contents are never sent to Cloudflare.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            5. External Links &amp; Contact
          </h2>
          <p>
            The footer contains optional links to external sites (GitHub, LinkedIn, Instagram, and GitHub Issues for bug reports). Those services operate under their own privacy policies. If you have questions or want to report a privacy or security concern, please open an issue on{' '}
            <a
              href="https://github.com/azhar-anas/filekit/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              GitHub Issues
            </a>
            .
          </p>
        </section>
      </div>

      <div className="pt-6 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ink-secondary)]">
        <Link to="/" className="font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-text)] transition-colors">
          Return to all 24 tools
        </Link>
        <Link to="/terms" className="font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-text)] transition-colors">
          Read Terms of Use &rarr;
        </Link>
      </div>
    </article>
  );
}
