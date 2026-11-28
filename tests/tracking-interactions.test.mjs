import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createStateMachine } from '../mods/shared/state-machine.js';
import { createGazeController } from '../mods/shared/gaze-controller.js';

function launch() {
  const Time = { ticks: 0 }, timers = new Map(), states = [];
  let faceOptions, following, faceFrame, id = 0;
  const follow = { motionBusy: false, sample() {}, pause() {}, close() {}, requestPaint() {}, didPaint() {} };
  const robot = { ui: { setFace() {} }, input: { touchPanel: {}, imu: { start() {}, stop() {} } } };
  const Timer = { repeat(fn) { timers.set(++id, fn); return id; }, clear(id) { timers.delete(id); } };
  const context = vm.createContext({ Time, Timer, createStateMachine, createGazeController,
    trace(message) { if (message.startsWith('[workshop] ')) states.push(JSON.parse(message.slice(11))); },
    startCameraFollow(options) { following = options; return follow; },
    createTrackingPreview() { return { view: {}, update() {} }; },
    createFace(options) { faceOptions = options; return { view: { add() {} }, render(state) { faceFrame = state; } }; },
  });
  const source = readFileSync(new URL('../mods/luedongxiao-tracking/mod.js', import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '').replaceAll('export function ', 'function ');
  vm.runInContext(source + '\nglobalThis.launch = onContextCreated; globalThis.close = onClose;', context);
  context.launch(robot);
  return {
    faceOptions, follow, states, robot,
    tick(ms) { Time.ticks += ms; following.onActivity(); for (const fn of timers.values()) fn(); },
    get painted() { return faceFrame; },
    close() { context.close(); },
  };
}

test('head pet and face poke keep their timed expressions while a person remains visible', () => {
  const s = launch();
  s.robot.input.touchPanel.onEvent({ gesture: 'press' });
  s.tick(1000); assert.equal(s.painted, 'happy');
  s.tick(2600); assert.equal(s.painted, 'idle');
  s.faceOptions.onTap();
  s.tick(1000); assert.equal(s.painted, 'disturbed');
  s.tick(2100); assert.equal(s.painted, 'idle');
  s.close();
});

test('a poke received during a servo ACK window survives until drawing resumes', () => {
  const s = launch();
  s.follow.motionBusy = true;
  s.faceOptions.onTap(); s.tick(600);
  assert.equal(s.states.at(-1).state, 'disturbed');
  s.follow.motionBusy = false; s.tick(40);
  assert.equal(s.painted, 'disturbed');
  s.close();
});

test('a real IMU shake event reaches the same disturbed expression as a screen poke', () => {
  const s = launch();
  s.robot.input.imu.onEvent({ motion: 'shake' });
  s.tick(100); assert.equal(s.painted, 'disturbed');
  s.tick(3000); assert.equal(s.painted, 'idle');
  s.close();
});
