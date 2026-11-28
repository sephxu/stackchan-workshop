import assert from 'node:assert/strict';
import test from 'node:test';
import {createGazeController} from '../mods/shared/gaze-controller.js';
import {grokFrame,eyeContour} from '../mods/grok/grok-geometry.js';

test('gaze follows gradually, clamps targets and smoothly returns to center',()=>{
  const gaze=createGazeController();gaze.setTarget(8,-9);
  const first=gaze.sample(0);assert.ok(first.x>0&&first.x<1);assert.ok(first.y<0&&first.y>-1);
  const later=gaze.sample(150);assert.ok(later.x>first.x&&later.x<=1);
  gaze.setTarget(0,0,false);const centered=gaze.sample(300);assert.ok(centered.x<later.x&&centered.x>=0);assert.equal(centered.active,false);
});

test('reference frontal proportions and spherical gaze are preserved',()=>{
  const front=grokFrame('idle',1000,1000,{x:0,y:0,active:true});
  assert.ok(Math.abs(front.eyes[0].width/160-.117)<.015);
  assert.ok(Math.abs(front.eyes[0].height/160-.26)<.02);
  const left=grokFrame('idle',1000,1000,{x:-.8,y:0,active:true});
  const right=grokFrame('idle',1000,1000,{x:.8,y:-.65,active:true});
  assert.ok(left.eyes[0].x<front.eyes[0].x&&right.eyes[0].x>front.eyes[0].x);
  assert.ok(right.eyes[1].y<right.eyes[0].y,'looking upper-right rolls the eye pair as in the reference');
  assert.notDeepEqual(eyeContour(left.eyes[0]),eyeContour(front.eyes[0]));
  assert.notEqual(right.eyes[0].projectedWidth,right.eyes[1].projectedWidth,'sphere projection foreshortens each eye differently');
});
