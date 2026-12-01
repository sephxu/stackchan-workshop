import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function entries(bytes) {
  const names = [];
  let offset = 0;
  while (offset + 30 < bytes.length) {
    if (bytes.readUInt32LE(offset) !== 0x04034b50) break;
    const method = bytes.readUInt16LE(offset + 8);
    const compressed = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString();
    const start = offset + 30 + nameLength + extraLength;
    names.push({ name, method, compressed, start });
    offset = start + compressed;
  }
  return names;
}

test('Grok template zip ships the preview loop and not generated artifacts', () => {
  const bytes = readFileSync(new URL('../public/downloads/grok/grok-template.zip', import.meta.url));
  const names = entries(bytes).map((entry) => entry.name);
  for (const name of ['preview.mjs', 'host/preview-host.mjs', 'host/preview-host.html', 'package.json', 'upstream.mjs', 'README.md', 'build.mjs']) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(names.some((name) => name.includes('node_modules') || name.endsWith('preview.png') || name.endsWith('NOTES.md') || name.includes('.xuenuo-cache')), false);
  const packageJson = JSON.parse(readFileSync(new URL('../public/downloads/grok/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(packageJson.dependencies, { 'playwright-core': '1.62.1' });
  assert.equal(packageJson.dependencies.playwright, undefined);
  const readme = readFileSync(new URL('../public/downloads/grok/README.md', import.meta.url), 'utf8');
  assert.match(readme, /node build\.mjs && node preview\.mjs/);
  assert.match(readme, /Safari/);
  assert.match(readme, /请同时看 `preview\.png`/);
});
