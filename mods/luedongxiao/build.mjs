import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The downloadable project bundles these helpers. In the workshop checkout,
// load the shared source files directly.
async function fileHereOr(path, fallback) {
  const local = new URL(path, import.meta.url);
  try { await readFile(local); return local; }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return new URL(fallback, import.meta.url);
  }
}

const { compiler, referenceCommit, sha256 } = await import(
  await fileHereOr('./upstream.mjs', '../xuenuo/upstream.mjs')
);
const { builder, tools, hashes } = await compiler();
const output = resolve(process.argv[2] ?? fileURLToPath(new URL('./略懂鸮.xsa', import.meta.url)));
const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const [entry, ...modules] = manifest.modules['*'];
if (entry !== './mod') throw new Error('Expected ./mod as the first module');
const shared = {
  './gaze-controller': '../../template/gaze-controller.js',
  './workshop-state': '../../template/state-machine.js',
};
const files = await Promise.all(modules.map(async module => ({
  path: module.slice(2) + '.js',
  bytes: await readFile(shared[module]
    ? await fileHereOr(module + '.js', shared[module])
    : new URL(module + '.js', import.meta.url)),
})));
const archive = await builder.buildModArchive(tools, {
  name: 'luedongxiao',
  modJs: await readFile(new URL('./mod.js', import.meta.url), 'utf8'),
  manifest,
  files,
  onLog: console.log,
});
const info = {
  name: '略懂鸮 Bot',
  stackChanReferenceCommit: referenceCommit,
  compilerHashes: hashes,
  xsArchive: builder.xsArchiveVersion(archive).join('.'),
  bytes: archive.byteLength,
  sha256: sha256(archive),
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, archive);
await writeFile(resolve(dirname(output), 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
console.log(info);
