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

async function navLabels(p) {
  return p.locator('.topbar nav a').allInnerTexts();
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
  await page.waitForSelector('#shell-check-list li', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(450);

  // Unified 3-item top navigation on shell.html
  assert.deepEqual(await navLabels(page), ['角色形象', '外观外壳', 'Agent DIY']);

  // Decluttered default EXO-01 state: drawer & assembly accordion collapsed by default, swatches hidden in multicolor
  assert.equal(await page.locator('#shell-title').innerText(), 'EXO-01 机甲外骨骼');
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  assert.equal(await page.locator('#shell-drawer').evaluate(el => el.open), false, 'Details drawer starts collapsed for clean density');
  assert.equal(await page.locator('#exo-info-panel').evaluate(el => el.open), false, 'Assembly steps start collapsed');
  assert.equal(await page.locator('#swatch-row').isVisible(), false, 'Monochrome swatches stay hidden in multicolor mode');
  assert.equal(await page.locator('#parametric-controls').isVisible(), false);
  assert.equal(await page.locator('#download-3mf-label').innerText(), '导出多色 .3mf');
  assert.equal(await page.locator('#open-bambu-studio').isVisible(), true, 'One-click Open in Bambu Studio CTA must be visible on EXO-01');
  assert.equal(await page.locator('#bambu-launch-badge').innerText(), '第 1 盘');
  const bambuP1Href = await page.locator('#open-bambu-studio').getAttribute('href');
  assert.match(bambuP1Href, /^(bambustudioopen:\/\/|bambustudio:\/\/open\?file=)/);
  assert.ok(decodeURIComponent(bambuP1Href).includes('stackchan-k151-exo01-plate1-head-multicolor.3mf'));
  const dExoMulti = await canvasDigest(page.locator('#shell-viewport'));
  assert.ok(dExoMulti.len > 4000, '3D viewport must render non-blank WebGL frame');
  await page.screenshot({ path: resolve(out, 'shell-exo01-multicolor.png'), fullPage: true });

  // Download multicolor 3MF directly from right sidebar
  const dlExoMultiPromise = page.waitForEvent('download');
  await page.locator('#download-3mf').click();
  const dlExoMulti = await dlExoMultiPromise;
  const savedExoMulti = resolve(out, dlExoMulti.suggestedFilename());
  await dlExoMulti.saveAs(savedExoMulti);
  const exoMultiParts = await parse3MFParts(readFileSync(savedExoMulti));
  assert.equal(exoMultiParts.length, 18, 'Downloaded EXO-01 multicolor 3MF must have 18 colored parts');
  assert.equal(new Set(exoMultiParts.map(p => p.color)).size, 3);
  exoMultiParts.forEach(p => p.geometry.dispose());

  // Switch to monochrome version -> swatches appear, 2-plate row hides, P1S single-plate bed renders cleanly
  await page.locator('#mode-monochrome').click();
  await page.waitForFunction(() => document.querySelector('#shell-spec-note')?.textContent.includes('单色一盘 6 件'), undefined, { timeout: 15000 });
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#swatch-row').isVisible(), true, 'Swatches appear in monochrome mode');
  assert.equal(await page.locator('#download-3mf-label').innerText(), '导出单色一盘 .3mf');
  assert.equal(await page.locator('#bambu-launch-badge').innerText(), '单色一盘');
  const bambuMonoHref = await page.locator('#open-bambu-studio').getAttribute('href');
  assert.ok(decodeURIComponent(bambuMonoHref).includes('stackchan-k151-exo01-monochrome.3mf'));
  assert.equal(await page.locator('#sidebar-plate-row').isVisible(), false);
  const dExoMono = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dExoMono.hash, dExoMulti.hash, 'Switching EXO-01 to monochrome must update rendered 3D colors');

  // Preview monochrome single-plate P1S 256x256 bed layout & expand drawer to verify print plan
  await page.locator('#stage-plate').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#plate-switcher').isVisible(), false, 'Monochrome single-plate mode hides 2-plate switcher');
  await page.locator('#shell-drawer summary').click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#shell-print-plan').isVisible(), true, 'Expanding drawer in plate view reveals print plan');
  await page.screenshot({ path: resolve(out, 'shell-exo01-mono-plate.png'), fullPage: true });
  await page.locator('#shell-drawer summary').click();
  await page.locator('#stage-assembled').click();
  await page.waitForTimeout(300);

  const dlExoMonoPromise = page.waitForEvent('download');
  await page.locator('#download-3mf').click();
  const dlExoMono = await dlExoMonoPromise;
  const savedExoMono = resolve(out, dlExoMono.suggestedFilename());
  await dlExoMono.saveAs(savedExoMono);
  const exoMonoParts = await parse3MFParts(readFileSync(savedExoMono));
  assert.equal(exoMonoParts.length, 6, 'Downloaded EXO-01 monochrome 3MF must have 6 printable assemblies');
  exoMonoParts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  // Switch back to multicolor & 2-plate bed layout downloads
  await page.locator('#mode-multicolor').click();
  await page.locator('#stage-plate').click();
  await page.waitForSelector('#plate-switcher', { state: 'visible' });
  await page.waitForTimeout(450);
  const dPlate1 = await canvasDigest(page.locator('#shell-viewport'));

  const dlP1Promise = page.waitForEvent('download');
  await page.locator('#download-plate1').click();
  const dlP1 = await dlP1Promise;
  const savedP1 = resolve(out, dlP1.suggestedFilename());
  await dlP1.saveAs(savedP1);
  const p1Parts = await parse3MFParts(readFileSync(savedP1));
  assert.equal(p1Parts.length, 12);
  p1Parts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  await page.locator('#plate-btn-2').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#bambu-launch-badge').innerText(), '第 2 盘');
  const bambuP2Href = await page.locator('#open-bambu-studio').getAttribute('href');
  assert.ok(decodeURIComponent(bambuP2Href).includes('stackchan-k151-exo01-plate2-boots-multicolor.3mf'));
  const dPlate2 = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dPlate2.hash, dPlate1.hash);

  const dlP2Promise = page.waitForEvent('download');
  await page.locator('#download-plate2').click();
  const dlP2 = await dlP2Promise;
  const savedP2 = resolve(out, dlP2.suggestedFilename());
  await dlP2.saveAs(savedP2);
  const p2Parts = await parse3MFParts(readFileSync(savedP2));
  assert.equal(p2Parts.length, 6);
  p2Parts.forEach(p => { p.geometry.dispose(); p.localGeometry?.dispose(); });

  await page.locator('#stage-assembled').click();
  checks.push('Decluttered EXO-01 workshop defaults cleanly with collapsed drawers, unified 3-item nav, and P1S 256x256 single/two-plate exports.');

  // Switch to parametric preset & X-Ray view
  await page.locator('[data-preset="owl-crest"]').click();
  await page.locator('#stage-xray').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#parametric-controls').isVisible(), true);
  assert.equal(await page.locator('#exo-info-panel').isVisible(), false);
  assert.equal(await page.locator('#open-bambu-studio').isVisible(), false, 'Client-side parametric shells hide hosted Bambu deep-link CTA');
  const dXray = await canvasDigest(page.locator('#shell-viewport'));
  assert.notEqual(dXray.hash, dExoMulti.hash);
  await page.screenshot({ path: resolve(out, 'shell-owl-xray.png'), fullPage: true });
  checks.push('Parametric presets reveal slider controls cleanly and render live X-Ray inspection.');

  // Export .3mf and .stl and verify downloaded binaries
  const dl3mfPromise = page.waitForEvent('download');
  await page.locator('#download-3mf').click();
  const dl3mf = await dl3mfPromise;
  const saved3mf = resolve(out, dl3mf.suggestedFilename());
  await dl3mf.saveAs(saved3mf);
  const parsed3mf = await parse3MF(readFileSync(saved3mf));
  assert.equal(validateShellGeometry(parsed3mf, { mode: 'slip-on' }).status, 'pass');
  parsed3mf.dispose();

  const dlStlPromise = page.waitForEvent('download');
  await page.locator('#download-stl').click();
  const dlStl = await dlStlPromise;
  const savedStl = resolve(out, dlStl.suggestedFilename());
  await dlStl.saveAs(savedStl);
  const parsedStl = parseSTL(readFileSync(savedStl));
  assert.equal(validateShellGeometry(parsedStl, { mode: 'slip-on' }).status, 'pass');
  parsedStl.dispose();
  checks.push('Exported .3mf and .stl files pass round-trip parsing and K151 structural validation.');

  // Re-upload P1S 6-piece bed-layout .3mf -> auto-opens drawer + switches to plate view + watertight summary
  await page.locator('#shell-file-input').setInputFiles(savedExoMono);
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#shell-title').innerText(), dlExoMono.suggestedFilename());
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  assert.equal(await page.locator('#upload-info-panel').isVisible(), true);
  assert.equal(await page.locator('#shell-drawer').evaluate(el => el.open), true, 'Uploaded model auto-opens inspection drawer');
  assert.equal(await page.locator('#stage-plate').getAttribute('aria-pressed'), 'true');
  const bedSummary = await page.locator('#upload-summary').innerText();
  assert.ok(bedSummary.includes('6 件热床摆盘') && bedSummary.includes('0 非流形边'), `unexpected upload summary: ${bedSummary}`);

  // Re-upload single-piece .3mf
  await page.locator('#shell-file-input').setInputFiles(saved3mf);
  await page.waitForTimeout(450);
  assert.equal(await page.locator('#shell-title').innerText(), dl3mf.suggestedFilename());
  assert.equal(await page.locator('#shell-status-text').innerText(), '校验通过');
  const singleSummary = await page.locator('#upload-summary').innerText();
  assert.ok(singleSummary.includes('单件模型'), `unexpected single upload summary: ${singleSummary}`);

  await page.locator('#shell-clear-upload').click();
  await page.waitForFunction(() => document.querySelector('#shell-title')?.textContent === 'EXO-01 机甲外骨骼', undefined, { timeout: 15000 });
  checks.push('Uploading both P1S multi-part bed-layout .3mf and single-piece .3mf runs watertight + keep-out validation cleanly.');

  // Follow sidebar link to unified Agent DIY hub (?tab=shell) & verify copy + unified nav
  await page.locator('#open-shell-diy').click();
  await page.waitForURL(/diy\.html\?tab=shell/);
  await page.waitForSelector('#diy-shell-panel', { state: 'visible' });
  assert.deepEqual(await navLabels(page), ['角色形象', '外观外壳', 'Agent DIY']);
  await page.screenshot({ path: resolve(out, 'diy-shell-tab.png'), fullPage: true });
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
    'P1S',
    '256×256 mm',
    'validate-shell.mjs',
  ]) {
    assert.ok(promptText.includes(kw), `Agent prompt missing ${kw}`);
  }
  assert.doesNotMatch(promptText, /\/Users\/|127\.0\.0\.1|localhost/);
  checks.push('Unified Agent DIY hub opens directly on Shell tab (?tab=shell) with official K151 STL links, P1S specs, and zero local path leaks.');

  // Mobile responsive check on shell.html & diy.html
  await page.goto(new URL('shell.html', baseUrl).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#shell-spec-note')?.textContent.includes('Blender 实模'), undefined, { timeout: 20000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'shell.html mobile horizontal overflow');
  await page.screenshot({ path: resolve(out, 'shell-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1360, height: 1000 });

  // Jump to main studio 3D view with shell overlay attached to live WASM Stack-chan & verify unified 3-item nav
  await page.locator('#open-in-studio').click();
  await page.waitForFunction(() => document.querySelector('#runtime-badge')?.dataset.status === 'ready', undefined, { timeout: 45000 });
  await page.waitForTimeout(800);
  assert.deepEqual(await navLabels(page), ['角色形象', '外观外壳', 'Agent DIY']);
  assert.equal(await page.locator('#character-name').innerText(), '虚空旅人');
  assert.equal(await page.locator('#view-3d').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#studio-shell-select').inputValue(), 'exo-01');
  assert.ok(await page.locator('#shell-3d-bar').isVisible());
  await page.screenshot({ path: resolve(out, 'studio-3d-with-shell.png'), fullPage: true });
  checks.push('All three pages share the exact 3-item top navigation, and Studio 3D mounts Blender EXO-01 onto live WASM Stack-chan.');

  assert.deepEqual(errors, []);
  writeFileSync(resolve(out, 'shell-browser-results.json'), JSON.stringify({
    status: 'PASS',
    checks,
    errors,
    boundary: 'Software 3D geometry, P1S 256x256 3MF/STL export, unified navigation, and live WASM 3D preview verified.',
  }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks }, null, 2));
} catch (err) {
  if (page) await page.screenshot({ path: resolve(out, 'failure.png'), fullPage: true }).catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
