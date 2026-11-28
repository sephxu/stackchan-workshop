import assert from 'node:assert/strict';
import test from 'node:test';
import {kunkunFrame} from '../mods/kunkun/kunkun-geometry.js';
test('fish silhouette, fins and expression are authored for all four states',()=>{
  const frames=['idle','happy','disturbed','sleepy'].map(state=>kunkunFrame(state,750,750));
  const ids=frames[0].layers.map(layer=>layer.id);
  for(const id of ['tail','dorsal','body','belly','eye-left','eye-right','mouth'])assert.ok(ids.includes(id),id);
  for(const frame of frames)assert.deepEqual(frame.layers.map(layer=>layer.id),ids);
  assert.equal(new Set(frames.map(frame=>JSON.stringify(frame.layers.find(layer=>layer.id==='eye-left').contour))).size,4);
  assert.equal(new Set(frames.map(frame=>JSON.stringify(frame.layers.find(layer=>layer.id==='mouth').contour))).size,4);
});
test('animated fish layers remain within the native panel and clear of system chrome',()=>{
  for(const state of ['idle','happy','disturbed','sleepy'])for(let time=0;time<12000;time+=100){
    for(const layer of kunkunFrame(state,time,time,{x:.8,y:-.8}).layers){
      assert.match(layer.color,/^#[0-9a-f]{6}$/i);
      for(const [, ...xy] of layer.contour)for(let i=0;i<xy.length;i+=2){
        assert.ok(Number.isFinite(xy[i])&&Number.isFinite(xy[i+1]));
        assert.ok(xy[i]>=20&&xy[i]<=300,layer.id);assert.ok(xy[i+1]>=48&&xy[i+1]<=225,layer.id);
      }
    }
  }
});
