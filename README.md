<div align="center">
  <img src="./public/favicon.svg" width="56" height="56" alt="FileKit logo" />
  <h1>FileKit</h1>
  <p>
    <strong>Private, browser-based document and photo toolkit.</strong><br />
    24 PDF, photo, and privacy tools running locally in your browser with zero file uploads.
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

## Highlights

- **100% Client-Side:** All PDF, image, WASM, and AI processing runs locally in browser memory with zero server uploads.
- **Zero Runtime CDNs:** Self-hosted fonts (`@fontsource`), local PDF.js worker, local QPDF WebAssembly worker, and bundled MediaPipe BlazeFace model.
- **Fast Navigation:** 3-column `PDF Studio` and `Photo Studio` mega-menus, bilingual EN/ID `Ctrl+K` Command Palette, and lazy-loaded tool chunks.
- **Persistent Workspaces:** Queued files and edits remain intact when switching between tools, with Light and Dark theme support.

## Tools (24)

### PDF Studio (16)
- **Organize & Optimize:** `Compress Files` *(PDF + Photo)* · `Merge PDF` · `Split & Organize` · `Repair PDF` (QPDF WASM) · `Scan to PDF`
- **Edit & Convert:** `Sign PDF` · `Watermark & Page Numbers` · `Crop & Rotate PDF` · `Edit & Fill Forms` · `PDF to Images` · `PDF to Excel / Markdown` · `HTML to PDF`
- **Security & Privacy:** `Protect & Unlock PDF` (AES-256) · `Redact PDF` (permanent rasterization) · `Compare PDF` (visual + text diff) · `Clean Metadata` *(PDF + Photo)*

### Photo Studio (10)
- **Optimize & Convert:** `Compress Files` *(PDF + Photo)* · `Image Converter` (`JPG`, `PNG`, `WebP`, `BMP`, `AVIF`) · `Images to PDF` · `HTML to Image`
- **Edit & Create:** `Crop, Resize & Rotate` · `Photo Editor` · `Meme Generator`
- **Security & Privacy:** `Blur Face & Censor` (local BlazeFace + box/brush) · `Protect Photo` · `Clean Metadata` *(PDF + Photo)*

## Quick Start

Requires **Node.js 20+** (Node 22 LTS recommended).

```bash
git clone https://github.com/azhar-anas/filekit.git
cd filekit
npm install
npm run dev
```

**Scripts:** `npm run dev` (sync WASM + dev server) · `npm run build` (sync WASM + typecheck + bundle in `dist/`) · `npm run preview` (preview build) · `npm test` (Vitest) · `npm run typecheck` (`tsc --noEmit`)

## Deployment

FileKit builds into a static site (`dist/`). `wrangler.jsonc` configures Cloudflare Workers Static Assets with SPA fallback, and `public/_headers` sets JavaScript and WebAssembly content types.

- **Cloudflare (Workers Builds):** Build command `npm run build`, deploy command `npx wrangler deploy`, variable `NODE_VERSION=22`.
- **Netlify / Vercel:** Build command `npm run build`, output directory `dist`, with an SPA rewrite of all routes to `/index.html`.

## License

Released under the [MIT License](./LICENSE).
