import { getBaseName, getExtension } from '../../lib/format';
import {
  canvasToBlob,
  computeScaledDims,
  detectAlpha,
  loadImageFromUrl,
  renderToCanvas,
  supportsWebPEncode,
} from './canvas';

export type CompressLevel = 'low' | 'medium' | 'high' | 'extreme';

export interface CompressLevelConfig {
  key: CompressLevel;
  label: string;
  badge: string;
  description: string;
  imgQuality: number;
  imgMaxDim: number;
  imgEstFactor: number;
  pdfScale: number;
  pdfQuality: number;
  pdfEstFactor: number;
  pdfImgMaxDim: number;
  pdfImgQuality: number;
  pdfImgEstFactor: number;
}

export const COMPRESS_LEVELS: Record<CompressLevel, CompressLevelConfig> = {
  low: {
    key: 'low',
    label: 'Low',
    badge: 'Best Quality',
    description: 'Light optimization that keeps text and photo details sharp.',
    imgQuality: 0.88,
    imgMaxDim: 4096,
    imgEstFactor: 1.68,
    pdfScale: 2.2,
    pdfQuality: 0.88,
    pdfEstFactor: 1.85,
    pdfImgMaxDim: 2400,
    pdfImgQuality: 0.88,
    pdfImgEstFactor: 0.58,
  },
  medium: {
    key: 'medium',
    label: 'Medium',
    badge: 'Recommended',
    description: 'Balanced clarity and practical size reduction.',
    imgQuality: 0.72,
    imgMaxDim: 2400,
    imgEstFactor: 1.0,
    pdfScale: 1.75,
    pdfQuality: 0.75,
    pdfEstFactor: 1.15,
    pdfImgMaxDim: 1800,
    pdfImgQuality: 0.76,
    pdfImgEstFactor: 0.36,
  },
  high: {
    key: 'high',
    label: 'High',
    badge: 'Strong',
    description: 'Compact resolution and stronger compression for forms and email.',
    imgQuality: 0.48,
    imgMaxDim: 1600,
    imgEstFactor: 0.58,
    pdfScale: 1.35,
    pdfQuality: 0.58,
    pdfEstFactor: 0.72,
    pdfImgMaxDim: 1280,
    pdfImgQuality: 0.6,
    pdfImgEstFactor: 0.22,
  },
  extreme: {
    key: 'extreme',
    label: 'Extreme',
    badge: 'Smallest',
    description: 'Maximum downscaling for strict upload size limits.',
    imgQuality: 0.28,
    imgMaxDim: 1080,
    imgEstFactor: 0.3,
    pdfScale: 1.0,
    pdfQuality: 0.4,
    pdfEstFactor: 0.44,
    pdfImgMaxDim: 960,
    pdfImgQuality: 0.42,
    pdfImgEstFactor: 0.13,
  },
};

export const LEVEL_KEYS: CompressLevel[] = ['low', 'medium', 'high', 'extreme'];

export type LevelEstimates = Record<CompressLevel, number>;

export function normalizeMonotonicEstimates(
  base: LevelEstimates,
  originalSize: number,
  grayscale: boolean,
): LevelEstimates {
  const gsMult = grayscale ? 0.84 : 1.0;
  const clamp = (raw: number) => Math.max(1024, Math.min(originalSize, Math.round(raw * gsMult)));

  const low = Math.min(originalSize, clamp(base.low));
  const medium = Math.min(low, clamp(base.medium));
  const high = Math.min(medium, clamp(base.high));
  const extreme = Math.min(high, clamp(base.extreme));

  return { low, medium, high, extreme };
}

export function resolveCompressionMime(opts: {
  hasAlpha: boolean;
  webpSupported: boolean;
  portalSafeOnly: boolean;
}): 'image/jpeg' | 'image/webp' | 'image/png' {
  if (!opts.hasAlpha) return 'image/jpeg';
  if (!opts.portalSafeOnly && opts.webpSupported) return 'image/webp';
  return 'image/png';
}

export function mimeToExt(mime: string): string {
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/png') return 'png';
  return 'jpg';
}

export async function searchQualityForTargetSize(
  encodeAtQuality: (quality: number) => Promise<Blob>,
  targetBytes: number,
  minQuality = 0.14,
  maxQuality = 0.92,
  iterations = 7,
): Promise<{ blob: Blob; quality: number; reachedFloor: boolean }> {
  let lo = minQuality;
  let hi = maxQuality;
  let bestHit: { blob: Blob; quality: number } | null = null;

  const atHigh = await encodeAtQuality(hi);
  if (atHigh.size <= targetBytes) {
    return { blob: atHigh, quality: hi, reachedFloor: false };
  }

  let smallest = { blob: atHigh, quality: hi };

  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const candidate = await encodeAtQuality(mid);
    if (candidate.size < smallest.blob.size) {
      smallest = { blob: candidate, quality: mid };
    }
    if (candidate.size <= targetBytes) {
      bestHit = { blob: candidate, quality: mid };
      lo = mid;
    } else {
      hi = mid;
    }
  }

  if (bestHit) {
    return { ...bestHit, reachedFloor: false };
  }

  const floorBlob = await encodeAtQuality(minQuality);
  const chosen = floorBlob.size <= smallest.blob.size ? { blob: floorBlob, quality: minQuality } : smallest;
  return {
    blob: chosen.blob,
    quality: chosen.quality,
    reachedFloor: chosen.blob.size > targetBytes,
  };
}

export interface ImageAnalysisResult {
  width: number;
  height: number;
  hasAlpha: boolean;
  baseEstimates: LevelEstimates;
}

export async function analyzeImageEstimates(file: File, url: string): Promise<ImageAnalysisResult> {
  try {
    const img = await loadImageFromUrl(url);
    const width = img.naturalWidth;
    const height = img.naturalHeight;

    const probeDims = computeScaledDims(width, height, 320);
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeDims.width;
    probeCanvas.height = probeDims.height;
    const ctx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.drawImage(img, 0, 0, probeDims.width, probeDims.height);
    const ext = getExtension(file.name);
    const hasAlpha =
      ['image/png', 'image/webp'].includes(file.type) || ['png', 'webp'].includes(ext)
        ? detectAlpha(ctx, probeDims.width, probeDims.height)
        : false;

    const targetMime = resolveCompressionMime({
      hasAlpha,
      webpSupported: supportsWebPEncode(),
      portalSafeOnly: false,
    });

    if (targetMime === 'image/jpeg') {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, probeDims.width, probeDims.height);
      ctx.globalCompositeOperation = 'source-over';
    }

    const probeBlob = await canvasToBlob(probeCanvas, targetMime, 0.68);
    const probePx = Math.max(1, probeDims.width * probeDims.height);
    const overhead = targetMime === 'image/webp' ? 900 : 2100;
    const bpp = Math.max(0.025, (probeBlob.size - overhead) / probePx);

    const baseEstimates = {} as LevelEstimates;
    for (const lvl of LEVEL_KEYS) {
      const cfg = COMPRESS_LEVELS[lvl];
      const td = computeScaledDims(width, height, cfg.imgMaxDim);
      const targetPx = Math.max(1, td.width * td.height);
      const eff = Math.min(1.0, Math.max(0.62, Math.pow(probePx / targetPx, 0.11)));
      baseEstimates[lvl] = Math.round(overhead + targetPx * bpp * eff * cfg.imgEstFactor);
    }

    return { width, height, hasAlpha, baseEstimates };
  } catch {
    return {
      width: 0,
      height: 0,
      hasAlpha: false,
      baseEstimates: {
        low: Math.round(file.size * 0.78),
        medium: Math.round(file.size * 0.52),
        high: Math.round(file.size * 0.30),
        extreme: Math.round(file.size * 0.16),
      },
    };
  }
}

export interface CompressImageOptions {
  level: CompressLevel;
  grayscale: boolean;
  hasAlpha: boolean;
  portalSafeOnly: boolean;
  targetMaxBytes?: number | null;
}

export interface CompressedImageResult {
  blob: Blob;
  name: string;
  size: number;
  width: number;
  height: number;
  outputExt: string;
  keptOriginal: boolean;
  reachedFloor: boolean;
}

export async function compressImageFile(
  file: File,
  sourceUrl: string,
  options: CompressImageOptions,
): Promise<CompressedImageResult> {
  const img = await loadImageFromUrl(sourceUrl);
  const outMime = resolveCompressionMime({
    hasAlpha: options.hasAlpha,
    webpSupported: supportsWebPEncode(),
    portalSafeOnly: options.portalSafeOnly,
  });

  const targetBytes = options.targetMaxBytes && options.targetMaxBytes > 0 ? options.targetMaxBytes : null;
  let blob: Blob;
  let outW = img.naturalWidth;
  let outH = img.naturalHeight;
  let reachedFloor = false;

  if (targetBytes) {
    // Try full-to-moderate resolutions until binary search meets targetBytes cleanly.
    const dimSteps = [
      Math.max(img.naturalWidth, img.naturalHeight),
      2048,
      1440,
      1024,
      720,
      480,
    ].filter((d, idx, arr) => idx === 0 || (d < arr[0] && d !== arr[idx - 1]));

    let best: { blob: Blob; width: number; height: number; reachedFloor: boolean } | null = null;

    for (const maxDim of dimSteps) {
      const canvas = renderToCanvas(img, {
        maxDim,
        fillBg: outMime === 'image/jpeg' ? '#FFFFFF' : null,
        grayscale: options.grayscale,
      });

      if (outMime === 'image/png') {
        const pngBlob = await canvasToBlob(canvas, 'image/png');
        if (!best || pngBlob.size < best.blob.size) {
          best = {
            blob: pngBlob,
            width: canvas.width,
            height: canvas.height,
            reachedFloor: pngBlob.size > targetBytes,
          };
        }
        if (pngBlob.size <= targetBytes) break;
      } else {
        const res = await searchQualityForTargetSize(
          (q) => canvasToBlob(canvas, outMime, q),
          targetBytes,
        );
        if (!best || res.blob.size < best.blob.size || !res.reachedFloor) {
          best = {
            blob: res.blob,
            width: canvas.width,
            height: canvas.height,
            reachedFloor: res.reachedFloor,
          };
        }
        if (!res.reachedFloor) break;
      }
    }

    blob = best!.blob;
    outW = best!.width;
    outH = best!.height;
    reachedFloor = best!.reachedFloor;
  } else {
    const cfg = COMPRESS_LEVELS[options.level];
    const canvas = renderToCanvas(img, {
      maxDim: cfg.imgMaxDim,
      fillBg: outMime === 'image/jpeg' ? '#FFFFFF' : null,
      grayscale: options.grayscale,
    });
    outW = canvas.width;
    outH = canvas.height;
    blob = await canvasToBlob(canvas, outMime, outMime === 'image/png' ? undefined : cfg.imgQuality);

    if (blob.size >= file.size && outMime !== 'image/png' && options.level !== 'low') {
      const retry = await canvasToBlob(canvas, outMime, Math.max(0.18, cfg.imgQuality - 0.14));
      if (retry.size < blob.size) blob = retry;
    }
  }

  let keptOriginal = false;
  let finalMime = outMime;
  if (blob.size >= file.size && !options.grayscale) {
    blob = file;
    finalMime = (file.type as 'image/jpeg' | 'image/webp' | 'image/png') || outMime;
    outW = img.naturalWidth;
    outH = img.naturalHeight;
    keptOriginal = true;
  }

  const outputExt = keptOriginal ? getExtension(file.name) || mimeToExt(finalMime) : mimeToExt(finalMime);
  const name = keptOriginal ? file.name : `${getBaseName(file.name)}_compressed.${outputExt}`;

  return {
    blob,
    name,
    size: blob.size,
    width: outW,
    height: outH,
    outputExt,
    keptOriginal,
    reachedFloor,
  };
}
