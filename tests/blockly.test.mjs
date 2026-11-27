import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {projectRoot} from '../scripts/paths.mjs';

test('exported Blockly project runs all drawer events and resets inactivity',async()=>{
  const source=readFileSync(resolve(projectRoot,'public/downloads/kunkun-blocks.js'),'utf8');
  const emotions=[],timers=[],drawer={};
  const Timer={repeat:(callback)=>{timers.push(callback);return callback;},clear:()=>{}};
  const FakeFace={template:()=>class{}};
  const robot={face:{setEmotion:e=>emotions.push(e),setMouthOpen:()=>{},setColor:()=>{}},
    motion:{setPose:async()=>{}},input:{button:{a:{},b:{},c:{}}},
    ui:{setFace:()=>{},showFace:()=>{},drawer:{addDrawerButton:b=>{drawer[b.label]=b.callback;},removeDrawerButton:()=>{}}}};
  const Emotion={NEUTRAL:0,ANGRY:1,HAPPY:3,SLEEPY:4};
  const executable=source.replace(/^import .*$/gm,'').replace('export async function','async function');
  const launch=new Function('Timer','Emotion','FaceBase','Eye','Mouth','trace',executable+'\nreturn onContextCreated;')(Timer,Emotion,FakeFace,class{},class{},()=>{});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await launch(robot);await flush();assert.equal(emotions.at(-1),Emotion.NEUTRAL);
  drawer['摸头 · 开心']();await flush();assert.equal(emotions.at(-1),Emotion.HAPPY);
  drawer['被打扰']();await flush();assert.equal(emotions.at(-1),Emotion.ANGRY);
  for(let n=0;n<3;n++){timers[0]();await flush();}
  assert.equal(emotions.at(-1),Emotion.NEUTRAL);
  drawer['犯困']();await flush();assert.equal(emotions.at(-1),Emotion.SLEEPY);
  drawer['回到待机']();await flush();assert.equal(emotions.at(-1),Emotion.NEUTRAL);
  for(let n=0;n<10;n++){timers[0]();await flush();}
  drawer['摸头 · 开心']();await flush();
  for(let n=0;n<14;n++){timers[0]();await flush();}
  assert.notEqual(emotions.at(-1),Emotion.SLEEPY);
  timers[0]();await flush();assert.equal(emotions.at(-1),Emotion.SLEEPY);
});
