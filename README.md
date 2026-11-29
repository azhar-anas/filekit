<div align="center">
  <img src="./public/favicon.svg" width="56" height="56" alt="FileKit logo" />
  <h1>FileKit</h1>
  <p>
    <strong>Private, browser-based document and photo toolkit.</strong><br />
    12 everyday PDF, photo, and privacy tools running locally in your browser with zero file uploads.
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=000000" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=ffffff" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=ffffff" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=ffffff" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/React_Router-7-CA4245?style=for-the-badge&logo=reactrouter&logoColor=ffffff" alt="React Router 7" />
  </p>
  <p>
    <img src="https://img.shields.io/badge/PDF.js-4.10-E1251B?style=for-the-badge&logo=mozilla&logoColor=ffffff" alt="PDF.js 4.10" />
    <img src="https://img.shields.io/badge/pdf--lib-1.17-1F2937?style=for-the-badge&logo=adobeacrobatreader&logoColor=ffffff" alt="pdf-lib 1.17" />
    <img src="https://img.shields.io/badge/JSZip-3.10-D97706?style=for-the-badge&logo=files&logoColor=ffffff" alt="JSZip 3.10" />
    <img src="https://img.shields.io/badge/Vitest-3-6E9F18?style=for-the-badge&logo=vitest&logoColor=ffffff" alt="Vitest 3" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2563EB?style=for-the-badge" alt="MIT License" /></a>
  </p>
</div>

---

## Highlights

- **100% Client-Side:** All PDF, image, and metadata processing runs locally in browser memory with zero server uploads.
- **Zero Runtime CDNs:** Self-hosted fonts (`@fontsource`) and locally bundled `.js` PDF.js worker with automatic fallback.
- **Persistent Workspaces:** Queued files and settings remain intact when switching between tools.
- **Light & Dark Mode:** Responsive interface with accessible controls and keyboard navigation.

## Tools (12)

### PDF Studio
- **Compress Files** (`JPG`, `PNG`, `WebP`, `BMP`, `PDF`): 4 compression levels, Target Max KB ceiling, grayscale, Portal-Safe mode, and before/after slider.
- **Merge PDF**: Lossless vector merging with drag-and-drop and keyboard reordering.
- **Split PDF**: Visual page picker, custom page ranges, or fixed intervals with ZIP export.
- **Organize PDF**: Reorder, rotate 90 degrees, delete, reverse, or reset pages losslessly.
- **Watermark & Page Numbers**: Live page preview with vector text stamps and automatic numbering.
- **Sign PDF**: Draw, type, or upload a PNG signature/stamp and place it visually on any page.

### Photo & Privacy Studio
- **Image Converter**: Batch convert between `JPG`, `PNG`, `WebP`, and 24-bit `BMP` with resize and quality controls.
- **Images to PDF**: Combine photos into A4, US Letter, or fit-to-image PDFs (merged or separate).
- **PDF to Images**: Export PDF pages up to 216 DPI (`3x`) as `JPG`, `PNG`, or `WebP`.
- **Crop & Resize Photo**: Interactive crop with ID presets (`3x4`, `4x6`, `2x3`, `1:1`, `16:9`, `A4`), rotate, flip, and exact pixel resize.
- **Protect Photo**: Redact sensitive regions (Pixelate, Blur, Solid) and apply verification watermarks.
- **Clean Metadata**: Inspect and strip EXIF, GPS, IPTC, XMP, and PDF `/Info` metadata losslessly.

## Quick Start

Requires **Node.js 20+** (Node 22 LTS recommended).

```bash
git clone https://github.com/azhar-anas/filekit.git
cd filekit
npm install
npm run dev
```

**Scripts:** `npm run dev` (local server) · `npm run build` (production bundle in `dist/`) · `npm run preview` (preview build) · `npm test` (Vitest) · `npm run typecheck` (`tsc --noEmit`)

## Deployment

FileKit builds into a pure static site (`dist/`). `wrangler.jsonc` configures Cloudflare static assets with SPA fallback, and `public/_headers` sets JavaScript content types.

- **Cloudflare (Workers Builds):** Build command `npm run build`, deploy command `npx wrangler deploy`, variable `NODE_VERSION=22`.
- **Netlify / Vercel:** Build command `npm run build`, output directory `dist`, with an SPA rewrite of all routes to `/index.html`.

## License

Released under the [MIT License](./LICENSE).
