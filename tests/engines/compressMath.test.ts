import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  COMPRESS_LEVELS,
  normalizeMonotonicEstimates,
  resolveCompressionMime,
  searchQualityForTargetSize,
} from '../../src/engines/image/compressImage';
import { compressPdfLossless } from '../../src/engines/pdf/compressPdf';

describe('compressImage and compressPdf math and policies', () => {
  it('uses crisp non-aggressive PDF raster presets at Low and monotonic progression through Extreme', () => {
    const { low, medium, high, extreme } = COMPRESS_LEVELS;
    expect(low.pdfScale).toBeGreaterThanOrEqual(2.0);
    expect(low.pdfQuality).toBeGreaterThanOrEqual(0.85);
    expect(low.pdfScale).toBeGreaterThan(medium.pdfScale);
    expect(medium.pdfScale).toBeGreaterThan(high.pdfScale);
    expect(high.pdfScale).toBeGreaterThan(extreme.pdfScale);
    expect(extreme.pdfScale).toBeGreaterThanOrEqual(1.0);

    expect(low.pdfImgMaxDim).toBeGreaterThan(medium.pdfImgMaxDim);
    expect(medium.pdfImgMaxDim).toBeGreaterThan(high.pdfImgMaxDim);
    expect(high.pdfImgMaxDim).toBeGreaterThan(extreme.pdfImgMaxDim);
    expect(low.pdfImgQuality).toBeGreaterThan(medium.pdfImgQuality);
    expect(medium.pdfImgQuality).toBeGreaterThan(high.pdfImgQuality);
    expect(high.pdfImgQuality).toBeGreaterThan(extreme.pdfImgQuality);
  });

  it('compressPdfLossless responds to High/Extreme cleanup and preserves valid PDF pages', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    // Inject a large uncompressed XMP metadata stream to simulate real editor bloat.
    const xmpText = `<x:xmpmeta>${'FileKitMetadataBloat '.repeat(800)}</x:xmpmeta>`;
    const xmpStream = doc.context.stream(xmpText, {
      Type: PDFName.of('Metadata'),
      Subtype: PDFName.of('XML'),
    });
    const xmpRef = doc.context.register(xmpStream);
    doc.catalog.set(PDFName.of('Metadata'), xmpRef);
    const rawBytes = await doc.save({ useObjectStreams: false });
    const ab = rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength) as ArrayBuffer;
    const file = new File([ab], 'bloated.pdf', { type: 'application/pdf' });

    const resLow = await compressPdfLossless(file, 'low', false);
    const resHigh = await compressPdfLossless(file, 'high', false);
    expect(resHigh.keptOriginal).toBe(false);
    expect(resHigh.size).toBeLessThan(file.size);
    expect(resHigh.size).toBeLessThan(resLow.size);
    expect(resHigh.pageCount).toBe(1);
  });

  it('enforces monotonic estimates low >= medium >= high >= extreme and clamps to original size', () => {
    const est = normalizeMonotonicEstimates(
      { low: 900_000, medium: 950_000, high: 400_000, extreme: 500_000 },
      800_000,
      false,
    );
    expect(est.low).toBeLessThanOrEqual(800_000);
    expect(est.medium).toBeLessThanOrEqual(est.low);
    expect(est.high).toBeLessThanOrEqual(est.medium);
    expect(est.extreme).toBeLessThanOrEqual(est.high);
  });

  it('chooses JPG for opaque PNG/BMP and falls back cleanly when WebP encoding is unavailable or Portal-Safe is enabled', () => {
    expect(resolveCompressionMime({ hasAlpha: false, webpSupported: true, portalSafeOnly: false })).toBe('image/jpeg');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: true, portalSafeOnly: false })).toBe('image/webp');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: false, portalSafeOnly: false })).toBe('image/png');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: true, portalSafeOnly: true })).toBe('image/png');
  });

  it('binary-searches quality to fit under target size and flags when minimum floor cannot meet tiny ceiling', async () => {
    // Simulated monotonic encoder: byte size = 50_000 + quality * 450_000.
    const encodeAt = async (q: number) => new Blob([new Uint8Array(Math.round(50_000 + q * 450_000))]);

    const hit = await searchQualityForTargetSize(encodeAt, 200_000);
    expect(hit.blob.size).toBeLessThanOrEqual(200_000);
    expect(hit.blob.size).toBeGreaterThan(170_000);
    expect(hit.reachedFloor).toBe(false);

    const floor = await searchQualityForTargetSize(encodeAt, 20_000);
    expect(floor.reachedFloor).toBe(true);
    expect(floor.quality).toBe(0.14);
    expect(floor.blob.size).toBe(113_000);
  });
});
