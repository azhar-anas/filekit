/* Classic Web Worker executing local QPDF WebAssembly strictly off the main thread. */
self.importScripts('/wasm/qpdf/qpdf.js');

async function runQpdf(inputBytes, args) {
  const stdout = [];
  const stderr = [];
  const qpdf = await self.Module({
    locateFile: () => '/wasm/qpdf/qpdf.wasm',
    noInitialRun: true,
    print: (line) => stdout.push(String(line)),
    printErr: (line) => stderr.push(String(line)),
  });

  const inputPath = '/input.pdf';
  const outputPath = '/output.pdf';
  qpdf.FS.writeFile(inputPath, new Uint8Array(inputBytes));

  let exitCode = 0;
  try {
    exitCode = qpdf.callMain(args);
  } catch (err) {
    if (err && typeof err === 'object' && typeof err.status === 'number') {
      exitCode = err.status;
    } else {
      throw err;
    }
  }

  let outputBytes = null;
  try {
    outputBytes = qpdf.FS.readFile(outputPath);
  } catch {
    outputBytes = null;
  }

  try {
    qpdf.FS.unlink(inputPath);
  } catch {}
  try {
    qpdf.FS.unlink(outputPath);
  } catch {}

  return { exitCode, stdout, stderr, outputBytes };
}

self.onmessage = async (event) => {
  const { id, inputBytes, args } = event.data;
  try {
    const res = await runQpdf(inputBytes, args);
    if (res.outputBytes && (res.exitCode === 0 || res.exitCode === 3)) {
      const copy = res.outputBytes.slice();
      self.postMessage(
        {
          id,
          ok: true,
          exitCode: res.exitCode,
          stdout: res.stdout,
          stderr: res.stderr,
          outputBytes: copy.buffer,
        },
        [copy.buffer],
      );
      return;
    }
    const detail = [...res.stderr, ...res.stdout].filter(Boolean).join('\n') || `QPDF exited with code ${res.exitCode}.`;
    self.postMessage({
      id,
      ok: false,
      exitCode: res.exitCode,
      error: detail,
      stdout: res.stdout,
      stderr: res.stderr,
    });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      exitCode: -1,
      error: err instanceof Error ? err.message : String(err),
      stdout: [],
      stderr: [],
    });
  }
};
