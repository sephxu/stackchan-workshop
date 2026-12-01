// Minimal official WASM host for local MOD preview. No workshop page and no 3D shell.
// Runtime files are served from /runtime/ (mc.js, mc.wasm, bridge.mjs).

import {
  createHostAudioInBridge,
  createHostAudioOutBridge,
  createHostButtonBridge,
  createHostCameraBridge,
  createHostDriverBridge,
  installModArchiveIntoWasm,
} from '/runtime/bridge.mjs';

const SCREEN_W = 320;
const SCREEN_H = 240;
const traces = [];
const transitions = [];
let metadata = null;
let ready = false;
let readyError = null;
let bufferChangeCount = 0;

const screen = document.getElementById('screen');
const statusEl = document.getElementById('status');
const setStatus = (text) => { if (statusEl) statusEl.textContent = text; };

function appendTrace(text) {
  const line = String(text);
  traces.push(line);
  const workshop = /\[workshop\] (\{[^\n]+\})/.exec(line);
  if (workshop) {
    try { transitions.push(JSON.parse(workshop[1])); } catch { /* keep going */ }
  }
  const meta = /\[stackchan-mod\] (\{[^\n]+\})/.exec(line);
  if (meta) {
    try { metadata = JSON.parse(meta[1]); } catch { /* keep going */ }
  }
}

const buttonBridge = createHostButtonBridge({ logger: appendTrace });
const host = {
  Button: buttonBridge.Button,
  AudioOut: createHostAudioOutBridge(),
  AudioIn: createHostAudioInBridge(),
  Camera: createHostCameraBridge(),
  Driver: createHostDriverBridge(),
};

const view = {
  image: null,
  fxMainIdle: null,
  fxMainLaunch: null,
  fxMainQuit: null,
  fxMainTouch: null,
  mc: null,
  interval: 0,
  when: 0,
  onBufferChanged() {
    if (!this.image) return;
    bufferChangeCount += 1;
    screen.getContext('2d').putImageData(this.image, 0, 0);
  },
  onFormatChanged() {},
  onStart(interval) {
    this.interval = interval;
    this.when = performance.now();
  },
  onStop() { this.interval = 0; },
  idle(timeStamp) {
    if (this.fxMainIdle && this.when <= timeStamp) {
      this.when = timeStamp + this.interval;
      this.fxMainIdle();
    }
  },
  touchScreenPoint(kind, index, x, y, when) {
    if (!this.image || !this.fxMainTouch) return;
    this.fxMainTouch(kind, index, x, y, when);
  },
};

const runtime = { host, view, state: {} };

async function loadModBytes() {
  const response = await fetch('/mod.xsa');
  if (!response.ok) throw new Error('无法读取 /mod.xsa');
  return new Uint8Array(await response.arrayBuffer());
}

async function boot() {
  const bytes = await loadModBytes();
  const installedMod = { name: 'mod.xsa', bytes, size: bytes.byteLength };
  const ns = await import('/runtime/mc.js');
  const mc = await ns.default({
    stackchanRuntime: runtime,
    locateFile: () => '/runtime/mc.wasm',
    print: (text) => {
      appendTrace(text);
      if (String(text).includes('[main] app behaviors ready')) markReady();
      if (String(text).includes('[main] startup failed ')) readyError = new Error(String(text));
    },
    printErr: (text) => appendTrace('[err] ' + text),
  });
  view.mc = mc;
  view.fxMainIdle = mc._fxMainIdle;
  view.fxMainLaunch = mc._fxMainLaunch;
  view.fxMainQuit = mc._fxMainQuit;
  view.fxMainTouch = mc._fxMainTouch;
  const installation = installModArchiveIntoWasm(mc, installedMod);
  if (installedMod && installation.status !== 'prepared' && installation.status !== 'installed') {
    throw new Error('无法把 MOD 装入 WASM（' + installation.status + '）');
  }
  const pointer = view.fxMainLaunch(SCREEN_W, SCREEN_H, installation.pointer);
  const array = new Uint8ClampedArray(mc.HEAP8.buffer, pointer, SCREEN_W * SCREEN_H * 4);
  view.image = new ImageData(array, SCREEN_W, SCREEN_H);
  const tick = (now) => { view.idle(now); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const deadline = Date.now() + 30000;
  while (!ready && !readyError && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 40));
  }
  if (readyError) throw readyError;
  if (!ready) throw new Error('固件启动超时：未看到 [main] app behaviors ready');
  setStatus('官方 WASM Host 已运行。');
}

function markReady() { ready = true; }

function currentState() {
  return transitions.at(-1)?.state ?? null;
}

async function waitForState(state, timeoutMs = 12000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (currentState() === state) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('等待状态超时：' + state + '（当前 ' + currentState() + '）');
}

function countCharacterPixels() {
  const data = screen.getContext('2d').getImageData(0, 0, SCREEN_W, SCREEN_H).data;
  const band = 40;
  let dark = 0;
  let below = 0;
  for (let y = 0; y < SCREEN_H; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      const i = (y * SCREEN_W + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 16) continue;
      if (y < band) {
        if (r < 72 && g < 72 && b < 72) dark += 1;
      } else if (r < 248 || g < 248 || b < 248) {
        below += 1;
      }
    }
  }
  return { below, hasAppBar: dark > SCREEN_W * band * 0.45, bufferChangeCount };
}

// "app behaviors ready" only means the firmware reached its behaviors hook.
// The first frames can still be empty, or the Host shell can still be on screen.
async function waitForCharacter(timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  let stable = 0;
  while (Date.now() < end) {
    const stats = countCharacterPixels();
    if (bufferChangeCount > 0 && stats.below > 2500 && !stats.hasAppBar) {
      stable += 1;
      if (stable >= 5) return stats;
    } else {
      stable = 0;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  const stats = countCharacterPixels();
  if (stats.hasAppBar) throw new Error('画面仍是 Host 顶栏，角色还没有画出来');
  throw new Error('画面一直是空白，没有画出角色');
}

function frameHash() {
  const data = screen.getContext('2d').getImageData(0, 0, SCREEN_W, SCREEN_H).data;
  let hash = 2166136261;
  for (let i = 0; i < data.length; i += 16) {
    hash ^= data[i];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 4096;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function grabPixels() {
  const image = screen.getContext('2d').getImageData(0, 0, SCREEN_W, SCREEN_H);
  return {
    width: SCREEN_W,
    height: SCREEN_H,
    raw: bytesToBase64(image.data),
    png: screen.toDataURL('image/png'),
  };
}

let gazeActive = false;
function setGaze(x, y) {
  const sx = Math.round(160 + x * 110);
  const sy = Math.round(132 + y * 70);
  view.touchScreenPoint(gazeActive ? 3 : 0, 0, sx, sy, performance.now());
  gazeActive = true;
}
function endGaze() {
  if (!gazeActive) return;
  view.touchScreenPoint(2, 0, -100, -100, performance.now());
  gazeActive = false;
}
function tap(x = 160, y = 132) {
  const now = performance.now();
  view.touchScreenPoint(0, 0, x, y, now);
  setTimeout(() => view.touchScreenPoint(2, 0, x, y, performance.now()), 80);
}

// Boot longer than the 15s idle timer leaves the character asleep.
// Capture the idle panel only after a face tap brings it back.
async function ensureIdle() {
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const state = currentState();
    if (state === 'sleepy') {
      tap(160, 132);
      await waitForState('idle', 5000);
      return;
    }
    if (state === 'idle') return;
    await new Promise((r) => setTimeout(r, 40));
  }
}

screen.addEventListener('mousedown', (event) => {
  const bounds = screen.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * (SCREEN_W / bounds.width);
  const y = (event.clientY - bounds.top) * (SCREEN_H / bounds.height);
  view.touchScreenPoint(0, 0, x, y, event.timeStamp);
});
screen.addEventListener('mouseup', (event) => {
  const bounds = screen.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * (SCREEN_W / bounds.width);
  const y = (event.clientY - bounds.top) * (SCREEN_H / bounds.height);
  view.touchScreenPoint(2, 0, x, y, event.timeStamp);
});

window.previewApi = {
  get ready() { return ready; },
  get error() { return readyError ? String(readyError.message) : null; },
  get traces() { return traces.slice(); },
  get transitions() { return transitions.slice(); },
  get metadata() { return metadata; },
  get bufferChangeCount() { return bufferChangeCount; },
  currentState,
  waitForState,
  pushButton(name) { buttonBridge.push(name); },
  setGaze,
  endGaze,
  tap,
  ensureIdle,
  waitForCharacter,
  frameHash,
  grabPixels,
};

boot().catch((error) => {
  readyError = error;
  setStatus('启动失败：' + error.message);
  console.error(error);
});
