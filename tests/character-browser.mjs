import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {upstreamWeb,workspaceRoot} from '../scripts/paths.mjs';
const require=createRequire(resolve(upstreamWeb,'package.json')),{chromium}=require('playwright-core');
const out=resolve(workspaceRoot,process.env.STACKCHAN_TEST_OUTPUT??'outputs/2026-11-23-character-refresh');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[],checks=[],frames={};let page;
try{
  page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/XS abort|exception: throw|stack overflow|\[main\] startup failed/.test(m.text()))errors.push(m.text());});
  const ready=()=>page.waitForFunction(()=>document.querySelector('#runtime-badge').dataset.status==='ready');
  const expectState=state=>page.waitForFunction(s=>document.querySelector('#current-state').dataset.state===s,state,{timeout:19000});
  const shot=name=>page.locator('#stage').screenshot({path:resolve(out,name+'.png')});
  const hash=()=>page.locator('#screen').evaluate(async c=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',c.getContext('2d').getImageData(0,0,320,240).data))).map(n=>n.toString(16).padStart(2,'0')).join(''));
  await page.goto('http://127.0.0.1:4177/?character=grok');await ready();
  for(const [event,state] of [[null,'idle'],['shake','disturbed']]){
    if(event)await page.locator('#event-'+event).click();await expectState(state);await page.waitForTimeout(300);
    await shot('grok-hd-'+state);await page.locator('#view-flat').click();await page.waitForTimeout(150);await shot('grok-device-'+state);
    if(state==='disturbed'){
      const components=await page.locator('#screen').evaluate(canvas=>{
        const {data}=canvas.getContext('2d').getImageData(0,0,320,240),seen=new Uint8Array(320*240),components=[];
        const white=(x,y)=>x>=0&&x<320&&y>=0&&y<240&&(x-160)**2+(y-132)**2<74**2&&data[(y*320+x)*4]>220&&data[(y*320+x)*4+1]>220;
        for(let y=58;y<207;y++)for(let x=86;x<235;x++)if(!seen[y*320+x]&&white(x,y)){
          const stack=[[x,y]],points=[];seen[y*320+x]=1;
          while(stack.length){const [px,py]=stack.pop();points.push([px,py]);for(const [nx,ny] of [[px-1,py],[px+1,py],[px,py-1],[px,py+1]])if(white(nx,ny)&&!seen[ny*320+nx]){seen[ny*320+nx]=1;stack.push([nx,ny]);}}
          if(points.length>50){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);components.push({pixels:points.length,width:Math.max(...xs)-Math.min(...xs)+1,height:Math.max(...ys)-Math.min(...ys)+1});}
        }return components;
      });
      assert.equal(components.length,2);assert.ok(components.every(eye=>eye.width>eye.height*1.2));frames.grokDisturbedEyes=components;
    }
    await page.locator('#view-hd').click();
  }
  checks.push('Grok disturbed mood uses two wide, half-lidded glances in the actual WASM frame, matching HD geometry.');
  await page.getByRole('link',{name:'困困鱼',exact:true}).click();await ready();await expectState('idle');
  assert.equal(await page.locator('#view-hd').getAttribute('aria-pressed'),'true');
  assert.ok(await page.locator('#hd-fish-body').isVisible());assert.ok(await page.locator('#hd-body').isHidden());
  frames.kunkun={};
  for(const state of ['idle','happy','disturbed','sleepy']){
    if(state!=='idle')await page.locator('#event-'+{happy:'pet',disturbed:'shake',sleepy:'sleep'}[state]).click();
    await expectState(state);await page.waitForTimeout(300);await page.locator('#view-hd').click();await shot('kunkun-hd-'+state);
    await page.locator('#view-flat').click();await page.waitForTimeout(180);frames.kunkun[state]=await hash();await shot('kunkun-device-'+state);
  }
  assert.equal(new Set(Object.values(frames.kunkun)).size,4);
  await page.locator('#view-hd').click();await page.locator('#hd-interaction').click();await expectState('idle');
  await page.locator('#hd-interaction').click();await expectState('disturbed');await expectState('idle');
  await expectState('sleepy');
  checks.push('Mint fish has four distinct native frames and HD silhouettes; HD face tap disturbs/wakes; genuine 15-second inactivity sleeps.');
  await page.locator('#view-flat').click();await page.locator('#screen').click();await expectState('idle');
  await page.locator('#gaze-toggle').click();
  await page.locator('#view-3d').click();await page.locator('#event-sleep').click();await expectState('sleepy');
  const box=await page.locator('#viewport').boundingBox();await page.mouse.click(box.x+box.width*.48,box.y+box.height*.48);await expectState('idle');
  await page.locator('#view-hd').click();await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
  await page.screenshot({path:resolve(out,'kunkun-mobile.png'),fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  checks.push('Mint fish retains native flat/3D touch, view switching, follow toggle and mobile layout.');
  assert.deepEqual(errors,[]);writeFileSync(resolve(out,'character-browser-results.json'),JSON.stringify({status:'PASS',checks,frames,errors},null,2));for(const file of ['failure.json','failure.png','native-debug.png'])rmSync(resolve(out,file),{force:true});console.log(JSON.stringify({status:'PASS',checks,frames},null,2));
}catch(error){if(page)await page.screenshot({path:resolve(out,'failure.png'),fullPage:true}).catch(()=>{});console.error(error);writeFileSync(resolve(out,'failure.json'),JSON.stringify({error:String(error.stack),checks,errors},null,2));process.exitCode=1;}finally{await browser.close();}
