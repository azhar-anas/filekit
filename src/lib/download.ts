import JSZip from 'jszip';
import { disambiguateFilenames } from './format';

export interface DownloadableItem {
  name: string;
  blob: Blob;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export async function downloadBatch(items: DownloadableItem[], zipFilename: string): Promise<void> {
  if (items.length === 0) return;
  if (items.length === 1) {
    triggerDownload(items[0].blob, items[0].name);
    return;
  }

  const zip = new JSZip();
  const uniqueNames = disambiguateFilenames(items.map((item) => item.name));
  items.forEach((item, index) => {
    zip.file(uniqueNames[index], item.blob);
  });

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(zipBlob, zipFilename);
}
