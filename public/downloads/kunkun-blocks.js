import { FaceBase } from 'behaviors/face'
import { Eye } from 'parts/eye'
import { Mouth } from 'parts/mouth'
import Timer from 'timer'
import { Emotion } from 'face-state'

function createVisualLoopGuard() {
  let visualLoopBudget = 10000
  return function visualLoopGuard(blockId) {
    if (--visualLoopBudget <= 0) {
      const error = new Error('ループの実行上限を超えました')
      error.visualBlockId = blockId
      throw error
    }
  }
}

function reportVisualError(errorCode, blockId, error, context = '') {
  trace('#stackchan ' + JSON.stringify({
    schema_version: 1,
    component: 'visual-programming',
    event: 'error',
    error_code: errorCode,
    block_id: error?.visualBlockId || blockId,
    message: (context ? context + ': ' : '') + String(error),
  }) + '\n')
}

function createVisualRuntime(robot) {
  robot.__visualProgram?.dispose?.()
  const disposers = []
  const runtime = {
    add(disposer) {
      if (typeof disposer === 'function') disposers.push(disposer)
      return disposer
    },
    addTimer(timer) {
      runtime.add(() => Timer.clear(timer))
      return timer
    },
    dispose() {
      while (disposers.length) {
        try { disposers.pop()() } catch (error) { reportVisualError('VP_LIFECYCLE_CLEANUP', '', error) }
      }
    },
  }
  robot.__visualProgram = runtime
  return runtime
}

function onButton(robot, name, edge, handler) {
  const button = robot.input.button?.[name]
  if (!button) return undefined
  const handlers = (button.__handlers ??= {})
  const callbacks = (handlers[edge] ??= new Set())
  callbacks.add(handler)
  if (!button.__visualWired) {
    button.__visualWired = true
    button.__visualPrevious = button.onEvent
    button.onEvent = (event) => {
      for (const callback of [...(button.__handlers?.[event.pressed ? 'press' : 'release'] ?? [])]) callback(event)
      button.__visualPrevious?.(event)
    }
  }
  return () => {
    callbacks.delete(handler)
    if (callbacks.size === 0) delete handlers[edge]
    if (Object.keys(button.__handlers ?? {}).length === 0) {
      button.onEvent = button.__visualPrevious
      delete button.__visualPrevious
      button.__visualWired = false
    }
  }
}

function onImu(robot, motion, handler) {
  const imu = robot.input.imu
  if (!imu) return undefined
  const handlers = (imu.__handlers ??= {})
  const callbacks = (handlers[motion] ??= new Set())
  callbacks.add(handler)
  if (!imu.__visualWired) {
    imu.__visualWired = true
    imu.__visualPrevious = imu.onEvent
    imu.onEvent = (event) => {
      for (const callback of [...(imu.__handlers?.[event.motion] ?? [])]) callback(event)
      imu.__visualPrevious?.(event)
    }
    imu.start?.()
  }
  return () => {
    callbacks.delete(handler)
    if (callbacks.size === 0) delete handlers[motion]
    if (Object.keys(imu.__handlers ?? {}).length === 0) {
      imu.onEvent = imu.__visualPrevious
      delete imu.__visualPrevious
      imu.__visualWired = false
    }
  }
}

function onHeadTouch(robot, gesture, handler) {
  const panel = robot.input.touchPanel
  if (!panel) return undefined
  const pettingWindowMs = 1500
  const handlers = (panel.__handlers ??= {})
  const callbacks = (handlers[gesture] ??= new Set())
  callbacks.add(handler)
  if (!panel.__visualWired) {
    panel.__visualWired = true
    panel.__visualPrevious = panel.onEvent
    panel.onEvent = (event) => {
      for (const callback of [...(panel.__handlers?.[event.gesture] ?? [])]) callback(event)
      if (event.gesture === 'forwardSwipe') panel.__visualLastForwardSwipeTicks = event.ticks
      if (event.gesture === 'backwardSwipe') panel.__visualLastBackwardSwipeTicks = event.ticks
      if (
        (event.gesture === 'forwardSwipe' || event.gesture === 'backwardSwipe') &&
        Number.isFinite(panel.__visualLastForwardSwipeTicks) &&
        Number.isFinite(panel.__visualLastBackwardSwipeTicks) &&
        Math.abs(panel.__visualLastForwardSwipeTicks - panel.__visualLastBackwardSwipeTicks) <= pettingWindowMs
      ) {
        const pettingEvent = { ...event, gesture: 'petting' }
        delete panel.__visualLastForwardSwipeTicks
        delete panel.__visualLastBackwardSwipeTicks
        for (const callback of [...(panel.__handlers?.petting ?? [])]) callback(pettingEvent)
      }
      panel.__visualPrevious?.(event)
    }
  }
  return () => {
    callbacks.delete(handler)
    if (callbacks.size === 0) delete handlers[gesture]
    if (Object.keys(panel.__handlers ?? {}).length === 0) {
      panel.onEvent = panel.__visualPrevious
      delete panel.__visualPrevious
      delete panel.__visualLastForwardSwipeTicks
      delete panel.__visualLastBackwardSwipeTicks
      panel.__visualWired = false
    }
  }
}

const _StackchanVisualShapeFace = FaceBase.template(($ = {}) => ({
  left: $.left ?? 40,
  top: $.top ?? 42,
  width: $.width ?? 240,
  height: $.height ?? 156,
  contents: [
    new Eye({ cx: 58, cy: 51, shape: 'roundRect', width: 26, height: 34, r: 12, side: 'left', eyelidWidth: 30, eyelidHeight: 38 }),
    new Eye({ cx: 182, cy: 54, shape: 'roundRect', width: 26, height: 34, r: 12, side: 'right', eyelidWidth: 30, eyelidHeight: 38 }),
    new Mouth({ cx: 120, cy: 115, minWidth: 28, maxWidth: 52, minHeight: 5, maxHeight: 24 }),
  ],
}))

export async function onContextCreated(robot) {
  const runtime = createVisualRuntime(robot)
  robot.ui.setFace(new _StackchanVisualShapeFace({}))
  robot.face.setEmotion(Emotion.NEUTRAL)
  robot.face.setColor('primary', 35, 65, 56)
  robot.face.setColor('secondary', 239, 246, 230)
  robot.face.setMouthOpen(0)
  const visualLoopGuard = createVisualLoopGuard()
  var _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0, _E7_8A_B6_E6_80_81, _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0;


  ;(async () => {
    const visualLoopGuard = createVisualLoopGuard()
    _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
    _E7_8A_B6_E6_80_81 = 'idle';
    _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
    robot.face.setEmotion(Emotion.NEUTRAL)
    robot.face.setMouthOpen(0.1)
    await robot.motion.setPose({ rotation: { p: (0 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
  })().catch((error) => reportVisualError('VP_RUNTIME_START', 'ws-45', error))

  runtime.add(onButton(robot, 'a', 'press', (event) => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'happy';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.HAPPY)
      robot.face.setMouthOpen(0.5)
      await robot.motion.setPose({ rotation: { p: (-4 * Math.PI) / 180, y: (7 * Math.PI) / 180, r: 0 } }, 0.4)
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-55', error, 'button a'))
  }))

  runtime.add(onButton(robot, 'b', 'press', (event) => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'disturbed';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.ANGRY)
      robot.face.setMouthOpen(0.2)
      await robot.motion.setPose({ rotation: { p: (-2 * Math.PI) / 180, y: (-10 * Math.PI) / 180, r: 0 } }, 0.4)
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-65', error, 'button b'))
  }))

  runtime.add(onButton(robot, 'c', 'press', (event) => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'sleepy';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
      robot.face.setEmotion(Emotion.SLEEPY)
      robot.face.setMouthOpen(0)
      await robot.motion.setPose({ rotation: { p: (5 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-75', error, 'button c'))
  }))

  runtime.add(onHeadTouch(robot, 'press', (event) => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'happy';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.HAPPY)
      robot.face.setMouthOpen(0.5)
      await robot.motion.setPose({ rotation: { p: (-4 * Math.PI) / 180, y: (7 * Math.PI) / 180, r: 0 } }, 0.4)
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-85', error, 'head touch'))
  }))

  runtime.add(onImu(robot, 'shake', (event) => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'disturbed';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.ANGRY)
      robot.face.setMouthOpen(0.2)
      await robot.motion.setPose({ rotation: { p: (-2 * Math.PI) / 180, y: (-10 * Math.PI) / 180, r: 0 } }, 0.4)
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-95', error, 'imu'))
  }))

  robot.ui.drawer?.addDrawerButton({ key: 'ws-106', label: '摸头 · 开心', callback: () => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'happy';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.HAPPY)
      robot.face.setMouthOpen(0.5)
      await robot.motion.setPose({ rotation: { p: (-4 * Math.PI) / 180, y: (7 * Math.PI) / 180, r: 0 } }, 0.4)
      robot.ui.showFace()
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-106', error, 'drawer'))
  } })
  runtime.add(() => robot.ui.drawer?.removeDrawerButton?.('ws-106'))

  robot.ui.drawer?.addDrawerButton({ key: 'ws-117', label: '被打扰', callback: () => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'disturbed';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 3;
      robot.face.setEmotion(Emotion.ANGRY)
      robot.face.setMouthOpen(0.2)
      await robot.motion.setPose({ rotation: { p: (-2 * Math.PI) / 180, y: (-10 * Math.PI) / 180, r: 0 } }, 0.4)
      robot.ui.showFace()
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-117', error, 'drawer'))
  } })
  runtime.add(() => robot.ui.drawer?.removeDrawerButton?.('ws-117'))

  robot.ui.drawer?.addDrawerButton({ key: 'ws-128', label: '犯困', callback: () => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'sleepy';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
      robot.face.setEmotion(Emotion.SLEEPY)
      robot.face.setMouthOpen(0)
      await robot.motion.setPose({ rotation: { p: (5 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
      robot.ui.showFace()
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-128', error, 'drawer'))
  } })
  runtime.add(() => robot.ui.drawer?.removeDrawerButton?.('ws-128'))

  robot.ui.drawer?.addDrawerButton({ key: 'ws-139', label: '回到待机', callback: () => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = 0;
      _E7_8A_B6_E6_80_81 = 'idle';
      _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
      robot.face.setEmotion(Emotion.NEUTRAL)
      robot.face.setMouthOpen(0.1)
      await robot.motion.setPose({ rotation: { p: (0 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
      robot.ui.showFace()
    })().catch((error) => reportVisualError('VP_RUNTIME_HANDLER', 'ws-139', error, 'drawer'))
  } })
  runtime.add(() => robot.ui.drawer?.removeDrawerButton?.('ws-139'))

  runtime.addTimer(Timer.repeat(() => {
    void (async () => {
      const visualLoopGuard = createVisualLoopGuard()
      _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 = (typeof _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 === 'number' ? _E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 : 0) + 1;
      if (_E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 > 0) {
        _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = (typeof _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 === 'number' ? _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 : 0) + -1;
        if (_E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 == 0) {
          _E7_8A_B6_E6_80_81 = 'idle';
          _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
          robot.face.setEmotion(Emotion.NEUTRAL)
          robot.face.setMouthOpen(0.1)
          await robot.motion.setPose({ rotation: { p: (0 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
        }
      }
      if (_E6_97_A0_E6_93_8D_E4_BD_9C_E7_A7_92_E6_95_B0 >= 15) {
        if (_E7_8A_B6_E6_80_81 != 'sleepy') {
          _E7_8A_B6_E6_80_81 = 'sleepy';
          _E5_8F_8D_E5_BA_94_E5_89_A9_E4_BD_99_E7_A7_92_E6_95_B0 = 0;
          robot.face.setEmotion(Emotion.SLEEPY)
          robot.face.setMouthOpen(0)
          await robot.motion.setPose({ rotation: { p: (5 * Math.PI) / 180, y: (0 * Math.PI) / 180, r: 0 } }, 0.4)
        }
      }
    })().catch((error) => reportVisualError('VP_RUNTIME_TIMER', 'ws-35', error))
  }, 1000))
}
