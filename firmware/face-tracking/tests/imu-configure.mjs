// Run after applying imu-configure.patch: node tests/imu-configure.mjs /path/to/stack-chan
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const input = resolve(process.argv[2], 'firmware/host/modules/input');
function load(name) {
  return stripTypeScriptTypes(readFileSync(resolve(input, name + '.ts'), 'utf8'), {mode:'strip'})
    .replace(/^import[\s\S]*?from '[^']+'\n/gm, '')
    .replace(/^export \{[^\n]*\}\n/gm, '')
    .replaceAll('export default class ', 'class ').replaceAll('export class ', 'class ')
    .replaceAll('export function ', 'function ');
}
let sample = {accelerometer:{x:0,y:9.8,z:0}}, driverCount=0;
const events=[], timers=new Map(), Time={ticks:0};let id=0;
const Timer={repeat(fn){timers.set(++id,fn);return id;},clear(id){timers.delete(id);}};
class Driver {constructor(){driverCount++;} sample(){return sample;} configure(){} }
const context=vm.createContext({Timer,Time,trace(){},createIMUInputEvent:(motion,ticks)=>({motion,ticks})});
vm.runInContext(load('imu-motion')+'\n'+load('imu')+'\nglobalThis.IMU=IMU;',context);
const imu=new context.IMU(Driver);imu.onEvent=e=>events.push(e);imu.start();
const previous=imu.configure({interval:40,consecutiveSamples:2,accelerationDeltaThreshold:1.2,refractoryMs:1800});
function tick(magnitude) {Time.ticks+=40;sample={accelerometer:{x:0,y:magnitude,z:0}};for(const fn of [...timers.values()])fn();}
for(const n of [9.8,9.82,9.79,9.8,9.81])tick(n);
assert.equal(events.length,0);
for(const n of [12.5,9.8])tick(n);
assert.equal(events.filter(e=>e.motion==='shake').length,1);
for(const n of [12.5,9.8,12.5,9.8])tick(n);
assert.equal(events.filter(e=>e.motion==='shake').length,1);
imu.configure(previous);assert.equal(driverCount,1);assert.equal(timers.size,1);
assert.throws(()=>imu.configure({interval:0}));assert.equal(timers.size,1);
imu.stop();assert.equal(timers.size,0);
console.log('PASS: stable samples ignored; short shake recognized once; cooldown, restore and single driver retained.');
