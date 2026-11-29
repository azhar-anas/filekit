# FileKit

Private, browser-based document and photo toolkit. Every operation runs locally inside your browser with zero file uploads and zero third-party runtime CDNs.

## Features

### PDF Studio
- **Compress Files:** Four compression levels (Low to Extreme), Target Max KB search, grayscale output, Portal-Safe JPG/PNG mode, lossless PDF cleanup vs raster compression, and an interactive before/after comparison slider.
- **Merge PDF:** Lossless vector PDF merging with drag-and-drop and keyboard reordering.
- **Split PDF:** Visual page picker, custom comma-separated ranges, and fixed-interval splitting.
- **Organize PDF:** Reorder, rotate 90 degrees, delete, reverse, and reset pages losslessly.
- **Watermark & Page Numbers:** Live interactive page preview with vector text watermarks and automatic page numbering.
- **Sign PDF:** Draw, type, or upload a PNG signature or stamp, place it visually across pages, and embed losslessly.

### Photo & Privacy Studio
- **Image Converter:** Batch convert between JPG, PNG, WebP, and 24-bit BMP with quality, background fill, and max-width resize controls.
- **Images to PDF:** Build A4, US Letter, or fit-to-image PDFs (merged or separate) with orientation, margin, and quality controls.
- **PDF to Images:** Render PDF pages up to 216 DPI (3x) as JPG, PNG, or WebP with ZIP batch download.
- **Crop & Resize Photo:** Interactive crop box with ID presets (`3x4`, `4x6`, `2x3`, `1:1`, `16:9`, `A4`), exact pixel resize, rotate, and flip.
- **Protect Photo:** Redact sensitive regions with Pixelate, Blur, or Solid masks plus verification text watermarks.
- **Clean Metadata:** Inspect and losslessly strip EXIF, GPS, IPTC, and XMP tags from JPEG (automatically baking rotated phone captures upright), PNG, WebP, and PDF metadata fields.

## Tech Stack

- React 19, TypeScript 5, Vite 6, React Router 7, Tailwind CSS v4
- `pdf-lib`, `pdfjs-dist` (local bundled worker), `jszip`
- Self-hosted `@fontsource/plus-jakarta-sans` and `@fontsource/dm-sans`

## Local Development

```bash
npm install
npm run dev
```

## Scripts

```bash
npm test        # Run Vitest unit and UI integration tests
npm run typecheck
npm run build   # Build static production bundle into dist/
npm run preview # Preview dist/ locally
```

## Static Hosting

FileKit builds into a static bundle (`dist/`) with `public/_redirects` included for SPA routing:

- **Cloudflare Pages / Netlify:** Connect this repository with build command `npm run build` and output directory `dist`.
- **Vercel:** Import this repository using the Vite preset (`npm run build`, output `dist`).
