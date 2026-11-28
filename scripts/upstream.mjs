import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

export const referenceCommit = 'b050a44592ab847f0f4c2ceb6eb350a02bcb609a';
export const pagesCommit = 'ac65506a8ca78ea369c9371ca491512894732624';
export const hostCommit = '48202f666bb200977cc2547f72a59b0ca67cae5a';
const run = promisify(execFile);
const raw = 'https://raw.githubusercontent.com/stack-chan/stack-chan/';
const source = new URL(referenceCommit + '/', raw);
const pages = new URL(pagesCommit + '/', raw);
const compilerPaths = {
  'editor/mod-builder.mjs': '725d5f5db372bbfb90d71edda54e3c8b1986641791cd43829721049b4d0309b3',
  'editor/vendor/tools.js': '3659f139b227df33f4c94838138fc0945c2ab4f5bdd7cf4f08554f122e8a8cdf',
  'editor/vendor/tools.wasm': '4e0c4081cf736f9facb468304bc8b8213baebe6eed3ee25e4cb45ee34cdf0d29',
};
const runtimePaths = {
  'simulator/mc.js': 'a673c4002f5ced12fc9b28c31cf5cd84f55f993268a68f763259c9d7b79bc83a',
  'simulator/mc.wasm': 'a51d01ab543c72e0df52ab137b7fa049856ff99647053830b3dc2a0e71124ee8',
};

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function fetchPinned(base, prefix, paths, cache) {
  await Promise.all(Object.entries(paths).map(async ([path, digest]) => {
    const destination = new URL(path, cache);
    const file = await readFile(destination).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (file && sha256(file) === digest) return;
    const url = new URL(prefix + path, base);
    const { stdout: bytes } = await run('curl', [
      '--fail', '--silent', '--show-error', '--location', '--retry', '2',
      '--connect-timeout', '10', '--max-time', '25', url.href,
    ], { encoding: 'buffer', maxBuffer: 12 * 1024 * 1024 });
    if (sha256(bytes) !== digest) throw new Error(`SHA-256 mismatch: ${url}`);
    await mkdir(new URL('./', destination), { recursive: true });
    await writeFile(destination, bytes);
  }));
}

export async function compiler() {
  // The standalone workshop vendors this exact compiler; source ZIPs still
  // fall back to the original pinned download when used outside the checkout.
  const vendored = new URL('../vendor/stack-chan/web/', import.meta.url);
  const available = await Promise.all(Object.entries(compilerPaths).map(async ([path, digest]) => {
    const bytes = await readFile(new URL(path, vendored)).catch(() => undefined);
    return bytes && sha256(bytes) === digest;
  }));
  if (available.every(Boolean)) {
    return {
      builder: await import(new URL('editor/mod-builder.mjs', vendored)),
      tools: (await import(new URL('editor/vendor/tools.js', vendored))).default,
      hashes: compilerPaths,
    };
  }
  const cache = new URL('./.upstream-cache/', import.meta.url);
  await fetchPinned(source, 'web/', compilerPaths, cache);
  return {
    builder: await import(new URL('editor/mod-builder.mjs', cache)),
    tools: (await import(new URL('editor/vendor/tools.js', cache))).default,
    hashes: compilerPaths,
  };
}

export async function preparePreview() {
  const cache = new URL('./preview/.upstream-cache/', import.meta.url);
  await Promise.all([
    fetchPinned(pages, 'web/', runtimePaths, cache),
    fetchPinned(source, 'web/', {
      'simulator/bridge.mjs': 'f4a2a66baf6000d9c29597f570d9e23bf32057066aee47a136b35a10f00ba6c6',
    }, cache),
  ]);
}
