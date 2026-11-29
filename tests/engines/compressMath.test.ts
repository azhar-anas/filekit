import { describe, expect, it } from 'vitest';
import {
  normalizeMonotonicEstimates,
  resolveCompressionMime,
  searchQualityForTargetSize,
} from '../../src/engines/image/compressImage';

describe('compressImage math and policies', () => {
  it('enforces monotonic estimates low >= medium >= high >= extreme and clamps to original size', () => {
    const est = normalizeMonotonicEstimates(
      { low: 900_000, medium: 950_000, high: 400_000, extreme: 500_000 },
      800_000,
      false,
    );
    expect(est.low).toBeLessThanOrEqual(800_000);
    expect(est.medium).toBeLessThanOrEqual(est.low);
    expect(est.high).toBeLessThanOrEqual(est.medium);
    expect(est.extreme).toBeLessThanOrEqual(est.high);
  });

  it('chooses JPG for opaque PNG/BMP and falls back cleanly when WebP encoding is unavailable or Portal-Safe is enabled', () => {
    expect(resolveCompressionMime({ hasAlpha: false, webpSupported: true, portalSafeOnly: false })).toBe('image/jpeg');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: true, portalSafeOnly: false })).toBe('image/webp');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: false, portalSafeOnly: false })).toBe('image/png');
    expect(resolveCompressionMime({ hasAlpha: true, webpSupported: true, portalSafeOnly: true })).toBe('image/png');
  });

  it('binary-searches quality to fit under target size and flags when minimum floor cannot meet tiny ceiling', async () => {
    // Simulated monotonic encoder: byte size = 50_000 + quality * 450_000.
    const encodeAt = async (q: number) => new Blob([new Uint8Array(Math.round(50_000 + q * 450_000))]);

    const hit = await searchQualityForTargetSize(encodeAt, 200_000);
    expect(hit.blob.size).toBeLessThanOrEqual(200_000);
    expect(hit.blob.size).toBeGreaterThan(170_000);
    expect(hit.reachedFloor).toBe(false);

    const floor = await searchQualityForTargetSize(encodeAt, 20_000);
    expect(floor.reachedFloor).toBe(true);
    expect(floor.quality).toBe(0.14);
    expect(floor.blob.size).toBe(113_000);
  });
});
