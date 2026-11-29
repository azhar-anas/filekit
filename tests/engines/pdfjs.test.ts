import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { openPdfJs } from '../../src/engines/pdf/pdfjs';

async function makeValidPdfBytes(pageCount = 2): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Page ${i + 1}`, { x: 50, y: 780, size: 18 });
  }
  return doc.save();
}

describe('openPdfJs resilient PDF loading', () => {
  it('opens a valid PDF cleanly even when Web Worker execution is unavailable (fallback path)', async () => {
    const bytes = await makeValidPdfBytes(3);
    const pdfDoc = await openPdfJs(bytes);
    try {
      expect(pdfDoc.numPages).toBe(3);
      // Caller buffer must stay intact (not detached by worker transfer).
      expect(bytes.byteLength).toBeGreaterThan(0);
    } finally {
      await pdfDoc.destroy();
    }
  });

  it('opens a valid PDF passed as a File object', async () => {
    const bytes = await makeValidPdfBytes(2);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const file = new File([ab], 'sample.pdf', { type: 'application/pdf' });

    const pdfDoc = await openPdfJs(file);
    try {
      expect(pdfDoc.numPages).toBe(2);
    } finally {
      await pdfDoc.destroy();
    }
  });

  it('reports corrupted message only for genuinely invalid PDF bytes', async () => {
    const garbage = new TextEncoder().encode('definitely not a valid pdf document');
    await expect(openPdfJs(garbage)).rejects.toThrow('This PDF file appears corrupted or unsupported.');
  });
});
