<div align="center">
  <img src="./public/favicon.svg" width="56" height="56" alt="FileKit logo" />
  <h1>FileKit</h1>
  <p>
    <strong>Client-side PDF and photo utility suite running entirely in the browser.</strong><br />
    24 local document, image, and privacy tools. Zero file uploads, zero external runtime CDNs.
  </p>

  <p>
    <a href="https://filekit.doc-utils.workers.dev">
      <img src="https://img.shields.io/badge/Live_Demo-filekit.doc--utils.workers.dev-C81E1E?style=for-the-badge&logo=cloudflareworkers&logoColor=ffffff" alt="Open Live App" />
    </a>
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
    <img src="https://img.shields.io/badge/WebAssembly-QPDF_%2B_MediaPipe-654FF0?style=for-the-badge&logo=webassembly&logoColor=ffffff" alt="WebAssembly QPDF and MediaPipe" />
    <img src="https://img.shields.io/badge/JSZip-3.10-D97706?style=for-the-badge&logo=files&logoColor=ffffff" alt="JSZip 3.10" />
    <img src="https://img.shields.io/badge/Vitest-3-6E9F18?style=for-the-badge&logo=vitest&logoColor=ffffff" alt="Vitest 3" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2563EB?style=for-the-badge" alt="MIT License" /></a>
  </p>
</div>

---

**Live App:** https://filekit.doc-utils.workers.dev

## Architecture

- **Local-only execution:** Files stay in browser memory (`ArrayBuffer`, `Canvas`, WebAssembly). Nothing is transmitted to any backend.
- **Zero runtime CDNs:** Self-hosted `@fontsource` typography, locally bundled PDF.js worker, local QPDF WebAssembly Web Worker, and bundled MediaPipe BlazeFace model (`public/models/`).
- **Lean initial payload:** ~98 kB gzipped initial JS (`index` + React). Heavy processing libraries (`pdfjs-dist`, `pdf-lib`, `xlsx`, `html2canvas-pro`, `@mediapipe/tasks-vision`, `qpdf.wasm`) load on demand per tool route.
- **Persistent workspaces:** Mounted tool routes preserve queued files and settings across navigation, paired with a `Ctrl+K` command palette and Light/Dark theme support.

## Toolset (24)

| Studio | Group | Tools |
| :--- | :--- | :--- |
| **PDF Studio** | Organize & Optimize | `Compress Files` *(PDF + Photo)* · `Merge PDF` · `Split & Organize` · `Repair PDF` · `Scan to PDF` |
| | Edit & Convert | `Sign PDF` · `Watermark & Page Numbers` · `Crop & Rotate PDF` · `Edit & Fill Forms` · `PDF to Images` · `PDF to Excel / Markdown` · `HTML to PDF` |
| | Security & Privacy | `Protect & Unlock PDF` (AES-256) · `Redact PDF` · `Compare PDF` · `Clean Metadata` *(PDF + Photo)* |
| **Photo Studio** | Optimize & Convert | `Compress Files` *(PDF + Photo)* · `Image Converter` (`JPG`, `PNG`, `WebP`, `BMP`, `AVIF`) · `Images to PDF` · `HTML to Image` |
| | Edit & Create | `Crop, Resize & Rotate` · `Photo Editor` · `Meme Generator` |
| | Security & Privacy | `Blur Face & Censor` · `Protect Photo` · `Clean Metadata` *(PDF + Photo)* |

## Local Development

Requires **Node.js 20+** (Node 22 LTS recommended).

```bash
git clone https://github.com/azhar-anas/filekit.git
cd filekit
npm install
npm run dev
```

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Sync WASM runtimes from `node_modules` into `public/wasm/` and start Vite dev server |
| `npm run build` | Sync WASM assets, run `tsc --noEmit`, and emit static production bundle to `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |
| `npm test` | Run Vitest engine and UI test suite |
| `npm run typecheck` | Run full TypeScript check across app and tests |

## Deployment

Configured for **Cloudflare Workers Static Assets** via [wrangler.jsonc](./wrangler.jsonc) (`dist/` output with SPA fallback) and [public/_headers](./public/_headers) (`application/wasm` and JS MIME headers).

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Environment variable:** `NODE_VERSION=22`

## License

MIT. See [LICENSE](./LICENSE).
