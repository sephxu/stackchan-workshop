#!/usr/bin/env node
// Pack Blender-exported multi-color modular STL parts into a Bambu Studio-ready multi-part .3mf & .stl,
// and run K151 structural & side-IO clearance validation on the head armor assembly.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { exportBambu3MF, exportBinarySTL, parseSTL } from '../src/shell-codec.js';
import { mergeGeometries } from '../src/shell-geometry.js';
import { validateShellGeometry } from '../src/shell-validator.js';

const dir = resolve(process.cwd(), process.argv[2] || 'outputs/shells/exo01-blender');
const outPrefix = resolve(process.cwd(), process.argv[3] || 'outputs/shells/stackchan-k151-exo01-blender');
const manifest = JSON.parse(readFileSync(resolve(dir, 'parts-manifest.json'), 'utf8'));

const parts = [];
const headGeos = [];

for (const entry of manifest) {
  const rawBytes = readFileSync(resolve(dir, 'parts', entry.file));
  const geom = parseSTL(rawBytes);
  // Convert Blender Z-up (-Y front) -> Workshop Three.js Y-up (+Z front): rotateX(-PI/2)
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  geom.computeBoundingBox();

  parts.push({
    id: entry.name,
    name: entry.name,
    group: entry.group,
    color: entry.color,
    materialName: entry.name.split('_').at(-1),
    geometry: geom,
  });
  if (entry.group === 'head') headGeos.push(geom);
}

const headMerged = mergeGeometries(headGeos);
const report = validateShellGeometry(headMerged, { orientation: 'back-down', checkSideIoGeometry: true });

// Export multi-part colored 3MF (upright so boots & helmet sit naturally in Bambu Studio, Z=0 grounded)
const threemfBytes = exportBambu3MF(parts, {
  name: 'StackChan-K151-EXO01-Blender',
  mode: 'slip-on',
  orientation: 'upright',
});
const stlBytes = exportBinarySTL(parts, {
  orientation: 'upright',
  header: 'StackChan K151 EXO-01 Blender Multi-Part Armor (mm)',
});

writeFileSync(`${outPrefix}.3mf`, threemfBytes);
writeFileSync(`${outPrefix}.stl`, stlBytes);
const sha = b => createHash('sha256').update(b).digest('hex');

const summary = {
  generator: 'Blender 5.4 + pack-blender-3mf',
  partCount: parts.length,
  files: {
    threemf: { path: `${outPrefix}.3mf`, bytes: threemfBytes.byteLength, sha256: sha(threemfBytes) },
    stl: { path: `${outPrefix}.stl`, bytes: stlBytes.byteLength, sha256: sha(stlBytes) },
  },
  headValidation: report,
};
writeFileSync(`${outPrefix}.report.json`, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));

parts.forEach(p => p.geometry.dispose());
headMerged.dispose();
if (report.status === 'fail') process.exit(1);
