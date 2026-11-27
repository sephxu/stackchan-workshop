import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {upstreamWeb,workspaceRoot} from '../scripts/paths.mjs';
const require=createRequire(resolve(upstreamWeb,'package.json'));
const {chromium}=require('playwright-core');
const out=resolve(workspaceRoot,process.env.STACKCHAN_TEST_OUTPUT??'outputs/2026-11-23-stackchan-grok-gaze');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[],ticks=[],states=[],checks=[],frames={};let page;
try{
  page=await browser.newPage({viewport:{width:1440,height:1050}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    const tick=/\[workshop-tick\] (\{[^\n]+\})/.exec(message.text());
    const state=/\[workshop\] (\{[^\n]+\})/.exec(message.text());
    if(tick)ticks.push(JSON.parse(tick[1]));if(state)states.push(JSON.parse(state[1]));
    if(/XS abort|stack overflow|startup failed/.test(message.text()))errors.push(message.text());
  });
  await page.goto('http://127.0.0.1:4177/?character=grok',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!document.querySelector('#event-pet').disabled);
  await page.locator('#view-flat').click();
  const rect=await page.locator('#screen').boundingBox();
  const center={x:rect.x+rect.width*.49,y:rect.y+rect.height*.49},radius=Math.min(rect.width,rect.height)*.64;
  const state=()=>page.locator('#current-state').getAttribute('data-state');
  async function expectCentered(){
    for(let i=0;i<20;i++){
      if(ticks.at(-1)?.gaze?.active===false&&Math.abs(ticks.at(-1).gaze.x)<.03)return;
      await page.waitForTimeout(100);
    }
    assert.fail('MOD did not settle at the inactive center');
  }
  async function sample(name,x,y){
    await page.mouse.move(center.x+x*radius,center.y+y*radius,{steps:12});await page.waitForTimeout(550);
    const frame=await page.locator('#screen').evaluate(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,320,240).data;
      let n=0,sx=0,sy=0,minX=320,maxX=0,minY=240,maxY=0;
      for(let y=44;y<240;y++)for(let x=0;x<320;x++){
        const i=(y*320+x)*4;
        if(data[i]<60&&data[i+1]<60&&data[i+2]<60){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
        if((x-160)**2+(y-132)**2<75**2&&data[i]>220&&data[i+1]>220&&data[i+2]>220){n++;sx+=x;sy+=y;}
      }
      return {eyes:{x:sx/n,y:sy/n,pixels:n},body:{minX,maxX,minY,maxY}};
    });
    frames[name]=frame;await page.locator('#screen').screenshot({path:resolve(out,`screen-${name}.png`)});
    assert.equal(await state(),'idle','hover must not trigger a tap or change the mood');
    assert.ok(frame.eyes.pixels>300,'both open eyes must be visible');
    return frame;
  }
  const front=await sample('front',0,0),left=await sample('left',-.8,0),right=await sample('right',.8,0);
  assert.ok(left.eyes.x<front.eyes.x-15);assert.ok(right.eyes.x>front.eyes.x+15);
  assert.ok(right.eyes.y<front.eyes.y-10,'reference right gaze rolls upward');
  for(const frame of Object.values(frames)){
    assert.ok(Math.abs((frame.body.maxX-frame.body.minX)-(frame.body.maxY-frame.body.minY))<=2,'body remains a circle');
  }
  assert.ok(ticks.some(t=>t.gaze?.x<-.7&&t.gaze.active));assert.ok(ticks.some(t=>t.gaze?.x>.7&&t.gaze.active));
  checks.push('Native WASM pixels and MOD traces follow left/right; body remains round; hover stays idle.');
  await page.locator('#gaze-toggle').click();await page.waitForTimeout(550);
  assert.equal(await page.locator('#gaze-toggle').getAttribute('aria-pressed'),'false');
  await expectCentered();
  assert.equal(await state(),'idle');checks.push('Disabling gaze cancels the virtual touch and returns to center without a tap.');
  await page.locator('#gaze-toggle').click();await page.mouse.move(center.x-radius*.7,center.y,{steps:8});await page.waitForTimeout(450);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.waitForTimeout(550);
  await expectCentered();assert.equal(await state(),'idle');
  checks.push('Leaving the active window returns to center without changing the mood.');
  await page.mouse.move(center.x+radius*.6,center.y,{steps:8});await page.waitForTimeout(150);
  await page.locator('#screen').click({position:{x:rect.width*.5,y:rect.height*.5}});
  await page.waitForFunction(()=>document.querySelector('#current-state').dataset.state==='disturbed');
  await page.locator('#event-sleep').click();await page.waitForFunction(()=>document.querySelector('#current-state').dataset.state==='sleepy');
  await page.mouse.move(center.x-radius*.7,center.y,{steps:8});await page.waitForTimeout(500);assert.equal(await state(),'sleepy');
  await page.locator('#screen').click({position:{x:rect.width*.5,y:rect.height*.5}});
  await page.waitForFunction(()=>document.querySelector('#current-state').dataset.state==='idle');
  checks.push('Real face click still disturbs/wakes correctly; hover does not wake sleep.');
  await page.locator('#view-3d').click();
  const stage=await page.locator('#viewport').boundingBox();
  await page.mouse.move(stage.x+stage.width*.9,stage.y+stage.height*.5,{steps:12});await page.waitForTimeout(550);
  assert.ok(ticks.at(-1).gaze.active&&ticks.at(-1).gaze.x>.5);
  await page.screenshot({path:resolve(out,'preview.png'),fullPage:true});
  checks.push('3D preview also uses the same native gaze path.');assert.deepEqual(errors,[]);
  writeFileSync(resolve(out,'gaze-browser-results.json'),JSON.stringify({status:'PASS',checks,frames,errors,ticks,states},null,2));
  for(const file of ['gaze-failure.json','failure.png'])rmSync(resolve(out,file),{force:true});
  console.log(JSON.stringify({status:'PASS',checks,frames},null,2));
}catch(error){
  if(page)await page.screenshot({path:resolve(out,'failure.png'),fullPage:true}).catch(()=>{});
  writeFileSync(resolve(out,'gaze-failure.json'),JSON.stringify({error:String(error.stack),errors,ticks,states},null,2));
  console.error(error);process.exitCode=1;
}finally{await browser.close();}
