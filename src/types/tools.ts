export type ToolCategory = 'pdf' | 'photo';

export type PdfStudioGroup = 'organize-optimize' | 'edit-convert' | 'security-privacy';
export type PhotoStudioGroup = 'optimize-convert' | 'edit-create' | 'security-privacy';

export type ToolId =
  | 'compress'
  | 'merge-pdf'
  | 'split-organize'
  | 'repair-pdf'
  | 'scan-to-pdf'
  | 'sign-pdf'
  | 'watermark-pdf'
  | 'crop-rotate-pdf'
  | 'edit-fill-pdf'
  | 'pdf-to-images'
  | 'pdf-to-excel-md'
  | 'html-to-pdf'
  | 'protect-unlock-pdf'
  | 'redact-pdf'
  | 'compare-pdf'
  | 'clean-metadata'
  | 'convert-image'
  | 'images-to-pdf'
  | 'html-to-image'
  | 'crop-resize'
  | 'photo-editor'
  | 'meme-generator'
  | 'blur-face'
  | 'protect-photo';

export interface ToolMeta {
  id: ToolId;
  path: string;
  aliases?: string[];
  name: string;
  shortName: string;
  /** Primary studio visual category when shown in neutral contexts. */
  category: ToolCategory;
  /** All studios/filter tabs where this tool belongs. */
  categories: ToolCategory[];
  pdfGroup?: PdfStudioGroup;
  photoGroup?: PhotoStudioGroup;
  /** Marks tools that process both PDF and Photo formats on a single shared route. */
  dualFormat?: boolean;
  summary: string;
  formatsLabel: string;
  quickNav?: boolean;
  keywords: string[];
}

export interface StudioColumnDef<G extends string> {
  id: G;
  title: string;
}

export const PDF_STUDIO_COLUMNS: StudioColumnDef<PdfStudioGroup>[] = [
  { id: 'organize-optimize', title: 'ORGANIZE & OPTIMIZE' },
  { id: 'edit-convert', title: 'EDIT & CONVERT' },
  { id: 'security-privacy', title: 'SECURITY & PRIVACY' },
];

export const PHOTO_STUDIO_COLUMNS: StudioColumnDef<PhotoStudioGroup>[] = [
  { id: 'optimize-convert', title: 'OPTIMIZE & CONVERT' },
  { id: 'edit-create', title: 'EDIT & CREATE' },
  { id: 'security-privacy', title: 'SECURITY & PRIVACY' },
];

export const TOOL_REGISTRY: ToolMeta[] = [
  // PDF Studio: Organize & Optimize
  {
    id: 'compress',
    path: '/tools/compress',
    aliases: ['/compress'],
    name: 'Compress Files',
    shortName: 'Compress Files',
    category: 'pdf',
    categories: ['pdf', 'photo'],
    pdfGroup: 'organize-optimize',
    photoGroup: 'optimize-convert',
    dualFormat: true,
    summary: 'Shrink images and PDFs with 4 compression levels, grayscale mode, or a target KB ceiling.',
    formatsLabel: 'JPG, PNG, WebP, BMP, PDF',
    quickNav: true,
    keywords: [
      'shrink',
      'size',
      'kb',
      'mb',
      'optimize',
      'grayscale',
      'pdf',
      'photo',
      'image',
      'kompres',
      'kecilkan',
      'perkecil',
      'ukuran',
      'foto',
      'ringankan',
    ],
  },
  {
    id: 'merge-pdf',
    path: '/tools/merge-pdf',
    aliases: ['/merge-pdf', '/merge'],
    name: 'Merge PDF',
    shortName: 'Merge PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'organize-optimize',
    summary: 'Combine multiple PDF documents losslessly in the exact order you arrange.',
    formatsLabel: 'PDF',
    quickNav: true,
    keywords: [
      'combine',
      'join',
      'concat',
      'bundle',
      'documents',
      'gabung',
      'satukan',
      'lampiran',
      'dokumen',
    ],
  },
  {
    id: 'split-organize',
    path: '/tools/split-organize',
    aliases: ['/tools/split-pdf', '/tools/organize-pdf', '/split', '/organize'],
    name: 'Split & Organize',
    shortName: 'Split PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'organize-optimize',
    summary: 'Split by ranges or fixed pages, extract or delete sheets, rotate 90 degrees, and drag to reorder.',
    formatsLabel: 'PDF',
    quickNav: true,
    keywords: [
      'split',
      'organize',
      'extract',
      'ranges',
      'separate',
      'cut',
      'pages',
      'reorder',
      'rotate',
      'delete',
      'remove',
      'sort',
      'reverse',
      'pisah',
      'potong',
      'hapus halaman',
      'urutkan',
      'atur',
      'putar',
    ],
  },
  {
    id: 'repair-pdf',
    path: '/tools/repair-pdf',
    aliases: ['/repair-pdf'],
    name: 'Repair PDF',
    shortName: 'Repair PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'organize-optimize',
    summary: 'Reconstruct damaged XREF tables and broken PDF structures locally using QPDF WebAssembly.',
    formatsLabel: 'PDF',
    keywords: [
      'repair',
      'fix',
      'recover',
      'corrupt',
      'corrupted',
      'xref',
      'broken',
      'qpdf',
      'perbaiki',
      'rusak',
      'pulihkan',
      'error',
    ],
  },
  {
    id: 'scan-to-pdf',
    path: '/tools/scan-to-pdf',
    aliases: ['/scan-to-pdf'],
    name: 'Scan to PDF',
    shortName: 'Scan to PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'organize-optimize',
    summary: 'Capture pages from camera or local photos, crop, enhance contrast, reorder, and export to PDF.',
    formatsLabel: 'Camera / Photo -> PDF',
    keywords: [
      'scan',
      'camera',
      'document',
      'receipt',
      'capture',
      'bw',
      'contrast',
      'grayscale',
      'kamera',
      'pindai',
      'foto dokumen',
      'struk',
      'berkas',
    ],
  },

  // PDF Studio: Edit & Convert
  {
    id: 'sign-pdf',
    path: '/tools/sign-pdf',
    aliases: ['/sign-pdf'],
    name: 'Sign PDF',
    shortName: 'Sign PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Draw, type, or upload a signature or stamp PNG and place it visually on any PDF page.',
    formatsLabel: 'PDF + PNG',
    keywords: [
      'signature',
      'esign',
      'stamp',
      'initials',
      'contract',
      'form',
      'tanda tangan',
      'ttd',
      'paraf',
      'stempel',
      'materai',
      'kontrak',
    ],
  },
  {
    id: 'watermark-pdf',
    path: '/tools/watermark-pdf',
    aliases: ['/watermark-pdf'],
    name: 'Watermark & Page Numbers',
    shortName: 'Watermark',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Stamp text watermarks and automatic page numbers on PDFs with a live page preview.',
    formatsLabel: 'PDF',
    keywords: [
      'stamp',
      'confidential',
      'numbering',
      'footer',
      'header',
      'watermark',
      'nomor halaman',
      'tanda air',
      'rahasia',
      'halaman',
    ],
  },
  {
    id: 'crop-rotate-pdf',
    path: '/tools/crop-rotate-pdf',
    aliases: ['/crop-rotate-pdf'],
    name: 'Crop & Rotate PDF',
    shortName: 'Crop & Rotate PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Trim margins visually with an interactive crop box and rotate individual or all pages losslessly.',
    formatsLabel: 'PDF',
    keywords: [
      'crop',
      'trim',
      'margin',
      'rotate',
      '90',
      '180',
      '270',
      'orientation',
      'potong',
      'pangkas',
      'putar',
      'rotasi',
    ],
  },
  {
    id: 'edit-fill-pdf',
    path: '/tools/edit-fill-pdf',
    aliases: ['/edit-fill-pdf', '/fill-pdf'],
    name: 'Edit & Fill Forms',
    shortName: 'Edit & Fill',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Fill interactive PDF AcroForm fields with optional flattening, or add text, shapes, arrows, and drawings.',
    formatsLabel: 'PDF',
    keywords: [
      'edit',
      'fill',
      'form',
      'acroform',
      'flatten',
      'annotate',
      'text',
      'arrow',
      'draw',
      'isi formulir',
      'formulir',
      'anotasi',
      'tulis',
      'kotak',
      'panah',
    ],
  },
  {
    id: 'pdf-to-images',
    path: '/tools/pdf-to-images',
    aliases: ['/pdf-to-images'],
    name: 'PDF to Images',
    shortName: 'PDF to Images',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Render PDF pages into crisp JPG, PNG, or WebP images up to 216 DPI with ZIP download.',
    formatsLabel: 'PDF -> JPG, PNG, WebP',
    keywords: [
      'render',
      'export',
      'dpi',
      'pages',
      'picture',
      'jpg',
      'png',
      'webp',
      'gambar',
      'foto',
      'ekspor',
      'halaman',
    ],
  },
  {
    id: 'pdf-to-excel-md',
    path: '/tools/pdf-to-excel-md',
    aliases: ['/pdf-to-excel', '/pdf-to-markdown'],
    name: 'PDF to Excel / Markdown',
    shortName: 'PDF to Excel / MD',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Extract digital PDF tables into .xlsx or .csv spreadsheets, or convert structured text to Markdown.',
    formatsLabel: 'PDF -> XLSX, CSV, MD',
    keywords: [
      'excel',
      'xlsx',
      'csv',
      'table',
      'spreadsheet',
      'markdown',
      'md',
      'extract text',
      'tabel',
      'ekstrak',
      'data',
      'teks',
    ],
  },
  {
    id: 'html-to-pdf',
    path: '/tools/html-to-pdf',
    aliases: ['/html-to-pdf'],
    name: 'HTML to PDF',
    shortName: 'HTML to PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'edit-convert',
    summary: 'Render local HTML files or pasted HTML/CSS snippets inside a sandboxed preview and export to PDF.',
    formatsLabel: 'HTML -> PDF',
    keywords: [
      'html',
      'css',
      'webpage',
      'invoice',
      'code',
      'snippet',
      'print',
      'cetak',
      'kode',
      'halaman web',
    ],
  },

  // PDF Studio: Security & Privacy
  {
    id: 'protect-unlock-pdf',
    path: '/tools/protect-unlock-pdf',
    aliases: ['/protect-pdf', '/unlock-pdf'],
    name: 'Protect & Unlock PDF',
    shortName: 'Protect & Unlock',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'security-privacy',
    summary: 'Encrypt PDFs with AES-256 passwords or unlock password-protected PDFs locally in a Web Worker.',
    formatsLabel: 'PDF (AES-256)',
    keywords: [
      'password',
      'protect',
      'encrypt',
      'lock',
      'unlock',
      'decrypt',
      'aes',
      'security',
      'kunci',
      'buka',
      'sandi',
      'kata sandi',
      'gembok',
      'enkripsi',
    ],
  },
  {
    id: 'redact-pdf',
    path: '/tools/redact-pdf',
    aliases: ['/redact-pdf'],
    name: 'Redact PDF',
    shortName: 'Redact PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'security-privacy',
    summary: 'Draw opaque redaction boxes and permanently rasterize redacted pages so hidden text is destroyed.',
    formatsLabel: 'PDF',
    keywords: [
      'redact',
      'censor',
      'blackout',
      'mask',
      'sensitive',
      'privacy',
      'destroy text',
      'sensor',
      'tutup',
      'hitamkan',
      'nik',
      'ktp',
      'rahasia',
      'privasi',
    ],
  },
  {
    id: 'compare-pdf',
    path: '/tools/compare-pdf',
    aliases: ['/compare-pdf'],
    name: 'Compare PDF',
    shortName: 'Compare PDF',
    category: 'pdf',
    categories: ['pdf'],
    pdfGroup: 'security-privacy',
    summary: 'Spot revisions between two PDFs with pixel-level visual overlay diff and line-by-line text diff.',
    formatsLabel: 'PDF vs PDF',
    keywords: [
      'compare',
      'diff',
      'changes',
      'revision',
      'visual',
      'text diff',
      'contract',
      'bandingkan',
      'beda',
      'perbedaan',
      'revisi',
    ],
  },
  {
    id: 'clean-metadata',
    path: '/tools/clean-metadata',
    aliases: ['/clean-metadata'],
    name: 'Clean Metadata',
    shortName: 'Clean Metadata',
    category: 'pdf',
    categories: ['pdf', 'photo'],
    pdfGroup: 'security-privacy',
    photoGroup: 'security-privacy',
    dualFormat: true,
    summary: 'Inspect and strip EXIF camera/GPS tags from photos and author/XMP properties from PDFs.',
    formatsLabel: 'JPG, PNG, WebP, PDF',
    keywords: [
      'exif',
      'gps',
      'strip',
      'privacy',
      'author',
      'info',
      'remove',
      'xmp',
      'metadata',
      'hapus data',
      'lokasi',
      'kamera',
      'bersihkan',
      'privasi',
    ],
  },

  // Photo Studio: Optimize & Convert
  {
    id: 'convert-image',
    path: '/tools/convert-image',
    aliases: ['/convert-image'],
    name: 'Image Converter',
    shortName: 'Image Converter',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'optimize-convert',
    summary: 'Batch convert photos across JPG, PNG, WebP, 24-bit BMP, and AVIF with resize and quality controls.',
    formatsLabel: 'JPG, PNG, WebP, BMP, AVIF',
    keywords: [
      'format',
      'bmp',
      'webp',
      'png',
      'jpg',
      'jpeg',
      'avif',
      'batch',
      'convert',
      'konversi',
      'ubah format',
      'foto',
      'gambar',
    ],
  },
  {
    id: 'images-to-pdf',
    path: '/tools/images-to-pdf',
    aliases: ['/images-to-pdf'],
    name: 'Images to PDF',
    shortName: 'Images to PDF',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'optimize-convert',
    summary: 'Turn scans and photos into A4, US Letter, or fit-to-image PDFs with custom margins and order.',
    formatsLabel: 'JPG, PNG, WebP -> PDF',
    keywords: [
      'photo',
      'scan',
      'a4',
      'letter',
      'document',
      'foto ke pdf',
      'gambar ke pdf',
      'foto',
      'lampiran',
    ],
  },
  {
    id: 'html-to-image',
    path: '/tools/html-to-image',
    aliases: ['/html-to-image'],
    name: 'HTML to Image',
    shortName: 'HTML to Image',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'optimize-convert',
    summary: 'Render local HTML files or pasted HTML/CSS into crisp PNG, JPG, or WebP screenshots.',
    formatsLabel: 'HTML -> PNG, JPG, WebP',
    keywords: [
      'html',
      'css',
      'screenshot',
      'png',
      'jpg',
      'webp',
      'banner',
      'card',
      'gambar',
      'kode',
      'tangkapan layar',
    ],
  },

  // Photo Studio: Edit & Create
  {
    id: 'crop-resize',
    path: '/tools/crop-resize',
    aliases: ['/crop-resize'],
    name: 'Crop, Resize & Rotate',
    shortName: 'Crop & Resize',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'edit-create',
    summary: 'Crop with ID photo presets (3x4, 4x6, 1:1, A4), resize exact pixels, rotate freely or 90 degrees, and flip.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: [
      'pas foto',
      'id photo',
      '3x4',
      '4x6',
      'aspect',
      'trim',
      'flip',
      'rotate',
      'angle',
      'straighten',
      'potong',
      'ubah ukuran',
      'putar',
      'balik',
      'foto',
    ],
  },
  {
    id: 'photo-editor',
    path: '/tools/photo-editor',
    aliases: ['/photo-editor'],
    name: 'Photo Editor',
    shortName: 'Photo Editor',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'edit-create',
    summary: 'Adjust brightness, contrast, saturation, color presets, text overlays, rectangles, and arrows with undo/redo.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: [
      'edit',
      'filter',
      'brightness',
      'contrast',
      'saturation',
      'sepia',
      'warm',
      'annotate',
      'arrow',
      'text',
      'edit foto',
      'kecerahan',
      'warna',
      'teks',
      'panah',
    ],
  },
  {
    id: 'meme-generator',
    path: '/tools/meme-generator',
    aliases: ['/meme-generator'],
    name: 'Meme Generator',
    shortName: 'Meme Generator',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'edit-create',
    summary: 'Add top, bottom, and custom draggable bold captions with crisp black outline and instant export.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: [
      'meme',
      'caption',
      'impact',
      'text',
      'funny',
      'poster',
      'tulisan',
      'foto',
      'stiker',
    ],
  },

  // Photo Studio: Security & Privacy
  {
    id: 'blur-face',
    path: '/tools/blur-face',
    aliases: ['/blur-face'],
    name: 'Blur Face & Censor',
    shortName: 'Blur Face',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'security-privacy',
    summary: 'One-click local face detection plus manual box and brush censorship with blur, pixelate, or solid masks.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: [
      'face',
      'blur',
      'pixelate',
      'mosaic',
      'censor',
      'brush',
      'detect',
      'privacy',
      'wajah',
      'muka',
      'sensor',
      'buram',
      'mozaik',
      'ktp',
      'nik',
    ],
  },
  {
    id: 'protect-photo',
    path: '/tools/protect-photo',
    aliases: ['/protect-photo'],
    name: 'Protect Photo',
    shortName: 'Protect Photo',
    category: 'photo',
    categories: ['photo'],
    photoGroup: 'security-privacy',
    summary: 'Redact sensitive ID regions and apply diagonal or tiled verification watermarks before sharing.',
    formatsLabel: 'JPG, PNG, WebP',
    keywords: [
      'ktp',
      'id',
      'blur',
      'redact',
      'censor',
      'watermark',
      'privacy',
      'nik',
      'sensor',
      'verifikasi',
      'foto',
      'lindungi',
    ],
  },
];

export function getToolById(id: ToolId): ToolMeta {
  const found = TOOL_REGISTRY.find((tool) => tool.id === id);
  if (!found) {
    throw new Error(`Unknown tool id: ${id}`);
  }
  return found;
}

export function resolveToolByPathname(pathname: string): ToolMeta | null {
  const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return (
    TOOL_REGISTRY.find(
      (tool) => tool.path === normalized || (tool.aliases ? tool.aliases.includes(normalized) : false),
    ) ?? null
  );
}

export function getToolsForStudio(studio: ToolCategory): ToolMeta[] {
  return TOOL_REGISTRY.filter((tool) => tool.categories.includes(studio));
}

export function getToolsByStudioColumn(
  studio: 'pdf',
  group: PdfStudioGroup,
): ToolMeta[];
export function getToolsByStudioColumn(
  studio: 'photo',
  group: PhotoStudioGroup,
): ToolMeta[];
export function getToolsByStudioColumn(
  studio: ToolCategory,
  group: PdfStudioGroup | PhotoStudioGroup,
): ToolMeta[] {
  if (studio === 'pdf') {
    return TOOL_REGISTRY.filter((tool) => tool.categories.includes('pdf') && tool.pdfGroup === group);
  }
  return TOOL_REGISTRY.filter((tool) => tool.categories.includes('photo') && tool.photoGroup === group);
}

export function searchTools(query: string, filter: 'all' | ToolCategory = 'all'): ToolMeta[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return TOOL_REGISTRY.filter((tool) => {
    if (filter !== 'all' && !tool.categories.includes(filter)) return false;
    if (tokens.length === 0) return true;
    const haystack =
      `${tool.name} ${tool.shortName} ${tool.summary} ${tool.formatsLabel} ${tool.categories.join(' ')} ${tool.keywords.join(' ')}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}
