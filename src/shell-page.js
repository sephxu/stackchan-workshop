import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  SHELL_PRESETS,
  buildReferenceK151Group,
  buildShellGeometry,
  normalizeShellConfig,
} from './shell-geometry.js';
import {
  exportBambu3MF,
  exportBinarySTL,
  parseShellFile,
} from './shell-codec.js';
import { validateShellGeometry } from './shell-validator.js';
import {
  SHELL_DIY_DEFAULTS,
  SHELL_DIY_SOURCES,
  makeShellDiyPrompt,
} from './shell-diy-guide.js';

const $ = id => document.getElementById(id);

const state = {
  config: normalizeShellConfig({ preset: 'cat-slipon' }),
  viewMode: 'assembled', // 'assembled' | 'xray'
  uploaded: null, // { name, geometry }
  currentGeometry: null,
  currentReport: null,
};

const canvas = $('shell-viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf8f9f6);

const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1200);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 65;
controls.maxDistance = 420;

scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa4b2, 1.9));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
keyLight.position.set(85, 110, 120);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xdce8ff, 1.0);
fillLight.position.set(-90, 40, -70);
scene.add(fillLight);

const contentGroup = new THREE.Group();
scene.add(contentGroup);

// Default camera looks from front-left-top so the user sees the screen + left-side CoreS3 IO (power, USB-C, PIN)
function resetCamera() {
  camera.position.set(-96, 46, 122);
  controls.target.set(0, 0, 0);
  controls.update();
}

function resize() {
  const host = canvas.parentElement;
  if (!host) return;
  const w = Math.max(1, host.clientWidth);
  const h = Math.max(1, host.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

new ResizeObserver(resize).observe(canvas.parentElement);
resize();
resetCamera();

let animFrame = 0;
function tick() {
  controls.update();
  renderer.render(scene, camera);
  animFrame = requestAnimationFrame(tick);
}
tick();

window.addEventListener('pagehide', () => {
  cancelAnimationFrame(animFrame);
  controls.dispose();
  renderer.dispose();
});

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children.pop();
    child.traverse?.(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}

function syncFormFromConfig() {
  const cfg = state.config;
  $('shell-accessory').value = cfg.accessory;
  $('shell-wall').value = String(cfg.wallThicknessMm);
  $('out-wall').textContent = `${cfg.wallThicknessMm.toFixed(1)} mm`;
  $('shell-clearance').value = String(cfg.clearanceMm);
  $('out-clearance').textContent = `${cfg.clearanceMm.toFixed(2)} mm`;
  $('shell-radius').value = String(cfg.cornerRadiusMm);
  $('out-radius').textContent = `${cfg.cornerRadiusMm.toFixed(1)} mm`;
  $('shell-acc-height').value = String(cfg.accessoryHeightMm);
  $('out-acc-height').textContent = `${cfg.accessoryHeightMm.toFixed(1)} mm`;
  $('opt-top-touch').checked = cfg.topTouchCutout;
  $('opt-side-io').checked = cfg.sideIoCutout;
  $('opt-back-grove').checked = cfg.backGroveCutout;
  $('opt-lego-pins').checked = cfg.legoRetentionPins;
  $('opt-visor-brim').checked = cfg.visorBrim;

  for (const sw of document.querySelectorAll('.swatch')) {
    sw.classList.toggle('active', sw.dataset.color.toLowerCase() === cfg.color.toLowerCase());
  }

  const locked = Boolean(state.uploaded);
  for (const id of [
    'shell-accessory', 'shell-wall', 'shell-clearance', 'shell-radius', 'shell-acc-height',
    'opt-top-touch', 'opt-side-io', 'opt-back-grove', 'opt-lego-pins', 'opt-visor-brim',
  ]) {
    $(id).disabled = locked;
  }
}

function updatePrompt() {
  const prompt = makeShellDiyPrompt({
    preset: SHELL_PRESETS[state.config.preset] ? state.config.preset : 'cat-slipon',
    idea: $('shell-idea').value,
    wallThicknessMm: state.config.wallThicknessMm,
    clearanceMm: state.config.clearanceMm,
    keepTopTouch: state.config.topTouchCutout,
    keepSideIo: state.config.sideIoCutout,
    keepBackGrove: state.config.backGroveCutout,
    references: $('shell-refs').value,
  });
  $('shell-agent-prompt').value = prompt;
}

function renderReport(report) {
  const badge = $('shell-status-badge');
  const statusText = $('shell-status-text');
  if (report.status === 'pass') {
    badge.dataset.status = 'ready';
    statusText.textContent = '校验通过';
  } else if (report.status === 'warn') {
    badge.dataset.status = 'loading';
    statusText.textContent = '通过（含建议）';
  } else {
    badge.dataset.status = 'error';
    statusText.textContent = '存在结构问题';
  }

  $('hud-dims').textContent = `${report.boundsMm.x} × ${report.boundsMm.y} × ${report.boundsMm.z} mm`;
  $('hud-weight').textContent = `约 ${report.estimatedWeightG} g`;

  const list = $('shell-check-list');
  list.replaceChildren();
  for (const item of report.checks) {
    const li = document.createElement('li');
    li.className = `check-item status-${item.status}`;
    const strong = document.createElement('strong');
    strong.textContent = item.label;
    const span = document.createElement('span');
    span.textContent = item.detail;
    li.append(strong, span);
    list.append(li);
  }
}

function rebuildScene() {
  clearGroup(contentGroup);
  if (state.currentGeometry && !state.uploaded) {
    state.currentGeometry.dispose();
  }

  let geometry;
  let title;
  if (state.uploaded) {
    geometry = state.uploaded.geometry.clone();
    title = state.uploaded.name;
  } else {
    const built = buildShellGeometry(state.config);
    geometry = built.geometry;
    title = SHELL_PRESETS[state.config.preset]?.name ?? '自定义套壳';
  }

  state.currentGeometry = geometry;
  $('shell-title').textContent = title;
  $('uploaded-preset').hidden = !state.uploaded;
  $('shell-clear-upload').hidden = !state.uploaded;

  for (const btn of document.querySelectorAll('#preset-switch button')) {
    const active = state.uploaded
      ? btn.dataset.preset === 'uploaded'
      : btn.dataset.preset === state.config.preset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  const report = validateShellGeometry(geometry, {
    orientation: 'back-down',
    checkSideIoGeometry: !state.uploaded,
  });
  state.currentReport = report;
  renderReport(report);

  const shellMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(state.config.color),
    roughness: 0.48,
    metalness: 0.04,
    transparent: state.viewMode === 'xray',
    opacity: state.viewMode === 'xray' ? 0.56 : 1,
  });

  const refGroup = buildReferenceK151Group({ showKeepOut: state.viewMode === 'xray' });
  contentGroup.add(refGroup);

  const displayGeo = geometry.clone();
  if (state.uploaded) {
    displayGeo.computeBoundingBox();
    const center = new THREE.Vector3();
    displayGeo.boundingBox.getCenter(center);
    displayGeo.translate(-center.x, -center.y, -center.z);
  }
  const mesh = new THREE.Mesh(displayGeo, shellMat);
  contentGroup.add(mesh);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(displayGeo, 28),
    new THREE.LineBasicMaterial({ color: 0x151714, transparent: true, opacity: 0.14 }),
  );
  contentGroup.add(edges);

  const studioUrl = new URL('./', document.baseURI);
  studioUrl.searchParams.set('view', '3d');
  if (!state.uploaded && SHELL_PRESETS[state.config.preset]) {
    studioUrl.searchParams.set('shell', state.config.preset);
  }
  $('open-in-studio').href = studioUrl.href;
  updatePrompt();
}

function setViewMode(mode) {
  state.viewMode = mode;
  for (const id of ['assembled', 'xray']) {
    const btn = $('stage-' + id);
    const active = id === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  rebuildScene();
}

for (const id of ['assembled', 'xray']) {
  $('stage-' + id).addEventListener('click', () => setViewMode(id));
}

$('shell-reset-camera').addEventListener('click', resetCamera);

for (const btn of document.querySelectorAll('#preset-switch button')) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.preset;
    if (key === 'uploaded') {
      if (state.uploaded) rebuildScene();
      return;
    }
    if (state.uploaded) {
      state.uploaded.geometry.dispose();
      state.uploaded = null;
    }
    state.config = normalizeShellConfig({ preset: key });
    syncFormFromConfig();
    rebuildScene();
  });
}

function onFormInput() {
  if (!state.uploaded) {
    state.config = normalizeShellConfig({
      ...state.config,
      preset: 'custom',
      accessory: $('shell-accessory').value,
      wallThicknessMm: Number($('shell-wall').value),
      clearanceMm: Number($('shell-clearance').value),
      cornerRadiusMm: Number($('shell-radius').value),
      accessoryHeightMm: Number($('shell-acc-height').value),
      topTouchCutout: $('opt-top-touch').checked,
      sideIoCutout: $('opt-side-io').checked,
      backGroveCutout: $('opt-back-grove').checked,
      legoRetentionPins: $('opt-lego-pins').checked,
      visorBrim: $('opt-visor-brim').checked,
    });
  }
  syncFormFromConfig();
  rebuildScene();
}

$('shell-form').addEventListener('input', onFormInput);
$('shell-form').addEventListener('change', onFormInput);

for (const sw of document.querySelectorAll('.swatch')) {
  sw.addEventListener('click', () => {
    state.config.color = sw.dataset.color;
    syncFormFromConfig();
    rebuildScene();
  });
}

$('shell-file-input').addEventListener('change', async event => {
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = '';
  $('shell-upload-error').hidden = true;
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const geometry = await parseShellFile(file.name, bytes);
    if (state.uploaded) state.uploaded.geometry.dispose();
    state.uploaded = { name: file.name, geometry };
    syncFormFromConfig();
    rebuildScene();
  } catch (error) {
    $('shell-upload-error').textContent = error.message || '模型解析失败。';
    $('shell-upload-error').hidden = false;
  }
});

$('shell-clear-upload').addEventListener('click', () => {
  if (state.uploaded) {
    state.uploaded.geometry.dispose();
    state.uploaded = null;
  }
  state.config = normalizeShellConfig({ preset: 'cat-slipon' });
  syncFormFromConfig();
  rebuildScene();
});

function triggerDownload(bytes, filename, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function currentBaseFilename() {
  if (state.uploaded) {
    return state.uploaded.name.replace(/\.(stl|3mf)$/i, '') + '-k151';
  }
  return `stackchan-k151-${state.config.preset}`;
}

$('download-stl').addEventListener('click', () => {
  if (!state.currentGeometry) return;
  const bytes = exportBinarySTL(state.currentGeometry, { orientation: 'back-down' });
  triggerDownload(bytes, `${currentBaseFilename()}.stl`, 'model/stl');
});

$('download-3mf').addEventListener('click', () => {
  if (!state.currentGeometry) return;
  const name = currentBaseFilename();
  const bytes = exportBambu3MF(state.currentGeometry, {
    name,
    mode: 'slip-on',
    orientation: 'back-down',
  });
  triggerDownload(bytes, `${name}.3mf`, 'model/3mf');
});

$('shell-idea').value = SHELL_DIY_DEFAULTS.idea;
$('shell-diy-form').addEventListener('input', updatePrompt);
$('shell-diy-form').addEventListener('submit', e => e.preventDefault());

function showPrompt(show) {
  $('shell-prompt-preview').hidden = !show;
  $('toggle-shell-prompt').setAttribute('aria-expanded', String(show));
  $('toggle-shell-prompt').textContent = show ? '收起说明' : '查看任务说明';
}
$('toggle-shell-prompt').addEventListener('click', () => showPrompt($('shell-prompt-preview').hidden));

let copyTimer;
$('copy-shell-prompt').addEventListener('click', async () => {
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText($('shell-agent-prompt').value);
    $('copy-shell-label').textContent = '已复制';
    $('copy-shell-status').textContent = '已复制外壳 DIY 任务说明。';
    $('copy-shell-error').hidden = true;
    copyTimer = setTimeout(() => {
      $('copy-shell-label').textContent = '复制外观任务给 Agent';
    }, 2500);
  } catch {
    showPrompt(true);
    $('shell-agent-prompt').focus();
    $('shell-agent-prompt').select();
    $('copy-shell-error').hidden = false;
    $('copy-shell-label').textContent = '重试复制';
  }
});

for (const source of SHELL_DIY_SOURCES) {
  const link = document.createElement('a');
  link.href = source.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const title = document.createElement('span');
  title.textContent = source.label;
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('class', 'icon');
  arrow.setAttribute('viewBox', '0 0 24 24');
  arrow.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M6 18 18 6M6 6h12v12');
  arrow.append(path);
  link.append(title, arrow);
  $('shell-source-list').append(link);
}

const urlPreset = new URLSearchParams(location.search).get('preset');
if (urlPreset && SHELL_PRESETS[urlPreset]) {
  state.config = normalizeShellConfig({ preset: urlPreset });
}

syncFormFromConfig();
rebuildScene();
