import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildShellGeometry, mergeGeometries, SHELL_PRESETS } from '../src/shell-geometry.js';
import { exportBambu3MF, exportBinarySTL, parse3MF, parse3MFParts, parseSTL } from '../src/shell-codec.js';
import { validateShellGeometry } from '../src/shell-validator.js';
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
    '原生壳叠加套壳',
    '电源键、USB-C 插头空间与 PIN',
    '32 mm',
    '5~85°',
    'Bambu Studio',
    'validate-shell.mjs',
    '极简复古电视套壳',
  ]) {
    assert.ok(prompt.includes(needle), `missing "${needle}" in prompt`);
  }
  assert.doesNotMatch(prompt, /\/Users\/|127\.0\.0\.1|localhost/);
});

test('Blender EXO-01 multicolor & monochrome 3MF assets parse with exact parts, colors, and verified K151 LEGO clearance', async () => {
  const dir = resolve(process.cwd(), 'public/downloads/shells');
  const multiBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-multicolor.3mf'));
  const monoBytes = readFileSync(resolve(dir, 'stackchan-k151-exo01-monochrome.3mf'));

  const multiParts = await parse3MFParts(multiBytes);
  assert.equal(multiParts.length, 18, 'multicolor 3MF should preserve 18 modular colored objects');
  const uniqueColors = new Set(multiParts.map(p => p.color));
  assert.deepEqual([...uniqueColors].sort(), ['#2B2F36', '#C6F836', '#DDD4C5']);

  const monoParts = await parse3MFParts(monoBytes);
  assert.equal(monoParts.length, 6, 'monochrome 3MF should preserve 6 printable modular assemblies');
  assert.equal(new Set(monoParts.map(p => p.color)).size, 1);

  const meta = JSON.parse(readFileSync(resolve(dir, 'exo01-blender-meta.json'), 'utf8'));
  const [ox, oy, oz] = meta.previewOffsetThree;
  const headGeos = multiParts
    .filter(p => !/boot/i.test(p.name))
    .map(p => {
      const g = p.geometry.clone();
      g.rotateX(-Math.PI / 2);
      g.translate(ox, oy, oz);
      return g;
    });
  const headMerged = mergeGeometries(headGeos);
  const report = validateShellGeometry(headMerged, { orientation: 'back-down', checkSideIoGeometry: true });
  assert.equal(report.status, 'pass');
  assert.equal(report.sideIoBlockedTris, 0);

  headGeos.forEach(g => g.dispose());
  headMerged.dispose();
  multiParts.forEach(p => p.geometry.dispose());
  monoParts.forEach(p => p.geometry.dispose());

  // Verified official StackChan-MainBody.stl & StackChan-Base.stl LEGO hole specs
  assert.deepEqual(K151_SPECS.legoHolesMm.fromBackList, [11.8, 19.8, 27.8]);
  assert.equal(K151_SPECS.legoHolesMm.diameter, 4.8);
  assert.equal(K151_SPECS.legoHolesMm.countersinkDiameter, 6.1);
  assert.deepEqual(K151_SPECS.baseLegoHolesMm.xOffsets, [-16.0, 16.0]);
  assert.deepEqual(K151_SPECS.baseLegoHolesMm.zOffsets, [-24.0, 24.0]);
  assert.equal(K151_SPECS.baseLegoHolesMm.diameter, 4.85);
});
