import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {projectRoot} from './paths.mjs';
import {TEMPLATE_DOWNLOADS, TEMPLATE_VERSION} from '../src/template-resources.js';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const release = resolve(projectRoot,'resources/templates/2026-11-25');
const manifest = JSON.parse(readFileSync(resolve(release,'manifest.json')));
if (manifest.tag !== TEMPLATE_VERSION) throw new Error('DIY template version mismatch');
for (const role of ['grok','owl']) {
  const entry = TEMPLATE_DOWNLOADS[role];
  if (entry.sourceSha256 !== manifest.files[role+'-template.zip'].sha256 ||
      entry.archiveSha256 !== manifest.files[role+'.xsa'].sha256)
    throw new Error('DIY download checksum mismatch: '+role);
}
for (const [name,info] of Object.entries(manifest.files)) {
  const bytes = readFileSync(resolve(release,name));
  if (bytes.length !== info.bytes || hash(bytes) !== info.sha256) throw new Error('Template integrity: '+name);
  const folder = name.startsWith('owl') ? 'owl' : 'grok';
  if (hash(readFileSync(resolve(projectRoot,'public/downloads',folder,name))) !== info.sha256)
    throw new Error('Current web template differs from the accepted release: '+name);
}
const activity = resolve(projectRoot,'resources/activity/2026-11-25');
const profile = JSON.parse(readFileSync(resolve(activity,'profile.json')));
const evidence = JSON.parse(readFileSync(resolve(activity,'evidence.json')));
if (hash(readFileSync(resolve(activity,'app-header.bin'))) !== profile.appHeaderSha256)
  throw new Error('Activity Host header fingerprint mismatch');
const hostDir = resolve(projectRoot,'public/downloads/host/2026-11-25');
const hostManifest = JSON.parse(readFileSync(resolve(hostDir,'manifest.json')));
if (hostManifest.appHeaderSha256 !== profile.appHeaderSha256)
  throw new Error('Published Host manifest appHeaderSha256 mismatch');
for (const part of hostManifest.parts) {
  const bytes = readFileSync(resolve(hostDir, part.file));
  const expected = evidence.host.files[part.file];
  if (!expected || bytes.length !== part.bytes || bytes.length !== expected.bytes || hash(bytes) !== part.sha256 || part.sha256 !== expected.sha256)
    throw new Error('Published Host binary integrity mismatch: ' + part.file);
  if (part.file === 'xs_esp32.bin' && hash(bytes.subarray(0, 256)) !== profile.appHeaderSha256)
    throw new Error('Published Host xs_esp32.bin header differs from accepted app-header.bin');
}
const provenance = JSON.parse(readFileSync(resolve(projectRoot,'public/runtime/provenance.json')));
for (const [name,sha] of Object.entries(provenance.hashes))
  if (hash(readFileSync(resolve(projectRoot,'public/runtime',name))) !== sha) throw new Error('Runtime integrity: '+name);
console.log('Verified accepted templates, public Host binaries & identity, and official WASM snapshot.');
