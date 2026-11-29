import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from './pdfWorkerEntry?worker&url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { applyGrayscale } from '../image/canvas';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfJsDocument = PDFDocumentProxy;

const GENUINE_PDF_ERROR_NAMES = new Set([
  'PasswordException',
  'InvalidPDFException',
  'MissingPDFException',
  'FormatError',
]);

let workerInitPromise: Promise<void> | null = null;

async function enableMainThreadWorker(): Promise<void> {
  const scope = globalThis as Record<string, unknown>;
  if (!scope.pdfjsWorker) {
    scope.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  }
}

function probeModuleWorker(url: string): Promise<boolean> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    let worker: Worker | null = null;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        worker?.terminate();
      } catch {
        // Ignore cleanup errors on already-failed workers.
      }
      resolve(ok);
    };

    const timer = setTimeout(() => finish(false), 5000);

    try {
      worker = new Worker(url, { type: 'module' });
      worker.addEventListener('message', (event: MessageEvent) => {
        if (event.data && typeof event.data === 'object' && event.data.action === 'ready') {
          finish(true);
        }
      });
      worker.addEventListener('error', () => finish(false));
      worker.addEventListener('messageerror', () => finish(false));
    } catch {
      finish(false);
    }
  });
}

// Verify once per session whether the dedicated JS Web Worker can boot; if blocked by
// host MIME rules, CSP, or extensions, populate globalThis.pdfjsWorker before PDF.js
// caches a rejected fake-worker promise internally.
function ensureWorkerReady(): Promise<void> {
  if (!workerInitPromise) {
    workerInitPromise = (async () => {
      const ok = await probeModuleWorker(pdfWorkerUrl);
      if (!ok) {
        await enableMainThreadWorker();
      }
    })().catch((err) => {
      workerInitPromise = null;
      throw err;
    });
  }
  return workerInitPromise;
}

function getErrorName(err: unknown): string {
  return err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) return String(err.message);
  return '';
}

function toUserPdfError(err: unknown): Error {
  const name = getErrorName(err);
  if (name === 'PasswordException') {
    return new Error('This PDF is password-protected and cannot be opened.');
  }
  if (GENUINE_PDF_ERROR_NAMES.has(name)) {
    return new Error('This PDF file appears corrupted or unsupported.');
  }
  console.error('[FileKit PDF]', err);
  const detail = getErrorMessage(err);
  return new Error(detail ? `Unable to open PDF: ${detail}` : 'Unable to open this PDF file.');
}

export async function openPdfJs(fileOrBytes: File | Uint8Array | ArrayBuffer): Promise<PDFDocumentProxy> {
  const rawBytes =
    fileOrBytes instanceof File
      ? new Uint8Array(await fileOrBytes.arrayBuffer())
      : fileOrBytes instanceof Uint8Array
        ? fileOrBytes
        : new Uint8Array(fileOrBytes);

  try {
    await ensureWorkerReady();
    const task = pdfjsLib.getDocument({
      // Pass a cloned buffer so transferring it to a worker never detaches caller bytes.
      data: rawBytes.slice(),
      isEvalSupported: false,
      useSystemFonts: true,
    });
    return await task.promise;
  } catch (err) {
    throw toUserPdfError(err);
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
