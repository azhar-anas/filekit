<div align="center">
  <img src="./public/favicon.svg" width="60" height="60" alt="FileKit logo" />
  <h1>FileKit</h1>
  <p>
    <strong>Private, browser-based document and photo utility studio.</strong><br />
    12 everyday PDF, photo, and privacy tools that run strictly in your browser with zero file uploads and zero runtime third-party CDNs.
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
  </p>
</div>

---

## Why FileKit

Administrative work routinely requires compressing, merging, signing, cropping, or scrubbing sensitive personal files such as ID cards, diplomas, tax forms, and contracts. Uploading those documents to hosted SaaS converters means handing private data over to remote servers.

FileKit moves the entire workflow into your browser:

- **Zero Server Uploads:** Every PDF parse, canvas render, EXIF strip, and ZIP archive runs locally in browser memory. Nothing leaves your device.
- **Zero External Runtime CDNs:** All JavaScript bundles, the PDF.js worker, and self-hosted fonts (`Plus Jakarta Sans` and `DM Sans` via `@fontsource`) are served from your own build output.
- **Persistent Workspaces:** Queued files, previews, and tool settings stay intact when switching between tools during a session, while inactive tools stop listening to global drag-and-drop events.
- **Resilient PDF Processing:** The PDF.js legacy worker is bundled as a standard `.js` module (avoiding `.mjs` MIME-type blocks on static hosts) and falls back automatically to a bundled in-thread worker if a browser extension, CSP policy, or host blocks Web Workers.
- **Light & Dark Themes:** Full light and dark palette support persisted in `localStorage`, built with accessible focus rings and keyboard-operable controls.

---

## Tools Included (12)

### PDF Studio

| Tool | Route | Key Capabilities | Formats |
| :--- | :--- | :--- | :--- |
| **Compress Files** | `/tools/compress` | 4 presets (Low, Medium, High, Extreme), Target Max KB binary search, grayscale mode, Portal-Safe JPG/PNG toggle, lossless PDF object cleanup vs raster compression, before/after comparison slider | `JPG`, `PNG`, `WebP`, `BMP`, `PDF` |
| **Merge PDF** | `/tools/merge-pdf` | Lossless vector page merging, drag-and-drop or Up/Down keyboard reordering, AcroForm field detection notice, custom output filename | `PDF` |
| **Split PDF** | `/tools/split-pdf` | Visual thumbnail page picker (All / Clear / Odd / Even), custom comma-separated ranges (`1-3, 5, 7-9`), fixed-interval splitting, single PDF or ZIP export | `PDF` |
| **Organize PDF** | `/tools/organize-pdf` | Drag-and-drop or button reordering, per-page or bulk 90-degree rotation, delete pages, reverse order, reset all losslessly | `PDF` |
| **Watermark & Page Numbers** | `/tools/watermark-pdf` | Live scaled page preview, diagonal/flat vector text watermarks (opacity, size, color), automatic page numbering (`Page 1 of N`, `1 / N`, `1`) with 4 positions | `PDF` |
| **Sign PDF** | `/tools/sign-pdf` | Draw on pointer canvas, type styled text, or upload a transparent PNG stamp; drag, resize, and nudge placements with arrow keys across pages | `PDF`, `PNG`, `WebP`, `JPG` |

### Photo & Privacy Studio

| Tool | Route | Key Capabilities | Formats |
| :--- | :--- | :--- | :--- |
| **Image Converter** | `/tools/convert-image` | Batch convert to JPG, PNG, WebP (capability-detected), or native 24-bit BMP; quality slider, transparent background fill, rotation, max-width resize, ZIP download | `JPG`, `PNG`, `WebP`, `BMP`, `GIF`, `AVIF` |
| **Images to PDF** | `/tools/images-to-pdf` | Build a merged PDF or separate per-image PDFs; A4, US Letter, or Fit-to-Image sizing; Portrait / Landscape / Auto orientation; margin and quality options | `JPG`, `PNG`, `WebP`, `BMP`, `AVIF` -> `PDF` |
| **PDF to Images** | `/tools/pdf-to-images` | Render all pages or custom ranges at 1x (72 DPI), 2x (144 DPI), or 3x (216 DPI) into JPG, PNG, or WebP with lightbox preview and ZIP download | `PDF` -> `JPG`, `PNG`, `WebP` |
| **Crop & Resize Photo** | `/tools/crop-resize` | Interactive crop frame with ID presets (`3x4 ID`, `4x6 ID`, `2x3`, `1:1`, `16:9`, `A4`, `Free`), 90-degree rotate, horizontal/vertical flip, optional locked pixel resize | `JPG`, `PNG`, `WebP`, `BMP`, `AVIF` |
| **Protect Photo** | `/tools/protect-photo` | Draw multiple redaction boxes (Pixelate, cross-browser Blur, or Solid black) plus tiled or centered verification watermarks for ID cards and receipts | `JPG`, `PNG`, `WebP`, `BMP` |
| **Clean Metadata** | `/tools/clean-metadata` | Inspect and strip EXIF, GPS, IPTC, and XMP tags losslessly (automatically baking EXIF-rotated phone JPEGs upright while keeping ICC color profiles) and delete PDF `/Info` + XMP streams | `JPG`, `PNG`, `WebP`, `PDF` |

---

## Tech Stack & Architecture

| Layer | Technology | Role |
| :--- | :--- | :--- |
| UI Framework | **React 19** + **TypeScript 5.8** | Strict-typed component workspaces and lazy-loaded routes |
| Build & Bundling | **Vite 6** | Code-split per-tool chunks, vendor chunking, and ES `.js` worker compilation |
| Styling | **Tailwind CSS v4** | CSS variable design tokens for Light/Dark themes and responsive layouts |
| Routing | **React Router 7** | Client-side navigation with kept-alive visited tool workspaces |
| PDF Rendering | **PDF.js (`pdfjs-dist` 4.10)** | Legacy build + compiled `.js` Web Worker + automatic in-thread fallback |
| PDF Authoring | **pdf-lib 1.17** | Lossless vector merging, splitting, organizing, stamping, signing, and metadata scrubbing |
| Batch Packaging | **JSZip 3.10** | Multi-file ZIP archive creation with filename disambiguation |
| Typography | **@fontsource/plus-jakarta-sans** & **@fontsource/dm-sans** | Self-hosted WOFF2/WOFF fonts with zero external font requests |
| Testing | **Vitest 3** + **Testing Library** + **jsdom** | Engine unit tests, binary metadata/BMP assertions, and interactive UI route tests |

### Key Implementation Details

- **Memory Hygiene (`src/lib/memory.ts`):** `ObjectUrlRegistry` scopes every `URL.createObjectURL` allocation per tool so removing items or clearing a workspace revokes object URLs deterministically.
- **Keep-Alive Routing (`src/App.tsx`):** Each tool bundle loads lazily on first visit and stays mounted in a hidden container when switching routes, preserving user queues and previews. `ToolWorkspace` activates global `window` drag-and-drop listeners only for the currently visible route.
- **Cross-Browser Canvas Fallbacks (`src/engines/image/`):** WebP encoding is feature-detected once at runtime (`supportsWebPEncode`), and photo blur redaction uses a multi-pass downscale/upscale pixel box-blur fallback when `ctx.filter` is unsupported (such as Safari/WebKit).

---

## Project Structure

```text
filekit/
├── index.html
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── tsconfig.json
├── tsconfig.app.json
├── public/
│   ├── favicon.svg
│   ├── _headers               # Explicit JS Content-Type headers for static hosts
│   └── _redirects             # SPA fallback rule for static hosts
├── src/
│   ├── App.tsx                # Lazy-loaded keep-alive workspace router & theme root
│   ├── main.tsx               # BrowserRouter bootstrap & self-hosted font imports
│   ├── index.css              # Design tokens (Light/Dark), typography, base styles
│   ├── types/tools.ts         # Central 12-tool registry and search metadata
│   ├── lib/                   # download.ts, format.ts, memory.ts, theme.ts
│   ├── engines/
│   │   ├── image/             # bmpEncoder, canvas, compressImage, cropRedact, exifStripper
│   │   └── pdf/               # pdfjs, pdfWorkerEntry, pdfLib, compressPdf, imagesToPdf
│   ├── components/
│   │   ├── icons/             # Inline SVG brand mark and tool icons
│   │   ├── layout/            # AppShell, ThemeToggle, ToolWorkspace
│   │   └── ui/                # Button, CompareSliderModal, Dropzone, LightboxModal, Modal, ProgressBar, SegmentedControl, StatusBanner, ToastContext
│   ├── pages/
│   │   └── HomePage.tsx       # Searchable, filterable 12-tool hub
│   └── features/              # 12 self-contained tool modules (compress, merge-pdf, split-pdf, ...)
└── tests/
    ├── setup.ts               # jsdom test environment shims
    ├── engines/               # Unit tests for PDF.js, pdf-lib, compression, EXIF, BMP, Images-to-PDF
    ├── lib/                   # Unit tests for formatting, range parsing, ObjectUrlRegistry
    └── ui/                    # Route loading, click-through flows, and queue persistence tests
```

---

## Getting Started

### Prerequisites

- **Node.js 20+** (Node.js 22 LTS recommended)
- **npm 10+**

### Local Setup

```bash
git clone https://github.com/azhar-anas/filekit.git
cd filekit
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

### Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start the Vite development server with hot module replacement |
| `npm run build` | Run app TypeScript typecheck and build the static production bundle in `dist/` |
| `npm run preview` | Serve the built `dist/` bundle locally to verify production behavior |
| `npm run typecheck` | Run full workspace TypeScript checking (`src/` and `tests/`) |
| `npm test` | Run the full Vitest unit and UI integration test suite once |
| `npm run test:watch` | Run Vitest in interactive watch mode |

---

## Deployment

FileKit builds into a pure static site inside `dist/` and requires no backend runtime, database, or environment secrets.

### Cloudflare Pages

1. Connect your GitHub repository in **Cloudflare Dashboard -> Workers & Pages -> Create -> Pages**.
2. Configure the build settings:
   - **Framework preset:** `Vite` (or `None`)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Add environment variable:
   - `NODE_VERSION` = `22`
4. Deploy. `public/_redirects` and `public/_headers` are automatically copied into `dist/`.

### Netlify

1. Import the repository from GitHub.
2. Set **Build command** to `npm run build` and **Publish directory** to `dist`.
3. `public/_redirects` handles SPA client-side routes (`/tools/*`) automatically.

### Vercel

1. Import the repository from GitHub using the auto-detected **Vite** preset (`npm run build`, output directory `dist`).
2. Add a single rewrite to `/index.html` in project settings or `vercel.json` if needed for direct deep links to `/tools/*`.

---

## Browser Compatibility

| Browser | Support Status | Notes |
| :--- | :--- | :--- |
| **Chrome / Edge / Brave** | Full | Native JPG, PNG, WebP, BMP, and PDF.js module Web Worker |
| **Firefox** | Full | Native JPG, PNG, WebP, BMP, and PDF.js module Web Worker |
| **Safari / iOS Safari** | Full with automatic fallbacks | Automatically disables WebP export where Canvas WebP encoding is unavailable and uses multi-pass Canvas blur for photo redaction |

---

## Privacy Verification

You can verify FileKit's offline behavior directly in browser DevTools:

1. Open the **Network** tab in Chrome or Firefox DevTools.
2. Load any tool workspace, then switch the browser to **Offline** (or disconnect your network).
3. Upload a PDF or photo, run compression, merging, redaction, or metadata scrubbing, and download the output. Zero network requests are issued during file processing.
