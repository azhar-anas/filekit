import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildPdfFromPreparedImages } from '../../src/engines/pdf/imagesToPdf';

const ONE_PIXEL_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

describe('imagesToPdf engine', () => {
  it('builds a merged A4 portrait PDF with expected page dimensions', async () => {
    const outputs = await buildPdfFromPreparedImages(
      [
        { name: 'scan1.png', bytes: ONE_PIXEL_PNG, mime: 'image/png', width: 800, height: 1200 },
        { name: 'scan2.png', bytes: ONE_PIXEL_PNG, mime: 'image/png', width: 1200, height: 800 },
      ],
      {
        mode: 'merge',
        outputFilename: 'bundle.pdf',
        pageSize: 'a4',
        orientation: 'auto',
        margin: 'small',
      },
    );

    expect(outputs).toHaveLength(1);
    expect(outputs[0].name).toBe('bundle.pdf');
    const doc = await PDFDocument.load(outputs[0].bytes);
    expect(doc.getPageCount()).toBe(2);
    // Page 1 is portrait A4 (~595 x 842), Page 2 auto-flips to landscape A4 (~842 x 595).
    expect(Math.round(doc.getPage(0).getWidth())).toBe(595);
    expect(Math.round(doc.getPage(0).getHeight())).toBe(842);
    expect(Math.round(doc.getPage(1).getWidth())).toBe(842);
    expect(Math.round(doc.getPage(1).getHeight())).toBe(595);
  });

  it('builds separate fit-to-image PDFs when mode is separate', async () => {
    const outputs = await buildPdfFromPreparedImages(
      [
        { name: 'a.png', bytes: ONE_PIXEL_PNG, mime: 'image/png', width: 600, height: 400 },
        { name: 'b.png', bytes: ONE_PIXEL_PNG, mime: 'image/png', width: 500, height: 700 },
      ],
      {
        mode: 'separate',
        outputFilename: 'ignored.pdf',
        pageSize: 'fit',
        orientation: 'portrait',
        margin: 'none',
      },
    );

    expect(outputs).toHaveLength(2);
    expect(outputs[0].name).toBe('a.pdf');
    expect(outputs[1].name).toBe('b.pdf');
    const docA = await PDFDocument.load(outputs[0].bytes);
    expect(Math.round(docA.getPage(0).getWidth())).toBe(450);
    expect(Math.round(docA.getPage(0).getHeight())).toBe(300);
  });
});
