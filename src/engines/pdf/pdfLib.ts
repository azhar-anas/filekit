import { PDFDocument, PDFName, PDFRef, StandardFonts, degrees, rgb } from 'pdf-lib';
import { hexToRgb01 } from '../../lib/format';
import type { MetadataField } from '../image/exifStripper';

export async function openPdfLib(bytes: Uint8Array | ArrayBuffer): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const msg = String(err instanceof Error ? err.message : err);
    if (msg.toLowerCase().includes('encrypt')) {
      throw new Error('This PDF is password-protected and cannot be edited locally.');
    }
    throw new Error('Could not parse this PDF document. The file may be corrupted or invalid.');
  }
}

export async function detectPdfHasAcroForm(bytes: Uint8Array | ArrayBuffer): Promise<boolean> {
  try {
    const doc = await openPdfLib(bytes);
    return doc.getForm().getFields().length > 0;
  } catch {
    return false;
  }
}

export async function mergePdfBytes(filesBytes: Array<Uint8Array | ArrayBuffer>): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const bytes of filesBytes) {
    const src = await openPdfLib(bytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
    }
  }
  return merged.save({ useObjectStreams: true });
}

export interface SplitGroupSpec {
  name: string;
  pages: number[];
}

export async function splitPdfBytes(
  sourceBytes: Uint8Array | ArrayBuffer,
  groups: SplitGroupSpec[],
): Promise<Array<{ name: string; bytes: Uint8Array; pageCount: number }>> {
  const src = await openPdfLib(sourceBytes);
  const total = src.getPageCount();
  const outputs: Array<{ name: string; bytes: Uint8Array; pageCount: number }> = [];

  for (const group of groups) {
    const indices = group.pages
      .map((p) => p - 1)
      .filter((idx) => idx >= 0 && idx < total);
    if (indices.length === 0) continue;

    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, indices);
    for (const page of copied) {
      part.addPage(page);
    }
    const bytes = await part.save({ useObjectStreams: true });
    outputs.push({ name: group.name, bytes, pageCount: copied.length });
  }

  return outputs;
}

export interface OrganizePageSpec {
  originalPage: number;
  rotationDelta: number;
}

export async function organizePdfBytes(
  sourceBytes: Uint8Array | ArrayBuffer,
  specs: OrganizePageSpec[],
): Promise<Uint8Array> {
  const src = await openPdfLib(sourceBytes);
  const out = await PDFDocument.create();
  const total = src.getPageCount();

  for (const spec of specs) {
    const idx = spec.originalPage - 1;
    if (idx < 0 || idx >= total) continue;
    const [copied] = await out.copyPages(src, [idx]);
    if (spec.rotationDelta % 360 !== 0) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + spec.rotationDelta + 360) % 360));
    }
    out.addPage(copied);
  }

  return out.save({ useObjectStreams: true });
}

export interface PdfWatermarkConfig {
  enabled: boolean;
  text: string;
  opacity: number;
  fontSize: number;
  angle: number;
  color: string;
}

export type PageNumberPosition = 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right';
export type PageNumberFormat = 'page-of' | 'slash' | 'plain';

export interface PdfPageNumbersConfig {
  enabled: boolean;
  position: PageNumberPosition;
  format: PageNumberFormat;
  startNumber: number;
}

export function formatPageNumberLabel(
  pageIndexZeroBased: number,
  totalPages: number,
  format: PageNumberFormat,
  startNumber: number,
): string {
  const current = startNumber + pageIndexZeroBased;
  const total = startNumber + totalPages - 1;
  if (format === 'plain') return String(current);
  if (format === 'slash') return `${current} / ${total}`;
  return `Page ${current} of ${total}`;
}

export async function stampPdfBytes(
  sourceBytes: Uint8Array | ArrayBuffer,
  watermark: PdfWatermarkConfig,
  pageNumbers: PdfPageNumbersConfig,
): Promise<Uint8Array> {
  const doc = await openPdfLib(sourceBytes);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const wmRgb = hexToRgb01(watermark.color);
  const wmOpacity = Math.max(0.05, Math.min(1, watermark.opacity / 100));

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();

    if (watermark.enabled && watermark.text.trim()) {
      const text = watermark.text.trim();
      const size = Math.max(12, Math.min(120, watermark.fontSize));
      const textWidth = boldFont.widthOfTextAtSize(text, size);
      const rad = (watermark.angle * Math.PI) / 180;
      const dx = (textWidth / 2) * Math.cos(rad) - (size / 3) * Math.sin(rad);
      const dy = (textWidth / 2) * Math.sin(rad) + (size / 3) * Math.cos(rad);

      page.drawText(text, {
        x: width / 2 - dx,
        y: height / 2 - dy,
        size,
        font: boldFont,
        color: rgb(wmRgb.r, wmRgb.g, wmRgb.b),
        opacity: wmOpacity,
        rotate: degrees(watermark.angle),
      });
    }

    if (pageNumbers.enabled) {
      const label = formatPageNumberLabel(idx, total, pageNumbers.format, Math.max(1, pageNumbers.startNumber));
      const fontSize = 11;
      const textWidth = regularFont.widthOfTextAtSize(label, fontSize);
      const marginX = 32;
      const marginY = 24;

      let x = (width - textWidth) / 2;
      let y = marginY;
      if (pageNumbers.position === 'bottom-left') x = marginX;
      else if (pageNumbers.position === 'bottom-right') x = width - textWidth - marginX;
      else if (pageNumbers.position === 'top-right') {
        x = width - textWidth - marginX;
        y = height - marginY - fontSize;
      }

      page.drawText(label, {
        x: Math.max(12, x),
        y: Math.max(12, y),
        size: fontSize,
        font: regularFont,
        color: rgb(0.22, 0.25, 0.32),
      });
    }
  });

  return doc.save({ useObjectStreams: true });
}

export interface SignaturePlacement {
  pageNumber: number;
  pngBytes: Uint8Array;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio?: number;
}

export async function signPdfBytes(
  sourceBytes: Uint8Array | ArrayBuffer,
  placements: SignaturePlacement[],
): Promise<Uint8Array> {
  const doc = await openPdfLib(sourceBytes);
  const pages = doc.getPages();

  for (const item of placements) {
    const page = pages[item.pageNumber - 1];
    if (!page) continue;
    const embedded = await doc.embedPng(item.pngBytes);
    const { width, height } = page.getSize();
    const drawW = Math.max(12, item.widthRatio * width);
    const drawH =
      typeof item.heightRatio === 'number' && Number.isFinite(item.heightRatio)
        ? Math.max(8, item.heightRatio * height)
        : Math.max(8, drawW * (embedded.height / Math.max(1, embedded.width)));
    const x = item.xRatio * width;
    // PDF origin sits at bottom-left, whereas UI overlay uses top-left ratio.
    const y = height - item.yRatio * height - drawH;

    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save({ useObjectStreams: true });
}

export interface PdfMetadataReport {
  pageCount: number;
  hasMetadata: boolean;
  hasXmp: boolean;
  fields: MetadataField[];
}

export async function inspectPdfInfo(bytes: Uint8Array | ArrayBuffer): Promise<PdfMetadataReport> {
  const doc = await openPdfLib(bytes);
  const fields: MetadataField[] = [];
  const push = (label: string, value: string | undefined) => {
    if (value && value.trim()) fields.push({ label, value: value.trim() });
  };

  push('Title', doc.getTitle());
  push('Author', doc.getAuthor());
  push('Subject', doc.getSubject());
  push('Keywords', doc.getKeywords());
  push('Creator', doc.getCreator());
  push('Producer', doc.getProducer());

  const created = doc.getCreationDate();
  if (created && !Number.isNaN(created.getTime())) {
    fields.push({ label: 'Created Date', value: created.toISOString().slice(0, 19).replace('T', ' ') });
  }
  const modified = doc.getModificationDate();
  if (modified && !Number.isNaN(modified.getTime())) {
    fields.push({ label: 'Modified Date', value: modified.toISOString().slice(0, 19).replace('T', ' ') });
  }

  const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
  if (hasXmp) {
    fields.push({ label: 'XMP Stream', value: 'Embedded XML metadata stream' });
  }

  return {
    pageCount: doc.getPageCount(),
    hasMetadata: fields.length > 0,
    hasXmp,
    fields,
  };
}

export async function stripPdfMetadataBytes(bytes: Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  const doc = await openPdfLib(bytes);
  doc.catalog.delete(PDFName.of('Metadata'));

  // Delete the indirect /Info object itself so CreationDate, ModDate, and custom keys are absent from raw bytes.
  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef instanceof PDFRef) {
    doc.context.delete(infoRef);
  }
  delete doc.context.trailerInfo.Info;

  return doc.save({ useObjectStreams: true, updateFieldAppearances: false });
}
