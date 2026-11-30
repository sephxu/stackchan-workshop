#!/usr/bin/env node
// Pack Blender-exported multicolor (15 objects, 3 colors) & monochrome (5 printable assemblies) STL parts
// into Bambu Studio-ready .3mf & .stl files, copy to public/downloads/shells/ for live workshop preview,
// and run K151 structural & side-IO clearance validation.

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { exportBambu3MF, exportBinarySTL, parseSTL } from '../src/shell-codec.js';
import { mergeGeometries } from '../src/shell-geometry.js';
import { validateShellGeometry } from '../src/shell-validator.js';

const dir = resolve(process.cwd(), process.argv[2] || 'outputs/shells/exo01-blender');
const outDir = resolve(process.cwd(), 'outputs/shells');
const publicDir = resolve(process.cwd(), 'public/downloads/shells');
mkdirSync(outDir, { recursive: true });
mkdirSync(publicDir, { recursive: true });

const sha = b => createHash('sha256').update(b).digest('hex');

function loadManifestParts(manifestName, partsSubdir) {
  const manifest = JSON.parse(readFileSync(resolve(dir, manifestName), 'utf8'));
  const parts = [];
  const headGeos = [];
  for (const entry of manifest) {
    const rawBytes = readFileSync(resolve(dir, partsSubdir, entry.file));
    const geom = parseSTL(rawBytes);
    // Blender Z-up (-Y front) -> Workshop Three.js Y-up (+Z front): rotateX(-PI/2)
    geom.rotateX(-Math.PI / 2);
    geom.computeVertexNormals();
    geom.computeBoundingBox();

    // Map Blender explode vector [ex, ey, ez] via same rotateX(-PI/2): (x, y, z) -> (x, z, -y)
    const [ex, ey, ez] = entry.explode || [0, 0, 0];
    parts.push({
      id: entry.name,
      name: entry.name,
      group: entry.group,
      color: entry.color,
      materialName: entry.name.split('_').at(-1),
      explode: [ex, ez, -ey],
      geometry: geom,
    });
    if (entry.group === 'head') headGeos.push(geom);
  }
  return { parts, headGeos };
}

// 1. Multicolor (15 objects across 3 colors: Sand / Gunmetal / Lime)
const multi = loadManifestParts('manifest-multicolor.json', 'parts-multicolor');
const headMerged = mergeGeometries(multi.headGeos);
const report = validateShellGeometry(headMerged, { orientation: 'back-down', checkSideIoGeometry: true });

// Compute assembly vertical center offset so workshop preview can place the Z=0 3MF right back onto K151 head center!
const allMerged = mergeGeometries(multi.parts.map(p => p.geometry));
allMerged.computeBoundingBox();
const bbAll = allMerged.boundingBox;
// In upright 3MF orientation (rotateX(+PI/2) -> minZ=0, XY centered),
// original Three.js coordinates map back via: rotateX(-PI/2) then translate(cx_orig, minY_orig, cz_orig).
const previewOffsetThree = [
  Number(((bbAll.min.x + bbAll.max.x) / 2).toFixed(4)),
  Number(bbAll.min.y.toFixed(4)),
  Number(((bbAll.min.z + bbAll.max.z) / 2).toFixed(4)),
];
allMerged.dispose();

const multi3mf = exportBambu3MF(multi.parts, {
  name: 'StackChan-K151-EXO01-Multicolor',
  mode: 'slip-on',
  orientation: 'upright',
});
writeFileSync(resolve(outDir, 'stackchan-k151-exo01-multicolor.3mf'), multi3mf);
copyFileSync(resolve(outDir, 'stackchan-k151-exo01-multicolor.3mf'), resolve(publicDir, 'stackchan-k151-exo01-multicolor.3mf'));

// 2. Monochrome (5 solid single-filament printable modules: Helmet, LeftArmor, RightArmor, LeftBoot, RightBoot)
const mono = loadManifestParts('manifest-monochrome.json', 'parts-monochrome');
const mono3mf = exportBambu3MF(mono.parts, {
  name: 'StackChan-K151-EXO01-Monochrome',
  mode: 'slip-on',
  orientation: 'upright',
  color: '#E5E1D8',
});
const monoStl = exportBinarySTL(mono.parts, {
  orientation: 'upright',
  header: 'StackChan K151 EXO-01 Monochrome 5-Part Armor (mm)',
});
writeFileSync(resolve(outDir, 'stackchan-k151-exo01-monochrome.3mf'), mono3mf);
writeFileSync(resolve(outDir, 'stackchan-k151-exo01-monochrome.stl'), monoStl);
copyFileSync(resolve(outDir, 'stackchan-k151-exo01-monochrome.3mf'), resolve(publicDir, 'stackchan-k151-exo01-monochrome.3mf'));
copyFileSync(resolve(outDir, 'stackchan-k151-exo01-monochrome.stl'), resolve(publicDir, 'stackchan-k151-exo01-monochrome.stl'));

const workshopMeta = {
  generator: 'Blender 5.4 DFM Hard-Surface Build',
  previewOffsetThree,
  headValidation: report,
  partsMeta: Object.fromEntries(multi.parts.map(p => [p.name, { group: p.group, color: p.color, explode: p.explode }])),
  monoPartsMeta: Object.fromEntries(mono.parts.map(p => [p.name, { group: p.group, color: p.color, explode: p.explode }])),
  files: {
    multicolor3mf: { file: 'stackchan-k151-exo01-multicolor.3mf', bytes: multi3mf.byteLength, sha256: sha(multi3mf) },
    monochrome3mf: { file: 'stackchan-k151-exo01-monochrome.3mf', bytes: mono3mf.byteLength, sha256: sha(mono3mf) },
    monochromeStl: { file: 'stackchan-k151-exo01-monochrome.stl', bytes: monoStl.byteLength, sha256: sha(monoStl) },
  },
};
writeFileSync(resolve(publicDir, 'exo01-blender-meta.json'), JSON.stringify(workshopMeta, null, 2) + '\n');
writeFileSync(resolve(outDir, 'stackchan-k151-exo01-blender.report.json'), JSON.stringify(workshopMeta, null, 2) + '\n');

console.log(JSON.stringify({
  status: report.status,
  multicolorParts: multi.parts.length,
  monochromeParts: mono.parts.length,
  headMetrics: {
    triangles: report.triangleCount,
    boundsMm: report.boundsMm,
    estimatedWeightG: report.estimatedWeightG,
    sideIoBlockedTris: report.sideIoBlockedTris,
  },
  files: workshopMeta.files,
}, null, 2));

multi.parts.forEach(p => p.geometry.dispose());
mono.parts.forEach(p => p.geometry.dispose());
headMerged.dispose();
if (report.status === 'fail') process.exit(1);
