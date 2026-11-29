export interface PageRangeGroup {
  label: string;
  pages: number[];
}

export interface ParsedRangeResult {
  groups: PageRangeGroup[];
  flat: number[];
  error: string | null;
}

let uidCounter = 1;

export function createUid(prefix = 'fk'): string {
  return `${prefix}_${uidCounter++}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  if (idx === 0 || val >= 100) return `${Math.round(val)} ${units[idx]}`;
  return `${val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`;
}

export function calcSavings(originalBytes: number, targetBytes: number): number {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0) return 0;
  return Math.max(0, Math.min(99, Math.round(((originalBytes - targetBytes) / originalBytes) * 100)));
}

export function getExtension(filename: string): string {
  const parts = String(filename || '').split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
}

export function getBaseName(filename: string): string {
  const value = String(filename || 'document');
  const dot = value.lastIndexOf('.');
  return dot > 0 ? value.slice(0, dot) : value;
}

export function ensureExtension(filename: string, ext: string, fallback = `document.${ext}`): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase();
  const trimmed = String(filename || '').trim();
  const base = trimmed || fallback;
  return base.toLowerCase().endsWith(`.${cleanExt}`) ? base : `${base}.${cleanExt}`;
}

export function parseRangeGroups(input: string, totalPages: number): ParsedRangeResult {
  const cleaned = String(input || '').trim();
  if (!cleaned) {
    return { groups: [], flat: [], error: 'Enter at least one range (for example, 1-3, 4-6).' };
  }
  const parts = cleaned
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { groups: [], flat: [], error: 'Enter valid page numbers.' };
  }

  const groups: PageRangeGroup[] = [];
  const flatSet = new Set<number>();

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const page = Number.parseInt(part, 10);
      if (page < 1 || page > totalPages) {
        return {
          groups: [],
          flat: [],
          error: `Page ${page} is out of bounds (1 to ${totalPages}).`,
        };
      }
      groups.push({ label: `Page ${page}`, pages: [page] });
      flatSet.add(page);
      continue;
    }

    if (/^\d+\s*-\s*\d+$/.test(part)) {
      const [start, end] = part.split('-').map((n) => Number.parseInt(n.trim(), 10));
      if (start < 1 || end < 1 || start > totalPages || end > totalPages || start > end) {
        return {
          groups: [],
          flat: [],
          error: `Range "${part}" is invalid for a ${totalPages}-page PDF.`,
        };
      }
      const pages: number[] = [];
      for (let p = start; p <= end; p++) {
        pages.push(p);
        flatSet.add(p);
      }
      groups.push({
        label: start === end ? `Page ${start}` : `Pages ${start}-${end}`,
        pages,
      });
      continue;
    }

    return {
      groups: [],
      flat: [],
      error: `Invalid syntax "${part}". Use formats like 1-3, 5.`,
    };
  }

  return {
    groups,
    flat: Array.from(flatSet).sort((a, b) => a - b),
    error: null,
  };
}

export function disambiguateFilenames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((rawName) => {
    if (!used.has(rawName)) {
      used.add(rawName);
      return rawName;
    }
    const dot = rawName.lastIndexOf('.');
    const stem = dot > 0 ? rawName.slice(0, dot) : rawName;
    const ext = dot > 0 ? rawName.slice(dot) : '';
    let suffix = 2;
    let candidate = `${stem}_${suffix}${ext}`;
    while (used.has(candidate)) {
      suffix += 1;
      candidate = `${stem}_${suffix}${ext}`;
    }
    used.add(candidate);
    return candidate;
  });
}

export function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const clean = String(hex || '#C81E1E').replace('#', '').trim();
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const value = Number.parseInt(expanded, 16);
  return {
    r: ((value >> 16) & 255) / 255,
    g: ((value >> 8) & 255) / 255,
    b: (value & 255) / 255,
  };
}

export function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
