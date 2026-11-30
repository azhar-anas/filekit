import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface PositionedTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

export interface ExtractedPageContent {
  pageNumber: number;
  items: PositionedTextItem[];
  plainText: string;
  rows: string[][];
  markdown: string;
  isScannedLikely: boolean;
}

function median(values: number[]): number {
  if (values.length === 0) return 12;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function buildRowsAndMarkdownFromItems(items: PositionedTextItem[]): {
  plainText: string;
  rows: string[][];
  markdown: string;
} {
  if (items.length === 0) {
    return { plainText: '', rows: [], markdown: '' };
  }

  const bodySize = median(items.map((it) => it.fontSize));
  const yTolerance = Math.max(3, bodySize * 0.45);

  // Sort top-to-bottom (descending PDF Y), then left-to-right (ascending X).
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  // Group into horizontal lines by Y proximity.
  const lineGroups: Array<{ y: number; maxFont: number; cells: PositionedTextItem[] }> = [];
  for (const item of sorted) {
    const last = lineGroups[lineGroups.length - 1];
    if (last && Math.abs(last.y - item.y) <= yTolerance) {
      last.cells.push(item);
      last.maxFont = Math.max(last.maxFont, item.fontSize);
    } else {
      lineGroups.push({ y: item.y, maxFont: item.fontSize, cells: [item] });
    }
  }

  const rows: string[][] = [];
  const plainLines: string[] = [];
  const mdLines: string[] = [];

  for (const line of lineGroups) {
    line.cells.sort((a, b) => a.x - b.x);

    // Split a line into table columns whenever horizontal gap exceeds typical word spacing.
    const rowCols: string[] = [];
    let currentCell = '';
    let prevRight = 0;

    for (let i = 0; i < line.cells.length; i++) {
      const item = line.cells[i];
      if (i === 0) {
        currentCell = item.text;
        prevRight = item.x + item.width;
        continue;
      }
      const gap = item.x - prevRight;
      const colBreakThreshold = Math.max(14, item.fontSize * 1.45);
      if (gap >= colBreakThreshold) {
        rowCols.push(currentCell.trim());
        currentCell = item.text;
      } else {
        const needsSpace = gap > Math.max(1.2, item.fontSize * 0.14);
        currentCell += (needsSpace ? ' ' : '') + item.text;
      }
      prevRight = Math.max(prevRight, item.x + item.width);
    }
    if (currentCell.trim()) rowCols.push(currentCell.trim());

    if (rowCols.length === 0) continue;
    rows.push(rowCols);

    const joined = rowCols.join('  ');
    plainLines.push(joined);

    const trimmed = joined.trim();
    if (/^([•●▪◦\-*]|\d+[.)])\s+/.test(trimmed)) {
      mdLines.push(trimmed.replace(/^[•●▪◦]\s+/, '- '));
    } else if (line.maxFont >= bodySize * 1.48 && trimmed.length <= 120) {
      mdLines.push(`# ${trimmed}`);
    } else if (line.maxFont >= bodySize * 1.2 && trimmed.length <= 120) {
      mdLines.push(`## ${trimmed}`);
    } else if (rowCols.length >= 3) {
      mdLines.push(`| ${rowCols.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
    } else {
      mdLines.push(trimmed);
    }
  }

  return {
    plainText: plainLines.join('\n'),
    rows,
    markdown: mdLines.join('\n\n'),
  };
}

export async function extractPdfPagesContent(
  pdfDoc: PDFDocumentProxy,
): Promise<ExtractedPageContent[]> {
  const results: ExtractedPageContent[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const items: PositionedTextItem[] = [];

    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const str = String(raw.str || '').trim();
      if (!str) continue;
      const t = raw.transform as number[];
      const fontSize = Math.max(6, Math.hypot(t[0] || 0, t[1] || 0) || Math.abs(t[3] || 12));
      items.push({
        text: str,
        x: t[4] || 0,
        y: t[5] || 0,
        width: Number(raw.width || str.length * fontSize * 0.5),
        fontSize,
      });
    }

    page.cleanup();
    const built = buildRowsAndMarkdownFromItems(items);
    results.push({
      pageNumber: p,
      items,
      plainText: built.plainText,
      rows: built.rows,
      markdown: built.markdown,
      isScannedLikely: items.length === 0,
    });
  }

  return results;
}

export function rowsToCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const safe = String(cell ?? '');
          return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(','),
    )
    .join('\r\n');
}
