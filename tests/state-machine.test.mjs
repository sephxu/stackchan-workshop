import assert from 'node:assert/strict';
import test from 'node:test';
import { createStateMachine } from '../mods/shared/state-machine.js';

test('four states react to events and return without stale deadlines', () => {
  const machine = createStateMachine({idleMs:15000});
  assert.equal(machine.state,'idle');
  machine.send('pet',1000);
  assert.equal(machine.state,'happy');
  machine.send('shake',2000);
  assert.equal(machine.state,'disturbed');
  machine.tick(4500);
  assert.equal(machine.state,'disturbed');
  machine.tick(5000);
  assert.equal(machine.state,'idle');
  machine.tick(17000);
  assert.equal(machine.state,'sleepy');
  machine.send('tap',18000);
  assert.equal(machine.state,'idle');
});

test('activity resets true inactivity and repeated events do not queue', () => {
  const machine = createStateMachine({idleMs:15000});
  machine.send('tap',14000);
  machine.tick(16000);
  assert.equal(machine.state,'disturbed');
  machine.tick(18000);
  assert.equal(machine.state,'idle');
  machine.tick(28000);
  assert.equal(machine.state,'idle');
  machine.tick(29000);
  assert.equal(machine.state,'sleepy');
  machine.send('pet',30000);
  machine.send('shake',30100);
  assert.equal(machine.state,'disturbed');
  machine.tick(34000);
  assert.equal(machine.state,'idle');
});

test('reset and manual sleep are explicit; invalid events leave state unchanged', () => {
  const machine = createStateMachine();
  assert.equal(machine.send('missing',100),false);
  machine.send('sleep',200);
  assert.equal(machine.state,'sleepy');
  machine.send('reset',300);
  assert.equal(machine.state,'idle');
});

test('tracking counts as awake activity without triggering a mood or waking sleep',()=>{
  const machine=createStateMachine({idleMs:15000});
  machine.activity(14000);machine.tick(16000);assert.equal(machine.state,'idle');
  machine.tick(29000);assert.equal(machine.state,'sleepy');
  machine.activity(30000);machine.tick(31000);assert.equal(machine.state,'sleepy');
});
