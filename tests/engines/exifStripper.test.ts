import { describe, expect, it } from 'vitest';
import {
  inspectImageMetadata,
  stripJpegLossless,
  stripPngLossless,
  stripWebpLossless,
} from '../../src/engines/image/exifStripper';

function buildMinimalExifApp1(orientation: number, includeGps = false, cameraModel = 'Pixel 9'): Uint8Array {
  // Little-endian TIFF header + IFD0 entries.
  const entries: Array<{ tag: number; type: number; count: number; valueOrOffset: Uint8Array }> = [];
  const modelBytes = new TextEncoder().encode(`${cameraModel}\0`);
  entries.push({ tag: 0x0110, type: 2, count: modelBytes.length, valueOrOffset: modelBytes });
  const orientVal = new Uint8Array(4);
  new DataView(orientVal.buffer).setUint16(0, orientation, true);
  entries.push({ tag: 0x0112, type: 3, count: 1, valueOrOffset: orientVal });
  if (includeGps) {
    const gpsOff = new Uint8Array(4);
    new DataView(gpsOff.buffer).setUint32(0, 128, true);
    entries.push({ tag: 0x8825, type: 4, count: 1, valueOrOffset: gpsOff });
  }

  const ifdStart = 8;
  const ifdSize = 2 + entries.length * 12 + 4;
  let extraOffset = ifdStart + ifdSize;
  const extraChunks: Uint8Array[] = [];
  const tiffParts: Uint8Array[] = [];

  const header = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
  tiffParts.push(header);

  const ifd = new Uint8Array(ifdSize);
  const view = new DataView(ifd.buffer);
  view.setUint16(0, entries.length, true);
  entries.forEach((entry, idx) => {
    const off = 2 + idx * 12;
    view.setUint16(off, entry.tag, true);
    view.setUint16(off + 2, entry.type, true);
    view.setUint32(off + 4, entry.count, true);
    if (entry.valueOrOffset.length <= 4) {
      ifd.set(entry.valueOrOffset, off + 8);
    } else {
      view.setUint32(off + 8, extraOffset, true);
      extraChunks.push(entry.valueOrOffset);
      extraOffset += entry.valueOrOffset.length;
    }
  });
  tiffParts.push(ifd, ...extraChunks);

  const tiffLen = tiffParts.reduce((s, p) => s + p.length, 0);
  const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);
  const payloadLen = exifHeader.length + tiffLen;
  const segment = new Uint8Array(4 + payloadLen);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  new DataView(segment.buffer).setUint16(2, payloadLen + 2, false);
  segment.set(exifHeader, 4);
  let cursor = 4 + exifHeader.length;
  for (const part of tiffParts) {
    segment.set(part, cursor);
    cursor += part.length;
  }
  return segment;
}

function buildSyntheticJpeg(orientation: number, includeGps: boolean, includeIcc: boolean): Uint8Array {
  const soi = new Uint8Array([0xff, 0xd8]);
  const app1 = buildMinimalExifApp1(orientation, includeGps);
  const app2 = includeIcc
    ? new Uint8Array([0xff, 0xe2, 0x00, 0x08, 0x49, 0x43, 0x43, 0x5f, 0x50, 0x33])
    : new Uint8Array(0);
  const com = new Uint8Array([0xff, 0xfe, 0x00, 0x06, 0x74, 0x65, 0x73, 0x74]);
  const sosAndEoi = new Uint8Array([0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xaa, 0xbb, 0xff, 0xd9]);

  const out = new Uint8Array(soi.length + app1.length + app2.length + com.length + sosAndEoi.length);
  let pos = 0;
  for (const chunk of [soi, app1, app2, com, sosAndEoi]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  return out;
}

function buildSyntheticPng(): Uint8Array {
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = makePngChunk('IHDR', new Uint8Array(13));
  const iccp = makePngChunk('iCCP', new Uint8Array([1, 2, 3]));
  const text = makePngChunk('tEXt', new TextEncoder().encode('Software\0Adobe Photoshop'));
  const exif = makePngChunk('eXIf', new Uint8Array([0x49, 0x49, 0x2a, 0x00]));
  const idat = makePngChunk('IDAT', new Uint8Array([9, 8, 7]));
  const iend = makePngChunk('IEND', new Uint8Array(0));
  const total = sig.length + ihdr.length + iccp.length + text.length + exif.length + idat.length + iend.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of [sig, ihdr, iccp, text, exif, idat, iend]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function makeRiffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length % 2;
  const out = new Uint8Array(8 + data.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

function buildSyntheticWebp(): Uint8Array {
  // VP8X flags: bit 3 (0x08) = EXIF, bit 2 (0x04) = XMP, bit 5 (0x20) = ICCP.
  const vp8xPayload = new Uint8Array(10);
  vp8xPayload[0] = 0x20 | 0x08 | 0x04;
  const vp8x = makeRiffChunk('VP8X', vp8xPayload);
  const iccp = makeRiffChunk('ICCP', new Uint8Array([1, 2, 3, 4]));
  const vp8 = makeRiffChunk('VP8 ', new Uint8Array([5, 6, 7, 8]));
  const exif = makeRiffChunk('EXIF', new Uint8Array([0x49, 0x49, 0x2a, 0x00]));
  const xmp = makeRiffChunk('XMP ', new TextEncoder().encode('<xmp/>'));

  const bodyLen = 4 + vp8x.length + iccp.length + vp8.length + exif.length + xmp.length;
  const out = new Uint8Array(8 + bodyLen);
  out.set(new TextEncoder().encode('RIFF'), 0);
  new DataView(out.buffer).setUint32(4, bodyLen, true);
  out.set(new TextEncoder().encode('WEBP'), 8);
  let pos = 12;
  for (const c of [vp8x, iccp, vp8, exif, xmp]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

describe('exifStripper', () => {
  it('inspects JPEG EXIF camera/GPS and losslessly strips APP1/COM while preserving APP2 ICC for Orientation=1', () => {
    const jpeg = buildSyntheticJpeg(1, true, true);
    const report = inspectImageMetadata(jpeg, 'image/jpeg');

    expect(report.format).toBe('jpeg');
    expect(report.hasMetadata).toBe(true);
    expect(report.hasGps).toBe(true);
    expect(report.orientation).toBe(1);
    expect(report.needsUprightBake).toBe(false);
    expect(report.fields.some((f) => f.label === 'Camera Model' && f.value === 'Pixel 9')).toBe(true);

    const cleaned = stripJpegLossless(jpeg);
    const after = inspectImageMetadata(cleaned, 'image/jpeg');
    expect(after.hasMetadata).toBe(false);
    expect(after.hasGps).toBe(false);
    // APP2 ICC marker (0xFF 0xE2) must remain preserved.
    let foundIcc = false;
    for (let i = 0; i < cleaned.length - 1; i++) {
      if (cleaned[i] === 0xff && cleaned[i + 1] === 0xe2) foundIcc = true;
    }
    expect(foundIcc).toBe(true);
  });

  it('flags rotated smartphone JPEGs (Orientation 6) for upright baking', () => {
    const rotated = buildSyntheticJpeg(6, false, false);
    const report = inspectImageMetadata(rotated, 'image/jpeg');
    expect(report.orientation).toBe(6);
    expect(report.needsUprightBake).toBe(true);
  });

  it('losslessly strips PNG tEXt and eXIf chunks while preserving iCCP and IDAT', () => {
    const png = buildSyntheticPng();
    const before = inspectImageMetadata(png, 'image/png');
    expect(before.hasMetadata).toBe(true);
    expect(before.fields.some((f) => f.value.includes('Adobe Photoshop'))).toBe(true);

    const cleaned = stripPngLossless(png);
    const after = inspectImageMetadata(cleaned, 'image/png');
    expect(after.hasMetadata).toBe(false);
    const ascii = new TextDecoder('latin1').decode(cleaned);
    expect(ascii).toContain('iCCP');
    expect(ascii).toContain('IDAT');
    expect(ascii).not.toContain('tEXt');
    expect(ascii).not.toContain('eXIf');
  });

  it('losslessly strips WebP EXIF and XMP chunks, preserves ICCP, and clears VP8X flags', () => {
    const webp = buildSyntheticWebp();
    const before = inspectImageMetadata(webp, 'image/webp');
    expect(before.hasMetadata).toBe(true);

    const cleaned = stripWebpLossless(webp);
    const after = inspectImageMetadata(cleaned, 'image/webp');
    expect(after.hasMetadata).toBe(false);

    // RIFF size header must match cleaned.length - 8.
    const riffSize = new DataView(cleaned.buffer, cleaned.byteOffset, cleaned.byteLength).getUint32(4, true);
    expect(riffSize).toBe(cleaned.length - 8);
    // VP8X flags byte at offset 20 should retain ICCP (0x20) and clear EXIF/XMP (0x08 | 0x04).
    expect(cleaned[20]).toBe(0x20);
  });
});
