import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {upstreamWeb,projectRoot,workspaceRoot} from '../scripts/paths.mjs';
const require=createRequire(resolve(upstreamWeb,'package.json'));
const {chromium}=require('playwright-core');
const output=resolve(workspaceRoot,process.env.STACKCHAN_TEST_OUTPUT??'outputs/2026-11-13-stackchan-workshop/demo');
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/XS abort|stack overflow|startup failed/.test(m.text()))errors.push(m.text());});
  await page.addInitScript(()=>localStorage.setItem('stackchan.locale','zh-CN'));
  const base=process.env.STACKCHAN_DEMO_URL??'http://127.0.0.1:4177/';
  await page.goto(new URL('tools/editor/index.html',base).href,{waitUntil:'networkidle'});
  await page.locator('input[type=file]').first().setInputFiles(resolve(projectRoot,'public/downloads/kunkun.stackchan-blocks.json'));
  await page.waitForFunction(()=>document.querySelector('#project-name')?.value.includes('困困鱼'));
  await page.getByRole('button',{name:'构建',exact:true}).click();
  await page.getByText('构建成功',{exact:true}).waitFor({timeout:45000});
  const downloadPromise=page.waitForEvent('download');
  await page.getByRole('button',{name:'下载',exact:true}).click();
  const download=await downloadPromise;await download.saveAs(resolve(output,'browser-built-template.xsa'));
  await page.getByRole('button',{name:'在模拟器中运行',exact:true}).click();
  const simulator=page.getByTestId('project-simulator');
  await simulator.getByRole('log').getByText(/app behaviors ready/).last().waitFor({timeout:45000});
  const screen=simulator.locator('canvas[width="320"]');
  const hash=()=>screen.evaluate(async c=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',c.getContext('2d').getImageData(0,0,320,240).data))).map(n=>n.toString(16).padStart(2,'0')).join(''));
  await page.waitForTimeout(500);const frames={idle:await hash()};
  for(const [key,state] of [['A','happy'],['B','disturbed'],['C','sleepy']]){
    await simulator.getByRole('button',{name:key,exact:true}).click();await page.waitForTimeout(600);frames[state]=await hash();
  }
  assert.equal(new Set(Object.values(frames)).size,4,'four rendered states must be visually distinct');
  await page.screenshot({path:resolve(output,'06-editor-simulator.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  writeFileSync(resolve(output,'editor-results.json'),JSON.stringify({status:'PASS',imported:true,browserCompiled:true,downloaded:true,wasmReady:true,distinctRenderedStates:4,frames,errors},null,2));
  console.log('PASS: imported project, compiled/downloaded XSA in browser, ran official WASM, observed four distinct rendered states.');
}finally{await browser.close();}
