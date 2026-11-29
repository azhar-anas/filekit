import { PDFDocument } from 'pdf-lib';
import { ensureExtension, getBaseName, yieldToMainThread } from '../../lib/format';
import { canvasToBlob, loadImageFromUrl, renderToCanvas } from '../image/canvas';

export type PdfPageSizeOption = 'a4' | 'letter' | 'fit';
export type PdfOrientationOption = 'portrait' | 'landscape' | 'auto';
export type PdfMarginOption = 'none' | 'small' | 'large';
export type ImagePdfQualityOption = 'high' | 'medium' | 'light';

export interface PreparedPdfImage {
  name: string;
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
}

export interface BuildImagesPdfOptions {
  mode: 'merge' | 'separate';
  outputFilename: string;
  pageSize: PdfPageSizeOption;
  orientation: PdfOrientationOption;
  margin: PdfMarginOption;
}

const PAPER_POINTS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGIN_POINTS: Record<PdfMarginOption, number> = {
  none: 0,
  small: 24,
  large: 54,
};

async function appendImagePage(
  doc: PDFDocument,
  image: PreparedPdfImage,
  options: BuildImagesPdfOptions,
): Promise<void> {
  const embedded =
    image.mime === 'image/png' ? await doc.embedPng(image.bytes) : await doc.embedJpg(image.bytes);

  const marginPt = MARGIN_POINTS[options.margin];
  let pageW: number;
  let pageH: number;

  if (options.pageSize === 'fit') {
    // Convert pixel dimensions at 96 DPI into PDF 72 DPI points.
    const ptW = Math.max(72, image.width * 0.75);
    const ptH = Math.max(72, image.height * 0.75);
    pageW = ptW + marginPt * 2;
    pageH = ptH + marginPt * 2;
  } else {
    const [baseW, baseH] = PAPER_POINTS[options.pageSize];
    const isLandscape =
      options.orientation === 'landscape' ||
      (options.orientation === 'auto' && image.width > image.height);
    pageW = isLandscape ? baseH : baseW;
    pageH = isLandscape ? baseW : baseH;
  }

  const page = doc.addPage([pageW, pageH]);
  const availW = Math.max(10, pageW - marginPt * 2);
  const availH = Math.max(10, pageH - marginPt * 2);
  const scale = Math.min(availW / image.width, availH / image.height);
  const drawW = image.width * scale;
  const drawH = image.height * scale;

  page.drawImage(embedded, {
    x: (pageW - drawW) / 2,
    y: (pageH - drawH) / 2,
    width: drawW,
    height: drawH,
  });
}

export async function buildPdfFromPreparedImages(
  images: PreparedPdfImage[],
  options: BuildImagesPdfOptions,
): Promise<Array<{ name: string; bytes: Uint8Array; pageCount: number }>> {
  if (images.length === 0) return [];

  if (options.mode === 'merge') {
    const doc = await PDFDocument.create();
    for (const img of images) {
      await appendImagePage(doc, img, options);
    }
    const bytes = await doc.save({ useObjectStreams: true });
    return [
      {
        name: ensureExtension(options.outputFilename, 'pdf', 'filekit-images.pdf'),
        bytes,
        pageCount: images.length,
      },
    ];
  }

  const results: Array<{ name: string; bytes: Uint8Array; pageCount: number }> = [];
  for (const img of images) {
    const doc = await PDFDocument.create();
    await appendImagePage(doc, img, options);
    const bytes = await doc.save({ useObjectStreams: true });
    results.push({
      name: `${getBaseName(img.name)}.pdf`,
      bytes,
      pageCount: 1,
    });
  }
  return results;
}

export interface ImageSourceItem {
  name: string;
  url: string;
  rotation: number;
}

export async function convertImagesToPdf(
  items: ImageSourceItem[],
  options: BuildImagesPdfOptions & { quality: ImagePdfQualityOption },
  onProgress?: (pct: number, message: string) => void,
): Promise<Array<{ name: string; blob: Blob; pageCount: number }>> {
  const qualityMap: Record<ImagePdfQualityOption, { q: number; maxDim: number }> = {
    high: { q: 0.9, maxDim: 3200 },
    medium: { q: 0.76, maxDim: 2200 },
    light: { q: 0.56, maxDim: 1500 },
  };
  const cfg = qualityMap[options.quality];
  const prepared: PreparedPdfImage[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    onProgress?.(Math.round(((i + 0.5) / items.length) * 80), `Preparing image ${i + 1} of ${items.length}...`);
    await yieldToMainThread();

    const img = await loadImageFromUrl(item.url);
    const canvas = renderToCanvas(img, {
      rotation: item.rotation,
      maxDim: cfg.maxDim,
      fillBg: '#FFFFFF',
    });
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', cfg.q);
    const bytes = new Uint8Array(await jpegBlob.arrayBuffer());
    prepared.push({
      name: item.name,
      bytes,
      mime: 'image/jpeg',
      width: canvas.width,
      height: canvas.height,
    });
  }

  onProgress?.(90, 'Assembling PDF document...');
  await yieldToMainThread();
  const built = await buildPdfFromPreparedImages(prepared, options);
  onProgress?.(100, 'Complete');

  return built.map((entry) => ({
    name: entry.name,
    blob: new Blob([entry.bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    pageCount: entry.pageCount,
  }));
}
