import assert from 'node:assert/strict';
import test from 'node:test';
import {grokFrame,eyeContour,BODY_CONTOUR} from '../mods/grok/grok-geometry.js';

test('Grok avatar has two eyes without a mouth and distinct four-state expressions',()=>{
  const frames=['idle','happy','disturbed','sleepy'].map(state=>grokFrame(state,750,750));
  assert.equal(new Set(frames.map(frame=>JSON.stringify(frame.eyes))).size,4);
  for(const frame of frames){assert.equal(frame.eyes.length,2);assert.equal(frame.mouth,undefined);}
  assert.equal(frames[1].eyes[0].kind,'happy');
  assert.equal(frames[3].eyes[0].kind,'sleepy');
});

test('all shapes stay inside the 320 by 240 panel through repeated animation',()=>{
  for(const state of ['idle','happy','disturbed','sleepy']){
    for(let time=0;time<30000;time+=50){
      const frame=grokFrame(state,time,time);
      for(const contour of [frame.body,...frame.eyes.map(eyeContour)]){
        for(const command of contour){
          for(let i=1;i<command.length;i+=2){
            assert.ok(Number.isFinite(command[i])&&Number.isFinite(command[i+1]));
            assert.ok(command[i]>=0&&command[i]<=320);
            assert.ok(command[i+1]>=0&&command[i+1]<=240);
          }
        }
      }
    }
  }
  assert.ok(BODY_CONTOUR.length>4);
});

test('idle blinks and then opens; sleeping eyes remain visible',()=>{
  assert.ok(grokFrame('idle',1000,1000).eyes[0].open>.5);
  assert.ok(grokFrame('idle',4460,4460).eyes[0].open<.3);
  assert.ok(grokFrame('idle',4700,4700).eyes[0].open>.5);
  assert.ok(eyeContour(grokFrame('sleepy',1000,1000).eyes[0]).length>4);
});

test('disturbed eyes are half-lidded rather than short neutral capsules, with restrained gaze',()=>{
  const still=grokFrame('disturbed',750,750),looking=grokFrame('disturbed',750,750,{x:1,y:1});
  assert.equal(still.eyes[0].kind,'disturbed');
  for(const eye of still.eyes){
    const points=eyeContour(eye).flatMap(([, ...xy])=>xy);
    const xs=points.filter((_,i)=>i%2===0),ys=points.filter((_,i)=>i%2===1);
    assert.ok(Math.max(...xs)-Math.min(...xs)>(Math.max(...ys)-Math.min(...ys))*1.2);
  }
  assert.ok(Math.abs(looking.eyes[0].x-still.eyes[0].x)<9);
});
