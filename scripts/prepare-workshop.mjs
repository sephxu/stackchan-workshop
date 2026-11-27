import {readFileSync, writeFileSync, mkdirSync, copyFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {projectRoot, upstreamWeb} from './paths.mjs';
// Restore the immutable accepted owl snapshot; never rebuild or flash silently.
const release = resolve(projectRoot, 'resources/templates/2026-11-25');
const manifest = JSON.parse(readFileSync(resolve(release, 'manifest.json')));
const owl = resolve(projectRoot, 'public/downloads/owl'); mkdirSync(owl,{recursive:true});
for (const name of ['owl.xsa','owl-template.zip']) {
  const bytes = readFileSync(resolve(release,name));
  if (createHash('sha256').update(bytes).digest('hex') !== manifest.files[name].sha256)
    throw new Error('Accepted template checksum mismatch: '+name);
  writeFileSync(resolve(owl,name),bytes);
}
const activity = resolve(projectRoot,'resources/activity/2026-11-25');
const output = resolve(projectRoot,'public/downloads/activity');mkdirSync(output,{recursive:true});
copyFileSync(resolve(activity,'profile.json'),resolve(output,'profile.json'));
const installer = resolve(projectRoot,'public/tools/editor');mkdirSync(resolve(installer,'vendor'),{recursive:true});
copyFileSync(resolve(upstreamWeb,'editor/esptool-installer.mjs'),resolve(installer,'esptool-installer.mjs'));
for (const name of ['esptool-js-0.5.7.bundle.mjs','esptool-js-0.5.7.LICENSE'])
  copyFileSync(resolve(upstreamWeb,'editor/vendor',name),resolve(installer,'vendor',name));
console.log('Prepared versioned workshop resources; no hardware access.');
