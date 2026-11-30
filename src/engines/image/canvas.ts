let cachedWebpSupport: boolean | null = null;
let cachedAvifSupport: boolean | null = null;

export function supportsWebPEncode(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    cachedWebpSupport = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

export function supportsAvifEncode(): boolean {
  if (cachedAvifSupport !== null) return cachedAvifSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    cachedAvifSupport = canvas.toDataURL('image/avif').startsWith('data:image/avif');
  } catch {
    cachedAvifSupport = false;
  }
  return cachedAvifSupport;
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = url;
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to encode image from canvas.'));
            return;
          }
          resolve(blob);
        },
        mime,
        quality,
      );
    } catch (err) {
      reject(err);
    }
  });
}

export function computeScaledDims(
  width: number,
  height: number,
  maxDim?: number | null,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!maxDim || longest <= maxDim) {
    return { width, height };
  }
  const ratio = maxDim / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function applyGrayscale(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const luma = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) | 0;
    data[i] = luma;
    data[i + 1] = luma;
    data[i + 2] = luma;
  }
  ctx.putImageData(imgData, 0, 0);
}

export function detectAlpha(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 248) return true;
  }
  return false;
}

export interface RenderCanvasOptions {
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  maxWidth?: number | null;
  maxDim?: number | null;
  targetWidth?: number | null;
  targetHeight?: number | null;
  fillBg?: string | null;
  grayscale?: boolean;
}

export function renderToCanvas(
  img: HTMLImageElement | HTMLCanvasElement,
  options: RenderCanvasOptions = {},
): HTMLCanvasElement {
  const {
    rotation = 0,
    flipX = false,
    flipY = false,
    maxWidth = null,
    maxDim = null,
    targetWidth = null,
    targetHeight = null,
    fillBg = null,
    grayscale = false,
  } = options;

  const rot = ((rotation % 360) + 360) % 360;
  const natW = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const natH = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;

  let source: HTMLImageElement | HTMLCanvasElement = img;
  let srcW = natW;
  let srcH = natH;

  if (rot !== 0 || flipX || flipY) {
    const rad = (rot * Math.PI) / 180;
    const isRightAngle = rot === 90 || rot === 270;
    const isStraight = rot === 0 || rot === 180;
    const rotW = isStraight
      ? natW
      : isRightAngle
        ? natH
        : Math.max(1, Math.ceil(Math.abs(natW * Math.cos(rad)) + Math.abs(natH * Math.sin(rad))));
    const rotH = isStraight
      ? natH
      : isRightAngle
        ? natW
        : Math.max(1, Math.ceil(Math.abs(natW * Math.sin(rad)) + Math.abs(natH * Math.cos(rad))));

    const transformed = document.createElement('canvas');
    transformed.width = rotW;
    transformed.height = rotH;
    const tCtx = transformed.getContext('2d');
    if (tCtx) {
      if (fillBg) {
        tCtx.fillStyle = fillBg;
        tCtx.fillRect(0, 0, rotW, rotH);
      }
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.translate(rotW / 2, rotH / 2);
      if (rot !== 0) tCtx.rotate(rad);
      tCtx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      tCtx.drawImage(img, -natW / 2, -natH / 2);
    }
    source = transformed;
    srcW = transformed.width;
    srcH = transformed.height;
  }

  let outW = targetWidth && targetWidth > 0 ? Math.round(targetWidth) : srcW;
  let outH = targetHeight && targetHeight > 0 ? Math.round(targetHeight) : srcH;

  if (!targetWidth && !targetHeight) {
    if (maxWidth && outW > maxWidth) {
      const ratio = maxWidth / outW;
      outW = Math.max(1, Math.round(maxWidth));
      outH = Math.max(1, Math.round(outH * ratio));
    }
    if (maxDim && Math.max(outW, outH) > maxDim) {
      const scaled = computeScaledDims(outW, outH, maxDim);
      outW = scaled.width;
      outH = scaled.height;
    }
  }

  // Step down by half until close to target dimensions to prevent aliasing artifacts.
  let curW = srcW;
  let curH = srcH;
  let curSrc: HTMLImageElement | HTMLCanvasElement = source;

  while (curW * 0.5 > outW && curH * 0.5 > outH) {
    const nextW = Math.max(outW, Math.round(curW * 0.5));
    const nextH = Math.max(outH, Math.round(curH * 0.5));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const sCtx = stepCanvas.getContext('2d');
    if (sCtx) {
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(curSrc, 0, 0, nextW, nextH);
    }
    curSrc = stepCanvas;
    curW = nextW;
    curH = nextH;
  }

  const out = document.createElement('canvas');
  out.width = Math.max(1, outW);
  out.height = Math.max(1, outH);
  const outCtx = out.getContext('2d', { willReadFrequently: grayscale });
  if (outCtx) {
    if (fillBg) {
      outCtx.fillStyle = fillBg;
      outCtx.fillRect(0, 0, out.width, out.height);
    }
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(curSrc, 0, 0, out.width, out.height);
  }

  if (grayscale) {
    applyGrayscale(out);
  }
  return out;
}
