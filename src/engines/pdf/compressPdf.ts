import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
} from 'pdf-lib';
import { getBaseName, yieldToMainThread } from '../../lib/format';
import {
  canvasToBlob,
  computeScaledDims,
  loadImageFromUrl,
  renderToCanvas,
} from '../image/canvas';
import {
  COMPRESS_LEVELS,
  LEVEL_KEYS,
  type CompressLevel,
  type LevelEstimates,
} from '../image/compressImage';
import { openPdfJs, renderPageToCanvas } from './pdfjs';
import { openPdfLib } from './pdfLib';
import { optimizePdfWithQpdf } from './qpdfClient';

export interface PdfAnalysisResult {
  pageCount: number;
  thumbnailUrl: string;
  baseEstimates: LevelEstimates;
  losslessEstimates: LevelEstimates;
  embeddedImageCount: number;
  embeddedImageBytes: number;
}

function inspectEmbeddedImageBudget(doc: PDFDocument): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') {
      count += 1;
      bytes += obj.contents.length;
    }
  }
  return { count, bytes };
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
      const eff = Math.min(1.0, Math.max(0.52, Math.pow(probePx / Math.max(1, targetPx), 0.16)));
      baseEstimates[lvl] = Math.round(overhead + targetPx * bpp * eff * cfg.pdfEstFactor * pageCount);
    }

    let embeddedImageCount = 0;
    let embeddedImageBytes = 0;
    try {
      const raw = await file.arrayBuffer();
      const libDoc = await openPdfLib(raw);
      const budget = inspectEmbeddedImageBudget(libDoc);
      embeddedImageCount = budget.count;
      embeddedImageBytes = budget.bytes;
    } catch {
      // Keep default zero image count if pdf-lib quick probe fails.
    }

    const nonImageBytes = Math.max(0, file.size - embeddedImageBytes);
    const losslessEstimates = {} as LevelEstimates;
    for (const lvl of LEVEL_KEYS) {
      const cfg = COMPRESS_LEVELS[lvl];
      const structFactor = lvl === 'low' ? 0.94 : lvl === 'medium' ? 0.91 : lvl === 'high' ? 0.88 : 0.86;
      const imgPart = embeddedImageBytes * cfg.pdfImgEstFactor;
      losslessEstimates[lvl] = Math.round(nonImageBytes * structFactor + imgPart);
    }

    return {
      pageCount,
      thumbnailUrl,
      baseEstimates,
      losslessEstimates,
      embeddedImageCount,
      embeddedImageBytes,
    };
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
  recompressedImages?: number;
  usedQpdf?: boolean;
}

function getFilterNames(doc: PDFDocument, dict: PDFDict): string[] {
  const raw = doc.context.lookup(dict.get(PDFName.of('Filter')));
  if (!raw) return [];
  if (raw instanceof PDFName) return [raw.asString()];
  if (raw instanceof PDFArray) {
    const out: string[] = [];
    for (let i = 0; i < raw.size(); i++) {
      const item = doc.context.lookup(raw.get(i));
      if (item instanceof PDFName) out.push(item.asString());
      else return ['__UNSUPPORTED__'];
    }
    return out;
  }
  return ['__UNSUPPORTED__'];
}

function resolveColorChannels(doc: PDFDocument, dict: PDFDict): 1 | 3 | null {
  const cs = doc.context.lookup(dict.get(PDFName.of('ColorSpace')));
  if (cs instanceof PDFName) {
    const name = cs.asString();
    if (name === '/DeviceRGB') return 3;
    if (name === '/DeviceGray') return 1;
    return null;
  }
  if (cs instanceof PDFArray && cs.size() >= 2) {
    const kind = doc.context.lookup(cs.get(0));
    if (kind instanceof PDFName && kind.asString() === '/ICCBased') {
      const profile = doc.context.lookup(cs.get(1));
      if (profile instanceof PDFStream) {
        const nObj = doc.context.lookup(profile.dict.get(PDFName.of('N')));
        if (nObj instanceof PDFNumber) {
          if (nObj.asNumber() === 3) return 3;
          if (nObj.asNumber() === 1) return 1;
        }
      }
    }
  }
  return null;
}

function getNumberProp(doc: PDFDocument, dict: PDFDict, key: string): number | null {
  const val = doc.context.lookup(dict.get(PDFName.of(key)));
  return val instanceof PDFNumber ? val.asNumber() : null;
}

function canUseCanvas2D(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    return Boolean(c.getContext('2d'));
  } catch {
    return false;
  }
}

function isOpaqueSmask(
  doc: PDFDocument,
  smaskObj: PDFRawStream,
  expectedWidth: number,
  expectedHeight: number,
): { opaque: boolean; pixels: Uint8Array | null } {
  try {
    const sw = getNumberProp(doc, smaskObj.dict, 'Width');
    const sh = getNumberProp(doc, smaskObj.dict, 'Height');
    const bpc = getNumberProp(doc, smaskObj.dict, 'BitsPerComponent') ?? 8;
    if (bpc !== 8 || sw !== expectedWidth || sh !== expectedHeight) {
      return { opaque: false, pixels: null };
    }
    const filters = getFilterNames(doc, smaskObj.dict);
    if (filters.length > 1 || (filters.length === 1 && filters[0] !== '/FlateDecode')) {
      return { opaque: false, pixels: null };
    }
    const pixels = filters.length === 0 ? smaskObj.contents : decodePDFRawStream(smaskObj).decode();
    if (pixels.length !== expectedWidth * expectedHeight) {
      return { opaque: false, pixels: null };
    }
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] < 253) {
        return { opaque: false, pixels };
      }
    }
    return { opaque: true, pixels };
  } catch {
    return { opaque: false, pixels: null };
  }
}

function scaleGrayscaleMask(
  pixels: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return pixels;
  const imgData = sCtx.createImageData(srcW, srcH);
  const d = imgData.data;
  for (let i = 0; i < pixels.length; i++) {
    const v = pixels[i];
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }
  sCtx.putImageData(imgData, 0, 0);

  const scaled = renderToCanvas(srcCanvas, { targetWidth: dstW, targetHeight: dstH });
  const outCtx = scaled.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return pixels;
  const outData = outCtx.getImageData(0, 0, dstW, dstH).data;
  const gray = new Uint8Array(dstW * dstH);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = outData[i * 4];
  }
  return gray;
}

async function recompressEmbeddedImages(
  doc: PDFDocument,
  level: CompressLevel,
  grayscale: boolean,
  onProgress?: (pct: number, text: string) => void,
  signal?: AbortSignal,
): Promise<number> {
  if (!canUseCanvas2D()) return 0;

  const cfg = COMPRESS_LEVELS[level];
  const smaskRefCounts = new Map<string, number>();
  const imageEntries: Array<[PDFRef, PDFRawStream]> = [];

  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const sub = obj.dict.get(PDFName.of('Subtype'));
    if (sub?.toString() !== '/Image') continue;

    imageEntries.push([ref, obj]);
    const smaskVal = obj.dict.get(PDFName.of('SMask'));
    if (smaskVal instanceof PDFRef) {
      const key = smaskVal.toString();
      smaskRefCounts.set(key, (smaskRefCounts.get(key) ?? 0) + 1);
    }
  }

  // Filter out streams that are themselves referenced as an /SMask of another image.
  const candidates = imageEntries.filter(([ref]) => !smaskRefCounts.has(ref.toString()));
  if (candidates.length === 0) return 0;

  let optimizedCount = 0;

  for (let i = 0; i < candidates.length; i++) {
    if (signal?.aborted) throw new Error('Compression cancelled.');

    const [ref, stream] = candidates[i];
    const dict = stream.dict;

    const imgMask = doc.context.lookup(dict.get(PDFName.of('ImageMask')));
    if (imgMask instanceof PDFBool && imgMask.asBoolean()) continue;
    if (dict.has(PDFName.of('Mask')) || dict.has(PDFName.of('Decode'))) continue;

    const bpc = getNumberProp(doc, dict, 'BitsPerComponent') ?? 8;
    if (bpc !== 8) continue;

    const width = getNumberProp(doc, dict, 'Width') ?? 0;
    const height = getNumberProp(doc, dict, 'Height') ?? 0;
    if (width < 48 || height < 48 || stream.contents.length < 4096) continue;

    const channels = resolveColorChannels(doc, dict);
    if (!channels) continue;

    const filters = getFilterNames(doc, dict);
    const isJpeg = filters.length === 1 && filters[0] === '/DCTDecode';
    const isFlateOrRaw =
      filters.length === 0 || (filters.length === 1 && filters[0] === '/FlateDecode');
    if (!isJpeg && !isFlateOrRaw) continue;

    onProgress?.(
      Math.round(12 + (i / candidates.length) * 58),
      `Optimizing embedded image ${i + 1} of ${candidates.length}...`,
    );
    await yieldToMainThread();

    // Check optional /SMask (alpha channel) safely.
    const smaskEntry = dict.get(PDFName.of('SMask'));
    let smaskRef: PDFRef | null = smaskEntry instanceof PDFRef ? smaskEntry : null;
    let dropSmask = false;
    let resizableSmask: { ref: PDFRef; pixels: Uint8Array } | null = null;
    let lockDimensions = false;

    if (smaskEntry) {
      if (!smaskRef) {
        // Inline SMask dictionary is rare; skip modifying dimensions to stay visually safe.
        lockDimensions = true;
      } else {
        const smaskObj = doc.context.lookup(smaskRef);
        if (smaskObj instanceof PDFRawStream) {
          const check = isOpaqueSmask(doc, smaskObj, width, height);
          if (check.opaque) {
            dropSmask = true;
            smaskRef = null;
          } else if (check.pixels && (smaskRefCounts.get(smaskRef.toString()) ?? 0) === 1) {
            resizableSmask = { ref: smaskRef, pixels: check.pixels };
          } else {
            lockDimensions = true;
          }
        } else {
          lockDimensions = true;
        }
      }
    }

    try {
      let srcElement: HTMLImageElement | HTMLCanvasElement;
      let tempUrl: string | null = null;

      if (isJpeg) {
        const copy = new Uint8Array(stream.contents.byteLength);
        copy.set(stream.contents);
        tempUrl = URL.createObjectURL(new Blob([copy], { type: 'image/jpeg' }));
        srcElement = await loadImageFromUrl(tempUrl);
      } else {
        const rawPixels =
          filters.length === 0 ? stream.contents : decodePDFRawStream(stream).decode();
        if (rawPixels.length !== width * height * channels) continue;

        const rawCanvas = document.createElement('canvas');
        rawCanvas.width = width;
        rawCanvas.height = height;
        const rCtx = rawCanvas.getContext('2d');
        if (!rCtx) continue;
        const imgData = rCtx.createImageData(width, height);
        const dst = imgData.data;

        if (channels === 3) {
          for (let p = 0, q = 0; p < rawPixels.length; p += 3, q += 4) {
            dst[q] = rawPixels[p];
            dst[q + 1] = rawPixels[p + 1];
            dst[q + 2] = rawPixels[p + 2];
            dst[q + 3] = 255;
          }
        } else {
          for (let p = 0, q = 0; p < rawPixels.length; p++, q += 4) {
            const v = rawPixels[p];
            dst[q] = v;
            dst[q + 1] = v;
            dst[q + 2] = v;
            dst[q + 3] = 255;
          }
        }
        rCtx.putImageData(imgData, 0, 0);
        srcElement = rawCanvas;
      }

      try {
        const natW =
          srcElement instanceof HTMLImageElement
            ? srcElement.naturalWidth || width
            : srcElement.width;
        const natH =
          srcElement instanceof HTMLImageElement
            ? srcElement.naturalHeight || height
            : srcElement.height;

        const targetDims = lockDimensions
          ? { width: natW, height: natH }
          : computeScaledDims(natW, natH, cfg.pdfImgMaxDim);

        const outCanvas = renderToCanvas(srcElement, {
          targetWidth: targetDims.width,
          targetHeight: targetDims.height,
          fillBg: '#FFFFFF',
          grayscale,
        });

        const jpegBlob = await canvasToBlob(outCanvas, 'image/jpeg', cfg.pdfImgQuality);
        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());

        const originalSize = stream.contents.length;
        const isSmaller = jpegBytes.length < Math.round(originalSize * 0.96);
        if (!isSmaller && !grayscale && !dropSmask) continue;

        const newDict = doc.context.obj({
          Type: PDFName.of('XObject'),
          Subtype: PDFName.of('Image'),
          Width: targetDims.width,
          Height: targetDims.height,
          ColorSpace: PDFName.of(grayscale || channels === 1 ? 'DeviceGray' : 'DeviceRGB'),
          BitsPerComponent: 8,
          Filter: PDFName.of('DCTDecode'),
          Length: jpegBytes.length,
        });

        const interp = dict.get(PDFName.of('Interpolate'));
        if (interp) newDict.set(PDFName.of('Interpolate'), interp);

        if (!dropSmask && smaskEntry) {
          if (
            resizableSmask &&
            (targetDims.width !== natW || targetDims.height !== natH)
          ) {
            const scaledAlpha = scaleGrayscaleMask(
              resizableSmask.pixels,
              natW,
              natH,
              targetDims.width,
              targetDims.height,
            );
            const smaskDict = doc.context.obj({
              Type: PDFName.of('XObject'),
              Subtype: PDFName.of('Image'),
              Width: targetDims.width,
              Height: targetDims.height,
              ColorSpace: PDFName.of('DeviceGray'),
              BitsPerComponent: 8,
              Length: scaledAlpha.length,
            });
            doc.context.assign(resizableSmask.ref, PDFRawStream.of(smaskDict, scaledAlpha));
          }
          newDict.set(PDFName.of('SMask'), smaskEntry);
        }

        doc.context.assign(ref, PDFRawStream.of(newDict, jpegBytes));
        optimizedCount += 1;
      } finally {
        if (tempUrl) URL.revokeObjectURL(tempUrl);
      }
    } catch {
      // Skip any exotic image encoding cleanly without disrupting remaining images.
    }
  }

  return optimizedCount;
}

export async function compressPdfLossless(
  file: File,
  level: CompressLevel = 'medium',
  grayscale = false,
  onProgress?: (pct: number, text: string) => void,
  signal?: AbortSignal,
): Promise<CompressedPdfResult> {
  onProgress?.(6, 'Inspecting PDF structure and embedded images...');
  const raw = await file.arrayBuffer();
  const doc = await openPdfLib(raw);
  const pageCount = doc.getPageCount();

  // Recompress embedded photos/scans in-place while preserving 100% vector text and links.
  const recompressedImages = await recompressEmbeddedImages(
    doc,
    level,
    grayscale,
    onProgress,
    signal,
  );

  // On Strong/Extreme levels, prune non-visual XMP metadata, PieceInfo, and preview thumbnails.
  if (level === 'high' || level === 'extreme') {
    doc.catalog.delete(PDFName.of('Metadata'));
    doc.catalog.delete(PDFName.of('PieceInfo'));
    for (const page of doc.getPages()) {
      page.node.delete(PDFName.of('Thumb'));
      page.node.delete(PDFName.of('PieceInfo'));
    }
  }

  onProgress?.(76, 'Repacking PDF object streams...');
  await yieldToMainThread();
  const pdfLibBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
  let bestBytes: Uint8Array = pdfLibBytes;
  let usedQpdf = false;

  // Run QPDF WASM for true Flate level-9 recompression and unreferenced resource pruning.
  try {
    onProgress?.(86, 'Running QPDF Flate-9 stream optimization...');
    const qpdfSource = recompressedImages > 0 || level === 'high' || level === 'extreme'
      ? pdfLibBytes
      : new Uint8Array(raw);
    const qpdfRes = await optimizePdfWithQpdf(qpdfSource);
    if (qpdfRes.bytes.length < bestBytes.length) {
      bestBytes = qpdfRes.bytes;
      usedQpdf = true;
    }
  } catch {
    // Gracefully keep pdf-lib output in environments without Web Workers (e.g. JSDOM tests).
  }

  const candidate = new Blob([bestBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  if (candidate.size >= file.size && !grayscale) {
    return {
      blob: file,
      name: file.name,
      size: file.size,
      pageCount,
      keptOriginal: true,
      reachedFloor: false,
      recompressedImages,
      usedQpdf,
    };
  }

  return {
    blob: candidate,
    name: `${getBaseName(file.name)}_optimized.pdf`,
    size: candidate.size,
    pageCount,
    keptOriginal: false,
    reachedFloor: false,
    recompressedImages,
    usedQpdf,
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
    const res = await compressPdfLossless(
      file,
      options.level,
      options.grayscale,
      onProgress,
      signal,
    );
    onProgress?.(
      100,
      res.keptOriginal
        ? 'Already optimal losslessly (try Raster for smaller size)'
        : res.recompressedImages && res.recompressedImages > 0
          ? `Optimized ${res.recompressedImages} embedded image${res.recompressedImages > 1 ? 's' : ''} (text kept sharp)`
          : 'Optimized streams losslessly (text kept sharp)',
    );
    return res;
  }

  // In Target Max KB mode with Keep Text selected, try Smart Lossless first before rasterizing.
  let bestSmartBlob: Blob | null = null;
  if (options.targetMaxBytes && options.targetMaxBytes > 0 && options.pdfMode === 'lossless') {
    const smartRes = await compressPdfLossless(
      file,
      'high',
      options.grayscale,
      onProgress,
      signal,
    );
    if (smartRes.size <= options.targetMaxBytes) {
      onProgress?.(100, 'Reached target size while keeping text selectable');
      return smartRes;
    }
    if (!smartRes.keptOriginal) {
      bestSmartBlob = smartRes.blob;
    }
  }

  onProgress?.(4, 'Opening PDF pages...');
  const pdfDoc = await openPdfJs(file);
  const pageCount = pdfDoc.numPages;

  try {
    let blob: Blob;
    let reachedFloor = false;

    if (options.targetMaxBytes && options.targetMaxBytes > 0) {
      const target = options.targetMaxBytes;
      // Start at crisp ~150 DPI before stepping down so modest upload caps retain clear text.
      const presets: Array<{ scale: number; quality: number; label: string }> = [
        { scale: 2.1, quality: 0.85, label: 'Pass 1 (High clarity)' },
        { scale: 1.75, quality: 0.72, label: 'Pass 2 (Balanced)' },
        { scale: 1.35, quality: 0.56, label: 'Pass 3 (Compact)' },
        { scale: 1.05, quality: 0.42, label: 'Pass 4 (Strong)' },
        { scale: 0.8, quality: 0.28, label: 'Pass 5 (Minimum floor)' },
      ];

      let bestBlob: Blob | null = bestSmartBlob;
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
