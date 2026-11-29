import { PDFDocument } from 'pdf-lib';
import { getBaseName, yieldToMainThread } from '../../lib/format';
import { canvasToBlob } from '../image/canvas';
import {
  COMPRESS_LEVELS,
  LEVEL_KEYS,
  type CompressLevel,
  type LevelEstimates,
} from '../image/compressImage';
import { openPdfJs, renderPageToCanvas } from './pdfjs';
import { openPdfLib } from './pdfLib';

export interface PdfAnalysisResult {
  pageCount: number;
  thumbnailUrl: string;
  baseEstimates: LevelEstimates;
}

export async function analyzePdfEstimates(file: File): Promise<PdfAnalysisResult> {
  const pdfDoc = await openPdfJs(file);
  try {
    const pageCount = pdfDoc.numPages;
    const page1 = await pdfDoc.getPage(1);
    const baseVp = page1.getViewport({ scale: 1.0 });
    const thumbScale = Math.min(0.6, 220 / Math.max(baseVp.width, baseVp.height));
    const thumbVp = page1.getViewport({ scale: thumbScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(thumbVp.width));
    canvas.height = Math.max(1, Math.round(thumbVp.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page1.render({ canvasContext: ctx, viewport: thumbVp }).promise;

    const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.78);
    const probeBlob = await canvasToBlob(canvas, 'image/jpeg', 0.65);
    page1.cleanup();

    const probePx = Math.max(1, canvas.width * canvas.height);
    const bpp = Math.max(0.03, (probeBlob.size - 1600) / probePx);
    const pageBasePx = baseVp.width * baseVp.height;
    const overhead = 7500 + pageCount * 1200;

    const baseEstimates = {} as LevelEstimates;
    for (const lvl of LEVEL_KEYS) {
      const cfg = COMPRESS_LEVELS[lvl];
      const targetPx = pageBasePx * cfg.pdfScale * cfg.pdfScale;
      const eff = Math.min(1.0, Math.max(0.56, Math.pow(probePx / Math.max(1, targetPx), 0.14)));
      baseEstimates[lvl] = Math.round(overhead + targetPx * bpp * eff * cfg.pdfEstFactor * pageCount);
    }

    return { pageCount, thumbnailUrl, baseEstimates };
  } finally {
    await pdfDoc.destroy();
  }
}

export interface CompressedPdfResult {
  blob: Blob;
  name: string;
  size: number;
  pageCount: number;
  keptOriginal: boolean;
  reachedFloor: boolean;
}

export async function compressPdfLossless(file: File): Promise<CompressedPdfResult> {
  const raw = await file.arrayBuffer();
  const doc = await openPdfLib(raw);
  const pageCount = doc.getPageCount();
  const bytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
  const candidate = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  if (candidate.size >= file.size) {
    return {
      blob: file,
      name: file.name,
      size: file.size,
      pageCount,
      keptOriginal: true,
      reachedFloor: false,
    };
  }

  return {
    blob: candidate,
    name: `${getBaseName(file.name)}_optimized.pdf`,
    size: candidate.size,
    pageCount,
    keptOriginal: false,
    reachedFloor: false,
  };
}

async function buildRasterizedPdf(
  pdfDoc: Awaited<ReturnType<typeof openPdfJs>>,
  scale: number,
  quality: number,
  grayscale: boolean,
  onProgress?: (pct: number, text: string) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const totalPages = pdfDoc.numPages;
  const outDoc = await PDFDocument.create();

  for (let p = 1; p <= totalPages; p++) {
    if (signal?.aborted) {
      throw new Error('Compression cancelled.');
    }
    onProgress?.(
      Math.round(8 + ((p - 1) / totalPages) * 84),
      `Compressing page ${p} of ${totalPages}...`,
    );
    await yieldToMainThread();

    const { canvas, pageWidthPt, pageHeightPt } = await renderPageToCanvas(
      pdfDoc,
      p,
      scale,
      grayscale,
    );
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const embedded = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([pageWidthPt, pageHeightPt]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageWidthPt,
      height: pageHeightPt,
    });
  }

  onProgress?.(96, 'Assembling compressed PDF...');
  await yieldToMainThread();
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

export interface CompressPdfOptions {
  level: CompressLevel;
  grayscale: boolean;
  pdfMode: 'raster' | 'lossless';
  targetMaxBytes?: number | null;
}

export async function compressPdfFile(
  file: File,
  options: CompressPdfOptions,
  onProgress?: (pct: number, text: string) => void,
  signal?: AbortSignal,
): Promise<CompressedPdfResult> {
  if (options.pdfMode === 'lossless' && !options.targetMaxBytes) {
    onProgress?.(40, 'Optimizing PDF object streams...');
    await yieldToMainThread();
    const res = await compressPdfLossless(file);
    onProgress?.(100, res.keptOriginal ? 'Already optimal (original preserved)' : 'Optimized losslessly');
    return res;
  }

  onProgress?.(4, 'Opening PDF pages...');
  const pdfDoc = await openPdfJs(file);
  const pageCount = pdfDoc.numPages;

  try {
    let blob: Blob;
    let reachedFloor = false;

    if (options.targetMaxBytes && options.targetMaxBytes > 0) {
      const target = options.targetMaxBytes;
      // Step through descending scale/quality tiers to stay under target ceiling fast without excess renders.
      const presets: Array<{ scale: number; quality: number; label: string }> = [
        { scale: 1.35, quality: 0.72, label: 'Pass 1 (High clarity)' },
        { scale: 1.1, quality: 0.54, label: 'Pass 2 (Balanced)' },
        { scale: 0.88, quality: 0.38, label: 'Pass 3 (Compact)' },
        { scale: 0.7, quality: 0.26, label: 'Pass 4 (Extreme)' },
        { scale: 0.56, quality: 0.2, label: 'Pass 5 (Minimum floor)' },
      ];

      let bestBlob: Blob | null = null;
      for (const preset of presets) {
        const candidate = await buildRasterizedPdf(
          pdfDoc,
          preset.scale,
          preset.quality,
          options.grayscale,
          (pct, text) => onProgress?.(pct, `${preset.label}: ${text}`),
          signal,
        );
        if (!bestBlob || candidate.size < bestBlob.size) {
          bestBlob = candidate;
        }
        if (candidate.size <= target) {
          bestBlob = candidate;
          break;
        }
      }

      blob = bestBlob!;
      reachedFloor = blob.size > target;
    } else {
      const cfg = COMPRESS_LEVELS[options.level];
      blob = await buildRasterizedPdf(
        pdfDoc,
        cfg.pdfScale,
        cfg.pdfQuality,
        options.grayscale,
        onProgress,
        signal,
      );
    }

    let keptOriginal = false;
    if (blob.size >= file.size && !options.grayscale) {
      blob = file;
      keptOriginal = true;
    }

    return {
      blob,
      name: keptOriginal ? file.name : `${getBaseName(file.name)}_compressed.pdf`,
      size: blob.size,
      pageCount,
      keptOriginal,
      reachedFloor,
    };
  } finally {
    await pdfDoc.destroy();
  }
}
