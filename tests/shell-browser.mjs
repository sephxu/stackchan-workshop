const baseUrl = process.env.STACKCHAN_DEMO_URL || 'http://127.0.0.1:4177/';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { upstreamWeb, workspaceRoot } from '../scripts/paths.mjs';
import { parse3MF, parse3MFParts, parseSTL } from '../src/shell-codec.js';
import { validateShellGeometry } from '../src/shell-validator.js';

const { chromium } = createRequire(resolve(upstreamWeb, 'package.json'))('playwright-core');
const out = resolve(workspaceRoot, process.env.STACKCHAN_SHELL_OUTPUT || '.local/shell-browser-verify');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const errors = [];
const checks = [];
let page;

async function canvasDigest(locator) {
  return locator.evaluate(async c => {
    const dataUrl = c.toDataURL('image/png');
    const buf = new TextEncoder().encode(dataUrl);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return {
      len: dataUrl.length,
      hash: Array.from(new Uint8Array(hash)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''),
    };
  });
}

try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 1000 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(new URL('shell.html', baseUrl).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#shell-spec-note')?.textContent.includes('Blender 实模'), undefined, { timeout: 20000 });
  await page.waitForSelector('#shell-check-list li', { timeout: 20000 });
  await page.waitForTimeout(450);

  // Default preset is now Blender EXO-01 with adaptive sidebar (assembly guide + above-the-fold download)
  assert.equal(await page.locator('#shell-title').innerText(), 'EXO-01 机甲外骨骼');
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  assert.equal(await page.locator('#exo-info-panel').isVisible(), true);
  assert.equal(await page.locator('#parametric-controls').isVisible(), false);
  assert.equal(await page.locator('#sidebar-download-3mf').isVisible(), true);
  assert.equal(await page.locator('#shell-checks-panel').isVisible(), true);
  assert.equal(await page.locator('#shell-print-plan').isVisible(), false);
  assert.equal(await page.locator('#download-3mf-label').innerText(), '导出多色 .3mf');
  assert.equal(await page.locator('#sidebar-download-label').innerText(), '导出多色 .3mf');
  const dExoMulti = await canvasDigest(page.locator('#shell-viewport'));
  assert.ok(dExoMulti.len > 4000, '3D viewport must render non-blank WebGL frame');
  await page.screenshot({ path: resolve(out, 'shell-exo01-multicolor.png'), fullPage: true });

  const dlExoMultiPromise = page.waitForEvent('download');
  await page.locator('#sidebar-download-3mf').click();
  const dlExoMulti = await dlExoMultiPromise;
  const savedExoMulti = resolve(out, dlExoMulti.suggestedFilename());
  await dlExoMulti.saveAs(savedExoMulti);
  const exoMultiParts = await parse3MFParts(readFileSync(savedExoMulti));
  assert.equal(exoMultiParts.length, 18, 'Downloaded EXO-01 multicolor 3MF must have 18 colored parts');
  assert.equal(new Set(exoMultiParts.map(p => p.color)).size, 3);
  exoMultiParts.forEach(p => p.geometry.dispose());

  // Switch to monochrome version & verify visual change + single-plate monochrome bed layout & export
  await page.locator('#mode-monochrome').click();
  await page.waitForFunction(() => document.querySelector('#shell-spec-note')?.textContent.includes('单色一盘 6 件'), undefined, { timeout: 15000 });
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#download-3mf-label').innerText(), '导出单色一盘 .3mf');
  assert.equal(await page.locator('#sidebar-download-label').innerText(), '导出单色一盘 .3mf');
  assert.equal(await page.locator('#sidebar-plate-row').isVisible(), false);
  const dExoMono = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dExoMono.hash, dExoMulti.hash, 'Switching EXO-01 to monochrome must update rendered 3D colors');
  await page.screenshot({ path: resolve(out, 'shell-exo01-monochrome.png'), fullPage: true });

  // Preview monochrome single-plate 180x180 bed layout via sidebar quick button (all 6 parts on ONE plate!)
  await page.locator('#quick-plate').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#plate-switcher').isVisible(), false, 'Monochrome single-plate mode hides 2-plate switcher');
  assert.equal(await page.locator('#shell-print-plan').isVisible(), true, 'Plate view shows print plan');
  assert.equal(await page.locator('#shell-checks-panel').isVisible(), false, 'Plate view hides structural checks card to reduce scroll clutter');
  await page.screenshot({ path: resolve(out, 'shell-exo01-mono-plate.png'), fullPage: true });
  await page.locator('#stage-assembled').click();
  await page.waitForTimeout(300);

  const dlExoMonoPromise = page.waitForEvent('download');
  await page.locator('#sidebar-download-3mf').click();
  const dlExoMono = await dlExoMonoPromise;
  const savedExoMono = resolve(out, dlExoMono.suggestedFilename());
  await dlExoMono.saveAs(savedExoMono);
  const exoMonoParts = await parse3MFParts(readFileSync(savedExoMono));
  assert.equal(exoMonoParts.length, 6, 'Downloaded EXO-01 monochrome 3MF must have 6 printable assemblies');
  exoMonoParts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  // Switch back to multicolor & exploded view via quick button to verify 3-way side LEGO pins + FrontChin + 4 Base LEGO pins
  await page.locator('#mode-multicolor').click();
  await page.locator('#quick-exploded').click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: resolve(out, 'shell-exo01-exploded.png'), fullPage: true });

  // Switch to Print Plate layout view (Plate 1 Head 4 parts vs Plate 2 Boots 2 parts) & test per-plate downloads
  await page.locator('#stage-plate').click();
  await page.waitForSelector('#plate-switcher', { state: 'visible' });
  await page.waitForTimeout(450);
  assert.ok(await page.locator('#shell-print-plan').isVisible());
  assert.equal(await page.locator('#shell-checks-panel').isVisible(), false);
  const dPlate1 = await canvasDigest(page.locator('#shell-viewport'));
  await page.screenshot({ path: resolve(out, 'shell-exo01-plate1.png'), fullPage: true });

  const dlP1Promise = page.waitForEvent('download');
  await page.locator('#sidebar-download-p1').click();
  const dlP1 = await dlP1Promise;
  const savedP1 = resolve(out, dlP1.suggestedFilename());
  await dlP1.saveAs(savedP1);
  const p1Parts = await parse3MFParts(readFileSync(savedP1));
  assert.equal(p1Parts.length, 12, 'Plate 1 multicolor 3MF must have 12 colored sub-parts across 4 head modules');
  p1Parts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  await page.locator('#plate-btn-2').click();
  await page.waitForTimeout(450);
  const dPlate2 = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dPlate2.hash, dPlate1.hash, 'Switching between Plate 1 and Plate 2 must update 3D build-plate preview');
  await page.screenshot({ path: resolve(out, 'shell-exo01-plate2.png'), fullPage: true });

  const dlP2Promise = page.waitForEvent('download');
  await page.locator('#sidebar-download-p2').click();
  const dlP2 = await dlP2Promise;
  const savedP2 = resolve(out, dlP2.suggestedFilename());
  await dlP2.saveAs(savedP2);
  const p2Parts = await parse3MFParts(readFileSync(savedP2));
  assert.equal(p2Parts.length, 6, 'Plate 2 multicolor 3MF must have 6 colored sub-parts across 2 boot modules');
  p2Parts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  await page.locator('#stage-assembled').click();
  checks.push('EXO-01 Blender model loads as default with adaptive sidebar, toggles smoothly between 3-color (18 parts), monochrome (6 parts), and 2-plate 180x180 print-bed layouts & above-the-fold exports.');

  // Switch preset & X-Ray view (parametric controls appear cleanly)
  await page.locator('[data-preset="owl-crest"]').click();
  await page.locator('#stage-xray').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#parametric-controls').isVisible(), true);
  assert.equal(await page.locator('#exo-info-panel').isVisible(), false);
  const dXray = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dXray.hash, dExoMulti.hash, 'X-Ray preset view must change rendered 3D scene');
  await page.screenshot({ path: resolve(out, 'shell-owl-xray.png'), fullPage: true });
  checks.push('Parametric presets reveal slider controls cleanly and render live X-Ray inspection.');

  // Export .3mf and .stl and verify downloaded binaries
  const dl3mfPromise = page.waitForEvent('download');
  await page.locator('#download-3mf').click();
  const dl3mf = await dl3mfPromise;
  const saved3mf = resolve(out, dl3mf.suggestedFilename());
  await dl3mf.saveAs(saved3mf);
  const parsed3mf = await parse3MF(readFileSync(saved3mf));
  const report3mf = validateShellGeometry(parsed3mf, { mode: 'slip-on' });
  assert.equal(report3mf.status, 'pass');
  parsed3mf.dispose();

  const dlStlPromise = page.waitForEvent('download');
  await page.locator('#download-stl').click();
  const dlStl = await dlStlPromise;
  const savedStl = resolve(out, dlStl.suggestedFilename());
  await dlStl.saveAs(savedStl);
  const parsedStl = parseSTL(readFileSync(savedStl));
  const reportStl = validateShellGeometry(parsedStl, { mode: 'slip-on' });
  assert.equal(reportStl.status, 'pass');
  parsedStl.dispose();
  checks.push('Exported .3mf and .stl files pass round-trip parsing and K151 structural validation.');

  // Re-upload multi-part 180x180 bed-layout .3mf -> auto-switches to plate view + watertight summary
  await page.locator('#shell-file-input').setInputFiles(savedExoMono);
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#shell-title').innerText(), dlExoMono.suggestedFilename());
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  assert.equal(await page.locator('#upload-info-panel').isVisible(), true);
  assert.equal(await page.locator('#stage-plate').getAttribute('aria-pressed'), 'true');
  const bedSummary = await page.locator('#upload-summary').innerText();
  assert.ok(bedSummary.includes('6 件热床摆盘') && bedSummary.includes('0 非流形边'), `unexpected upload summary: ${bedSummary}`);

  // Re-upload single-piece .3mf -> auto-switches back to assembled view + keep-out & LEGO checks
  await page.locator('#shell-file-input').setInputFiles(saved3mf);
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#shell-title').innerText(), dl3mf.suggestedFilename());
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  const singleSummary = await page.locator('#upload-summary').innerText();
  assert.ok(singleSummary.includes('单件模型'), `unexpected single upload summary: ${singleSummary}`);

  await page.locator('#shell-clear-upload').click();
  await page.waitForFunction(() => document.querySelector('#shell-title')?.textContent === 'EXO-01 机甲外骨骼', undefined, { timeout: 15000 });
  assert.equal(await page.locator('#exo-info-panel').isVisible(), true);
  checks.push('Uploading both multi-part bed-layout .3mf and single-piece .3mf runs watertight + keep-out validation cleanly.');

  // Copy Agent DIY prompt and verify contents
  await page.locator('#copy-shell-prompt').click();
  await page.waitForFunction(() => document.querySelector('#copy-shell-label').textContent === '已复制');
  const promptText = await page.evaluate(() => navigator.clipboard.readText());
  for (const kw of [
    'https://docs.m5stack.com/zh_CN/StackChan',
    'Model_Size.pdf',
    '第一角投影',
    'StackChan-MainBody.stl',
    'StackChan-Base.stl',
    'StackChan-BaseCover.stl',
    'validate-shell.mjs',
    '宽 54 × 高 70.5 × 深 61.5',
  ]) {
    assert.ok(promptText.includes(kw), `Agent prompt missing ${kw}`);
  }
  assert.doesNotMatch(promptText, /\/Users\/|127\.0\.0\.1|localhost/);
  checks.push('Shell Agent DIY prompt copies cleanly with official K151 specs, STL links, first-angle projection note, and zero local path leaks.');

  // Mobile responsive check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'shell.html mobile horizontal overflow');
  await page.setViewportSize({ width: 1360, height: 1000 });

  // Jump to main studio 3D view with shell overlay attached to live WASM Stack-chan
  await page.locator('[data-preset="exo-01"]').click();
  await page.waitForFunction(() => document.querySelector('#shell-spec-note')?.textContent.includes('Blender 实模'), undefined, { timeout: 15000 });
  await page.locator('#open-in-studio').click();
  await page.waitForFunction(() => document.querySelector('#runtime-badge')?.dataset.status === 'ready', undefined, { timeout: 45000 });
  await page.waitForTimeout(800);
  assert.equal(await page.locator('#view-3d').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#studio-shell-select').inputValue(), 'exo-01');
  assert.ok(await page.locator('#shell-3d-bar').isVisible());
  await page.screenshot({ path: resolve(out, 'studio-3d-with-shell.png'), fullPage: true });
  checks.push('Main studio 3D simulator mounts Blender EXO-01 shell directly onto live WASM Stack-chan head and boots.');

  assert.deepEqual(errors, []);
  writeFileSync(resolve(out, 'shell-browser-results.json'), JSON.stringify({
    status: 'PASS',
    checks,
    errors,
    boundary: 'Software 3D geometry, standard 3MF/STL export and live WASM 3D preview verified; slicing & printing are handled in Bambu Studio.',
  }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks }, null, 2));
} catch (err) {
  if (page) await page.screenshot({ path: resolve(out, 'failure.png'), fullPage: true }).catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
