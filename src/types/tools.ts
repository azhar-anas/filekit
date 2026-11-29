export type ToolCategory = 'pdf' | 'photo';

export type ToolId =
  | 'compress'
  | 'merge-pdf'
  | 'split-pdf'
  | 'organize-pdf'
  | 'watermark-pdf'
  | 'sign-pdf'
  | 'convert-image'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'crop-resize'
  | 'protect-photo'
  | 'clean-metadata';

export interface ToolMeta {
  id: ToolId;
  path: string;
  name: string;
  shortName: string;
  category: ToolCategory;
  summary: string;
  formatsLabel: string;
  spotlight?: boolean;
  quickNav?: boolean;
  keywords: string[];
}

export const TOOL_REGISTRY: ToolMeta[] = [
  {
    id: 'compress',
    path: '/tools/compress',
    name: 'Compress Files',
    shortName: 'Compress',
    category: 'pdf',
    summary: 'Shrink images and PDFs with 4 compression levels, grayscale mode, or a target KB ceiling.',
    formatsLabel: 'JPG, PNG, WebP, BMP, PDF',
    spotlight: true,
    quickNav: true,
    keywords: ['shrink', 'size', 'kb', 'mb', 'optimize', 'grayscale', 'pdf', 'photo', 'image'],
  },
  {
    id: 'merge-pdf',
    path: '/tools/merge-pdf',
    name: 'Merge PDF',
    shortName: 'Merge PDF',
    category: 'pdf',
    summary: 'Combine multiple PDF documents losslessly in the exact order you arrange.',
    formatsLabel: 'PDF',
    spotlight: true,
    quickNav: true,
    keywords: ['combine', 'join', 'concat', 'bundle', 'documents'],
  },
  {
    id: 'split-pdf',
    path: '/tools/split-pdf',
    name: 'Split PDF',
    shortName: 'Split PDF',
    category: 'pdf',
    summary: 'Extract selected pages visually, split by custom ranges, or divide into fixed intervals.',
    formatsLabel: 'PDF',
    quickNav: true,
    keywords: ['extract', 'ranges', 'separate', 'cut', 'pages'],
  },
  {
    id: 'organize-pdf',
    path: '/tools/organize-pdf',
    name: 'Organize PDF',
    shortName: 'Organize',
    category: 'pdf',
    summary: 'Reorder pages, rotate individual sheets by 90 degrees, or remove blank pages losslessly.',
    formatsLabel: 'PDF',
    keywords: ['reorder', 'rotate', 'delete', 'remove', 'sort', 'reverse'],
  },
  {
    id: 'watermark-pdf',
    path: '/tools/watermark-pdf',
    name: 'Watermark & Page Numbers',
    shortName: 'Watermark',
    category: 'pdf',
    summary: 'Stamp text watermarks and automatic page numbers on PDFs with a live page preview.',
    formatsLabel: 'PDF',
    keywords: ['stamp', 'confidential', 'numbering', 'footer', 'header'],
  },
  {
    id: 'sign-pdf',
    path: '/tools/sign-pdf',
    name: 'Sign PDF',
    shortName: 'Sign PDF',
    category: 'pdf',
    summary: 'Draw, type, or upload a signature or stamp PNG and place it visually on any PDF page.',
    formatsLabel: 'PDF + PNG',
    quickNav: true,
    keywords: ['signature', 'esign', 'stamp', 'initials', 'contract', 'form'],
  },
  {
    id: 'convert-image',
    path: '/tools/convert-image',
    name: 'Image Converter',
    shortName: 'Convert Image',
    category: 'photo',
    summary: 'Batch convert photos between JPG, PNG, WebP, and 24-bit BMP with resize and quality controls.',
    formatsLabel: 'JPG, PNG, WebP, BMP',
    keywords: ['format', 'bmp', 'webp', 'png', 'jpg', 'jpeg', 'batch'],
  },
  {
    id: 'images-to-pdf',
    path: '/tools/images-to-pdf',
    name: 'Images to PDF',
    shortName: 'Images to PDF',
    category: 'photo',
    summary: 'Turn scans and photos into A4, US Letter, or fit-to-image PDFs with custom margins and order.',
    formatsLabel: 'JPG, PNG, WebP -> PDF',
    keywords: ['photo', 'scan', 'a4', 'letter', 'document'],
  },
  {
    id: 'pdf-to-images',
    path: '/tools/pdf-to-images',
    name: 'PDF to Images',
    shortName: 'PDF to Images',
    category: 'photo',
    summary: 'Render PDF pages into crisp JPG, PNG, or WebP images up to 216 DPI with ZIP download.',
    formatsLabel: 'PDF -> JPG, PNG, WebP',
    keywords: ['render', 'export', 'dpi', 'pages', 'picture'],
  },
  {
    id: 'crop-resize',
    path: '/tools/crop-resize',
    name: 'Crop & Resize Photo',
    shortName: 'Crop & Resize',
    category: 'photo',
    summary: 'Crop with ID photo presets (3x4, 4x6, 2x3, 1:1, A4), resize exact dimensions, rotate, and flip.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: ['pas foto', 'id photo', '3x4', '4x6', 'aspect', 'trim', 'flip', 'rotate'],
  },
  {
    id: 'protect-photo',
    path: '/tools/protect-photo',
    name: 'Protect Photo',
    shortName: 'Protect Photo',
    category: 'photo',
    summary: 'Blur or redact sensitive regions and add verification text watermarks before sharing IDs.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: ['ktp', 'id', 'blur', 'redact', 'censor', 'watermark', 'privacy'],
  },
  {
    id: 'clean-metadata',
    path: '/tools/clean-metadata',
    name: 'Clean Metadata',
    shortName: 'Clean Metadata',
    category: 'photo',
    summary: 'Inspect and strip EXIF camera/GPS tags from photos and author properties from PDFs.',
    formatsLabel: 'JPG, PNG, WebP, PDF',
    keywords: ['exif', 'gps', 'strip', 'privacy', 'author', 'info', 'remove'],
  },
];

export function getToolById(id: ToolId): ToolMeta {
  const found = TOOL_REGISTRY.find((tool) => tool.id === id);
  if (!found) {
    throw new Error(`Unknown tool id: ${id}`);
  }
  return found;
}
