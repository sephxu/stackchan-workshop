import Timer from 'timer';
import Modules from 'modules';
import { createFaceFollower } from 'face-follow';

export function startCameraFollow({ robot, now, onTarget, onActivity, onFrame }) {
  const follower = createFaceFollower();
  let detector, timer, running = true, started = false, poseBusy = false;
  let lastPose, lastPoseAt = -Infinity, failures = 0, headEnabled = true, frames = 0;
  let lastControlLog = -Infinity, torqueEnabled = false, watchdog;
  let paintPending = false, yieldUntil = 0;
  let asyncMode = false, inferencePending = false, previewing = false, submittedAt = -Infinity;
  let resultAt = -Infinity, lastResult = {faces: [], inferenceMs: 0}, copyPixels;
  const camera = robot.camera;
  const log = record => trace('[owl-follow] ' + JSON.stringify(record) + '\n');
  const clearWatchdog = () => {
    if (watchdog !== undefined) { Timer.clear(watchdog); watchdog = undefined; }
  };
  const api = {
    get motionBusy() { return poseBusy; },
    setPreview(value) { previewing = value; follower.pause(value); log({preview: value}); },
    requestPaint() { paintPending = true; },
    didPaint() {
      if (!paintPending) return;
      paintPending = false;
      // Let Piu flush the reaction before another synchronous inference / pose.
      yieldUntil = now() + 120;
    },
    pause(value = !follower.paused) { follower.pause(value); log({ paused: value }); },
    sample() {
      if (!started) return;
      const time = now(), target = follower.sample(time);
      onTarget(target);
      if (time - lastControlLog >= 1000) {
        lastControlLog = time;
        log({ control: true, active: target.active, everSeen: target.everSeen,
          x: target.x, y: target.y, poseBusy, headEnabled });
      }
      if (!started || !target.everSeen || !headEnabled || poseBusy || paintPending || time < yieldUntil || time - lastPoseAt < 300) return;
      if (lastPose && Math.abs(lastPose.y - target.yaw) < .008 && Math.abs(lastPose.p - target.pitch) < .008) return;
      const rotation = { y: target.yaw, p: target.pitch, r: 0 };
      poseBusy = true; lastPoseAt = time;
      const duration = lastPose ? .3 : 1.5;
      lastPose = rotation;
      log({ motion: 'dispatch', rotation, torqueEnabled });
      watchdog = Timer.set(() => {
        if (!running || !poseBusy) return;
        headEnabled = false; poseBusy = false;
        log({ motion: 'timeout', headEnabled });
      }, 4000);
      const apply = async () => {
        if (!torqueEnabled) { await robot.motion.setTorque(true); torqueEnabled = true; }
        if (!running || !headEnabled) throw new Error('motion cancelled after response timeout');
        await robot.motion.setPose({ rotation }, duration);
      };
      apply().then(() => {
        clearWatchdog();
        poseBusy = false; failures = 0;
        if (running) log({ motion: 'applied', rotation });
      }, error => {
        clearWatchdog();
        poseBusy = false;
        if (++failures >= 3) headEnabled = false;
        if (running) log({ motion: 'error', reason: String(error), failures, headEnabled });
      });
    },
    close() {
      running = false;
      if (timer !== undefined) Timer.clear(timer);
      clearWatchdog();
      robot.motion.lookAway();
      if (started) camera.stop();
      detector?.close();
    },
  };
  function consume(result, width, height) {
    const time = now();
    lastResult = result; resultAt = time;
    const found = follower.observe(result.faces, width, height, time);
    if (found) onActivity();
    log({ frame: ++frames, inferenceMs: Math.round(result.inferenceMs),
      faces: result.faces, target: found, time, async: asyncMode });
  }
  async function capture() {
    if (!running) return;
    let frame, delay = asyncMode ? (previewing ? 60 : 10) : 150;
    try {
      if (asyncMode && inferencePending) {
        const result = detector.poll();
        if (result) { inferencePending = false; consume(result, 320, 240); }
        else if (now() - submittedAt > 5000) throw new Error('background face detection timed out');
      }
      // Keep the existing UART / first-paint windows, but do not block the JS
      // event loop while the native worker owns its private frame snapshot.
      if (poseBusy || paintPending || now() < yieldUntil) { delay = 10; return; }
      if (asyncMode && !previewing && (inferencePending || now() - submittedAt < 160)) return;
      frame = await camera.capture({ width: 320, height: 240, imageType: 'rgb565le' });
      if (!running) return;
      if (!frame) throw new Error('camera returned no frame');
      if (asyncMode) {
        if (previewing) onFrame?.(frame, now() - resultAt < 600 ? lastResult : {faces:[],inferenceMs:0}, copyPixels);
        if (!inferencePending && now() - submittedAt >= 160) {
          detector.begin(frame.buffer, frame.width, frame.height);
          submittedAt = now(); inferencePending = true;
        }
      } else {
        const result = detector.detect(frame.buffer, frame.width, frame.height);
        consume(result, frame.width, frame.height);
        onFrame?.(frame, result, copyPixels);
      }
    } catch (error) {
      follower.pause(true); headEnabled = false;
      log({ error: String(error), headEnabled });
      running = false;
    } finally {
      frame?.close();
      if (running) timer = Timer.set(capture, delay);
    }
  }
  async function start() {
    try {
      if (!camera?.available || !Modules.has('face-detector')) {
        log({ mode: 'manual', reason: 'native camera/face-detector Host required' });
        return;
      }
      const FaceDetector = Modules.importNow('face-detector');
      detector = new FaceDetector();
      asyncMode = typeof detector.begin === 'function' && typeof detector.poll === 'function';
      if (typeof detector.copyPixels === 'function') copyPixels = (source, target, swap) => detector.copyPixels(source, target, swap);
      robot.motion.lookAway();
      // Direct capture brackets acquisition with the Host's touch-panel pause /
      // resume. An explicit start keeps the panel paused for the whole session.
      // The native camera reuses its stream between captures without start().
      started = true;
      log({ mode: 'onboard', capture: 'direct', inference: asyncMode ? 'background' : 'blocking-legacy', model: 'MSRMNP_S8_V1', yawDegrees: [-20, 20], pitchDegrees: [10, 30] });
      timer = Timer.set(capture, 100);
    } catch (error) {
      headEnabled = false;
      log({ error: String(error), headEnabled });
    }
  }
  timer = Timer.set(start, 1000);
  return api;
}
