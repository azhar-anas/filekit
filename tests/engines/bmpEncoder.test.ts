import { describe, expect, it } from 'vitest';
import { encodeBmp24FromRgba } from '../../src/engines/image/bmpEncoder';

describe('encodeBmp24FromRgba', () => {
  it('encodes a 24-bit uncompressed Windows BMP with padded row stride and bottom-up BGR order', () => {
    // 1x2 image (row stride must pad 3 bytes -> 4 bytes per row).
    // Top pixel (y=0): pure red (255, 0, 0, 255). Bottom pixel (y=1): pure blue (0, 0, 255, 255).
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 0, 255, 255,
    ]);

    const bmp = encodeBmp24FromRgba(rgba, 1, 2);
    const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);

    // Header magic "BM" and expected total size: 54 header + 2 rows * 4 padded bytes = 62.
    expect(bmp[0]).toBe(0x42);
    expect(bmp[1]).toBe(0x4d);
    expect(view.getUint32(2, true)).toBe(62);
    expect(view.getInt32(18, true)).toBe(1);
    expect(view.getInt32(22, true)).toBe(2);
    expect(view.getUint16(28, true)).toBe(24);

    // Row 0 in BMP is bottom pixel (blue) in BGR: (255, 0, 0) + 1 pad byte.
    expect(Array.from(bmp.slice(54, 58))).toEqual([255, 0, 0, 0]);
    // Row 1 in BMP is top pixel (red) in BGR: (0, 0, 255) + 1 pad byte.
    expect(Array.from(bmp.slice(58, 62))).toEqual([0, 0, 255, 0]);
  });
});
