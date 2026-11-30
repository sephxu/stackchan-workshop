import { SimulatorEngine } from 'stackchan-simulator';
import { createMemoryModStorage, createModStorage } from 'stackchan-storage';
import {
  Color,
  EdgesGeometry,
  Group,
  LinearFilter,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { buildShellAssembly, SHELL_PRESETS } from './shell-geometry.js';
import { loadBlenderExo01 } from './shell-assets.js';
import { grokFrame, eyeContour } from '../mods/grok/grok-geometry.js';
import { kunkunFrame } from '../mods/kunkun/kunkun-geometry.js';
import { inspectModArchive, MAX_MOD_BYTES } from './mod-archive.js';
import { parseModMetadata, parseTraceJson } from './mod-controls.js';
import { TEMPLATES } from './workshop-config.js';
import { mountDeviceInstall } from './device-ui.js';

const $ = id => document.getElementById(id);
const labels = {
  idle: '待机',
  happy: '开心',
  disturbed: '被打扰',
  sleepy: '犯困',
};
const library = createModStorage({ databaseName: 'aimoyu-workshop-mods-v2' });

let engine;
let ready = false;
let runFailed = false;
let character = 'grok';
let currentRecord;
let storedMod;
let generation = 0;
let view = 'hd';
let shellPreset = 'none';
let shellOverlayGroup = null;
let bootsOverlayGroup = null;
let shellOverlaySeq = 0;
let initialViewOverride = new URLSearchParams(location.search).get('view');
const initialShellParam = new URLSearchParams(location.search).get('shell');
const initialColorMode = new URLSearchParams(location.search).get('colorMode');
if (initialShellParam === 'exo-01' && initialColorMode === 'monochrome') {
  shellPreset = 'exo-01-mono';
} else if (initialShellParam === 'exo-01-mono' || (initialShellParam && SHELL_PRESETS[initialShellParam])) {
  shellPreset = initialShellParam;
}
let downloadUrl;

let latestTick = null;
let tickReceived = 0;
let state = 'idle';
let enteredAt = 0;
let uiFrame;
let lastFrame = 0;

let gazeEnabled = true;
let hoverActive = false;
let gazeTask = 0;
let lastGazeSent = 0;
let pointerPosition;
const displayedGaze = { x: 0, y: 0 };
const logLines = [];

let pendingFile = null;
let pendingInfo = null;
let fileReadGeneration = 0;
let modMetadata = null;
let metadataKey = '';
let loadTimeout;

const hasWorkshopStates = () => character !== 'custom' || modMetadata?.states === 'workshop-v1';
const hasGaze = () => character !== 'custom' || modMetadata?.gaze === 'touch-v1';
const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

mountDeviceInstall({ getRecord: () => ({ record: currentRecord, character, ready }) });

function showLoading(message) {
  clearTimeout(loadTimeout);
  $('stage').setAttribute('aria-busy', 'true');
  $('runtime-badge').dataset.status = 'loading';
  $('runtime-status').textContent = '正在加载';
  $('loading').hidden = false;
  $('loading').classList.remove('failed');
  $('loading-copy').textContent = message;
  $('recover').hidden = true;
  const seq = generation;
  loadTimeout = setTimeout(() => {
    if (seq === generation) fail(new Error('加载超时，请重试或返回示例。'));
  }, 45000);
}

function updateModControls() {
  const custom = character === 'custom';
  const workshop = hasWorkshopStates();
  const gaze = hasGaze();
  for (const id of ['state-cards', 'idle-note']) {
    $(id).hidden = !workshop;
  }
  $('gaze-toggle').hidden = false;
  $('gaze-toggle').disabled = !ready || !gaze;
  $('gaze-toggle').setAttribute('aria-pressed', String(gaze && gazeEnabled));
  $('gaze-toggle').title = gaze ? '鼠标移动控制模拟器视线' : '此 MOD 未声明鼠标跟随';

  const nativeFollow = TEMPLATES[character]?.onboard
    || logLines.some(line => line.includes('native camera/face-detector Host required'));
  $('tracking-status').hidden = !nativeFollow;
  $('tracking-status').textContent = '人脸跟随需在活动设备上体验';
  $('custom-status').hidden = !custom || !ready || gaze;
  $('custom-status').textContent = '此 MOD 未声明眼神跟随';
  $('generic-note').textContent = modMetadata
    ? '点击或拖动屏幕，与角色互动。'
    : '按键功能由 MOD 定义，当前文件未提供说明。';
  $('generic-note').hidden = !ready;

  for (const button of document.querySelectorAll('[data-button]')) {
    const key = button.dataset.button;
    const label = modMetadata?.buttons[key];
    button.querySelector('span').textContent = label ?? (!ready ? '准备中' : modMetadata ? '未绑定' : '功能未声明');
    button.disabled = !ready || !!(modMetadata && !label);
  }
}

function log(line) {
  logLines.push(String(line));
  if (logLines.length > 80) logLines.shift();
  $('firmware-log').textContent = logLines.join('\n');
}

function controls(value) {
  ready = value;
  const selector = '[data-event],[data-state],[data-button],#reset,#hd-interaction,#gaze-toggle,#open-device';
  for (const item of document.querySelectorAll(selector)) {
    item.disabled = !value;
  }
  updateModControls();
}

function applyState(record) {
  if (!hasWorkshopStates() || !labels[record.state]) return;
  state = record.state;
  enteredAt = record.enteredAt;
  $('current-state').textContent = labels[state];
  $('current-state').dataset.state = state;
  for (const card of document.querySelectorAll('[data-state]')) {
    const active = card.dataset.state === state;
    card.classList.toggle('active', active);
    card.setAttribute('aria-pressed', String(active));
  }
}

function trace(line) {
  const metadata = parseModMetadata(line);
  if (metadata && JSON.stringify(metadata) !== metadataKey) {
    modMetadata = metadata;
    metadataKey = JSON.stringify(metadata);
    updateModControls();
  }
  const match = parseTraceJson(line, '[workshop] ');
  const tick = parseTraceJson(line, '[workshop-tick] ');
  if (match) applyState(match);
  if (tick && hasWorkshopStates()) {
    latestTick = tick;
    tickReceived = performance.now();
  }
  if (!line.startsWith('[WasmDriver]') && !tick) log(line);
  if (line.includes('native camera/face-detector Host required')) updateModControls();
  if (/XS abort|stack overflow|\[main\] startup failed/.test(line)) {
    fail(new Error('MOD 启动失败，请查看运行记录或返回示例。'));
  }
}

function fail(error) {
  if (runFailed) return;
  runFailed = true;
  clearTimeout(loadTimeout);
  endGaze();
  controls(false);
  $('stage').setAttribute('aria-busy', 'false');
  $('runtime-badge').dataset.status = 'error';
  $('runtime-status').textContent = '运行失败';
  $('custom-status').hidden = true;
  $('loading').hidden = false;
  $('loading').classList.add('failed');
  $('loading-copy').textContent = error.message || '运行失败，请返回示例后重试。';
  $('recover').hidden = false;
  log('ERROR: ' + String(error.message ?? error));
}

function disposeShellOverlay() {
  for (const grp of [shellOverlayGroup, bootsOverlayGroup]) {
    if (!grp) continue;
    grp.removeFromParent();
    grp.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }
  shellOverlayGroup = null;
  bootsOverlayGroup = null;
}

async function applyShellOverlay() {
  const seq = ++shellOverlaySeq;
  disposeShellOverlay();
  if (!engine?.scene?.headGroup) return;
  const isExoMulti = shellPreset === 'exo-01';
  const isExoMono = shellPreset === 'exo-01-mono';
  const presetKey = isExoMono ? 'exo-01' : shellPreset;
  if (presetKey === 'none' || !SHELL_PRESETS[presetKey]) {
    engine.scene.camera.position.set(26, 15, 148);
    engine.scene.controls?.update();
    return;
  }

  let parts = null;
  let fallbackColor = SHELL_PRESETS[presetKey].color;
  if (isExoMulti || isExoMono) {
    try {
      const loaded = await loadBlenderExo01(isExoMono ? 'monochrome' : 'multicolor');
      if (loaded.plateParts) {
        Object.values(loaded.plateParts).forEach(list => list.forEach(p => p.geometry.dispose()));
      }
      if (seq !== shellOverlaySeq || !engine?.scene?.headGroup) {
        loaded.parts.forEach(p => p.geometry.dispose());
        return;
      }
      parts = loaded.parts;
      if (isExoMono) fallbackColor = '#E5E1D8';
    } catch {
      if (seq !== shellOverlaySeq || !engine?.scene?.headGroup) return;
    }
  }

  if (!parts) {
    const assembly = buildShellAssembly({ preset: presetKey });
    parts = assembly.parts;
    assembly.headGeometry.dispose();
    assembly.geometry.dispose();
  }

  const headGrp = new Group();
  headGrp.name = 'workshop-diy-shell-head';
  const bootsGrp = new Group();
  bootsGrp.name = 'workshop-diy-shell-boots';

  for (const part of parts) {
    const isAccent = !isExoMono && (/accent|lime/i.test(part.id || '') || /lime/i.test(part.materialName || ''));
    const isFrame = !isExoMono && (/frame/i.test(part.id || '') || /gunmetal|frame/i.test(part.materialName || ''));
    const hex = isExoMono ? fallbackColor : (part.color || fallbackColor);
    const material = new MeshStandardMaterial({
      color: new Color(hex),
      roughness: isAccent ? 0.28 : isFrame ? 0.42 : 0.52,
      metalness: isFrame ? 0.24 : 0.04,
      emissive: isAccent ? new Color(hex) : new Color(0x000000),
      emissiveIntensity: isAccent ? 0.22 : 0,
    });
    const mesh = new Mesh(part.geometry, material);
    if (part.group === 'boots') bootsGrp.add(mesh);
    else headGrp.add(mesh);
  }

  headGrp.position.set(0, 0, -2.0);
  engine.scene.headGroup.add(headGrp);
  shellOverlayGroup = headGrp;

  if (bootsGrp.children.length && engine.scene.feetGroup) {
    bootsGrp.position.set(0, 1.2, -5.0);
    engine.scene.feetGroup.add(bootsGrp);
    bootsOverlayGroup = bootsGrp;
  }

  engine.scene.camera.position.set(-44, 22, 206);
  engine.scene.controls?.update();
}

function setView(next) {
  endGaze();
  view = next;
  $('stage').className = 'stage view-' + view;
  for (const name of ['hd', 'flat', '3d']) {
    const selected = name === view;
    $('view-' + name).classList.toggle('active', selected);
    $('view-' + name).setAttribute('aria-pressed', String(selected));
  }
  $('screen-resolution').hidden = view !== 'flat';
  const shellBar = $('shell-3d-bar');
  if (shellBar) shellBar.hidden = view !== '3d';
}

const studioShellSelect = $('studio-shell-select');
if (studioShellSelect) {
  studioShellSelect.value = shellPreset;
  studioShellSelect.addEventListener('change', () => {
    shellPreset = studioShellSelect.value;
    applyShellOverlay();
  });
}

for (const name of ['hd', 'flat', '3d']) {
  $('view-' + name).addEventListener('click', () => setView(name));
}

function updateSelectionUI() {
  const custom = character === 'custom';
  const grok = character === 'grok';
  const flat = custom || character === 'owl';
  document.title = (custom ? currentRecord.name : TEMPLATES[character].name) + ' · Stack-chan 形象工坊';
  $('character-name').textContent = custom ? currentRecord.name : TEMPLATES[character].name;
  $('view-hd').hidden = flat;
  $('hd-face').setAttribute('viewBox', grok ? '55 27 210 210' : '35 42 250 190');
  $('hd-face').setAttribute('aria-label', grok ? 'Grok Bot 高清形象' : '困困鱼 高清形象');
  for (const id of ['hd-body', 'hd-eye-left', 'hd-eye-right']) {
    $(id).style.display = grok ? '' : 'none';
  }
  $('hd-fish').style.display = character === 'kunkun' ? '' : 'none';
  for (const id of ['state-cards', 'workshop-events', 'idle-note']) {
    $(id).hidden = custom;
  }
  $('generic-events').hidden = !custom;
  $('custom-status').hidden = true;
  $('remove-mod').hidden = !custom;
  updateModControls();
  $('custom-character').hidden = !storedMod;

  for (const link of document.querySelectorAll('[data-character]')) {
    const selected = link.dataset.character === character;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  if (downloadUrl) {
    URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
  }
  const mod = $('download-mod');
  const source = $('download-source');
  source.hidden = custom;
  downloadUrl = URL.createObjectURL(new Blob([currentRecord.bytes], { type: 'application/octet-stream' }));
  mod.href = downloadUrl;
  mod.download = custom ? currentRecord.name : character + '.xsa';
  if (!custom) source.href = TEMPLATES[character].source;

  $('validation-info').textContent = character === 'owl'
    ? '官方 WASM · 手动交互预览；当前精确包已在一台设备验收，Mac mini 自助流程待彩排'
    : character === 'grok'
      ? '官方 WASM · 当前包实机待验收；此前版本有官方 Host 实机记录'
      : '官方 WASM · 当前文件不自动继承实机验收';

  const info = inspectModArchive(currentRecord.name, currentRecord.bytes);
  $('archive-info').textContent = `XS ${info.version.join('.')} · ${(info.size / 1024).toFixed(1)} KB`;
  if (initialViewOverride === '3d') {
    initialViewOverride = null;
    setView('3d');
  } else {
    setView(flat ? 'flat' : 'hd');
  }
}

async function runRecord(kind, record, { updateUrl = true } = {}) {
  const seq = ++generation;
  endGaze();
  controls(false);
  runFailed = false;
  modMetadata = null;
  metadataKey = '';
  showLoading('正在启动 MOD…');
  await nextPaint();
  if (seq !== generation) return;

  engine?.dispose();
  engine = null;
  const screen = $('screen');
  screen.getContext('2d').clearRect(0, 0, screen.width, screen.height);

  character = kind;
  currentRecord = record;
  latestTick = null;
  state = 'idle';
  enteredAt = 0;
  displayedGaze.x = 0;
  displayedGaze.y = 0;
  $('current-state').dataset.state = 'loading';
  $('current-state').textContent = '启动中';
  logLines.length = 0;
  updateSelectionUI();

  if (updateUrl) {
    const url = new URL(location.href);
    url.searchParams.set('character', kind);
    history.replaceState(null, '', url);
  }

  const runtimeStorage = createMemoryModStorage();
  await runtimeStorage.saveInstalledMod(record);
  if (seq !== generation) return;

  let hostReady = false;
  const finishLoading = () => {
    if (seq !== generation || runFailed || !hostReady || !instance.wasmView.bufferChangeCount) return;
    clearTimeout(loadTimeout);
    controls(true);
    hoverActive = false;
    $('runtime-badge').dataset.status = 'ready';
    $('runtime-status').textContent = '模拟器运行中';
    $('loading').hidden = true;
    $('stage').setAttribute('aria-busy', 'false');
    if (character === 'custom' && !hasWorkshopStates()) {
      $('current-state').dataset.state = 'custom';
      $('current-state').textContent = '自定义 MOD 已启动';
    }
  };

  const instance = new SimulatorEngine({
    viewport: $('viewport'),
    screen: $('screen'),
    modStorage: runtimeStorage,
    runtimeBaseUrl: new URL('./runtime/', document.baseURI).href,
    onTrace: line => { if (seq === generation) trace(line); },
    onReady: () => {
      hostReady = true;
      if (seq === generation && !runFailed) {
        $('loading-copy').textContent = '正在显示画面…';
        finishLoading();
      }
    },
    onError: error => { if (seq === generation) fail(error); },
  });
  engine = instance;
  instance.scene.scene.background.setHex(0xffffff);
  instance.scene.camera.position.set(26, 15, 148);
  applyShellOverlay();

  const onBufferChanged = instance.wasmView.onBufferChanged.bind(instance.wasmView);
  instance.wasmView.onBufferChanged = () => {
    onBufferChanged();
    if (!ready) finishLoading();
  };
  instance.scene.screenTexture.magFilter = LinearFilter;
  instance.scene.screenTexture.needsUpdate = true;

  try {
    await instance.start();
  } catch (error) {
    if (seq === generation) fail(error);
  }
}

async function selectExample(kind) {
  const seq = ++generation;
  endGaze();
  controls(false);
  runFailed = false;
  showLoading('正在加载模板…');
  try {
    const response = await fetch(TEMPLATES[kind].archive, { cache: 'no-store' });
    if (!response.ok) throw new Error('示例 MOD 加载失败。');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (seq !== generation) return;
    await runRecord(kind, { name: kind + '.xsa', bytes });
  } catch (error) {
    if (seq === generation) fail(error);
  }
}

async function reset() {
  if (!currentRecord) return;
  await runRecord(character, currentRecord);
}

$('reset').addEventListener('click', () => void reset());
$('recover').addEventListener('click', () => void selectExample('grok'));
$('remove-mod').addEventListener('click', async () => {
  try {
    await library.clearInstalledMod();
  } catch (error) {
    log('无法清除浏览器存储：' + error.message);
  }
  storedMod = null;
  void selectExample('grok');
});

for (const link of document.querySelectorAll('[data-character]')) {
  link.addEventListener('click', event => {
    event.preventDefault();
    const kind = link.dataset.character;
    if (kind === 'custom') {
      if (storedMod) void runRecord('custom', storedMod);
    } else {
      void selectExample(kind);
    }
  });
}

function send(event) {
  if (!ready || !hasWorkshopStates()) return;
  endGaze();
  if (event === 'tap') {
    const current = engine;
    const seq = generation;
    current.wasmView.touchScreenPoint(0, 0, 160, 132, performance.now());
    setTimeout(() => {
      if (seq === generation) current.wasmView.touchScreenPoint(2, 0, 160, 132, performance.now());
    }, 80);
  } else {
    engine.pushButton({ pet: 'a', shake: 'b', sleep: 'c' }[event]);
  }
}

for (const button of document.querySelectorAll('[data-event]')) {
  button.addEventListener('click', () => send(button.dataset.event));
}
for (const button of document.querySelectorAll('[data-state]')) {
  button.addEventListener('click', () => {
    if (button.dataset.state === 'idle') void reset();
    else send({ happy: 'pet', disturbed: 'shake', sleepy: 'sleep' }[button.dataset.state]);
  });
}
for (const button of document.querySelectorAll('[data-button]')) {
  button.addEventListener('click', () => {
    if (ready && character === 'custom') engine.pushButton(button.dataset.button);
  });
}
$('hd-interaction').addEventListener('click', () => send('tap'));

// Hover uses the WASM runtime's single touch slot. Outside release clears it
// without a face tap, before real pointer input or a window leave.
function endGaze() {
  if (gazeTask) cancelAnimationFrame(gazeTask);
  gazeTask = 0;
  if (hoverActive && ready) {
    engine.wasmView.touchScreenPoint(2, 0, -100, -100, performance.now());
  }
  hoverActive = false;
}

function publishGaze(time) {
  gazeTask = 0;
  if (!ready || !hasGaze() || !gazeEnabled || !pointerPosition || $('upload-dialog').open || $('device-dialog').open) {
    return;
  }
  if (time - lastGazeSent < 35) {
    gazeTask = requestAnimationFrame(publishGaze);
    return;
  }
  const targetId = view === 'hd' ? 'hd-interaction' : view === 'flat' ? 'screen' : 'viewport';
  const rect = $(targetId).getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const radius = Math.min(rect.width, rect.height) * 0.64;
  const x = Math.max(-1, Math.min(1, (pointerPosition.x - rect.left - rect.width * 0.49) / radius));
  const y = Math.max(-1, Math.min(1, (pointerPosition.y - rect.top - rect.height * 0.49) / radius));
  engine.wasmView.touchScreenPoint(hoverActive ? 3 : 0, 0, Math.round(160 + x * 110), Math.round(132 + y * 70), time);
  hoverActive = true;
  lastGazeSent = time;
}

document.addEventListener('pointerdown', endGaze, { capture: true });
document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || event.buttons) return;
  pointerPosition = { x: event.clientX, y: event.clientY };
  if (!gazeTask) gazeTask = requestAnimationFrame(publishGaze);
});
document.documentElement.addEventListener('pointerleave', endGaze);
window.addEventListener('blur', endGaze);
$('gaze-toggle').addEventListener('click', () => {
  gazeEnabled = !gazeEnabled;
  $('gaze-toggle').setAttribute('aria-pressed', String(gazeEnabled));
  if (!gazeEnabled) endGaze();
  else if (pointerPosition) gazeTask = requestAnimationFrame(publishGaze);
});

function toPath(contour) {
  return contour.map(([op, ...points]) => op + points.join(' ')).join(' ');
}

const fishPaths = new Map();

function renderHighDefinition(time) {
  const delta = Math.min(100, time - lastFrame);
  lastFrame = time;
  if ((character === 'grok' || character === 'kunkun') && view === 'hd') {
    const target = latestTick?.gaze ?? { x: 0, y: 0 };
    const alpha = 1 - Math.exp(-delta / 45);
    displayedGaze.x += (target.x - displayedGaze.x) * alpha;
    displayedGaze.y += (target.y - displayedGaze.y) * alpha;
    const clock = latestTick ? latestTick.time + Math.min(450, time - tickReceived) : 0;
    if (character === 'grok') {
      const frame = grokFrame(state, clock, Math.max(0, clock - enteredAt), displayedGaze);
      const contours = [
        ['hd-body', frame.body],
        ['hd-eye-left', eyeContour(frame.eyes[0])],
        ['hd-eye-right', eyeContour(frame.eyes[1])],
      ];
      for (const [id, contour] of contours) {
        $(id).setAttribute('d', toPath(contour));
      }
    } else {
      for (const layer of kunkunFrame(state, clock, Math.max(0, clock - enteredAt), displayedGaze).layers) {
        let path = fishPaths.get(layer.id);
        if (!path) {
          path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.id = 'hd-fish-' + layer.id;
          $('hd-fish').append(path);
          fishPaths.set(layer.id, path);
        }
        path.setAttribute('d', toPath(layer.contour));
        path.setAttribute('fill', layer.color);
      }
    }
  }
  uiFrame = requestAnimationFrame(renderHighDefinition);
}

uiFrame = requestAnimationFrame(renderHighDefinition);

function resetFile() {
  fileReadGeneration++;
  pendingFile = null;
  pendingInfo = null;
  $('mod-file').value = '';
  $('pending-mod').hidden = true;
  $('upload-error').hidden = true;
  $('run-mod').disabled = true;
  $('run-mod').textContent = '运行 MOD';
  $('run-mod').setAttribute('aria-busy', 'false');
  $('clear-file').hidden = true;
  $('drop-zone').classList.remove('dragging');
}

function fileError(message) {
  $('upload-error').textContent = message;
  $('upload-error').hidden = false;
  $('run-mod').disabled = true;
}

async function readFile(file) {
  resetFile();
  if (!file) return;
  const seq = fileReadGeneration;
  if (file.size > MAX_MOD_BYTES) {
    fileError('文件超过浏览器预览的 8 MB 限制。');
    return;
  }
  $('run-mod').textContent = '正在读取…';
  $('run-mod').setAttribute('aria-busy', 'true');
  try {
    await nextPaint();
    if (seq !== fileReadGeneration) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = inspectModArchive(file.name, bytes);
    if (seq !== fileReadGeneration) return;
    pendingFile = { name: file.name, bytes };
    pendingInfo = info;
    $('pending-name').textContent = file.name;
    $('pending-meta').textContent = `${(info.size / 1024).toFixed(1)} KB · XS ${info.version.join('.')} · 尚未运行`;
    $('pending-mod').hidden = false;
    $('clear-file').hidden = false;
    $('run-mod').disabled = false;
  } catch (error) {
    if (seq === fileReadGeneration) fileError(error.message);
  } finally {
    if (seq === fileReadGeneration) {
      $('run-mod').textContent = '运行 MOD';
      $('run-mod').setAttribute('aria-busy', 'false');
    }
  }
}

$('open-upload').addEventListener('click', () => {
  endGaze();
  resetFile();
  $('upload-dialog').showModal();
});
$('close-upload').addEventListener('click', () => $('upload-dialog').close());
$('upload-dialog').addEventListener('close', resetFile);
$('clear-file').addEventListener('click', resetFile);
$('mod-file').addEventListener('change', event => {
  const file = event.currentTarget.files[0];
  void readFile(file);
});

for (const event of ['dragenter', 'dragover']) {
  $('drop-zone').addEventListener(event, e => {
    e.preventDefault();
    $('drop-zone').classList.add('dragging');
  });
}
$('drop-zone').addEventListener('dragleave', () => $('drop-zone').classList.remove('dragging'));
$('drop-zone').addEventListener('drop', e => {
  e.preventDefault();
  $('drop-zone').classList.remove('dragging');
  if (e.dataTransfer.files.length !== 1) {
    resetFile();
    fileError('一次选择一个 MOD。');
    return;
  }
  void readFile(e.dataTransfer.files[0]);
});

$('upload-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!pendingFile || !pendingInfo) return;
  const record = pendingFile;
  fileReadGeneration++;
  $('run-mod').disabled = true;
  const seq = ++generation;
  endGaze();
  controls(false);
  runFailed = false;
  $('upload-dialog').close();
  showLoading('正在保存 MOD…');
  await nextPaint();
  if (seq !== generation) return;
  engine?.dispose();
  engine = null;
  try {
    storedMod = await library.saveInstalledMod(record);
  } catch (error) {
    storedMod = record;
    log('本次仅在会话中保留 MOD：' + error.message);
  }
  if (seq === generation) await runRecord('custom', storedMod);
});

window.addEventListener('pagehide', () => {
  endGaze();
  controls(false);
  generation++;
  clearTimeout(loadTimeout);
  $('runtime-badge').dataset.status = 'loading';
  cancelAnimationFrame(uiFrame);
  disposeShellOverlay();
  engine?.dispose();
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
});

window.addEventListener('pageshow', event => {
  if (event.persisted) {
    uiFrame = requestAnimationFrame(renderHighDefinition);
    void start();
  }
});

async function start() {
  try {
    storedMod = await library.loadInstalledMod();
  } catch (error) {
    log('浏览器存储不可用：' + error.message);
  }
  const kind = new URLSearchParams(location.search).get('character');
  if (kind === 'custom' && storedMod) {
    try {
      inspectModArchive(storedMod.name, storedMod.bytes);
      await runRecord('custom', storedMod);
    } catch (error) {
      fail(error);
    }
  } else {
    await selectExample(TEMPLATES[kind] ? kind : 'grok');
  }
}

void start();
