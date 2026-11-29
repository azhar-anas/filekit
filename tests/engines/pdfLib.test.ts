import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  inspectPdfInfo,
  mergePdfBytes,
  openPdfLib,
  organizePdfBytes,
  signPdfBytes,
  splitPdfBytes,
  stampPdfBytes,
  stripPdfMetadataBytes,
} from '../../src/engines/pdf/pdfLib';

// Valid 1x1 red PNG bytes for lossless pdf-lib signature embedding test.
const ONE_PIXEL_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

async function makeSamplePdf(pageSizes: Array<[number, number]>, metadata?: { title?: string; author?: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  if (metadata?.title) doc.setTitle(metadata.title);
  if (metadata?.author) doc.setAuthor(metadata.author);
  doc.setCreator('FileKit Test Creator');
  for (const [w, h] of pageSizes) {
    doc.addPage([w, h]);
  }
  return doc.save();
}

describe('pdfLib engine', () => {
  it('merges multiple PDFs losslessly while preserving page counts and exact page dimensions', async () => {
    const a = await makeSamplePdf([[595, 842], [400, 600]]);
    const b = await makeSamplePdf([[612, 792]]);

    const merged = await mergePdfBytes([a, b]);
    const loaded = await PDFDocument.load(merged);
    expect(loaded.getPageCount()).toBe(3);
    expect(loaded.getPage(0).getSize()).toEqual({ width: 595, height: 842 });
    expect(loaded.getPage(1).getSize()).toEqual({ width: 400, height: 600 });
    expect(loaded.getPage(2).getSize()).toEqual({ width: 612, height: 792 });
  });

  it('splits a PDF into multiple page groups', async () => {
    const src = await makeSamplePdf([[300, 400], [400, 500], [500, 600], [600, 700]]);
    const parts = await splitPdfBytes(src, [
      { name: 'part1.pdf', pages: [1, 3] },
      { name: 'part2.pdf', pages: [2, 4] },
    ]);

    expect(parts).toHaveLength(2);
    const p1 = await PDFDocument.load(parts[0].bytes);
    const p2 = await PDFDocument.load(parts[1].bytes);
    expect(p1.getPageCount()).toBe(2);
    expect(p1.getPage(1).getSize()).toEqual({ width: 500, height: 600 });
    expect(p2.getPageCount()).toBe(2);
    expect(p2.getPage(0).getSize()).toEqual({ width: 400, height: 500 });
  });

  it('organizes pages by reordering, rotating, and deleting', async () => {
    const src = await makeSamplePdf([[300, 400], [500, 600], [700, 800]]);
    const organized = await organizePdfBytes(src, [
      { originalPage: 3, rotationDelta: 90 },
      { originalPage: 1, rotationDelta: 180 },
    ]);

    const doc = await PDFDocument.load(organized);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 700, height: 800 });
    expect(doc.getPage(0).getRotation().angle).toBe(90);
    expect(doc.getPage(1).getRotation().angle).toBe(180);
  });

  it('stamps text watermarks and page numbers onto all pages', async () => {
    const src = await makeSamplePdf([[595, 842], [595, 842]]);
    const stamped = await stampPdfBytes(
      src,
      { enabled: true, text: 'CONFIDENTIAL', opacity: 35, fontSize: 48, angle: 45, color: '#C81E1E' },
      { enabled: true, position: 'bottom-center', format: 'page-of', startNumber: 1 },
    );

    const doc = await PDFDocument.load(stamped);
    expect(doc.getPageCount()).toBe(2);
    expect(stamped.byteLength).toBeGreaterThan(src.byteLength);
  });

  it('embeds PNG signatures onto specified pages with normalized coordinates', async () => {
    const src = await makeSamplePdf([[595, 842], [595, 842]]);
    const signed = await signPdfBytes(src, [
      { pageNumber: 2, pngBytes: ONE_PIXEL_PNG, xRatio: 0.5, yRatio: 0.7, widthRatio: 0.25, heightRatio: 0.1 },
    ]);
    const doc = await PDFDocument.load(signed);
    expect(doc.getPageCount()).toBe(2);
    expect(signed.byteLength).toBeGreaterThan(src.byteLength);
  });

  it('inspects and clears PDF metadata fields losslessly', async () => {
    const src = await makeSamplePdf([[595, 842]], { title: 'Private Offer', author: 'Azhar' });
    const before = await inspectPdfInfo(src);
    expect(before.hasMetadata).toBe(true);
    expect(before.fields.some((f) => f.label === 'Author' && f.value === 'Azhar')).toBe(true);

    const cleaned = await stripPdfMetadataBytes(src);
    const after = await inspectPdfInfo(cleaned);
    expect(after.fields.some((f) => f.label === 'Author' && f.value)).toBe(false);
    expect(after.fields.some((f) => f.label === 'Title' && f.value)).toBe(false);
  });

  it('throws a friendly error on corrupted PDF bytes', async () => {
    const bad = new TextEncoder().encode('not-a-pdf-file');
    await expect(openPdfLib(bad)).rejects.toThrow(/parse|corrupted|invalid/i);
  });
});
