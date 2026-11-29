export function encodeBmp24FromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const fileSize = 54 + pixelBytes;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // BITMAPFILEHEADER
  view.setUint8(0, 0x42);
  view.setUint8(1, 0x4d);
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes, 24-bit BI_RGB)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcY * width + x) * 4;
      const dstIdx = dstRow + x * 3;
      bytes[dstIdx] = rgba[srcIdx + 2];
      bytes[dstIdx + 1] = rgba[srcIdx + 1];
      bytes[dstIdx + 2] = rgba[srcIdx];
    }
  }

  return bytes;
}

export function encodeBmp24(canvas: HTMLCanvasElement): Blob {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not read canvas pixels for BMP encoding.');
  }
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const bmpBytes = encodeBmp24FromRgba(rgba, canvas.width, canvas.height);
  return new Blob([bmpBytes.buffer as ArrayBuffer], { type: 'image/bmp' });
}
