import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createFaceFollower } from '../mods/luedongxiao-tracking/face-follow.js';

function setup({ native = true, capture, rejectMotion = false, holdTorque = false, asyncDetector = false } = {}) {
  const timers = new Map(), logs = [], stats = {started:0,detected:0,closed:0,stopped:0,poses:[],jobs:0,released:0,previews:0};
  let nextID = 0, time = 0, resolveTorque, completed;
  const Timer = {set(fn,delay=0){timers.set(++nextID,{fn,due:time+delay});return nextID;},clear(id){timers.delete(id);}};
  class FaceDetector {
    detect(){stats.detected++;return {inferenceMs:40,faces:[{left:230,right:310,top:130,bottom:210,score:.9}]};}
    close(){stats.closed++;}
  }
  if(asyncDetector){
    FaceDetector.prototype.begin=function(){stats.jobs++;};
    FaceDetector.prototype.poll=function(){const result=completed;completed=undefined;return result;};
  }
  const robot = {
    camera:{available:true,start(){stats.started++;},stop(){stats.stopped++;},capture:capture??(async()=>({width:320,height:240,buffer:new ArrayBuffer(2),close(){stats.released++;}}))},
    motion:{lookAway(){},setTorque(){return holdTorque ? new Promise(r=>{resolveTorque=r;}) : Promise.resolve();},setPose(pose){stats.poses.push(pose);return rejectMotion?Promise.reject(new Error('ACK timeout')):Promise.resolve();}},
  };
  const Modules = {has:()=>native,importNow:()=>FaceDetector}; // SDK importNow returns default export.
  let source = readFileSync(new URL('../mods/luedongxiao-tracking/camera-follow.js',import.meta.url),'utf8');
  source=source.replace(/^import .*;\n/gm,'').replace('export function startCameraFollow','function startCameraFollow');
  const context=vm.createContext({Timer,Modules,createFaceFollower,trace:s=>logs.push(s)});
  vm.runInContext(source+'\nglobalThis.start=startCameraFollow;',context);
  const api=context.start({robot,now:()=>time,onTarget(){},onActivity(){},onFrame(){stats.previews++;}});
  async function next(){const item=[...timers.entries()].sort((a,b)=>a[1].due-b[1].due)[0];if(!item)return;timers.delete(item[0]);time=Math.max(time+400,item[1].due);await item[1].fn();}
  return {api,stats,logs,next,timers,complete(){completed={inferenceMs:140,faces:[{left:230,right:310,top:130,bottom:210,score:.9}]};},resolveTorque(){resolveTorque();},advance(ms){time+=ms;}};
}
test('native Host uses direct capture without the persistent touch-disabling session',async()=>{
  const s=setup();await s.next();await s.next();s.api.sample();
  await new Promise(setImmediate);assert.equal(s.stats.detected,1);assert.equal(s.stats.poses.length,1);
  assert.equal(s.stats.started,0);
  s.api.close();assert.equal(s.stats.closed,1);assert.equal(s.stats.stopped,1);assert.equal(s.timers.size,0);
});
test('WASM fallback does not capture or move',async()=>{
  const s=setup({native:false});await s.next();s.api.sample();s.api.close();
  assert.equal(s.stats.detected,0);assert.equal(s.stats.poses.length,0);
  assert.ok(s.logs.some(x=>x.includes('mode":"manual')));
});
test('closing during pending capture disposes the frame without touching a closed detector',async()=>{
  let resolve,disposed=0;
  const s=setup({capture:()=>new Promise(r=>{resolve=r;})});await s.next();
  const pending=s.next();s.api.close();resolve({close(){disposed++;}});await pending;
  assert.equal(disposed,1);assert.equal(s.stats.detected,0);assert.equal(s.timers.size,0);
});
test('three servo failures stop physical commands while face detection continues',async()=>{
  const s=setup({rejectMotion:true});await s.next();
  for(let i=0;i<10;i++){await s.next();s.api.sample();await Promise.resolve();}
  assert.equal(s.stats.poses.length,3);assert.ok(s.stats.detected>3);
  assert.ok(s.logs.some(x=>x.includes('headEnabled":false')));s.api.close();
});
test('inference pauses for UART response and resumes when a motion completes',async()=>{
  const s=setup({holdTorque:true});await s.next();await s.next();s.api.sample();
  await s.next();assert.equal(s.api.motionBusy,true);assert.equal(s.stats.detected,1);
  s.resolveTorque();await new Promise(setImmediate);
  assert.equal(s.api.motionBusy,false);await s.next();assert.equal(s.stats.detected,2);s.api.close();
});
test('an unreturned UART call cannot freeze camera and eyes after the watchdog',async()=>{
  const s=setup({holdTorque:true});await s.next();await s.next();s.api.sample();
  for(let i=0;i<20;i++)await s.next();
  assert.equal(s.api.motionBusy,false);assert.ok(s.stats.detected>1);
  assert.ok(s.logs.some(x=>x.includes('"motion":"timeout"')));s.api.close();
});

test('a reaction is painted before the next inference or physical command',async()=>{
  const s=setup();await s.next();await s.next();
  s.api.requestPaint();s.api.sample();await s.next();
  assert.equal(s.stats.poses.length,0);assert.equal(s.stats.detected,1);
  s.api.didPaint();s.api.sample();assert.equal(s.stats.poses.length,0);
  s.advance(120);s.api.sample();await new Promise(setImmediate);
  assert.equal(s.stats.poses.length,1);await s.next();assert.equal(s.stats.detected,2);
  s.api.close();
});

test('background detection releases the camera frame and never submits overlapping jobs',async()=>{
  const s=setup({asyncDetector:true});await s.next();await s.next();
  assert.equal(s.stats.jobs,1);assert.equal(s.stats.released,1);assert.equal(s.stats.detected,0);
  await s.next();assert.equal(s.stats.jobs,1);assert.equal(s.stats.released,1);
  s.complete();await s.next();assert.equal(s.stats.jobs,2);s.api.sample();await new Promise(setImmediate);
  assert.equal(s.stats.poses.length,1);s.api.close();assert.equal(s.timers.size,0);assert.equal(s.stats.closed,1);
});

test('preview continues refreshing while a background face job is still running',async()=>{
  const s=setup({asyncDetector:true});await s.next();s.api.setPreview(true);
  await s.next();await s.next();await s.next();
  assert.equal(s.stats.jobs,1);assert.equal(s.stats.previews,3);assert.equal(s.stats.released,3);
  s.complete();await s.next();assert.equal(s.stats.jobs,2);assert.equal(s.stats.previews,4);s.api.close();
});

test('a missing background result stops the loop without freezing JS polling',async()=>{
  const s=setup({asyncDetector:true});await s.next();await s.next();
  for(let i=0;i<16;i++)await s.next();
  assert.ok(s.logs.some(x=>x.includes('background face detection timed out')));
  assert.equal(s.timers.size,0);s.api.close();assert.equal(s.stats.closed,1);
});
