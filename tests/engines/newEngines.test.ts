import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { sanitizeLocalHtml } from '../../src/engines/html/renderHtml';
import { buildRowsAndMarkdownFromItems, rowsToCsv } from '../../src/engines/pdf/extractText';
import { cropAndRotatePdfBytes } from '../../src/engines/pdf/pdfLib';
import { resolveToolByPathname, searchTools } from '../../src/types/tools';

describe('New engines and bilingual tool search', () => {
  it('reconstructs tabular rows, headings, and RFC-4180 CSV from positioned PDF text items', () => {
    const built = buildRowsAndMarkdownFromItems([
      { text: 'Quarterly Report', x: 40, y: 760, width: 180, fontSize: 22 },
      { text: 'Summary', x: 40, y: 720, width: 90, fontSize: 15 },
      { text: 'Item', x: 40, y: 680, width: 30, fontSize: 11 },
      { text: 'Qty', x: 180, y: 680, width: 25, fontSize: 11 },
      { text: 'Price', x: 300, y: 680, width: 35, fontSize: 11 },
      { text: 'Widget, Pro', x: 40, y: 660, width: 70, fontSize: 11 },
      { text: '4', x: 180, y: 660, width: 10, fontSize: 11 },
      { text: '$20', x: 300, y: 660, width: 25, fontSize: 11 },
    ]);

    expect(built.rows).toEqual([
      ['Quarterly Report'],
      ['Summary'],
      ['Item', 'Qty', 'Price'],
      ['Widget, Pro', '4', '$20'],
    ]);
    expect(built.markdown).toContain('# Quarterly Report');
    expect(built.markdown).toContain('## Summary');
    expect(built.markdown).toContain('| Item | Qty | Price |');

    const csv = rowsToCsv(built.rows);
    expect(csv).toContain('"Widget, Pro",4,$20');
  });

  it('sanitizes scripts, event handlers, and external URLs from local HTML', () => {
    const dirty = `<!doctype html>
<html>
<head>
  <link rel="stylesheet" href="https://evil.example/a.css" />
  <style>@import url("https://evil.example/b.css"); .box { background: url(https://evil.example/bg.png); color: #111; }</style>
</head>
<body>
  <script>alert("xss")</script>
  <iframe src="https://evil.example"></iframe>
  <a href="javascript:alert(1)" onclick="steal()">Safe Text</a>
  <img src="https://evil.example/track.png" alt="tracker" />
</body>
</html>`;

    const clean = sanitizeLocalHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('https://evil.example');
    expect(clean).toContain('Safe Text');
  });

  it('crops and rotates PDF pages via pdf-lib CropBox, MediaBox, and Rotation', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([600, 800]);
    const inputBytes = await doc.save();

    const outputBytes = await cropAndRotatePdfBytes(inputBytes, [
      {
        pageNumber: 1,
        crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
        rotationDelta: 90,
      },
    ]);

    const parsed = await PDFDocument.load(outputBytes);
    const page = parsed.getPage(0);
    const box = page.getCropBox();
    expect(Math.round(box.width)).toBe(300);
    expect(Math.round(box.height)).toBe(400);
    expect(page.getRotation().angle).toBe(90);
  });

  it('matches bilingual English and Indonesian tool search synonyms and resolves legacy aliases', () => {
    expect(searchTools('kompres').some((t) => t.id === 'compress')).toBe(true);
    expect(searchTools('kunci').some((t) => t.id === 'protect-unlock-pdf')).toBe(true);
    expect(searchTools('buka').some((t) => t.id === 'protect-unlock-pdf')).toBe(true);
    expect(searchTools('sensor').some((t) => t.id === 'blur-face')).toBe(true);
    expect(searchTools('nik').some((t) => t.id === 'redact-pdf')).toBe(true);
    expect(searchTools('tabel').some((t) => t.id === 'pdf-to-excel-md')).toBe(true);
    expect(searchTools('bandingkan').some((t) => t.id === 'compare-pdf')).toBe(true);
    expect(searchTools('putar').some((t) => t.id === 'crop-resize')).toBe(true);

    expect(resolveToolByPathname('/compress')?.id).toBe('compress');
    expect(resolveToolByPathname('/clean-metadata')?.id).toBe('clean-metadata');
    expect(resolveToolByPathname('/tools/split-pdf')?.id).toBe('split-organize');
    expect(resolveToolByPathname('/tools/organize-pdf')?.id).toBe('split-organize');
  });
});
