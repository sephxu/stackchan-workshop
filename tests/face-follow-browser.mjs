import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { upstreamWeb, workspaceRoot } from '../scripts/paths.mjs';
const { chromium } = createRequire(resolve(upstreamWeb, 'package.json'))('playwright-core');
const out = resolve(workspaceRoot, process.env.STACKCHAN_FOLLOW_OUTPUT || 'outputs/2026-11-25-stackchan-face-follow/simulator');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors = [], logs = [], frames = {};
try {
  const page = await browser.newPage({ viewport: {width:1280,height:1000} });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => {
    const s = message.text();
    if (/XS abort|exception: throw|stack overflow/.test(s)) errors.push(s);
    if (s.includes('[owl-follow]')) logs.push(s);
  });
  const ready = () => page.waitForFunction(() => document.querySelector('#runtime-badge').dataset.status === 'ready',undefined,{timeout:45000});
  await page.goto('http://127.0.0.1:4177/?character=grok'); await ready();
  await page.locator('#open-upload').click();
  await page.locator('#mod-file').setInputFiles(process.env.STACKCHAN_FOLLOW_ARCHIVE || resolve(workspaceRoot,'public/downloads/owl/owl.xsa'));
  await page.waitForFunction(() => !document.querySelector('#run-mod').disabled);
  await page.locator('#run-mod').click(); await ready();
  for (const [event, state] of [[null,'idle'],['pet','happy'],['shake','disturbed'],['sleep','sleepy']]) {
    if(event) await page.locator('[data-button="'+{pet:'a',shake:'b',sleep:'c'}[event]+'"]').click();
    await page.waitForFunction(s => document.querySelector('#current-state').dataset.state === s, state);
    await page.waitForTimeout(350);
    frames[state] = await page.locator('#screen').evaluate(async canvas => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',canvas.getContext('2d').getImageData(0,0,320,240).data))).map(x=>x.toString(16).padStart(2,'0')).join(''));
    await page.locator('#screen').screenshot({path:resolve(out,state+'.png')});
  }
  assert.equal(new Set(Object.values(frames)).size,4);
  const poke = async () => {
    const box = await page.locator('#screen').boundingBox();
    await page.locator('#screen').click({position:{x:box.width*.5,y:box.height*.5}});
  };
  await poke();
  await page.waitForFunction(() => document.querySelector('#current-state').dataset.state === 'idle');
  await poke();
  await page.waitForFunction(() => document.querySelector('#current-state').dataset.state === 'disturbed');
  await page.waitForTimeout(1800);
  assert.equal(await page.locator('#current-state').getAttribute('data-state'), 'disturbed');
  await page.locator('#screen').screenshot({path:resolve(out,'poke.png')});
  await page.waitForFunction(() => document.querySelector('#current-state').dataset.state === 'idle');
  assert.deepEqual(errors,[]);
  if (process.env.STACKCHAN_FOLLOW_FIXTURE) {
    assert.ok(logs.some(s => s.includes('"motion":"dispatch"')), JSON.stringify(logs));
  } else assert.ok(logs.some(s => s.includes('native camera/face-detector Host required')));
  writeFileSync(resolve(out,'results.json'),JSON.stringify({status:'PASS',frames,interactions:{pokeAwakens:true,pokeDisturbsForThreeSeconds:true},errors,logs,boundary:'Official WASM manual fallback; no onboard camera or physical motion acceptance.'},null,2));
  console.log('PASS: official WASM archive ran four states, poke/wake and timed disturbed expression.');
} finally { await browser.close(); }
