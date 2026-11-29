import { canvasToBlob, loadImageFromUrl } from './canvas';

export interface MetadataField {
  label: string;
  value: string;
}

export interface ImageMetadataReport {
  format: 'jpeg' | 'png' | 'webp' | 'other';
  hasMetadata: boolean;
  hasGps: boolean;
  orientation: number | null;
  needsUprightBake: boolean;
  fields: MetadataField[];
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.length, start + length);
  let out = '';
  for (let i = start; i < end; i++) {
    const code = bytes[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function parseExifTiff(
  bytes: Uint8Array,
  tiffStart: number,
  maxEnd: number,
  fields: MetadataField[],
): { orientation: number | null; hasGps: boolean } {
  if (tiffStart + 8 > maxEnd) return { orientation: null, hasGps: false };
  const le = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
  const be = bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d;
  if (!le && !be) return { orientation: null, hasGps: false };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifdOffset = view.getUint32(tiffStart + 4, le);
  const ifdPos = tiffStart + ifdOffset;
  if (ifdPos + 2 > maxEnd) return { orientation: null, hasGps: false };

  const count = view.getUint16(ifdPos, le);
  const tagLabels: Record<number, string> = {
    0x010f: 'Camera Make',
    0x0110: 'Camera Model',
    0x0131: 'Software',
    0x0132: 'Date Modified',
    0x013b: 'Artist / Author',
  };

  let orientation: number | null = null;
  let hasGps = false;

  for (let i = 0; i < count; i++) {
    const entryPos = ifdPos + 2 + i * 12;
    if (entryPos + 12 > maxEnd) break;
    const tag = view.getUint16(entryPos, le);
    const type = view.getUint16(entryPos + 2, le);
    const numValues = view.getUint32(entryPos + 4, le);

    if (tag === 0x0112 && type === 3) {
      orientation = view.getUint16(entryPos + 8, le);
      continue;
    }
    if (tag === 0x8825) {
      hasGps = true;
      continue;
    }
    const label = tagLabels[tag];
    if (label && type === 2 && numValues > 0 && numValues < 512) {
      const strPos = numValues <= 4 ? entryPos + 8 : tiffStart + view.getUint32(entryPos + 8, le);
      if (strPos >= tiffStart && strPos + numValues <= maxEnd) {
        const value = readAscii(bytes, strPos, numValues);
        if (value) fields.push({ label, value });
      }
    }
  }

  return { orientation, hasGps };
}

function inspectJpeg(bytes: Uint8Array): ImageMetadataReport {
  const fields: MetadataField[] = [];
  let hasMetadata = false;
  let hasGps = false;
  let orientation: number | null = null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let pos = 2;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) break;
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      pos += 2;
      continue;
    }

    const segLen = view.getUint16(pos + 2, false);
    if (segLen < 2 || pos + 2 + segLen > bytes.length) break;
    const dataStart = pos + 4;
    const dataEnd = pos + 2 + segLen;

    if (marker === 0xe1) {
      hasMetadata = true;
      const prefix = readAscii(bytes, dataStart, 29);
      if (prefix.startsWith('Exif')) {
        const parsed = parseExifTiff(bytes, dataStart + 6, dataEnd, fields);
        if (parsed.orientation !== null) orientation = parsed.orientation;
        if (parsed.hasGps) hasGps = true;
      } else if (prefix.includes('adobe.com/xap')) {
        fields.push({ label: 'XMP Packet', value: `${segLen - 2} bytes` });
      }
    } else if (marker === 0xed) {
      hasMetadata = true;
      fields.push({ label: 'IPTC / Photoshop', value: `${segLen - 2} bytes` });
    } else if (marker === 0xfe) {
      hasMetadata = true;
      const comment = readAscii(bytes, dataStart, Math.min(80, dataEnd - dataStart));
      fields.push({ label: 'JPEG Comment', value: comment || `${segLen - 2} bytes` });
    }

    pos = dataEnd;
  }

  if (hasGps) {
    fields.push({ label: 'GPS Location', value: 'Coordinates tag present' });
  }
  if (orientation && orientation > 1) {
    fields.push({ label: 'EXIF Orientation', value: `Flag ${orientation} (rotated)` });
  }

  return {
    format: 'jpeg',
    hasMetadata,
    hasGps,
    orientation,
    needsUprightBake: orientation !== null && orientation >= 2 && orientation <= 8,
    fields,
  };
}

const PNG_METADATA_CHUNKS = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']);

function inspectPng(bytes: Uint8Array): ImageMetadataReport {
  const fields: MetadataField[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = readAscii(bytes, pos + 4, 4);
    const dataStart = pos + 8;
    const nextPos = pos + 12 + length;
    if (nextPos > bytes.length) break;

    if (PNG_METADATA_CHUNKS.has(type)) {
      if (type === 'tEXt') {
        const raw = new TextDecoder('latin1').decode(bytes.slice(dataStart, dataStart + Math.min(length, 160)));
        const [k, v] = raw.split('\0');
        fields.push({ label: `PNG ${k || 'Text'}`, value: v || `${length} bytes` });
      } else {
        fields.push({ label: `PNG ${type}`, value: `${length} bytes` });
      }
    }
    pos = nextPos;
  }

  return {
    format: 'png',
    hasMetadata: fields.length > 0,
    hasGps: false,
    orientation: null,
    needsUprightBake: false,
    fields,
  };
}

function inspectWebp(bytes: Uint8Array): ImageMetadataReport {
  const fields: MetadataField[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = view.getUint32(pos + 4, true);
    const padded = size + (size % 2);
    if (pos + 8 + size > bytes.length) break;

    if (fourcc === 'EXIF') {
      fields.push({ label: 'WebP EXIF', value: `${size} bytes` });
    } else if (fourcc === 'XMP') {
      fields.push({ label: 'WebP XMP', value: `${size} bytes` });
    }
    pos += 8 + padded;
  }

  return {
    format: 'webp',
    hasMetadata: fields.length > 0,
    hasGps: false,
    orientation: null,
    needsUprightBake: false,
    fields,
  };
}

export function inspectImageMetadata(bytes: Uint8Array, mime = ''): ImageMetadataReport {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return inspectJpeg(bytes);
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71
  ) {
    return inspectPng(bytes);
  }
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return inspectWebp(bytes);
  }
  const format = mime.includes('jpeg')
    ? 'jpeg'
    : mime.includes('png')
      ? 'png'
      : mime.includes('webp')
        ? 'webp'
        : 'other';
  return { format, hasMetadata: false, hasGps: false, orientation: null, needsUprightBake: false, fields: [] };
}

export function stripJpegLossless(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.slice(0, 2)];

  let pos = 2;
  while (pos + 2 <= bytes.length) {
    if (bytes[pos] !== 0xff) {
      kept.push(bytes.slice(pos));
      break;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xda) {
      // Entropy-coded scan data runs to EOI; preserve verbatim.
      kept.push(bytes.slice(pos));
      break;
    }
    if (marker === 0xd9) {
      kept.push(bytes.slice(pos, pos + 2));
      break;
    }
    if (pos + 4 > bytes.length) {
      kept.push(bytes.slice(pos));
      break;
    }
    const segLen = view.getUint16(pos + 2, false);
    const segEnd = Math.min(bytes.length, pos + 2 + segLen);

    // Strip APP1 (EXIF/XMP), APP13 (IPTC/Photoshop), and COM; keep APP2 (ICC) and APP0 (JFIF).
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!drop) {
      kept.push(bytes.slice(pos, segEnd));
    }
    pos = segEnd;
  }

  const total = kept.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of kept) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function stripPngLossless(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 8) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.slice(0, 8)];
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = readAscii(bytes, pos + 4, 4);
    const nextPos = pos + 12 + length;
    if (nextPos > bytes.length) {
      kept.push(bytes.slice(pos));
      break;
    }
    if (!PNG_METADATA_CHUNKS.has(type)) {
      kept.push(bytes.slice(pos, nextPos));
    }
    pos = nextPos;
  }

  const total = kept.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of kept) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function stripWebpLossless(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 12) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array[] = [];
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = view.getUint32(pos + 4, true);
    const padded = size + (size % 2);
    const end = Math.min(bytes.length, pos + 8 + padded);

    if (fourcc !== 'EXIF' && fourcc !== 'XMP') {
      const slice = bytes.slice(pos, end);
      if (fourcc === 'VP8X' && slice.length >= 9) {
        // Clear EXIF (0x08) and XMP (0x04) feature bits while keeping ICC/alpha/animation flags.
        slice[8] = slice[8] & ~(0x08 | 0x04);
      }
      chunks.push(slice);
    }
    pos = end;
  }

  const bodySize = 4 + chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(8 + bodySize);
  out.set(bytes.slice(0, 12), 0);
  new DataView(out.buffer).setUint32(4, bodySize, true);
  let offset = 12;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function cleanImageMetadata(
  file: File,
): Promise<{ blob: Blob; report: ImageMetadataReport; method: 'lossless' | 'upright-baked' }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const report = inspectImageMetadata(bytes, file.type);

  if (report.format === 'jpeg') {
    if (report.needsUprightBake) {
      // Browser image decoder applies EXIF orientation automatically when painting to canvas.
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageFromUrl(url);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(img, 0, 0);
        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        return { blob, report, method: 'upright-baked' };
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const stripped = stripJpegLossless(bytes);
    return {
      blob: new Blob([stripped.buffer as ArrayBuffer], { type: 'image/jpeg' }),
      report,
      method: 'lossless',
    };
  }

  if (report.format === 'png') {
    const stripped = stripPngLossless(bytes);
    return {
      blob: new Blob([stripped.buffer as ArrayBuffer], { type: 'image/png' }),
      report,
      method: 'lossless',
    };
  }

  if (report.format === 'webp') {
    const stripped = stripWebpLossless(bytes);
    return {
      blob: new Blob([stripped.buffer as ArrayBuffer], { type: 'image/webp' }),
      report,
      method: 'lossless',
    };
  }

  return { blob: file, report, method: 'lossless' };
}
