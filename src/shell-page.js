import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  SHELL_PRESETS,
  buildReferenceK151Group,
  buildShellAssembly,
  mergeGeometries,
  normalizeShellConfig,
} from './shell-geometry.js';
import {
  exportBambu3MF,
  exportBinarySTL,
  parse3MFParts,
  parseSTL,
} from './shell-codec.js';
import {
  loadBlenderExo01,
  loadBlenderExo01MonoStl,
} from './shell-assets.js';
import { validateShellGeometry } from './shell-validator.js';
import {
  SHELL_DIY_DEFAULTS,
  SHELL_DIY_SOURCES,
  makeShellDiyPrompt,
} from './shell-diy-guide.js';

const $ = id => document.getElementById(id);

const state = {
  config: normalizeShellConfig({ preset: 'cat-slipon' }),
  viewMode: 'assembled', // 'assembled' | 'exploded' | 'xray'
  printMode: 'multicolor', // 'multicolor' | 'monochrome'
  uploaded: null, // { name, parts, validationGeometry }
  currentAssembly: null,
  currentReport: null,
  blenderAsset: null, // { mode, fileName, raw3mfBytes, headValidation }
  renderSeq: 0,
};

const canvas = $('shell-viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3f4f0);

const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 1200);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 75;
controls.maxDistance = 420;

// Soft studio three-point lighting for crisp industrial product form
scene.add(new THREE.HemisphereLight(0xfffdf8, 0x7b8390, 1.55));
const keyLight = new THREE.DirectionalLight(0xfffcf5, 2.2);
keyLight.position.set(-90, 120, 140);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xdbe8ff, 1.15);
fillLight.position.set(110, 50, 90);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffffff, 0.9);
rimLight.position.set(20, 90, -120);
scene.add(rimLight);

// Subtle ground contact disc for grounded studio presentation
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(78, 48),
  new THREE.MeshBasicMaterial({ color: 0xe3e5de, transparent: true, opacity: 0.7 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -46.2;
scene.add(ground);

const contentGroup = new THREE.Group();
scene.add(contentGroup);

// Default front-left 3/4 view frames the entire head, twin antennas, left side IO & mecha boots with clean margin
function resetCamera() {
  if (state.viewMode === 'exploded') {
    camera.position.set(-156, 76, 238);
    controls.target.set(0, -4, 0);
  } else {
    camera.position.set(-116, 42, 178);
    controls.target.set(0, -4, 0);
  }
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

function disposeAssembly(assembly) {
  if (!assembly) return;
  assembly.parts?.forEach(p => p.geometry?.dispose());
  assembly.headGeometry?.dispose();
  assembly.geometry?.dispose();
}

function disposeUploaded(uploaded) {
  if (!uploaded) return;
  uploaded.parts?.forEach(p => p.geometry?.dispose());
  uploaded.validationGeometry?.dispose();
}

function isBlenderExo01Active() {
  return !state.uploaded && state.config.preset === 'exo-01';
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

  for (const btn of document.querySelectorAll('#print-mode-switch button')) {
    const active = btn.dataset.printMode === state.printMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const sw of document.querySelectorAll('.swatch')) {
    sw.classList.toggle('active', sw.dataset.color.toLowerCase() === cfg.color.toLowerCase());
  }

  const dlLabel = $('download-3mf-label');
  if (dlLabel) {
    if (isBlenderExo01Active()) {
      dlLabel.textContent = state.printMode === 'monochrome' ? '导出单色 .3mf' : '导出多色 .3mf';
    } else {
      dlLabel.textContent = '导出 .3mf';
    }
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
  $('hud-weight').textContent = `头部负载约 ${report.estimatedWeightG} g`;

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

function makePartMaterial(part, xray, mono) {
  if (mono) {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(state.config.color),
      roughness: 0.52,
      metalness: 0.03,
      transparent: xray,
      opacity: xray ? 0.52 : 1,
    });
  }
  const isAccent = /accent|lime/i.test(part.id || '') || /lime/i.test(part.materialName || '');
  const isFrame = /frame/i.test(part.id || '') || /gunmetal|frame/i.test(part.materialName || '');
  const hex = part.color || state.config.color;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness: isAccent ? 0.28 : isFrame ? 0.42 : 0.52,
    metalness: isFrame ? 0.24 : 0.04,
    emissive: isAccent ? new THREE.Color(hex) : new THREE.Color(0x000000),
    emissiveIntensity: isAccent ? 0.24 : 0,
    transparent: xray,
    opacity: xray ? 0.52 : 1,
  });
}

function mountSceneParts({ parts, report, title, specNote }) {
  clearGroup(contentGroup);
  $('shell-title').textContent = title;
  $('shell-spec-note').textContent = specNote;
  $('uploaded-preset').hidden = !state.uploaded;
  $('shell-clear-upload').hidden = !state.uploaded;

  for (const btn of document.querySelectorAll('#preset-switch button')) {
    const active = state.uploaded
      ? btn.dataset.preset === 'uploaded'
      : btn.dataset.preset === state.config.preset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  state.currentReport = report;
  renderReport(report);

  const refGroup = buildReferenceK151Group({ showKeepOut: state.viewMode === 'xray' });
  contentGroup.add(refGroup);

  const isXray = state.viewMode === 'xray';
  const isExploded = state.viewMode === 'exploded';
  const isMono = state.printMode === 'monochrome';

  for (const part of parts) {
    const displayGeo = part.geometry.clone();
    const mat = makePartMaterial(part, isXray, isMono);
    const mesh = new THREE.Mesh(displayGeo, mat);
    if (isExploded && Array.isArray(part.explode)) {
      mesh.position.set(part.explode[0], part.explode[1], part.explode[2]);
    }
    contentGroup.add(mesh);

    // Subtle edge highlight in xray mode or monochrome single-filament preview so sculpted facets read crisply
    if (isXray || isMono || parts.length === 1) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(displayGeo, 30),
        new THREE.LineBasicMaterial({ color: 0x151714, transparent: true, opacity: isXray ? 0.16 : isMono ? 0.1 : 0.08 }),
      );
      edges.position.copy(mesh.position);
      contentGroup.add(edges);
    }
  }

  const studioUrl = new URL('./', document.baseURI);
  studioUrl.searchParams.set('view', '3d');
  if (!state.uploaded && SHELL_PRESETS[state.config.preset]) {
    studioUrl.searchParams.set('shell', state.config.preset);
    studioUrl.searchParams.set('colorMode', state.printMode);
  }
  $('open-in-studio').href = studioUrl.href;
  updatePrompt();
}

async function rebuildScene() {
  const seq = ++state.renderSeq;
  if (state.currentAssembly) {
    disposeAssembly(state.currentAssembly);
    state.currentAssembly = null;
  }
  state.blenderAsset = null;

  if (state.uploaded) {
    const clonedParts = state.uploaded.parts.map(p => ({ ...p, geometry: p.geometry.clone() }));
    const report = validateShellGeometry(state.uploaded.validationGeometry, {
      orientation: 'back-down',
      checkSideIoGeometry: false,
    });
    state.currentAssembly = { parts: clonedParts };
    mountSceneParts({
      parts: clonedParts,
      report,
      title: state.uploaded.name,
      specNote: '已导入外部模型 · 可切换多色/单色视图与干涉透视检查',
    });
    return;
  }

  if (isBlenderExo01Active()) {
    try {
      const loaded = await loadBlenderExo01(state.printMode);
      if (seq !== state.renderSeq) {
        loaded.parts.forEach(p => p.geometry.dispose());
        return;
      }
      state.blenderAsset = {
        mode: loaded.mode,
        fileName: loaded.fileName,
        raw3mfBytes: loaded.raw3mfBytes,
        headValidation: loaded.headValidation,
      };
      state.currentAssembly = { parts: loaded.parts };
      const note = state.printMode === 'monochrome'
        ? 'Blender 实模 · 单色 6 件分体打印 · 机身 3 孔串锁头盔 + 前下巴 U 框 + 底座 4 乐高孔直插'
        : 'Blender 实模 · 3 色 18 件（AMS/分色打印）· 机身 3 孔串锁头盔 + 前下巴 U 框 + 底座 4 乐高孔直插';
      mountSceneParts({
        parts: loaded.parts,
        report: loaded.headValidation,
        title: SHELL_PRESETS['exo-01'].name,
        specNote: note,
      });
      return;
    } catch {
      if (seq !== state.renderSeq) return;
      // Graceful fallback to parametric EXO-01 if asset fetch is unavailable
    }
  }

  const assembly = buildShellAssembly(state.config);
  state.currentAssembly = assembly;
  const report = validateShellGeometry(assembly.headGeometry, {
    orientation: 'back-down',
    checkSideIoGeometry: true,
  });
  mountSceneParts({
    parts: assembly.parts,
    report,
    title: SHELL_PRESETS[state.config.preset]?.name ?? '自定义套壳',
    specNote: '原生壳叠加套壳 · 正对屏幕左侧标红/银/绿为电源键、USB-C 与 PIN 口',
  });
}

function setViewMode(mode) {
  state.viewMode = mode;
  for (const id of ['assembled', 'exploded', 'xray']) {
    const btn = $('stage-' + id);
    if (!btn) continue;
    const active = id === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  resetCamera();
  rebuildScene();
}

for (const id of ['assembled', 'exploded', 'xray']) {
  $('stage-' + id)?.addEventListener('click', () => setViewMode(id));
}

for (const btn of document.querySelectorAll('#print-mode-switch button')) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.printMode === 'monochrome' ? 'monochrome' : 'multicolor';
    if (next === state.printMode) return;
    state.printMode = next;
    syncFormFromConfig();
    rebuildScene();
  });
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
      disposeUploaded(state.uploaded);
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
    // When clicking a filament swatch on multi-color EXO-01, immediately switch to monochrome preview in that filament color
    if (isBlenderExo01Active() && state.printMode === 'multicolor') {
      state.printMode = 'monochrome';
    }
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
    const lower = file.name.toLowerCase();
    let rawParts;
    if (lower.endsWith('.3mf')) {
      rawParts = await parse3MFParts(bytes);
    } else if (lower.endsWith('.stl')) {
      rawParts = [{ id: 'uploaded', name: file.name, color: state.config.color, geometry: parseSTL(bytes) }];
    } else {
      throw new Error('仅支持 .stl 或 .3mf 三维模型文件。');
    }

    // Center uploaded parts cleanly together in the preview viewport
    const box = new THREE.Box3();
    for (const p of rawParts) {
      p.geometry.computeBoundingBox();
      box.union(p.geometry.boundingBox);
    }
    const center = new THREE.Vector3();
    box.getCenter(center);
    const centeredParts = rawParts.map(p => {
      const g = p.geometry.clone();
      g.translate(-center.x, -center.y, -center.z);
      return { ...p, group: /boot/i.test(p.name) ? 'boots' : 'head', explode: [0, 0, 0], geometry: g };
    });

    const headOnly = rawParts.filter(p => !/boot/i.test(p.name));
    const valSource = headOnly.length > 0 ? headOnly : rawParts;
    const validationGeometry = mergeGeometries(valSource.map(p => p.geometry));
    rawParts.forEach(p => p.geometry.dispose());

    disposeUploaded(state.uploaded);
    state.uploaded = { name: file.name, parts: centeredParts, validationGeometry };
    syncFormFromConfig();
    rebuildScene();
  } catch (error) {
    $('shell-upload-error').textContent = error.message || '模型解析失败。';
    $('shell-upload-error').hidden = false;
  }
});

$('shell-clear-upload').addEventListener('click', () => {
  disposeUploaded(state.uploaded);
  state.uploaded = null;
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
  const suffix = state.printMode === 'monochrome' ? '-monochrome' : '';
  return `stackchan-k151-${state.config.preset}${suffix}`;
}

$('download-stl').addEventListener('click', async () => {
  if (state.blenderAsset) {
    try {
      const stl = await loadBlenderExo01MonoStl();
      triggerDownload(stl.bytes, stl.fileName, 'model/stl');
      return;
    } catch {
      // Fallback below
    }
  }
  if (!state.currentAssembly?.parts?.length) return;
  const bytes = exportBinarySTL(state.currentAssembly.parts, { orientation: 'back-down' });
  triggerDownload(bytes, `${currentBaseFilename()}.stl`, 'model/stl');
});

$('download-3mf').addEventListener('click', () => {
  if (state.blenderAsset?.raw3mfBytes) {
    triggerDownload(state.blenderAsset.raw3mfBytes, state.blenderAsset.fileName, 'model/3mf');
    return;
  }
  if (!state.currentAssembly?.parts?.length) return;
  const name = currentBaseFilename();
  const isMono = state.printMode === 'monochrome';
  const exportParts = isMono
    ? state.currentAssembly.parts.map(p => ({ ...p, color: state.config.color, materialName: 'SingleColor' }))
    : state.currentAssembly.parts;
  const bytes = exportBambu3MF(exportParts, {
    name,
    mode: 'slip-on',
    orientation: 'back-down',
    color: state.config.color,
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

const searchParams = new URLSearchParams(location.search);
const urlPreset = searchParams.get('preset');
if (urlPreset && SHELL_PRESETS[urlPreset]) {
  state.config = normalizeShellConfig({ preset: urlPreset });
}
const urlColorMode = searchParams.get('colorMode');
if (urlColorMode === 'monochrome' || urlColorMode === 'multicolor') {
  state.printMode = urlColorMode;
}

syncFormFromConfig();
rebuildScene();
