import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildShellGeometry, SHELL_PRESETS } from '../src/shell-geometry.js';
import { exportBambu3MF, exportBinarySTL, parse3MF, parseSTL } from '../src/shell-codec.js';
import { validateShellGeometry } from '../src/shell-validator.js';
import { makeShellDiyPrompt } from '../src/shell-diy-guide.js';
import { K151_SPECS } from '../src/shell-spec.js';

test('all preset shells build clean geometry and pass K151 structural validation', () => {
  for (const preset of Object.values(SHELL_PRESETS)) {
    const { geometry, envelope } = buildShellGeometry({ preset: preset.id });
    const report = validateShellGeometry(geometry, { mode: envelope.config.mode });
    assert.equal(report.status, 'pass', `${preset.id} should pass validation`);
    assert.equal(report.degenerateTriangles, 0);
    assert.ok(report.estimatedWeightG > 10 && report.estimatedWeightG <= K151_SPECS.weightBudgetG.recommendedMax);
    if (envelope.config.mode === 'slip-on') {
      assert.ok(report.boundsMm.x > K151_SPECS.headMm.width, `${preset.id} slip-on must exceed 54mm width`);
    }
    geometry.dispose();
  }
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
  const { geometry } = buildShellGeometry({ preset: 'owl-crest' });
  const threemfBytes = exportBambu3MF(geometry, {
    name: 'stackchan-k151-owl-crest',
    mode: 'slip-on',
  });
  const text = new TextDecoder().decode(threemfBytes);
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('3D/3dmodel.model'));
  assert.ok(text.includes('unit="millimeter"'));

  const parsed = await parse3MF(threemfBytes);
  const report = validateShellGeometry(parsed, { mode: 'slip-on' });
  assert.equal(report.status, 'pass');
  assert.equal(parsed.getAttribute('position').count, geometry.getAttribute('position').count);
  geometry.dispose();
  parsed.dispose();
});

test('validator rejects wrong-unit and undersized slip-on meshes, and warns on overweight', () => {
  const tiny = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  const tinyReport = validateShellGeometry(tiny, { mode: 'slip-on' });
  assert.equal(tinyReport.status, 'fail');
  assert.equal(tinyReport.checks.find(c => c.id === 'units').status, 'fail');
  tiny.dispose();

  const heavy = new THREE.BoxGeometry(60, 60, 60);
  const heavyReport = validateShellGeometry(heavy, { mode: 'slip-on' });
  assert.equal(heavyReport.checks.find(c => c.id === 'weight').status, 'warn');
  heavy.dispose();

  const narrow = new THREE.BoxGeometry(50, 56, 62);
  const narrowReport = validateShellGeometry(narrow, { mode: 'slip-on' });
  assert.equal(narrowReport.checks.find(c => c.id === 'k151-fit').status, 'fail');
  narrow.dispose();
});

test('Shell Agent DIY prompt includes K151 specs, mode constraints, Bambu Studio handoff and no local paths', () => {
  const slipPrompt = makeShellDiyPrompt({ mode: 'slip-on', idea: '极简小熊耳朵套壳' });
  for (const needle of [
    'https://docs.m5stack.com/zh_CN/StackChan',
    'Model_Size.pdf',
    'StackChan-MainBody.stl',
    '宽 54 × 高 70.5 × 深 61.5',
    '32 mm',
    '5~85°',
    'Bambu Studio',
    'validate-shell.mjs',
    '极简小熊耳朵套壳',
  ]) {
    assert.ok(slipPrompt.includes(needle), `missing "${needle}" in slip-on prompt`);
  }
  assert.doesNotMatch(slipPrompt, /\/Users\/|127\.0\.0\.1|localhost/);

  const replacePrompt = makeShellDiyPrompt({ mode: 'replacement' });
  assert.ok(replacePrompt.includes('兼容替换外壳'));
  assert.ok(replacePrompt.includes('54.0 × 46.7 × 54.0'));
});
