import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildShellGeometry, SHELL_PRESETS } from '../src/shell-geometry.js';
import { exportBambu3MF, exportBinarySTL, parse3MF, parseSTL } from '../src/shell-codec.js';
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
