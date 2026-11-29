import { describe, expect, it } from 'vitest';
import {
  calcSavings,
  disambiguateFilenames,
  ensureExtension,
  formatBytes,
  getBaseName,
  getExtension,
  hexToRgb01,
  parseRangeGroups,
} from '../../src/lib/format';

describe('format utilities', () => {
  it('formats byte sizes cleanly across units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-50)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(15360)).toBe('15.0 KB');
    expect(formatBytes(153600)).toBe('150 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.50 MB');
  });

  it('computes clamped savings percentages', () => {
    expect(calcSavings(1000, 400)).toBe(60);
    expect(calcSavings(1000, 1200)).toBe(0);
    expect(calcSavings(0, 100)).toBe(0);
    expect(calcSavings(1000, 1)).toBe(99);
  });

  it('extracts base names, extensions, and enforces target extension', () => {
    expect(getExtension('Report.Final.PDF')).toBe('pdf');
    expect(getExtension('README')).toBe('');
    expect(getBaseName('Report.Final.PDF')).toBe('Report.Final');
    expect(getBaseName('README')).toBe('README');
    expect(ensureExtension('contract', 'pdf')).toBe('contract.pdf');
    expect(ensureExtension('contract.PDF', 'pdf')).toBe('contract.PDF');
    expect(ensureExtension('   ', 'pdf', 'fallback.pdf')).toBe('fallback.pdf');
  });

  it('parses valid comma-separated page ranges and single pages', () => {
    const res = parseRangeGroups('1-3, 5, 7-7', 10);
    expect(res.error).toBeNull();
    expect(res.groups).toEqual([
      { label: 'Pages 1-3', pages: [1, 2, 3] },
      { label: 'Page 5', pages: [5] },
      { label: 'Page 7', pages: [7] },
    ]);
    expect(res.flat).toEqual([1, 2, 3, 5, 7]);
  });

  it('rejects empty, malformed, reversed, and out-of-bounds page ranges', () => {
    expect(parseRangeGroups('', 5).error).toBeTruthy();
    expect(parseRangeGroups('0-2', 5).error).toContain('invalid');
    expect(parseRangeGroups('4-2', 5).error).toContain('invalid');
    expect(parseRangeGroups('1-6', 5).error).toContain('invalid');
    expect(parseRangeGroups('abc', 5).error).toContain('Invalid syntax');
    expect(parseRangeGroups('9', 5).error).toContain('out of bounds');
  });

  it('disambiguates duplicate filenames cleanly for ZIP bundles', () => {
    expect(
      disambiguateFilenames(['doc.pdf', 'doc.pdf', 'doc.pdf', 'photo.jpg', 'noext', 'noext']),
    ).toEqual(['doc.pdf', 'doc_2.pdf', 'doc_3.pdf', 'photo.jpg', 'noext', 'noext_2']);
  });

  it('converts 3-digit and 6-digit hex colors to normalized RGB channels', () => {
    expect(hexToRgb01('#C81E1E')).toEqual({
      r: 200 / 255,
      g: 30 / 255,
      b: 30 / 255,
    });
    expect(hexToRgb01('#fff')).toEqual({ r: 1, g: 1, b: 1 });
  });
});
