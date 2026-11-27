import Timer from 'timer';
import Time from 'time';
import { createStateMachine } from 'workshop-state';
import { createGazeController } from 'gaze-controller';
import { createFace } from 'owl-face';

let closeSession;

export function onLaunch() { return true; }

export function onClose() {
  const close = closeSession;
  closeSession = undefined;
  close?.();
}

export function onContextCreated(robot) {
  onClose();
  const hasTicks = Number.isFinite(Time.ticks);
  const clock = hasTicks ? () => Time.ticks : Date.now;
  let previousClock = clock(), now = 0;
  function elapsed() {
    const next = clock(), delta = next - previousClock;
    previousClock = next;
    now += hasTicks ? delta >>> 0 : Math.max(0, delta);
    return now;
  }

  const gaze = createGazeController({ settleMs: 65 });
  const head = createGazeController({ settleMs: 145 });
  const engagement = createGazeController({ settleMs: 100 });
  const machine = createStateMachine({
    onChange(record) { trace('[workshop] ' + JSON.stringify(record) + '\n'); },
  });
  let timer, running = true, winkStarted = -Infinity, lastTrace = -160;
  const cleanups = [];
  function send(event) {
    if (!running) return;
    winkStarted = -Infinity;
    machine.send(event, elapsed());
  }
  const face = createFace({
    onTap() {
      if (!running) return;
      if (machine.state === 'sleepy') send('tap');
      else {
        winkStarted = elapsed();
        machine.activity(winkStarted);
      }
    },
    onTarget(x, y, active) {
      if (!running) return;
      engagement.setTarget(active ? 1 : 0, 0, active);
      if (active) {
        gaze.setTarget(x, y);
        head.setTarget(x, y);
        machine.activity(elapsed());
      }
    },
    onTheme() { if (running) face.toggleTheme(); },
  });

  function render() {
    const time = elapsed();
    machine.tick(time);
    const target = gaze.sample(time), tilt = head.sample(time), weight = engagement.sample(time).x;
    const age = time - winkStarted;
    const wink = age < 280 ? Math.sin(Math.PI * age / 280) : 0;
    face.render(machine.state, { ...target, weight }, { ...tilt, weight }, wink);
    if (time - lastTrace >= 160) {
      lastTrace = time;
      trace('[workshop-tick] ' + JSON.stringify({
        state: machine.state, time, lastActivity: machine.lastActivity,
        gaze: { x: target.x * weight, y: target.y * weight },
      }) + '\n');
    }
  }

  function bind(input, handler) {
    if (!input) return;
    const previous = input.onEvent;
    input.onEvent = handler;
    cleanups.push(() => {
      if (input.onEvent === handler) input.onEvent = previous;
    });
  }
  closeSession = () => {
    running = false;
    if (timer !== undefined) Timer.clear(timer);
    for (const release of cleanups.reverse()) {
      try { release(); }
      catch (error) { trace('[luedongxiao] cleanup: ' + error + '\n'); }
    }
  };

  try {
    robot.ui.setFace(face.view);
    if (robot.ui.setFaceMotionEnabled) {
      robot.ui.setFaceMotionEnabled(false);
      cleanups.push(() => robot.ui.setFaceMotionEnabled(true));
    }
    const { button, touchPanel, imu } = robot.input ?? {};
    const buttons = {};
    const actions = [
      ['a', 'pet', '摸摸头'], ['b', 'shake', '轻晃一下'], ['c', 'sleep', '打个盹'],
    ];
    for (const [key, event, label] of actions) {
      const input = button?.[key];
      if (!input) continue;
      buttons[key] = label;
      bind(input, ({ pressed }) => { if (pressed) send(event); });
    }
    bind(touchPanel, ({ gesture }) => { if (gesture === 'press') send('pet'); });
    if (imu?.start && imu.stop) {
      bind(imu, ({ motion }) => { if (motion === 'shake') send('shake'); });
      cleanups.push(() => imu.stop());
      try { imu.start(); }
      catch (error) { trace('[luedongxiao] IMU unavailable: ' + error + '\n'); }
    }
    const drawer = robot.ui.drawer;
    if (drawer?.addDrawerButton && drawer.removeDrawerButton) {
      for (const [, event, label] of [...actions, ['', 'reset', '唤醒']]) {
        const key = 'luedongxiao' + event;
        drawer.addDrawerButton({
          key, label,
          callback() { robot.ui.closeDrawer?.(); send(event); },
        });
        cleanups.push(() => drawer.removeDrawerButton(key));
      }
    }
    trace('[stackchan-mod] ' + JSON.stringify({
      version: 1, name: '略懂鸮 Bot', buttons, states: 'workshop-v1', gaze: 'touch-v1',
    }) + '\n');
    send('reset');
    render();
    timer = Timer.repeat(render, 40);
  } catch (error) {
    onClose();
    throw error;
  }
}
