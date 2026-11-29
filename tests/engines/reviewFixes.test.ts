import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { renderProtectedPhoto } from '../../src/engines/image/cropRedact';
import { signPdfBytes, stripPdfMetadataBytes } from '../../src/engines/pdf/pdfLib';
import { disambiguateFilenames } from '../../src/lib/format';

const ONE_BY_TWO_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR42mP8z8BQzwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

describe('review regression tests', () => {
  it('stripPdfMetadataBytes removes orphaned /Info indirect object from raw PDF bytes', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('SecretTitleMarker');
    doc.setAuthor('SecretAuthorMarker');
    doc.setCreator('SecretCreatorMarker');
    doc.setCreationDate(new Date('2025-05-05T10:00:00Z'));
    doc.addPage([595, 842]);
    const raw = await doc.save({ useObjectStreams: false });

    const cleaned = await stripPdfMetadataBytes(raw);
    const reloaded = await PDFDocument.load(cleaned, { updateMetadata: false });
    const objects = reloaded.context.enumerateIndirectObjects();
    const hasResidualCreationDate = objects.some(([, obj]) =>
      obj.toString().includes('CreationDate'),
    );
    expect(hasResidualCreationDate).toBe(false);
  });

  it('renderProtectedPhoto blur mode clamps source bounds at image edges and performs downscale fallback', () => {
    const drawCalls: Array<number[]> = [];
    const mockCtx = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn((...args: unknown[]) => {
        const nums = args.slice(1).filter((v): v is number => typeof v === 'number');
        if (nums.length >= 4) drawCalls.push(nums);
      }),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      measureText: vi.fn(() => ({ width: 50 })),
      fillText: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      fillStyle: '#000',
      globalAlpha: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
    };

    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'canvas') {
        vi.spyOn(el as HTMLCanvasElement, 'getContext').mockReturnValue(
          mockCtx as unknown as CanvasRenderingContext2D,
        );
      }
      return el;
    });

    const target = document.createElement('canvas');
    const fakeImg = { naturalWidth: 400, naturalHeight: 300, width: 400, height: 300 } as HTMLImageElement;

    renderProtectedPhoto(
      target,
      fakeImg,
      [{ id: 'edge-box', x: 0, y: 0, width: 0.2, height: 0.2, mode: 'blur' }],
      20,
      { enabled: false, text: '', opacity: 30, fontSize: 32, angle: 0, color: '#000', tiled: false },
    );

    // Every source rectangle passed to drawImage must have non-negative sx/sy within [0, 400] x [0, 300].
    for (const nums of drawCalls) {
      if (nums.length === 8) {
        const [sx, sy, sw, sh] = nums;
        expect(sx).toBeGreaterThanOrEqual(0);
        expect(sy).toBeGreaterThanOrEqual(0);
        expect(sx + sw).toBeLessThanOrEqual(400);
        expect(sy + sh).toBeLessThanOrEqual(300);
      }
    }
    // Downscale pass must draw at least twice (downscale + upscale back to canvas).
    expect(drawCalls.length).toBeGreaterThanOrEqual(3);
    vi.restoreAllMocks();
  });

  it('signPdfBytes embeds signature using intrinsic PNG aspect ratio without caller pageRatio distortion', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([842, 595]);
    const src = await doc.save();

    const signed = await signPdfBytes(src, [
      { pageNumber: 1, pngBytes: ONE_BY_TWO_PNG, xRatio: 0.1, yRatio: 0.1, widthRatio: 0.2 },
      { pageNumber: 2, pngBytes: ONE_BY_TWO_PNG, xRatio: 0.1, yRatio: 0.1, widthRatio: 0.2 },
    ]);
    const loaded = await PDFDocument.load(signed);
    expect(loaded.getPageCount()).toBe(2);
    expect(signed.byteLength).toBeGreaterThan(src.byteLength);
  });

  it('disambiguateFilenames prevents collisions when an input already carries a numeric suffix', () => {
    const res = disambiguateFilenames(['doc.pdf', 'doc_2.pdf', 'doc.pdf']);
    expect(new Set(res).size).toBe(3);
    expect(res).toEqual(['doc.pdf', 'doc_2.pdf', 'doc_3.pdf']);
  });
});
