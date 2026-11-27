import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaceFollower } from '../mods/luedongxiao-tracking/face-follow.js';
const box = (x, y, size = 60) => ({left:x-size/2,top:y-size/2,right:x+size/2,bottom:y+size/2,score:.9});
test('waking an idle controller preserves the face that caused the wake event', () => {
  const c=createFaceFollower();c.observe([box(240,100)],320,240,100);
  c.pause(false);assert.equal(c.sample(110).active,true);
});
test('faces drive bounded physical yaw and pitch, without accumulating after a stalled clock', () => {
  const c = createFaceFollower(); c.sample(0);
  let value;
  for(let t=100;t<=60000;t+=100){ c.observe([box(270,190)],320,240,t); value=c.sample(t); }
  assert.equal(value.yaw, -20*Math.PI/180);
  assert.equal(value.pitch, -30*Math.PI/180);
  const before=value.yaw;
  c.observe([box(50,50)],320,240,61000);
  assert.ok(Math.abs(c.sample(1000000).yaw-before) <= .1);
});
test('track one nearby face despite a larger newcomer, then reacquire after timeout', () => {
  const c=createFaceFollower();
  c.observe([box(80,120)],320,240,0);
  c.observe([box(85,120),box(260,120,100)],320,240,100);
  assert.equal(c.sample(100).box.x,(85*2)/320-1);
  c.observe([box(260,120,100)],320,240,200);
  assert.equal(c.sample(200).box.x,(85*2)/320-1);
  c.observe([box(260,120,100)],320,240,1000);
  assert.equal(c.sample(1000).box.x,(260*2)/320-1);
});
test('loss and pause return to safe centre and reject malformed or weak detections', () => {
  const c=createFaceFollower(); c.sample(0);
  for(let t=100;t<3000;t+=100){c.observe([box(260,180)],320,240,t);c.sample(t);}
  assert.equal(c.observe([{...box(50,50),score:.1},box(-500,50)],320,240,3100),false);
  let s;
  for(let t=4000;t<=12000;t+=100)s=c.sample(t);
  assert.equal(s.active,false); assert.ok(Math.abs(s.x)<.001);
  assert.equal(s.yaw,0); assert.equal(s.pitch,-20*Math.PI/180);
  c.pause(); assert.equal(c.observe([box(260,180)],320,240,13000),false);
  c.pause(false); assert.equal(c.observe([box(260,180)],320,240,13100),true);
});
