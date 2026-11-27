import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync,renameSync} from 'node:fs';
import {upstreamWeb,workspaceRoot} from './paths.mjs';
const require=createRequire(resolve(upstreamWeb,'package.json'));
const {chromium}=require('playwright-core');
const out=resolve(workspaceRoot,'outputs/2026-11-23-stackchan-grok-gaze');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},recordVideo:{dir:out,size:{width:1440,height:1000}}});
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:4177/?character=grok',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!document.querySelector('#tour').disabled);
  await page.locator('#view-flat').click();
  let rect=await page.locator('#screen').boundingBox();
  async function look(x,y,pause=500){
    const radius=Math.min(rect.width,rect.height)*.64;
    await page.mouse.move(rect.x+rect.width*.49+x*radius,rect.y+rect.height*.49+y*radius,{steps:18});
    await page.waitForTimeout(pause);
  }
  for(const [x,y] of [[0,0],[-.8,0],[0,0],[.9,0],[.55,-.65],[0,.8],[-.75,0],[.9,0],[0,0]])await look(x,y);
  await page.locator('#view-3d').click();rect=await page.locator('#viewport').boundingBox();
  for(const [x,y] of [[-.8,0],[.8,0],[0,-.8],[0,0]])await look(x,y,650);
  await page.locator('#event-pet').click();await page.waitForTimeout(1200);
  await page.locator('#event-shake').click();await page.waitForTimeout(1000);
  await page.locator('#event-sleep').click();await page.waitForTimeout(1100);
  await page.locator('#event-tap').click();await page.waitForTimeout(700);
  await context.close();renameSync(await page.video().path(),resolve(out,'grok-gaze.webm'));
  console.log(resolve(out,'grok-gaze.webm'));
}finally{await browser.close();}
