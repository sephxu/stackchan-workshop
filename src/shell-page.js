import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  SHELL_PRESETS,
  buildReferenceK151Group,
  buildShellAssembly,
  normalizeShellConfig,
} from './shell-geometry.js';
import {
  exportBambu3MF,
  exportBinarySTL,
  orientGeometryForPrint,
  parse3MFParts,
  parseSTL,
} from './shell-codec.js';
import {
  loadBlenderExo01,
  loadBlenderExo01MonoStl,
} from './shell-assets.js';
import { validateShellGeometry, validateUploadedShell } from './shell-validator.js';
import {
  SHELL_DIY_DEFAULTS,
  SHELL_DIY_SOURCES,
  makeShellDiyPrompt,
} from './shell-diy-guide.js';

const $ = id => document.getElementById(id);

const state = {
  config: normalizeShellConfig({ preset: 'exo-01' }),
  viewMode: 'assembled', // 'assembled' | 'exploded' | 'xray' | 'plate'
  activePlate: 1, // 1 | 2
  printMode: 'multicolor', // 'multicolor' | 'monochrome'
  uploaded: null, // { name, parts, plateParts, report }
  currentAssembly: null,
  currentReport: null,
  blenderAsset: null,
  renderSeq: 0,
};

const canvas = $('shell-viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3f4f0);

const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 1600);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 75;
controls.maxDistance = 520;

// Soft studio three-point lighting for crisp industrial product form
scene.add(new THREE.HemisphereLight(0xfffdf8, 0x7b8390, 1.55));
const keyLight = new THREE.DirectionalLight(0xfffcf5, 2.2);
keyLight.position.set(-90, 140, 140);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xdbe8ff, 1.15);
fillLight.position.set(110, 60, 90);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffffff, 0.9);
rimLight.position.set(20, 100, -120);
scene.add(rimLight);

// Subtle ground contact disc (hidden in plate view where the 180x180 build plate is shown)
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(78, 48),
  new THREE.MeshBasicMaterial({ color: 0xe3e5de, transparent: true, opacity: 0.7 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -46.2;
scene.add(ground);

const contentGroup = new THREE.Group();
scene.add(contentGroup);

function resetCamera() {
  if (state.viewMode === 'plate') {
    camera.position.set(-18, 215, 220);
    controls.target.set(0, 8, 6);
  } else if (state.viewMode === 'exploded') {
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
  if (assembly.plateParts) {
    for (const list of Object.values(assembly.plateParts)) {
      list?.forEach(p => p.geometry?.dispose());
    }
  }
  assembly.headGeometry?.dispose();
  assembly.geometry?.dispose();
}

function disposeUploaded(uploaded) {
  if (!uploaded) return;
  uploaded.parts?.forEach(p => p.geometry?.dispose());
  if (uploaded.plateParts) {
    for (const list of Object.values(uploaded.plateParts)) {
      list?.forEach(p => p.geometry?.dispose());
    }
  }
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

  for (const btn of document.querySelectorAll('#plate-switcher button')) {
    const active = Number(btn.dataset.plate) === state.activePlate;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const sw of document.querySelectorAll('.swatch')) {
    sw.classList.toggle('active', sw.dataset.color.toLowerCase() === cfg.color.toLowerCase());
  }

  const exo = isBlenderExo01Active();
  const hasUpload = Boolean(state.uploaded);
  $('exo-info-panel').hidden = !exo;
  $('upload-info-panel').hidden = !hasUpload;
  $('parametric-controls').hidden = exo || hasUpload;

  const isTwoPlateMulti = exo && state.printMode === 'multicolor';
  $('download-plate1').hidden = !isTwoPlateMulti;
  $('download-plate2').hidden = !isTwoPlateMulti;
  const dlText = exo
    ? (state.printMode === 'monochrome' ? '导出单色一盘 .3mf' : '导出多色 .3mf')
    : '导出 .3mf';
  if ($('download-3mf-label')) $('download-3mf-label').textContent = dlText;
  if ($('sidebar-download-label')) $('sidebar-download-label').textContent = dlText;
  if ($('sidebar-plate-row')) $('sidebar-plate-row').hidden = !isTwoPlateMulti;

  for (const id of [
    'shell-accessory', 'shell-wall', 'shell-clearance', 'shell-radius', 'shell-acc-height',
    'opt-top-touch', 'opt-side-io', 'opt-back-grove', 'opt-lego-pins', 'opt-visor-brim',
  ]) {
    $(id).disabled = hasUpload;
  }
}

function updatePrompt() {
  const prompt = makeShellDiyPrompt({
    preset: SHELL_PRESETS[state.config.preset] ? state.config.preset : 'exo-01',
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
  $('hud-weight').textContent = report.kind === 'bed-layout'
    ? `整盘用料约 ${report.estimatedWeightG} g`
    : `头部负载约 ${report.estimatedWeightG} g`;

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

function renderPrintPlan(asset) {
  const panel = $('shell-print-plan');
  const checksPanel = $('shell-checks-panel');
  const list = $('shell-print-list');
  const showPrintPlan = state.viewMode === 'plate' && Boolean(asset?.platesMeta?.length);
  if (!showPrintPlan) {
    panel.hidden = true;
    checksPanel.hidden = false;
    list.replaceChildren();
    return;
  }

  panel.hidden = false;
  checksPanel.hidden = true;
  const isSinglePlate = asset.platesMeta.length === 1;
  const activePlateInfo = isSinglePlate
    ? asset.platesMeta[0]
    : (asset.platesMeta.find(p => p.id === state.activePlate) || asset.platesMeta[0]);
  const ps = asset.printSettings || {};
  $('print-plan-title').textContent = (state.viewMode === 'plate' || isSinglePlate)
    ? activePlateInfo.name
    : '拓竹分盘与支撑方案（2 盘 · 180×180）';
  const colorMeta = state.printMode === 'monochrome'
    ? (asset.hasEmbeddedBambuProfile ? '单色一盘 · 内置 Bambu 切片参数与逐件支撑' : '单色 PLA · 一盘 6 件')
    : '3 色 AMS（暖沙 / 枪灰 / 荧光黄绿）';
  $('print-plan-meta').textContent = `${ps.layerHeightMm || 0.2} mm 层高 · ${ps.wallLoops || 3} 层壁厚 · ${ps.infill || '15% Gyroid'} · ${colorMeta}`;

  list.replaceChildren();
  const targetPlates = (state.viewMode === 'plate' || isSinglePlate) ? [activePlateInfo] : asset.platesMeta;
  for (const plate of targetPlates) {
    for (const modName of plate.modules) {
      const m = asset.moduleMeta?.[modName];
      if (!m) continue;
      const li = document.createElement('li');
      li.className = `check-item ${m.support?.enable ? 'status-warn' : 'status-pass'}`;
      const strong = document.createElement('strong');
      strong.textContent = isSinglePlate
        ? `${m.label}（${m.orientationLabel}）`
        : `P${plate.id} · ${m.label}（${m.orientationLabel}）`;
      const tag = document.createElement('span');
      tag.className = `plan-tag${m.support?.enable ? ' support' : ''}`;
      tag.textContent = m.support?.enable ? '树状支撑' : '免支撑';
      strong.append(tag);

      const span = document.createElement('span');
      const sz = m.sizeMm ? `${m.sizeMm[0]}×${m.sizeMm[1]}×${m.sizeMm[2]} mm` : '';
      const supText = m.support?.label || (m.support?.enable ? '树状支撑（仅热床 30°）' : '免支撑');
      const brimText = m.brim?.label || '无需 Brim';
      span.textContent = `${sz} · ${supText} · ${brimText}。${m.note || ''}`;
      li.append(strong, span);
      list.append(li);
    }
  }
}

function buildPrintBedGroup({ bedSizeMm = [180, 180], plateModules = [], showPrimeTower = false }) {
  const [bedW, bedD] = bedSizeMm;
  const bedGrp = new THREE.Group();

  // Textured dark-slate PEI build plate top sitting exactly at Y = 0
  const plateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(bedW, 2.4, bedD),
    new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.78, metalness: 0.12 }),
  );
  plateMesh.position.set(0, -1.25, 0);
  bedGrp.add(plateMesh);

  // Subtle 10mm Bambu bed grid
  const grid = new THREE.GridHelper(bedW, Math.round(bedW / 10), 0x4b525e, 0x363b44);
  grid.position.y = 0.04;
  bedGrp.add(grid);

  // Front build-plate edge indicator bar (+Z = front)
  const frontBar = new THREE.Mesh(
    new THREE.BoxGeometry(bedW * 0.42, 0.2, 2.2),
    new THREE.MeshBasicMaterial({ color: 0xc6f836 }),
  );
  frontBar.position.set(0, 0.08, bedD / 2 - 2.2);
  bedGrp.add(frontBar);

  // Support-zone & brim footprints under each module on this plate
  const seen = new Set();
  for (const mod of plateModules) {
    if (!mod || seen.has(mod.moduleName)) continue;
    seen.add(mod.moduleName);
    const [bx, by] = mod.bedPos || [bedW / 2, bedD / 2];
    const [sx, sy] = mod.sizeMm || [30, 30];
    // Bed Three.js mapping: x = bx - bedW/2, z = -(by - bedD/2) because rotateX(-PI/2) maps +Y -> -Z!
    const px = bx - bedW / 2;
    const pz = -(by - bedD / 2);

    if (mod.brim?.width > 0) {
      const brimPad = new THREE.Mesh(
        new THREE.PlaneGeometry(sx + mod.brim.width * 2, sy + mod.brim.width * 2),
        new THREE.MeshBasicMaterial({ color: 0x9aa4b2, transparent: true, opacity: 0.16, depthWrite: false }),
      );
      brimPad.rotation.x = -Math.PI / 2;
      brimPad.position.set(px, 0.08, pz);
      bedGrp.add(brimPad);
    }

    if (mod.support?.enable) {
      const supPad = new THREE.Mesh(
        new THREE.PlaneGeometry(sx * 0.84, sy * 0.84),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.24, depthWrite: false }),
      );
      supPad.rotation.x = -Math.PI / 2;
      supPad.position.set(px, 0.11, pz);
      bedGrp.add(supPad);
    }
  }

  // Optional AMS Prime Tower footprint at rear-right corner (150, 150) -> x=+60, z=-60
  if (showPrimeTower) {
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(35, 18, 35),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    tower.position.set(bedW / 2 - 26, 9, -(bedD / 2 - 26));
    bedGrp.add(tower);
    const towerEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(35, 18, 35)),
      new THREE.LineBasicMaterial({ color: 0xc6f836, transparent: true, opacity: 0.45 }),
    );
    towerEdges.position.copy(tower.position);
    bedGrp.add(towerEdges);
  }

  return bedGrp;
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

function mountSceneParts({ parts, plateParts, report, title, specNote }) {
  clearGroup(contentGroup);
  $('shell-title').textContent = title;
  $('shell-spec-note').textContent = specNote;
  $('uploaded-preset').hidden = !state.uploaded;
  $('shell-clear-upload').hidden = !state.uploaded;

  const isPlateView = state.viewMode === 'plate';
  const hasPlateLayout = Boolean(plateParts && plateParts[1]?.length);
  const hasTwoPlates = Boolean(plateParts && plateParts[1]?.length && plateParts[2]?.length);
  $('plate-switcher').hidden = !(isPlateView && hasTwoPlates);
  ground.visible = !isPlateView;

  for (const btn of document.querySelectorAll('#preset-switch button')) {
    const active = state.uploaded
      ? btn.dataset.preset === 'uploaded'
      : btn.dataset.preset === state.config.preset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  state.currentReport = report;
  renderReport(report);
  renderPrintPlan(state.blenderAsset);

  const isXray = state.viewMode === 'xray';
  const isExploded = state.viewMode === 'exploded';
  const isMono = state.printMode === 'monochrome';

  if (isPlateView) {
    let activeList;
    if (hasPlateLayout) {
      activeList = (hasTwoPlates ? plateParts[state.activePlate] : plateParts[1]) || plateParts[1];
    } else {
      // Lay parametric or uploaded single-plate shell flat on 180x180 bed at Z=0
      activeList = parts.map(p => {
        const g = orientGeometryForPrint(p.geometry, { orientation: 'back-down' });
        g.rotateX(-Math.PI / 2);
        g.computeVertexNormals();
        return { ...p, geometry: g, bedPos: [90, 90], sizeMm: [60, 60, 40], support: { enable: false }, brim: { width: 0 } };
      });
    }

    const bedGrp = buildPrintBedGroup({
      bedSizeMm: state.blenderAsset?.bedSizeMm || [180, 180],
      plateModules: activeList,
      showPrimeTower: hasTwoPlates && state.printMode === 'multicolor',
    });
    contentGroup.add(bedGrp);

    for (const part of activeList) {
      const displayGeo = hasPlateLayout ? part.geometry.clone() : part.geometry;
      const mat = makePartMaterial(part, false, isMono);
      const mesh = new THREE.Mesh(displayGeo, mat);
      contentGroup.add(mesh);
      if (isMono || activeList.length === 1) {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(displayGeo, 30),
          new THREE.LineBasicMaterial({ color: 0x151714, transparent: true, opacity: 0.1 }),
        );
        contentGroup.add(edges);
      }
    }
  } else {
    const refGroup = buildReferenceK151Group({ showKeepOut: isXray });
    contentGroup.add(refGroup);

    for (const part of parts) {
      const displayGeo = part.geometry.clone();
      const mat = makePartMaterial(part, isXray, isMono);
      const mesh = new THREE.Mesh(displayGeo, mat);
      if (isExploded && Array.isArray(part.explode)) {
        mesh.position.set(part.explode[0], part.explode[1], part.explode[2]);
      }
      contentGroup.add(mesh);

      if (isXray || isMono || parts.length === 1) {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(displayGeo, 30),
          new THREE.LineBasicMaterial({ color: 0x151714, transparent: true, opacity: isXray ? 0.16 : isMono ? 0.1 : 0.08 }),
        );
        edges.position.copy(mesh.position);
        contentGroup.add(edges);
      }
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
    const clonedPlateParts = state.uploaded.plateParts
      ? { 1: state.uploaded.plateParts[1].map(p => ({ ...p, geometry: p.geometry.clone() })) }
      : null;
    const report = state.uploaded.report;
    state.currentAssembly = { parts: clonedParts, plateParts: clonedPlateParts };
    mountSceneParts({
      parts: clonedParts,
      plateParts: clonedPlateParts,
      report,
      title: state.uploaded.name,
      specNote: report.kind === 'bed-layout'
        ? `已导入 ${report.moduleCount} 件热床摆盘模型 · 水密与 180×180 热床边界已体检`
        : '已导入外部模型 · 水密、接口避让与 LEGO 定位孔已估算体检，可切至干涉透视复核',
    });
    return;
  }

  if (isBlenderExo01Active()) {
    try {
      const loaded = await loadBlenderExo01(state.printMode);
      if (seq !== state.renderSeq) {
        loaded.parts.forEach(p => p.geometry.dispose());
        Object.values(loaded.plateParts).forEach(list => list.forEach(p => p.geometry.dispose()));
        return;
      }
      state.blenderAsset = loaded;
      state.currentAssembly = { parts: loaded.parts, plateParts: loaded.plateParts };
      const plateInfo = loaded.platesMeta?.length === 1
        ? loaded.platesMeta[0]
        : loaded.platesMeta?.find(p => p.id === state.activePlate);
      const hasSup = plateInfo?.id === 1;
      const note = state.viewMode === 'plate' && plateInfo
        ? `${plateInfo.name} · ${plateInfo.supportSummary}${hasSup ? '（橙色底框标示树状支撑区域）' : ''}`
        : state.printMode === 'monochrome'
          ? 'Blender 实模 · 单色一盘 6 件（内置逐件支撑与打印参数）· 机身 3 孔串锁头盔 + 前下巴 U 框 + 底座 4 乐高孔直插'
          : 'Blender 实模 · 3 色 18 件分 2 盘（AMS/分色）· 机身 3 孔串锁头盔 + 前下巴 U 框 + 底座 4 乐高孔直插';
      mountSceneParts({
        parts: loaded.parts,
        plateParts: loaded.plateParts,
        report: loaded.headValidation,
        title: SHELL_PRESETS['exo-01'].name,
        specNote: note,
      });
      return;
    } catch {
      if (seq !== state.renderSeq) return;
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
  for (const id of ['assembled', 'exploded', 'xray', 'plate']) {
    const btn = $('stage-' + id);
    if (!btn) continue;
    const active = id === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  resetCamera();
  rebuildScene();
}

for (const id of ['assembled', 'exploded', 'xray', 'plate']) {
  $('stage-' + id)?.addEventListener('click', () => setViewMode(id));
}

for (const btn of document.querySelectorAll('#plate-switcher button')) {
  btn.addEventListener('click', () => {
    const next = Number(btn.dataset.plate) === 2 ? 2 : 1;
    if (next === state.activePlate) return;
    state.activePlate = next;
    syncFormFromConfig();
    rebuildScene();
  });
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
$('quick-exploded')?.addEventListener('click', () => setViewMode('exploded'));
$('quick-plate')?.addEventListener('click', () => setViewMode('plate'));
$('quick-upload-xray')?.addEventListener('click', () => setViewMode('xray'));
$('quick-upload-plate')?.addEventListener('click', () => setViewMode('plate'));
$('sidebar-download-3mf')?.addEventListener('click', () => $('download-3mf')?.click());
$('sidebar-download-p1')?.addEventListener('click', () => $('download-plate1')?.click());
$('sidebar-download-p2')?.addEventListener('click', () => $('download-plate2')?.click());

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

    const report = validateUploadedShell(rawParts);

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

    let plateParts = null;
    if (report.kind === 'bed-layout') {
      const fits180 = box.min.x >= -0.5 && box.min.y >= -0.5 && box.max.x <= 180.5 && box.max.y <= 180.5;
      const bedCx = fits180 ? 90 : center.x;
      const bedCy = fits180 ? 90 : center.y;
      const minZ = Math.abs(box.min.z) < 0.25 ? 0 : box.min.z;
      plateParts = {
        1: rawParts.map(p => {
          const g = p.geometry.clone();
          g.translate(-bedCx, -bedCy, -minZ);
          g.rotateX(-Math.PI / 2);
          g.computeVertexNormals();
          return { ...p, geometry: g, bedPos: [90, 90], sizeMm: [30, 30, 30], support: { enable: false }, brim: { width: 0 } };
        }),
      };
    }

    rawParts.forEach(p => {
      p.geometry.dispose();
      p.localGeometry?.dispose();
    });

    disposeUploaded(state.uploaded);
    state.uploaded = { name: file.name, parts: centeredParts, plateParts, report };
    const topo = report.topology;
    const summaryEl = $('upload-summary');
    if (summaryEl) {
      const kindLabel = report.kind === 'bed-layout'
        ? `${report.moduleCount} 件热床摆盘`
        : '单件模型';
      summaryEl.textContent = `${kindLabel}（${report.boundsMm.x}×${report.boundsMm.y}×${report.boundsMm.z} mm）· ${topo.nonManifoldEdges} 非流形边 / ${topo.openEdges} 开放边 / ${topo.floatingIslands} 浮空 · 约 ${report.estimatedWeightG} g`;
    }
    syncFormFromConfig();
    if (report.kind === 'bed-layout') {
      setViewMode('plate');
    } else if (state.viewMode === 'plate') {
      setViewMode('assembled');
    } else {
      rebuildScene();
    }
  } catch (error) {
    $('shell-upload-error').textContent = error.message || '模型解析失败。';
    $('shell-upload-error').hidden = false;
  }
});

$('shell-clear-upload').addEventListener('click', () => {
  disposeUploaded(state.uploaded);
  state.uploaded = null;
  state.config = normalizeShellConfig({ preset: 'exo-01' });
  syncFormFromConfig();
  if (state.viewMode !== 'assembled') {
    setViewMode('assembled');
  } else {
    rebuildScene();
  }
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

$('download-plate1').addEventListener('click', () => {
  const pf = state.blenderAsset?.plateFiles?.[1];
  if (pf?.bytes) triggerDownload(pf.bytes, pf.fileName, 'model/3mf');
});

$('download-plate2').addEventListener('click', () => {
  const pf = state.blenderAsset?.plateFiles?.[2];
  if (pf?.bytes) triggerDownload(pf.bytes, pf.fileName, 'model/3mf');
});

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
const urlView = searchParams.get('view');
if (urlView === 'plate' || urlView === 'exploded' || urlView === 'xray') {
  state.viewMode = urlView;
  for (const id of ['assembled', 'exploded', 'xray', 'plate']) {
    const btn = $('stage-' + id);
    if (!btn) continue;
    const active = id === state.viewMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  resetCamera();
}

syncFormFromConfig();
rebuildScene();
