import Timer from 'timer';
import Time from 'time';
import { createStateMachine } from 'workshop-state';
import { createGrokFace } from 'grok-face';
import { createGazeController } from 'gaze-controller';
import { announceWorkshopMod } from 'mod-metadata';

let timer;
let cleanups = [];

export function onLaunch() {
  return true;
}

export function onClose() {
  if (timer !== undefined) {
    Timer.clear(timer);
    timer = undefined;
  }
  const pending = cleanups;
  cleanups = [];
  for (const release of pending.reverse()) {
    try {
      release();
    } catch (error) {
      trace('[grok-cleanup] ' + error + '\n');
    }
  }
}

export function onContextCreated(robot) {
  onClose();

  const bind = (input, handler) => {
    if (!input) return;
    const previous = input.onEvent;
    input.onEvent = handler;
    cleanups.push(() => {
      if (input.onEvent === handler) input.onEvent = previous;
    });
  };

  announceWorkshopMod('Grok Bot');
  const clock = () => (typeof Time.ticks === 'number' ? Time.ticks : Date.now());
  const started = clock();
  const now = () => Math.max(0, clock() - started);

  const gaze = createGazeController();
  const face = createGrokFace(
    () => send('tap'),
    (x, y, active) => {
      gaze.setTarget(x, y, active);
      if (active) machine.activity(now());
    },
  );

  robot.ui.setFace(face.view);
  robot.ui.setFaceMotionEnabled?.(false);
  if (robot.ui.setFaceMotionEnabled) cleanups.push(() => robot.ui.setFaceMotionEnabled(true));
  robot.face.setColor('secondary', 255, 255, 255);

  const machine = createStateMachine({
    idleMs: 15000,
    onChange: record => {
      trace('[workshop] ' + JSON.stringify({ ...record, character: 'grok' }) + '\n');
    },
  });
  const send = event => machine.send(event, now());

  for (const [name, event] of [['a', 'pet'], ['b', 'shake'], ['c', 'sleep']]) {
    const input = robot.input?.button?.[name];
    bind(input, eventData => {
      if (eventData.pressed) send(event);
    });
  }

  bind(robot.input?.touchPanel, event => {
    if (['press', 'forwardSwipe', 'backwardSwipe'].includes(event.gesture)) send('pet');
  });

  const imu = robot.input?.imu;
  if (imu) {
    bind(imu, event => {
      if (event.motion === 'shake') send('shake');
    });
    if (imu.configure) {
      const previous = imu.configure({
        interval: 40,
        consecutiveSamples: 2,
        accelerationDeltaThreshold: 1.2,
        refractoryMs: 1800,
      });
      cleanups.push(() => imu.configure(previous));
    }
    cleanups.push(() => imu.stop?.());
    try {
      imu.start?.();
    } catch (error) {
      trace('[grok] IMU unavailable: ' + error + '\n');
    }
  }

  for (const [event, label] of [['pet', '摸摸头'], ['shake', '被打扰'], ['sleep', '犯困'], ['reset', '回到待机']]) {
    robot.ui.drawer.addDrawerButton({
      key: 'grok-' + event,
      label,
      callback: () => {
        send(event);
        robot.ui.showFace();
      },
    });
    if (robot.ui.drawer.removeDrawerButton) {
      cleanups.push(() => robot.ui.drawer.removeDrawerButton('grok-' + event));
    }
  }

  let lastPose = -1000;
  let lastTrace = -1000;
  timer = Timer.repeat(() => {
    const time = now();
    machine.tick(time);
    const state = machine.state;
    const age = time - machine.enteredAt;
    const looking = gaze.sample(time);
    face.render(state, time, age, looking);

    if (time - lastPose >= 450) {
      lastPose = time;
      const y = state === 'disturbed' ? Math.sin(age / 180) * 0.15 : state === 'idle' ? looking.x * 0.08 : 0;
      const p = state === 'happy'
        ? Math.sin(age / 300) * 0.06
        : state === 'sleepy'
          ? 0.06
          : state === 'idle'
            ? looking.y * 0.05
            : 0;
      robot.motion.setPose({ rotation: { y, p, r: 0 } }, 0.4).catch(error => trace('[workshop-motion] ' + error + '\n'));
    }

    if (time - lastTrace >= 100) {
      lastTrace = time;
      trace('[workshop-tick] ' + JSON.stringify({ state, time, lastActivity: machine.lastActivity, gaze: looking }) + '\n');
    }
  }, 50);

  send('reset');
  face.render('idle', 0, 0);
}
