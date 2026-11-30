import type { NormalizedRect } from './cropRedact';

interface CachedDetector {
  detect: (img: HTMLImageElement) => {
    detections: Array<{
      boundingBox?: { originX: number; originY: number; width: number; height: number };
      categories?: Array<{ score: number }>;
    }>;
  };
}

let detectorPromise: Promise<CachedDetector> | null = null;

async function getLocalFaceDetector(): Promise<CachedDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/wasm/mediapipe');
      const detector = await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: '/models/blaze_face_short_range.tflite',
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.35,
      });
      return detector as unknown as CachedDetector;
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

export async function detectFacesLocally(
  img: HTMLImageElement,
  minScore = 0.45,
): Promise<NormalizedRect[]> {
  const detector = await getLocalFaceDetector();
  const result = detector.detect(img);
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const boxes: NormalizedRect[] = [];

  for (const det of result.detections || []) {
    const score = det.categories?.[0]?.score ?? 1;
    if (score < minScore || !det.boundingBox) continue;
    const bb = det.boundingBox;
    // Expand box slightly so forehead and chin are fully covered by blur/pixelate.
    const padX = bb.width * 0.12;
    const padY = bb.height * 0.16;
    const x = Math.max(0, (bb.originX - padX) / w);
    const y = Math.max(0, (bb.originY - padY) / h);
    const right = Math.min(1, (bb.originX + bb.width + padX) / w);
    const bottom = Math.min(1, (bb.originY + bb.height + padY) / h);
    if (right - x > 0.01 && bottom - y > 0.01) {
      boxes.push({ x, y, width: right - x, height: bottom - y });
    }
  }

  return boxes;
}
