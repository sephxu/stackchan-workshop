import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createStateMachine } from '../mods/shared/state-machine.js';
import { createGazeController } from '../mods/shared/gaze-controller.js';

test('Grok releases timers, inputs, drawer controls and its optional IMU configuration on close',()=>{
  const timers=new Map(),drawer=new Set(),motion=[],configured=[];let currentConfig={},id=0,stopped=false;
  const previous=()=>{};
  const imu={onEvent:previous,start(){},stop(){stopped=true;},configure(next){const old=currentConfig;currentConfig=next;configured.push(next);return old;}};
  const robot={input:{button:{a:{onEvent:previous},b:{onEvent:previous},c:{onEvent:previous}},touchPanel:{onEvent:previous},imu},
    face:{setColor(){}},ui:{setFace(){},setFaceMotionEnabled:value=>motion.push(value),showFace(){},drawer:{addDrawerButton({key}){drawer.add(key);},removeDrawerButton(key){drawer.delete(key);}}}};
  const context=vm.createContext({Timer:{repeat(fn){timers.set(++id,fn);return id;},clear(id){timers.delete(id);}},Time:{ticks:0},createStateMachine,createGazeController,announceWorkshopMod(){},trace(){},createGrokFace(){return {view:{},render(){}};}});
  const source=readFileSync(new URL('../mods/grok/mod.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replaceAll('export function ','function ');
  vm.runInContext(source+'\nglobalThis.launch=onContextCreated;globalThis.close=onClose;',context);
  context.launch(robot);assert.equal(timers.size,1);assert.equal(drawer.size,4);assert.equal(configured.length,1);
  context.close();assert.equal(timers.size,0);assert.equal(drawer.size,0);assert.equal(stopped,true);assert.equal(currentConfig,configured[1]);
  assert.deepEqual(motion,[false,true]);assert.equal(imu.onEvent,previous);assert.equal(robot.input.touchPanel.onEvent,previous);
  for(const button of Object.values(robot.input.button))assert.equal(button.onEvent,previous);
  context.close();assert.deepEqual(motion,[false,true]);
});
