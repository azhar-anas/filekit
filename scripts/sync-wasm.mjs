import fs from 'node:fs';
import path from 'node:path';

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

// 1. QPDF WASM + loader for Protect/Unlock & Repair PDF Web Worker
copyFile(
  path.resolve('node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm'),
  path.resolve('public/wasm/qpdf/qpdf.wasm'),
);
copyFile(
  path.resolve('node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.js'),
  path.resolve('public/wasm/qpdf/qpdf.js'),
);

// 2. MediaPipe Tasks Vision WASM assets for local BlazeFace detection
const mpSrcDir = path.resolve('node_modules/@mediapipe/tasks-vision/wasm');
const mpDestDir = path.resolve('public/wasm/mediapipe');
for (const file of fs.readdirSync(mpSrcDir)) {
  copyFile(path.join(mpSrcDir, file), path.join(mpDestDir, file));
}

console.log('[sync-wasm] Synced QPDF and MediaPipe WASM assets into public/wasm/');
