import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildShellGeometry, mergeGeometries, SHELL_PRESETS } from '../src/shell-geometry.js';
import { exportBambu3MF, exportBinarySTL, parse3MF, parse3MFParts, parseSTL } from '../src/shell-codec.js';
import { analyzeMeshTopology, validateShellGeometry, validateUploadedShell } from '../src/shell-validator.js';
import { makeShellDiyPrompt } from '../src/shell-diy-guide.js';
import { K151_SPECS } from '../src/shell-spec.js';

test('all slip-on preset shells build clean rounded geometry and keep CoreS3 side IO clear', () => {
  for (const preset of Object.values(SHELL_PRESETS)) {
    const { geometry } = buildShellGeometry({ preset: preset.id });
    const report = validateShellGeometry(geometry, { checkSideIoGeometry: true });
    assert.equal(report.status, 'pass', `${preset.id} should pass validation: ${JSON.stringify(report.checks)}`);
    assert.equal(report.sideIoBlockedTris, 0, `${preset.id} must not block CoreS3 power/USB-C/PIN side IO`);
    assert.equal(report.degenerateTriangles, 0);
    assert.ok(report.estimatedWeightG > 8 && report.estimatedWeightG <= K151_SPECS.weightBudgetG.recommendedMax);
    assert.ok(report.boundsMm.x > K151_SPECS.headMm.width);
    geometry.dispose();
  }
});

test('validator catches CoreS3 side IO obstruction when sideIoCutout is disabled', () => {
  const { geometry } = buildShellGeometry({ preset: 'cat-slipon', sideIoCutout: false });
  const report = validateShellGeometry(geometry, { checkSideIoGeometry: true });
  assert.equal(report.status, 'fail');
  assert.equal(report.checks.find(c => c.id === 'side-io').status, 'fail');
  assert.ok(report.sideIoBlockedTris > 0);
  geometry.dispose();
});

test('Binary STL export & parse round-trip preserves triangles and rests on Z=0', () => {
  const { geometry } = buildShellGeometry({ preset: 'cat-slipon' });
  const stlBytes = exportBinarySTL(geometry, { orientation: 'back-down' });
  assert.ok(stlBytes.byteLength > 84);
  const parsed = parseSTL(stlBytes);
  assert.equal(parsed.getAttribute('position').count, geometry.getAttribute('position').count);
  parsed.computeBoundingBox();
  assert.ok(Math.abs(parsed.boundingBox.min.z) < 0.01, 'STL must rest on Z=0');
  const cx = (parsed.boundingBox.min.x + parsed.boundingBox.max.x) / 2;
  const cy = (parsed.boundingBox.min.y + parsed.boundingBox.max.y) / 2;
  assert.ok(Math.abs(cx) < 0.05 && Math.abs(cy) < 0.05, 'STL must be centered in X/Y');
  geometry.dispose();
  parsed.dispose();
});

test('Standard 3MF export & parse round-trip embeds millimeter unit and valid mesh', async () => {
  const { geometry } = buildShellGeometry({ preset: 'retro-tv' });
  const threemfBytes = exportBambu3MF(geometry, {
    name: 'stackchan-k151-retro-tv',
    mode: 'slip-on',
  });
  const text = new TextDecoder().decode(threemfBytes);
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('3D/3dmodel.model'));
  assert.ok(text.includes('unit="millimeter"'));

  const parsed = await parse3MF(threemfBytes);
  const report = validateShellGeometry(parsed);
  assert.equal(report.status, 'pass');
  assert.equal(parsed.getAttribute('position').count, geometry.getAttribute('position').count);
  geometry.dispose();
  parsed.dispose();
});

test('validator rejects wrong-unit and undersized slip-on meshes, and warns on overweight', () => {
  const tiny = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  assert.equal(validateShellGeometry(tiny).checks.find(c => c.id === 'units').status, 'fail');
  tiny.dispose();

  const heavy = new THREE.BoxGeometry(60, 60, 60);
  assert.equal(validateShellGeometry(heavy).checks.find(c => c.id === 'weight').status, 'warn');
  heavy.dispose();

  const narrow = new THREE.BoxGeometry(50, 56, 62);
  assert.equal(validateShellGeometry(narrow).checks.find(c => c.id === 'k151-fit').status, 'fail');
  narrow.dispose();
});

test('Shell Agent DIY prompt focuses on slip-on overlay with CoreS3 side IO clearance and no local paths', () => {
  const prompt = makeShellDiyPrompt({ idea: '极简复古电视套壳' });
  for (const needle of [
    'https://docs.m5stack.com/zh_CN/StackChan',
    'Model_Size.pdf',
    '第一角投影',
    'StackChan-MainBody.stl',
    'StackChan-Base.stl',
    'StackChan-BaseCover.stl',
    'https://cdn.jsdelivr.net/gh/m5stack/M5_Hardware@master/Products/K151_StackChan/Structures/StackChan-MainBody.stl',
    'https://cdn.jsdelivr.net/gh/sephxu/stackchan-workshop@main/scripts/blender/build_exo01_blender.py',
    'https://cdn.jsdelivr.net/gh/sephxu/stackchan-workshop@main/scripts/pack-blender-3mf.mjs',
    'https://cdn.jsdelivr.net/gh/sephxu/stackchan-workshop@main/scripts/validate-shell.mjs',
    'rotX = -90°',
    'BambuStudio:3mfVersion',
    '原生壳叠加套壳',
    '电源键、USB-C 插头空间与 PIN',
    '32 mm',
    '5~85°',
    'Bambu Studio',
    'validate-shell.mjs',
    '16.9 / 24.9 / 32.9',
    '18.9 / 26.9 / 34.9',
    '(±16.0, ±24.0)',
    '非流形边 = 0',
    '256×256 mm',
    '180×180 mm',
    'P1S',
    '--background --factory-startup',
    'CYCLES',
    'BLENDER_EEVEE',
    '--export-3mf',
    '--slice 0',
    '极简复古电视套壳',
  ]) {
    assert.ok(prompt.includes(needle), `missing "${needle}" in prompt`);
  }
  assert.doesNotMatch(prompt, /\/Users\/|127\.0\.0\.1|localhost/);
});

test('Blender EXO-01 standard 3MF 1.2 two-plate assets parse cleanly with flat-on-bed layout and verified K151 LEGO clearance', async () => {
  const dir = resolve(process.cwd(), 'public/downloads/shells');
  const p1MultiBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-plate1-head-multicolor.3mf'));
  const p2MultiBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-plate2-boots-multicolor.3mf'));
  const multiBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-multicolor.3mf'));
  const monoBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-monochrome.3mf'));

  // Must be pure standard 3MF 1.2 with zero private BambuStudio headers
  const p1Text = new TextDecoder().decode(p1MultiBytes);
  assert.ok(p1Text.includes('unit="millimeter"'));
  assert.ok(!p1Text.includes('BambuStudio:3mfVersion'), 'plate 3MF must stay pure standard 3MF 1.2');

  const p1Parts = await parse3MFParts(p1MultiBytes);
  const p2Parts = await parse3MFParts(p2MultiBytes);
  assert.equal(p1Parts.length, 12, 'Plate 1 multicolor should have 12 colored sub-parts across 4 head modules');
  assert.equal(p2Parts.length, 6, 'Plate 2 multicolor should have 6 colored sub-parts across 2 boot modules');
  assert.equal(new Set(p1Parts.map(p => p.moduleName)).size, 4);
  assert.equal(new Set(p2Parts.map(p => p.moduleName)).size, 2);

  // Every module on Plate 1 & Plate 2 must sit inside 256x256 P1S bed (with footprint <= 180x180) and rest on Z=0
  for (const list of [p1Parts, p2Parts]) {
    const bb = new THREE.Box3();
    for (const p of list) {
      p.geometry.computeBoundingBox();
      bb.union(p.geometry.boundingBox);
    }
    assert.ok(bb.min.x >= 0 && bb.max.x <= 256, `bed X out of 256mm: ${bb.min.x}..${bb.max.x}`);
    assert.ok(bb.min.y >= 0 && bb.max.y <= 256, `bed Y out of 256mm: ${bb.min.y}..${bb.max.y}`);
    assert.ok((bb.max.x - bb.min.x) <= 180 && (bb.max.y - bb.min.y) <= 180, 'footprint should remain <= 180x180 for A1 mini compatibility');
    assert.ok(Math.abs(bb.min.z) < 0.05, `plate parts must rest on Z=0, got ${bb.min.z}`);
  }

  const multiParts = await parse3MFParts(multiBytes);
  assert.equal(multiParts.length, 18, 'full multicolor 3MF should preserve 18 modular colored objects');
  const uniqueColors = new Set(multiParts.map(p => p.color));
  assert.deepEqual([...uniqueColors].sort(), ['#2B2F36', '#C6F836', '#DDD4C5']);

  const monoText = new TextDecoder().decode(monoBytes);
  assert.ok(monoText.includes('BambuStudio:3mfVersion'), 'monochrome 3MF must include BambuStudio:3mfVersion so Bambu Studio activates 3 walls & tree supports');
  assert.ok(monoText.includes('Metadata/slice_info.config'), 'monochrome 3MF must include Metadata/slice_info.config');
  const monoParts = await parse3MFParts(monoBytes);
  assert.equal(monoParts.length, 6, 'monochrome 3MF should preserve 6 printable modular assemblies on 1 plate');
  assert.equal(new Set(monoParts.map(p => p.color)).size, 1);
  // All 6 monochrome parts must sit centered on ONE P1S 256x256 plate (footprint <= 180x180) at Z=0 with embedded per-object support settings!
  const monoBb = new THREE.Box3();
  for (const p of monoParts) {
    p.geometry.computeBoundingBox();
    monoBb.union(p.geometry.boundingBox);
    assert.equal(p.plate, 1);
    if (/Helmet|Armor/.test(p.moduleName)) assert.equal(p.enableSupport, true, `${p.moduleName} should enable tree support`);
    if (/FrontChin|Boot/.test(p.moduleName)) assert.equal(p.enableSupport, false, `${p.moduleName} should be support-free`);
  }
  assert.ok(monoBb.min.x >= 0 && monoBb.max.x <= 256, `mono 1-plate X out of 256mm: ${monoBb.min.x}..${monoBb.max.x}`);
  assert.ok(monoBb.min.y >= 0 && monoBb.max.y <= 256, `mono 1-plate Y out of 256mm: ${monoBb.min.y}..${monoBb.max.y}`);
  assert.ok((monoBb.max.x - monoBb.min.x) <= 180 && (monoBb.max.y - monoBb.min.y) <= 180, 'mono footprint should remain <= 180x180');
  assert.ok(Math.abs(monoBb.min.z) < 0.05, `mono 1-plate parts must rest on Z=0, got ${monoBb.min.z}`);

  const meta = JSON.parse(readFileSync(resolve(dir, 'exo01-blender-meta.json'), 'utf8'));
  // LeftArmor & RightArmor must use rotXRad = -Math.PI/2 (rear down, showcase front UP!)
  assert.ok(Math.abs(meta.moduleMeta.EXO01_LeftArmor.rotXRad - (-Math.PI / 2)) < 1e-6, 'LeftArmor must rotate -90° so showcase front faces UP');
  assert.ok(Math.abs(meta.moduleMeta.EXO01_RightArmor.rotXRad - (-Math.PI / 2)) < 1e-6, 'RightArmor must rotate -90° so showcase front faces UP');
  const headGeos = p1Parts.map(p => {
    const modInfo = meta.moduleMeta[p.moduleName];
    const [cx, cy, minZ] = modInfo.printOriginBlender;
    const g = p.localGeometry.clone();
    g.translate(cx, cy, minZ);
    if (modInfo.rotXRad) g.rotateX(-modInfo.rotXRad);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const headMerged = mergeGeometries(headGeos);
  const report = validateShellGeometry(headMerged, { orientation: 'back-down', checkSideIoGeometry: true });
  assert.equal(report.status, 'pass');
  assert.equal(report.sideIoBlockedTris, 0);

  headGeos.forEach(g => g.dispose());
  headMerged.dispose();
  for (const list of [p1Parts, p2Parts, multiParts, monoParts]) {
    list.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });
  }

  // Verified official Model_Size.pdf & StackChan-MainBody.stl / Base.stl LEGO hole specs
  assert.deepEqual(K151_SPECS.legoHolesMm.fromRearWallList, [16.9, 24.9, 32.9]);
  assert.deepEqual(K151_SPECS.legoHolesMm.fromBackList, [18.9, 26.9, 34.9]);
  assert.equal(K151_SPECS.legoHolesMm.diameter, 4.85);
  assert.equal(K151_SPECS.legoHolesMm.countersinkDiameter, 6.1);
  assert.deepEqual(K151_SPECS.baseLegoHolesMm.xOffsets, [-16.0, 16.0]);
  assert.deepEqual(K151_SPECS.baseLegoHolesMm.zOffsets, [-24.0, 24.0]);
  assert.equal(K151_SPECS.baseLegoHolesMm.diameter, 4.85);
  assert.equal(K151_SPECS.baseLegoHolesMm.countersinkDiameter, 6.2);
});

test('analyzeMeshTopology detects watertight solids, open holes, and floating islands', () => {
  const box = new THREE.BoxGeometry(20, 20, 20);
  const clean = analyzeMeshTopology(box);
  assert.equal(clean.nonManifoldEdges, 0);
  assert.equal(clean.openEdges, 0);
  assert.equal(clean.shellCount, 1);
  assert.equal(clean.floatingIslands, 0);

  // Remove 1 triangle to create 3 open edges
  const nonIdx = box.toNonIndexed();
  const arr = nonIdx.getAttribute('position').array;
  const openGeo = new THREE.BufferGeometry();
  openGeo.setAttribute('position', new THREE.BufferAttribute(arr.slice(0, arr.length - 9), 3));
  const openTopo = analyzeMeshTopology(openGeo);
  assert.ok(openTopo.openEdges >= 3, `expected >=3 open edges, got ${openTopo.openEdges}`);

  // Two disconnected boxes, one floating 25mm above the other
  const low = new THREE.BoxGeometry(10, 10, 10);
  const high = new THREE.BoxGeometry(10, 10, 10);
  high.translate(0, 0, 25);
  const merged = mergeGeometries([low, high]);
  const floatTopo = analyzeMeshTopology(merged);
  assert.equal(floatTopo.shellCount, 2);
  assert.equal(floatTopo.floatingIslands, 1);

  for (const g of [box, nonIdx, openGeo, low, high, merged]) g.dispose();
});

test('validateUploadedShell distinguishes 180x180 bed layouts from single assembled shells', async () => {
  const dir = resolve(process.cwd(), 'public/downloads/shells');
  const monoBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-monochrome.3mf'));
  const monoParts = await parse3MFParts(monoBytes);
  const bedReport = validateUploadedShell(monoParts);
  assert.equal(bedReport.kind, 'bed-layout');
  assert.equal(bedReport.status, 'pass', JSON.stringify(bedReport.checks));
  assert.equal(bedReport.moduleCount, 6);
  assert.equal(bedReport.topology.nonManifoldEdges, 0);
  assert.equal(bedReport.topology.openEdges, 0);
  assert.equal(bedReport.topology.floatingIslands, 0);
  assert.equal(bedReport.checks.find(c => c.id === 'bed-gap')?.status, 'pass');
  monoParts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  const { geometry } = buildShellGeometry({ preset: 'owl-crest' });
  const owlBytes = exportBambu3MF(geometry, { name: 'owl-crest', mode: 'slip-on' });
  const owlParts = await parse3MFParts(owlBytes);
  const singleReport = validateUploadedShell(owlParts);
  assert.equal(singleReport.kind, 'assembled');
  assert.equal(singleReport.status, 'pass', JSON.stringify(singleReport.checks));
  assert.ok(singleReport.checks.some(c => c.id === 'keepout-scan'));
  assert.ok(singleReport.checks.some(c => c.id === 'lego-check'));
  geometry.dispose();
  owlParts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });
});

test('Bambu Studio deep-link generator uses exact macOS bambustudioopen:// and Windows bambustudio://open?file= protocols', async () => {
  const { buildBambuStudioUrl, resolveExo01BambuTarget, BAMBU_DIRECT_CDN_BASE } = await import('../src/bambu-launch.js');
  const mono = resolveExo01BambuTarget({ printMode: 'monochrome', activePlate: 1, baseHref: 'https://stackchan-workshop.vercel.app/shell.html' });
  assert.equal(mono.badge, '单色一盘');
  assert.equal(mono.fileUrl, BAMBU_DIRECT_CDN_BASE + 'downloads/shells/stackchan-k151-exo01-monochrome.3mf');

  const localMono = resolveExo01BambuTarget({ printMode: 'monochrome', activePlate: 1, baseHref: 'http://127.0.0.1:4177/shell.html' });
  assert.equal(localMono.fileUrl, 'http://127.0.0.1:4177/downloads/shells/stackchan-k151-exo01-monochrome.3mf');

  const p1 = resolveExo01BambuTarget({ printMode: 'multicolor', activePlate: 1, baseHref: 'https://stackchan-workshop.vercel.app/shell.html' });
  assert.equal(p1.badge, '第 1 盘');
  assert.match(p1.fileUrl, /^https:\/\/cdn\.jsdelivr\.net\/.*stackchan-k151-exo01-plate1-head-multicolor\.3mf$/);

  const p2 = resolveExo01BambuTarget({ printMode: 'multicolor', activePlate: 2, baseHref: 'https://stackchan-workshop.vercel.app/shell.html' });
  assert.equal(p2.badge, '第 2 盘');
  assert.match(p2.fileUrl, /^https:\/\/cdn\.jsdelivr\.net\/.*stackchan-k151-exo01-plate2-boots-multicolor\.3mf$/);

  const macUrl = buildBambuStudioUrl(mono.fileUrl, { platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });
  assert.equal(macUrl, 'bambustudioopen://' + encodeURIComponent(mono.fileUrl));

  const winUrl = buildBambuStudioUrl(mono.fileUrl, { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
  assert.equal(winUrl, 'bambustudio://open?file=' + encodeURIComponent(mono.fileUrl));

  assert.throws(() => buildBambuStudioUrl('blob:https://example.com/123'), /HTTP/);
});
