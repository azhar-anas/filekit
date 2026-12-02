export interface QpdfRunResult {
  bytes: Uint8Array;
  exitCode: number;
  warnings: string[];
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword?: string;
  allowPrint: boolean;
  allowModify: boolean;
  allowExtract: boolean;
}

function executeQpdfWorker(inputBytes: Uint8Array, args: string[]): Promise<QpdfRunResult> {
  if (typeof Worker === 'undefined') {
    return Promise.reject(new Error('Web Workers are required for local QPDF WebAssembly processing.'));
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker('/workers/qpdfWorker.js');
    const id = `qpdf_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const clone = inputBytes.slice();

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.id !== id) return;
      cleanup();
      if (data.ok && data.outputBytes) {
        resolve({
          bytes: new Uint8Array(data.outputBytes),
          exitCode: data.exitCode ?? 0,
          warnings: Array.isArray(data.stderr) ? data.stderr.filter(Boolean) : [],
        });
      } else {
        reject(new Error(data.error || 'QPDF could not process this PDF file.'));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Failed to launch local QPDF WebAssembly worker.'));
    };

    worker.postMessage({ id, inputBytes: clone.buffer, args }, [clone.buffer]);
  });
}

export async function protectPdfWithQpdf(
  bytes: Uint8Array | ArrayBuffer,
  options: ProtectPdfOptions,
): Promise<QpdfRunResult> {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const userPass = options.userPassword;
  const ownerPass = options.ownerPassword?.trim() ? options.ownerPassword : userPass;

  const args = [
    '/input.pdf',
    '--encrypt',
    userPass,
    ownerPass,
    '256',
    `--print=${options.allowPrint ? 'full' : 'none'}`,
    `--modify=${options.allowModify ? 'all' : 'none'}`,
    `--extract=${options.allowExtract ? 'y' : 'n'}`,
    '--',
    '/output.pdf',
  ];

  return executeQpdfWorker(raw, args);
}

export async function unlockPdfWithQpdf(
  bytes: Uint8Array | ArrayBuffer,
  password: string,
): Promise<QpdfRunResult> {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const args = [`--password=${password}`, '--decrypt', '/input.pdf', '/output.pdf'];
  try {
    return await executeQpdfWorker(raw, args);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('invalid password')) {
      throw new Error('Incorrect password. Please check the password and try again.');
    }
    throw err;
  }
}

export async function repairPdfWithQpdf(
  bytes: Uint8Array | ArrayBuffer,
): Promise<QpdfRunResult> {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // Running qpdf with full object reconstruction rebuilds broken XREF tables and stream lengths.
  return executeQpdfWorker(raw, ['/input.pdf', '/output.pdf']);
}

export async function optimizePdfWithQpdf(
  bytes: Uint8Array | ArrayBuffer,
): Promise<QpdfRunResult> {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // Losslessly recompress all Flate streams at level 9, pack object streams, and prune unused resources.
  return executeQpdfWorker(raw, [
    '--object-streams=generate',
    '--stream-data=compress',
    '--recompress-flate',
    '--compression-level=9',
    '--remove-unreferenced-resources=yes',
    '/input.pdf',
    '/output.pdf',
  ]);
}
