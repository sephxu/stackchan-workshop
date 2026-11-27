import Timer from 'timer';
import { startCameraFollow } from 'camera-follow';
import { createTrackingPreview } from 'tracking-preview';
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
  let follow, manualUntil = 0, paintedState;
  const machine = createStateMachine({
    onChange(record) {
      follow?.requestPaint();
      trace('[workshop] ' + JSON.stringify(record) + '\n');
    },
  });
  let timer, running = true, lastTrace = -160;
  const cleanups = [];
  function send(event) {
    if (!running) return;
    if (event === 'sleep') follow?.pause(true);
    else if (event === 'pet' || event === 'reset' || event === 'tap') follow?.pause(false);
    machine.send(event, elapsed());
  }
  const face = createFace({
    partialPaint: true,
    fastPupils: true,
    tapSlop: 14,
    onTap() {
      send('tap');
    },
    onTarget(x, y, active) {
      if (!running) return;
      manualUntil = elapsed() + 1400;
      engagement.setTarget(active ? 1 : 0, 0, active);
      if (active) {
        gaze.setTarget(x, y);
        head.setTarget(x, y);
        machine.activity(elapsed());
      }
    },
    onTheme() { if (running) face.toggleTheme(); },
  });
  const preview = createTrackingPreview({ onToggle(shown) { follow?.setPreview(shown); } });
  face.view.add(preview.view);
  let loopPrevious = elapsed(), loopStatsAt = loopPrevious, loopMax = 0, loopSamples = 0;

  function render() {
    const time = elapsed();
    loopMax = Math.max(loopMax, time - loopPrevious); loopPrevious = time; loopSamples++;
    if (time - loopStatsAt >= 2000) {
      trace('[owl-loop] ' + JSON.stringify({maxGapMs:loopMax,samples:loopSamples,elapsedMs:time-loopStatsAt,preview:preview.shown}) + '\n');
      loopStatsAt = time; loopMax = 0; loopSamples = 0;
    }
    follow?.sample();
    machine.tick(time);
    const target = gaze.sample(time), tilt = head.sample(time), weight = engagement.sample(time).x;
    // Physical head follows the person; keep the painted lids/beak steady so only
    // the small pupil regions need repainting for each gaze update.
    if (!follow?.motionBusy) {
      face.render(machine.state, { ...target, weight }, { ...tilt, weight: 0 }, 0);
      follow?.didPaint();
      if (paintedState !== machine.state) {
        paintedState = machine.state;
        trace('[owl-paint] ' + JSON.stringify({state: paintedState, time: elapsed()}) + '\n');
      }
    }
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
    const touch = robot.input?.touch;
    if (touch) {
      const previous = touch.onEvent;
      const handler = event => {
        previous?.(event);
        if (event.phase === 'began' || event.phase === 'ended')
          trace('[owl-touch] ' + JSON.stringify({phase:event.phase,x:event.x,y:event.y,time:elapsed()}) + '\n');
      };
      touch.onEvent = handler;
      cleanups.push(() => { if (touch.onEvent === handler) touch.onEvent = previous; });
    }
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
      if (imu.configure) {
        const previous = imu.configure({ interval: 40, consecutiveSamples: 2,
          accelerationDeltaThreshold: 1.2, refractoryMs: 1800 });
        cleanups.push(() => imu.configure(previous));
      } else trace('[luedongxiao] IMU uses Host defaults; configurable IMU extension unavailable\n');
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
    follow = startCameraFollow({ robot, now: elapsed,
      onFrame(frame, result, copyPixels) { preview.update(frame, result, copyPixels); },
      onTarget(target) {
        if (elapsed() < manualUntil) return;
        engagement.setTarget(target.active ? 1 : 0, 0, target.active);
        gaze.setTarget(target.x * 2.4, target.y * 2.0, target.active);
        head.setTarget(target.x, target.y, target.active);
      },
      onActivity() {
        if (machine.state === 'sleepy') send('tap');
        else machine.activity(elapsed());
      },
    });
    cleanups.push(() => follow.close());
    if (drawer?.addDrawerButton && drawer.removeDrawerButton) {
      drawer.addDrawerButton({ key: 'owl-follow-pause', label: '暂停 / 继续跟随',
        callback() { robot.ui.closeDrawer?.(); follow.pause(); } });
      cleanups.push(() => drawer.removeDrawerButton('owl-follow-pause'));
      drawer.addDrawerButton({ key: 'owl-camera-preview', label: '相机取景',
        callback() { robot.ui.closeDrawer?.(); preview.toggle(); } });
      cleanups.push(() => drawer.removeDrawerButton('owl-camera-preview'));
    }
    send('reset');
    render();
    timer = Timer.repeat(render, 40);
  } catch (error) {
    onClose();
    throw error;
  }
}
