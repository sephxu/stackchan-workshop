import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {upstreamWeb,workspaceRoot} from '../scripts/paths.mjs';
const require=createRequire(resolve(upstreamWeb,'package.json'));
const {chromium}=require('playwright-core');
const out=resolve(workspaceRoot,process.env.STACKCHAN_TEST_OUTPUT??'outputs/2026-11-23-stackchan-grok-demo');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const checks=[],errors=[],transitions=[],requests=[];let page;
try{
  page=await browser.newPage({viewport:{width:1440,height:1150}});
  page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>requests.push(r.url()));
  page.on('console',m=>{
    const match=/\[workshop\] (\{[^\n]+\})/.exec(m.text());
    if(match){try{transitions.push(JSON.parse(match[1]));}catch{}}
    if(/XS abort|stack overflow|startup failed/.test(m.text()))errors.push(m.text());
  });
  const url=new URL(process.env.STACKCHAN_DEMO_URL??'http://127.0.0.1:4177/');url.searchParams.set('character','grok');
  await page.goto(url.href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!document.querySelector('#event-pet').disabled,undefined,{timeout:45000});
  const expectState=state=>page.waitForFunction(s=>document.querySelector('#current-state').dataset.state===s,state,{timeout:18000});
  const shot=name=>page.screenshot({path:resolve(out,name+'.png'),fullPage:true});
  async function frame(){return page.locator('#screen').evaluate(async canvas=>{
    const data=canvas.getContext('2d').getImageData(0,0,320,240).data;
    const digest=await crypto.subtle.digest('SHA-256',data);
    let minX=320,maxX=0,minY=240,maxY=0;
    // Ignore the Host's optional top AppBar; inspect the actual dark character.
    for(let y=44;y<240;y++)for(let x=0;x<320;x++){
      const i=(y*320+x)*4;if(data[i]<60&&data[i+1]<60&&data[i+2]<60){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
    }
    return {hash:Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join(''),bounds:{minX,maxX,minY,maxY}};
  });}
  await expectState('idle');await page.waitForTimeout(500);const frames={idle:await frame()};await shot('01-idle');
  assert.ok(frames.idle.bounds.minX>40&&frames.idle.bounds.maxX<280,'body must fit horizontally');
  assert.ok(frames.idle.bounds.maxY<225,'body must fit vertically without clipping');
  assert.ok(frames.idle.bounds.minX<100&&frames.idle.bounds.maxX>220,'avatar must remain visibly large');
  checks.push('Real WASM booted grok.xsa; original vector character is visible and not cropped.');
  for(const [event,state] of [['pet','happy'],['shake','disturbed'],['sleep','sleepy']]){
    await page.locator('#event-'+event).click();await expectState(state);await page.waitForTimeout(550);frames[state]=await frame();
    await shot({'happy':'02-happy','disturbed':'03-disturbed','sleepy':'04-sleepy'}[state]);
  }
  assert.equal(new Set(Object.values(frames).map(f=>f.hash)).size,4);checks.push('Four real rendered screen frames are distinct.');
  await page.locator('#event-tap').click();await expectState('idle');
  await page.locator('#event-tap').click();await expectState('disturbed');await expectState('idle');
  checks.push('Face touch wakes the sleeping avatar and disturbs the awake avatar.');
  await page.waitForTimeout(8500);await page.locator('#event-pet').click();await expectState('happy');await expectState('idle');
  await page.waitForTimeout(3500);assert.equal(await page.locator('#current-state').getAttribute('data-state'),'idle');
  await expectState('sleepy');checks.push('Input resets inactivity; the MOD sleeps automatically after 15 seconds without input.');
  await page.locator('#view-flat').click();await page.locator('#screen').click({position:{x:190,y:130}});await expectState('idle');
  await shot('05-screen');
  await page.locator('#view-3d').click();await page.locator('#event-sleep').click();await expectState('sleepy');
  const bounds=await page.locator('#viewport').boundingBox();await page.mouse.click(bounds.x+bounds.width*.48,bounds.y+bounds.height*.48);await expectState('idle');
  checks.push('Both flat screen and 3D face routes reach the real Piu touch handler.');
  await page.locator('#reset').click();await page.waitForFunction(()=>!document.querySelector('#event-pet').disabled);await expectState('idle');
  const downloadPromise=page.waitForEvent('download');await page.locator('#download-source').click();
  const download=await downloadPromise;await download.saveAs(resolve(out,'grok-template.zip'));
  assert.equal(download.suggestedFilename(),'grok-template.zip');
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await shot('06-mobile');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  checks.push('Reload, role package download and mobile layout passed.');
  await page.setViewportSize({width:1440,height:1150});
  await page.getByRole('link',{name:'虚空旅人',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#event-pet').disabled);await page.locator('#event-pet').click();await expectState('happy');
  checks.push('Void Watcher showcase demo boots and responds.');
  assert.ok(transitions.every(x=>Number.isFinite(x.enteredAt)&&Number.isFinite(x.lastActivity)));
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  writeFileSync(resolve(out,'browser-results.json'),JSON.stringify({status:'PASS',checks,frames,errors,requests,transitions},null,2));
  for(const file of ['failure.json','failure.png'])rmSync(resolve(out,file),{force:true});
  console.log(JSON.stringify({status:'PASS',checks,frames,transitions:transitions.length},null,2));
}catch(error){
  if(page){await page.screenshot({path:resolve(out,'failure.png'),fullPage:true}).catch(()=>{});console.error(await page.locator('#firmware-log').innerText().catch(()=>''));}
  console.error(error);writeFileSync(resolve(out,'failure.json'),JSON.stringify({error:String(error.stack),errors,transitions},null,2));process.exitCode=1;
}finally{await browser.close();}
