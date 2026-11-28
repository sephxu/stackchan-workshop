import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { compiler, sha256 } from './upstream.mjs';

const { builder, tools } = await compiler();
const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const [entry, ...modules] = manifest.modules['*'];
if (entry !== './mod') throw new Error('Expected ./mod entry');
const archive = await builder.buildModArchive(tools, {
  name: 'aimoyu-grok', manifest,
  modJs: await readFile(new URL('./mod.js', import.meta.url), 'utf8'),
  files: await Promise.all(modules.map(name => readFile(new URL(name + '.js', import.meta.url))
    .then(bytes => ({path:name.replace(/^\.\//, '')+'.js', bytes})))),
  onLog: console.log,
});
const output = resolve(process.argv[2] ?? 'grok.xsa');
await writeFile(output, archive);
console.log(JSON.stringify({output,bytes:archive.length,xs:builder.xsArchiveVersion(archive),sha256:sha256(archive)}));
