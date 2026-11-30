export const DEFAULT_HTML_SNIPPET = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 36px; background: #ffffff; color: #111827; }
    .header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #c81e1e; padding-bottom: 14px; margin-bottom: 24px; }
    .title { font-size: 24px; font-weight: 800; margin: 0; }
    .badge { font-size: 12px; font-weight: 700; color: #c81e1e; background: #fef2f2; padding: 4px 10px; border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
    th { background: #f9fafb; font-weight: 700; }
    .total { text-align: right; font-size: 16px; font-weight: 800; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="title">Project Summary</h1>
    <span class="badge">LOCAL RENDER</span>
  </div>
  <p>Edit this HTML or upload a local <strong>.html</strong> file to render completely inside your browser.</p>
  <table>
    <thead>
      <tr><th>Item</th><th>Status</th><th>Notes</th></tr>
    </thead>
    <tbody>
      <tr><td>Design Review</td><td>Approved</td><td>Zero external requests</td></tr>
      <tr><td>Document Export</td><td>Ready</td><td>Rendered via local Canvas</td></tr>
    </tbody>
  </table>
  <p class="total">Prepared locally with FileKit</p>
</body>
</html>`;

/**
 * Strip executable scripts, embedded frames, inline event handlers, and remote
 * network URLs so user HTML renders strictly locally inside a sandboxed preview.
 */
export function sanitizeLocalHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml || '', 'text/html');

  doc.querySelectorAll('script, iframe, object, embed, meta[http-equiv="refresh"], base').forEach((el) => {
    el.remove();
  });

  doc.querySelectorAll('link').forEach((link) => {
    const href = (link.getAttribute('href') || '').trim().toLowerCase();
    if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('//')) {
      link.remove();
    }
  });

  doc.querySelectorAll('style').forEach((styleEl) => {
    if (styleEl.textContent) {
      styleEl.textContent = styleEl.textContent
        .replace(/@import\s+[^;]+;/gi, '')
        .replace(/url\(\s*['"]?\s*(?:https?:|\/\/)[^)]+\)/gi, 'none');
    }
  });

  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (name === 'src' || name === 'href' || name === 'xlink:href' || name === 'poster') &&
        (val.startsWith('javascript:') ||
          val.startsWith('http://') ||
          val.startsWith('https://') ||
          val.startsWith('//'))
      ) {
        el.removeAttribute(attr.name);
      }
      if (name === 'style' && /url\(\s*['"]?\s*(?:https?:|\/\/)/i.test(attr.value)) {
        el.setAttribute(
          'style',
          attr.value.replace(/url\(\s*['"]?\s*(?:https?:|\/\/)[^)]+\)/gi, 'none'),
        );
      }
    }
  });

  const head = doc.head || doc.querySelector('head');
  if (head) {
    const cspMeta = doc.createElement('meta');
    cspMeta.setAttribute('http-equiv', 'Content-Security-Policy');
    cspMeta.setAttribute(
      'content',
      "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;",
    );
    head.prepend(cspMeta);
  }

  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

export async function renderHtmlToCanvas(
  rawHtml: string,
  options: { width: number; scale: number; backgroundColor?: string },
): Promise<HTMLCanvasElement> {
  const sanitized = sanitizeLocalHtml(rawHtml);
  const { default: html2canvas } = await import('html2canvas-pro');

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${Math.max(320, options.width)}px`;
  iframe.style.height = '100px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) {
      throw new Error('HTML preview document is unavailable.');
    }

    doc.open();
    doc.write(sanitized);
    doc.close();

    // Let layout settle before measuring and capturing canvas.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));

    if (!doc.body) {
      throw new Error('HTML preview document body is unavailable.');
    }

    const contentHeight = Math.max(
      240,
      doc.documentElement.scrollHeight,
      doc.body.scrollHeight,
    );
    iframe.style.height = `${contentHeight}px`;

    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

    const rendered = await html2canvas(doc.documentElement, {
      width: Math.max(320, options.width),
      height: contentHeight,
      windowWidth: Math.max(320, options.width),
      windowHeight: contentHeight,
      scale: Math.max(1, Math.min(3, options.scale)),
      backgroundColor: options.backgroundColor ?? '#FFFFFF',
      useCORS: false,
      allowTaint: false,
      logging: false,
    });

    // Copy into a main-document canvas so canvas.toBlob() works reliably after the offscreen iframe is removed.
    const output = document.createElement('canvas');
    output.width = rendered.width;
    output.height = rendered.height;
    const outCtx = output.getContext('2d');
    if (outCtx) {
      outCtx.drawImage(rendered, 0, 0);
    }
    return output;
  } finally {
    iframe.remove();
  }
}
