import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { applyGrayscale } from '../image/canvas';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfJsDocument = PDFDocumentProxy;

export async function openPdfJs(fileOrBytes: File | Uint8Array | ArrayBuffer): Promise<PDFDocumentProxy> {
  const data =
    fileOrBytes instanceof File
      ? new Uint8Array(await fileOrBytes.arrayBuffer())
      : fileOrBytes instanceof Uint8Array
        ? fileOrBytes
        : new Uint8Array(fileOrBytes);

  try {
    const task = pdfjsLib.getDocument({ data });
    return await task.promise;
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    if (name === 'PasswordException') {
      throw new Error('This PDF is password-protected and cannot be opened.');
    }
    throw new Error('This PDF file appears corrupted or unsupported.');
  }
}

export async function renderPageThumbnail(
  pdfDoc: PDFDocumentProxy,
  pageNum: number,
  maxPx = 220,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNum);
  const baseViewport = page.getViewport({ scale: 1.0 });
  const scale = Math.min(1.0, maxPx / Math.max(baseViewport.width, baseViewport.height));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    page.cleanup();
    throw new Error('Canvas context unavailable.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  page.cleanup();
  return { dataUrl, width: baseViewport.width, height: baseViewport.height };
}

export async function renderPageToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNum: number,
  scale: number,
  grayscale = false,
): Promise<{ canvas: HTMLCanvasElement; pageWidthPt: number; pageHeightPt: number }> {
  const page = await pdfDoc.getPage(pageNum);
  const baseVp = page.getViewport({ scale: 1.0 });
  const scaledVp = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(scaledVp.width));
  canvas.height = Math.max(1, Math.round(scaledVp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: grayscale });
  if (!ctx) {
    page.cleanup();
    throw new Error('Canvas context unavailable.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: scaledVp }).promise;
  if (grayscale) {
    applyGrayscale(canvas);
  }
  page.cleanup();

  return {
    canvas,
    pageWidthPt: baseVp.width,
    pageHeightPt: baseVp.height,
  };
}
