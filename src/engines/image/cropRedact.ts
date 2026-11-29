import { canvasToBlob, renderToCanvas } from './canvas';

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProtectBox extends NormalizedRect {
  id: string;
  mode: 'blur' | 'pixelate' | 'solid';
}

export interface PhotoWatermarkOptions {
  enabled: boolean;
  text: string;
  opacity: number;
  fontSize: number;
  angle: number;
  color: string;
  tiled: boolean;
}

export interface CropResizeOptions {
  crop: NormalizedRect;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  outputWidth?: number | null;
  outputHeight?: number | null;
  format: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number;
}

export async function cropAndResizeImage(
  img: HTMLImageElement,
  options: CropResizeOptions,
): Promise<{ blob: Blob; width: number; height: number }> {
  const transformed = renderToCanvas(img, {
    rotation: options.rotation,
    flipX: options.flipX,
    flipY: options.flipY,
  });

  const sx = Math.max(0, Math.round(options.crop.x * transformed.width));
  const sy = Math.max(0, Math.round(options.crop.y * transformed.height));
  const sw = Math.max(1, Math.min(transformed.width - sx, Math.round(options.crop.width * transformed.width)));
  const sh = Math.max(1, Math.min(transformed.height - sy, Math.round(options.crop.height * transformed.height)));

  const cropped = document.createElement('canvas');
  cropped.width = sw;
  cropped.height = sh;
  const cCtx = cropped.getContext('2d');
  if (cCtx) {
    if (options.format === 'image/jpeg') {
      cCtx.fillStyle = '#FFFFFF';
      cCtx.fillRect(0, 0, sw, sh);
    }
    cCtx.imageSmoothingEnabled = true;
    cCtx.imageSmoothingQuality = 'high';
    cCtx.drawImage(transformed, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  const finalCanvas =
    options.outputWidth && options.outputHeight
      ? renderToCanvas(cropped, {
          targetWidth: options.outputWidth,
          targetHeight: options.outputHeight,
          fillBg: options.format === 'image/jpeg' ? '#FFFFFF' : null,
        })
      : cropped;

  const blob = await canvasToBlob(
    finalCanvas,
    options.format,
    options.format === 'image/png' ? undefined : options.quality,
  );
  return { blob, width: finalCanvas.width, height: finalCanvas.height };
}

export function renderProtectedPhoto(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  boxes: ProtectBox[],
  strength: number,
  watermark: PhotoWatermarkOptions,
  fillWhiteBg = false,
): void {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (fillWhiteBg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.clearRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  const clampedStrength = Math.max(4, Math.min(48, Math.round(strength)));

  for (const box of boxes) {
    const rx = Math.max(0, Math.min(w - 1, Math.round(box.x * w)));
    const ry = Math.max(0, Math.min(h - 1, Math.round(box.y * h)));
    const rw = Math.max(2, Math.min(w - rx, Math.round(box.width * w)));
    const rh = Math.max(2, Math.min(h - ry, Math.round(box.height * h)));

    if (box.mode === 'solid') {
      ctx.fillStyle = '#111827';
      ctx.fillRect(rx, ry, rw, rh);
      continue;
    }

    if (box.mode === 'pixelate') {
      const block = Math.max(4, Math.round((Math.max(w, h) / 400) * clampedStrength));
      const smallW = Math.max(1, Math.ceil(rw / block));
      const smallH = Math.max(1, Math.ceil(rh / block));
      const tmp = document.createElement('canvas');
      tmp.width = smallW;
      tmp.height = smallH;
      const tCtx = tmp.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(img, rx, ry, rw, rh, 0, 0, smallW, smallH);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, smallW, smallH, rx, ry, rw, rh);
        ctx.restore();
      }
      continue;
    }

    // Two-pass downscale/upscale guarantees irreversible blur even on Safari/iOS WebKit where ctx.filter is ignored.
    const factor = Math.max(4, Math.round((Math.max(w, h) / 420) * clampedStrength));
    const tinyW = Math.max(2, Math.ceil(rw / factor));
    const tinyH = Math.max(2, Math.ceil(rh / factor));
    const midW = Math.max(tinyW, Math.ceil(rw / Math.max(2, Math.round(factor / 2))));
    const midH = Math.max(tinyH, Math.ceil(rh / Math.max(2, Math.round(factor / 2))));

    const mid = document.createElement('canvas');
    mid.width = midW;
    mid.height = midH;
    const midCtx = mid.getContext('2d');

    const tiny = document.createElement('canvas');
    tiny.width = tinyW;
    tiny.height = tinyH;
    const tinyCtx = tiny.getContext('2d');

    if (midCtx && tinyCtx) {
      midCtx.imageSmoothingEnabled = true;
      midCtx.imageSmoothingQuality = 'high';
      midCtx.drawImage(img, rx, ry, rw, rh, 0, 0, midW, midH);

      tinyCtx.imageSmoothingEnabled = true;
      tinyCtx.imageSmoothingQuality = 'high';
      tinyCtx.drawImage(mid, 0, 0, midW, midH, 0, 0, tinyW, tinyH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tiny, 0, 0, tinyW, tinyH, rx, ry, rw, rh);
      ctx.restore();
    }
  }

  if (watermark.enabled && watermark.text.trim()) {
    const scaleFactor = Math.max(w, h) / 900;
    const fontPx = Math.max(14, Math.round(watermark.fontSize * scaleFactor));
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, watermark.opacity / 100));
    ctx.fillStyle = watermark.color;
    ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const rad = (watermark.angle * Math.PI) / 180;
    const text = watermark.text.trim();

    if (watermark.tiled) {
      const metrics = ctx.measureText(text);
      const stepX = Math.max(metrics.width + fontPx * 2.2, fontPx * 6);
      const stepY = Math.max(fontPx * 3.8, 72);
      const diag = Math.hypot(w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      for (let y = -diag; y <= diag; y += stepY) {
        for (let x = -diag; x <= diag; x += stepX) {
          ctx.fillText(text, x, y);
        }
      }
    } else {
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  }
}
