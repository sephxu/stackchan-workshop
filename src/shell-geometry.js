import * as THREE from 'three';
import { K151_SPECS, SHELL_MODES } from './shell-spec.js';

export const SHELL_DEFAULTS = Object.freeze({
  preset: 'cat-slipon',
  mode: 'slip-on', // 'slip-on' | 'replacement'
  accessory: 'cat-ears', // 'none' | 'cat-ears' | 'owl-crest' | 'mecha-fins' | 'round-ears'
  wallThicknessMm: 2.0,
  clearanceMm: 0.4,
  accessoryHeightMm: 15.0,
  topTouchCutout: true,
  sideIoCutout: true,
  backGroveCutout: true,
  legoRetentionPins: true,
  visorBrim: false,
  color: '#eef0ea',
});

export const SHELL_PRESETS = Object.freeze({
  'cat-slipon': Object.freeze({
    id: 'cat-slipon',
    name: '猫耳套壳',
    mode: 'slip-on',
    accessory: 'cat-ears',
    wallThicknessMm: 2.0,
    clearanceMm: 0.4,
    accessoryHeightMm: 15.5,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: true,
    visorBrim: false,
    color: '#f4f2ec',
  }),
  'owl-crest': Object.freeze({
    id: 'owl-crest',
    name: '略懂鸮羽冠',
    mode: 'slip-on',
    accessory: 'owl-crest',
    wallThicknessMm: 2.0,
    clearanceMm: 0.4,
    accessoryHeightMm: 16.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: true,
    visorBrim: true,
    color: '#d8e0c8',
  }),
  'mecha-replace': Object.freeze({
    id: 'mecha-replace',
    name: '机甲替换壳',
    mode: 'replacement',
    accessory: 'mecha-fins',
    wallThicknessMm: 2.4,
    clearanceMm: 0.25,
    accessoryHeightMm: 18.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: false,
    visorBrim: true,
    color: '#343942',
  }),
  'capsule-replace': Object.freeze({
    id: 'capsule-replace',
    name: '圆润替换壳',
    mode: 'replacement',
    accessory: 'round-ears',
    wallThicknessMm: 2.2,
    clearanceMm: 0.25,
    accessoryHeightMm: 13.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: false,
    visorBrim: false,
    color: '#e5dcd1',
  }),
});

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeShellConfig(input = {}) {
  const preset = SHELL_PRESETS[input.preset] ?? SHELL_PRESETS['cat-slipon'];
  const merged = { ...SHELL_DEFAULTS, ...preset, ...input };
  const mode = SHELL_MODES[merged.mode] ? merged.mode : 'slip-on';
  const accessory = ['none', 'cat-ears', 'owl-crest', 'mecha-fins', 'round-ears'].includes(merged.accessory)
    ? merged.accessory
    : 'none';
  return {
    preset: SHELL_PRESETS[merged.preset] ? merged.preset : 'custom',
    mode,
    accessory,
    wallThicknessMm: clamp(merged.wallThicknessMm, 1.4, 4.0, 2.0),
    clearanceMm: clamp(merged.clearanceMm, 0.15, 1.0, mode === 'slip-on' ? 0.4 : 0.25),
    accessoryHeightMm: clamp(merged.accessoryHeightMm, 6.0, 28.0, 15.0),
    topTouchCutout: Boolean(merged.topTouchCutout),
    sideIoCutout: Boolean(merged.sideIoCutout),
    backGroveCutout: Boolean(merged.backGroveCutout),
    legoRetentionPins: mode === 'slip-on' && Boolean(merged.legoRetentionPins),
    visorBrim: Boolean(merged.visorBrim),
    color: typeof merged.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(merged.color) ? merged.color : SHELL_DEFAULTS.color,
  };
}

// Merge multiple non-indexed or indexed BufferGeometries into a single clean non-indexed BufferGeometry.
export function mergeGeometries(geometries) {
  const clean = [];
  let totalVerts = 0;
  for (const raw of geometries) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    const pos = g.getAttribute('position');
    if (!pos || pos.count < 3) continue;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    clean.push(g);
    totalVerts += pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of clean) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    positions.set(pos.array, offset);
    normals.set(norm.array, offset);
    offset += pos.count * 3;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function boxPart(sx, sy, sz, x, y, z) {
  if (sx <= 0.05 || sy <= 0.05 || sz <= 0.05) return null;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function extrudeProfile(points, depth, { bevel = 0.6, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const b = Math.min(bevel, depth * 0.25);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.5, depth - b * 2),
    bevelEnabled: b > 0.05,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 16,
  });
  g.center();
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// Compute inner cavity & outer envelope dimensions in Three.js coordinates (X=width, Y=height, Z=depth, +Z is front).
export function computeShellEnvelope(rawConfig = {}) {
  const cfg = normalizeShellConfig(rawConfig);
  const isSlipOn = cfg.mode === 'slip-on';
  const baseW = isSlipOn ? K151_SPECS.headMm.width : K151_SPECS.mainBodyStlMm.width;
  const baseH = isSlipOn ? K151_SPECS.headMm.height : K151_SPECS.mainBodyStlMm.height;
  const baseD = isSlipOn ? K151_SPECS.headMm.depth : K151_SPECS.mainBodyStlMm.depth;

  const w = cfg.wallThicknessMm;
  const c = cfg.clearanceMm;

  const innerW = isSlipOn ? baseW + c * 2 : baseW - w * 2 + c;
  const innerH = isSlipOn ? baseH + c * 2 : baseH - w * 2 + c;
  const innerD = isSlipOn ? baseD + c : baseD - w;

  const outerW = isSlipOn ? innerW + w * 2 : baseW;
  const outerH = isSlipOn ? innerH + w * 2 : baseH;
  const outerD = isSlipOn ? innerD + w : baseD;

  // Front Z plane in simulator head coordinates:
  // CoreS3 front sits near +depth/2; for replacement mode the MainBody sits behind CoreS3.
  const centerZ = isSlipOn ? 0 : -K151_SPECS.coreS3FrontMm.depth * 0.5;
  const frontZ = centerZ + outerD / 2;
  const backZ = centerZ - outerD / 2;

  return {
    config: cfg,
    inner: { width: innerW, height: innerH, depth: innerD },
    outer: { width: outerW, height: outerH, depth: outerD },
    boundsZ: { backZ, frontZ, centerZ },
  };
}

// Build a clean, manifold-composed BufferGeometry in mm (Three.js Y-up, +Z front).
export function buildShellGeometry(rawConfig = {}) {
  const env = computeShellEnvelope(rawConfig);
  const cfg = env.config;
  const w = cfg.wallThicknessMm;
  const { width: ow, height: oh, depth: od } = env.outer;
  const { width: iw, height: ih } = env.inner;
  const { backZ, frontZ, centerZ } = env.boundsZ;
  const parts = [];

  const halfOW = ow / 2;
  const halfOH = oh / 2;
  const halfIW = iw / 2;
  const halfIH = ih / 2;

  // 1. Left wall (X = -halfOW .. -halfIW) with optional speaker ventilation slot
  const leftX = -(halfIW + w / 2);
  if (cfg.sideIoCutout) {
    // Upper strip (also hosts LEGO pin area) & lower strip & front/back pillars around speaker cutout
    const spkBottom = -14;
    const spkTop = 4;
    const spkBack = centerZ - 14;
    const spkFront = centerZ + 10;
    parts.push(boxPart(w, halfOH - spkTop, od, leftX, (halfOH + spkTop) / 2, centerZ));
    parts.push(boxPart(w, spkBottom - (-halfOH), od, leftX, (spkBottom - halfOH) / 2, centerZ));
    parts.push(boxPart(w, spkTop - spkBottom, spkBack - backZ, leftX, (spkTop + spkBottom) / 2, (spkBack + backZ) / 2));
    parts.push(boxPart(w, spkTop - spkBottom, frontZ - spkFront, leftX, (spkTop + spkBottom) / 2, (frontZ + spkFront) / 2));
  } else {
    parts.push(boxPart(w, oh, od, leftX, 0, centerZ));
  }

  // 2. Right wall (X = +halfIW .. +halfOW) with mandatory IO cutout (power button, USB-C, microSD)
  const rightX = halfIW + w / 2;
  if (cfg.sideIoCutout) {
    const ioBottom = -16;
    const ioTop = 10;
    const ioBack = centerZ - 6;
    const ioFront = frontZ - 4;
    parts.push(boxPart(w, halfOH - ioTop, od, rightX, (halfOH + ioTop) / 2, centerZ));
    parts.push(boxPart(w, ioBottom - (-halfOH), od, rightX, (ioBottom - halfOH) / 2, centerZ));
    parts.push(boxPart(w, ioTop - ioBottom, ioBack - backZ, rightX, (ioTop + ioBottom) / 2, (ioBack + backZ) / 2));
    parts.push(boxPart(w, ioTop - ioBottom, frontZ - ioFront, rightX, (ioTop + ioBottom) / 2, (frontZ + ioFront) / 2));
  } else {
    parts.push(boxPart(w, oh, od, rightX, 0, centerZ));
  }

  // 3. Top plate (Y = +halfIH .. +halfOH) with optional 32mm touch-pad window
  const topY = halfIH + w / 2;
  if (cfg.topTouchCutout) {
    const cutW = K151_SPECS.topTouchPadMm.width;
    const sideW = Math.max(3, (iw - cutW) / 2);
    const frontRail = Math.min(8, od * 0.16);
    const backRail = Math.min(8, od * 0.16);
    const cutD = od - frontRail - backRail;
    parts.push(boxPart(iw, w, frontRail, 0, topY, frontZ - frontRail / 2));
    parts.push(boxPart(iw, w, backRail, 0, topY, backZ + backRail / 2));
    parts.push(boxPart(sideW, w, cutD, -(iw / 2 - sideW / 2), topY, centerZ));
    parts.push(boxPart(sideW, w, cutD, +(iw / 2 - sideW / 2), topY, centerZ));
  } else {
    // Thin capacitive-friendly top lid (capped at 1.4mm in touch zone if slip-on)
    const lidT = cfg.mode === 'slip-on' ? Math.min(w, 1.4) : w;
    parts.push(boxPart(iw, lidT, od, 0, halfIH + lidT / 2, centerZ));
  }

  // 4. Back plate (Z = backZ .. backZ + w) with Grove & base USB-C lower clearance window
  const backCenterZ = backZ + w / 2;
  if (cfg.backGroveCutout) {
    const cutTopY = -8;
    const cutW = Math.min(iw - 8, 38);
    const pillarW = (iw - cutW) / 2;
    parts.push(boxPart(iw, halfIH - cutTopY, w, 0, (halfIH + cutTopY) / 2, backCenterZ));
    parts.push(boxPart(pillarW, cutTopY - (-halfIH), w, -(iw / 2 - pillarW / 2), (cutTopY - halfIH) / 2, backCenterZ));
    parts.push(boxPart(pillarW, cutTopY - (-halfIH), w, +(iw / 2 - pillarW / 2), (cutTopY - halfIH) / 2, backCenterZ));
  } else {
    parts.push(boxPart(iw, ih, w, 0, 0, backCenterZ));
  }

  // 5. Front retention bezel (for slip-on) or CoreS3 mating flange (for replacement)
  const bezelDepth = cfg.mode === 'slip-on' ? Math.max(w, 2.2) : 2.6;
  const bezelZ = frontZ - bezelDepth / 2;
  const sideBezel = cfg.mode === 'slip-on' ? 3.2 : 2.8;
  const topBezel = cfg.mode === 'slip-on' ? 3.4 : 3.0;
  const bottomBezel = cfg.mode === 'slip-on' ? 2.6 : 2.8;
  // Leaves full 47mm+ front screen + GC0308 camera & sensor opening unobstructed
  parts.push(boxPart(iw, topBezel, bezelDepth, 0, halfIH - topBezel / 2, bezelZ));
  parts.push(boxPart(iw, bottomBezel, bezelDepth, 0, -halfIH + bottomBezel / 2, bezelZ));
  const midH = ih - topBezel - bottomBezel;
  parts.push(boxPart(sideBezel, midH, bezelDepth, -halfIW + sideBezel / 2, (bottomBezel - topBezel) / 2, bezelZ));
  parts.push(boxPart(sideBezel, midH, bezelDepth, halfIW - sideBezel / 2, (bottomBezel - topBezel) / 2, bezelZ));

  // 6. Bottom retention rails (left & right edges only, keeping center 42mm completely open for neck + Y-axis 5-85 deg pitch)
  const railW = 4.2;
  const botY = -(halfIH + w / 2);
  parts.push(boxPart(railW, w, od - 8, -halfIW + railW / 2, botY, centerZ + 1));
  parts.push(boxPart(railW, w, od - 8, halfIW - railW / 2, botY, centerZ + 1));

  // 7. Internal LEGO retention pins (slip-on mode) at official K151 hole coordinates
  if (cfg.legoRetentionPins) {
    const pinR = K151_SPECS.legoHolesMm.pinDiameter / 2;
    const pinLen = 2.4;
    const pinY = halfIH - K151_SPECS.legoHolesMm.fromTop;
    const pinZCenter = backZ + w + K151_SPECS.legoHolesMm.fromBack;
    for (const side of [-1, 1]) {
      for (const offset of [0, K151_SPECS.legoHolesMm.pitch]) {
        const pin = new THREE.CylinderGeometry(pinR, pinR * 0.94, pinLen, 16);
        pin.rotateZ(Math.PI / 2);
        pin.translate(side * (halfIW - pinLen / 2 + 0.1), pinY, pinZCenter + offset);
        parts.push(pin);
      }
    }
  }

  // 8. Replacement mode internal CoreS3 guide ribs & servo clearance side bosses
  if (cfg.mode === 'replacement') {
    for (const side of [-1, 1]) {
      parts.push(boxPart(2.2, 18, 12, side * (halfIW - 1.1), 0, centerZ - 4));
      // External armor chamfers on side cheeks
      parts.push(boxPart(1.6, 32, od - 12, side * (halfOW + 0.8), 0, centerZ - 1));
    }
  }

  // 9. Optional visor brim above screen (does not block camera/sensors below screen)
  if (cfg.visorBrim) {
    const brimDepth = 5.5;
    parts.push(boxPart(ow - 4, 2.4, brimDepth, 0, halfOH - 1.2, frontZ + brimDepth / 2 - 0.5));
  }

  // 10. Top / side character accessories
  const accH = cfg.accessoryHeightMm;
  const mountY = halfOH - 0.8; // Slight overlap into top wall for watertight union in slicer
  const earZ = centerZ + 4;

  if (cfg.accessory === 'cat-ears') {
    for (const side of [-1, 1]) {
      const ear = extrudeProfile(
        [
          [-9.5, 0],
          [9.5, 0],
          [side * 2.5, accH],
        ],
        7.5,
        {
          bevel: 1.1,
          x: side * (halfOW - 12),
          y: mountY + accH * 0.45,
          z: earZ,
          rz: -side * 0.14,
        },
      );
      parts.push(ear);
    }
  } else if (cfg.accessory === 'owl-crest') {
    // Asymmetric owl ear tufts inspired by 略懂鸮
    const leftTuft = extrudeProfile(
      [
        [-8, 0],
        [7, 0],
        [3, accH * 0.65],
        [-5, accH],
      ],
      6.8,
      { bevel: 0.9, x: -(halfOW - 10), y: mountY + accH * 0.46, z: earZ + 3, rz: 0.18 },
    );
    const rightTuft = extrudeProfile(
      [
        [-7, 0],
        [8, 0],
        [6, accH * 0.88],
        [-2, accH * 0.55],
      ],
      6.8,
      { bevel: 0.9, x: +(halfOW - 10), y: mountY + accH * 0.42, z: earZ + 3, rz: -0.22 },
    );
    // Feather ridge bridge
    parts.push(leftTuft, rightTuft, boxPart(ow - 14, 2.4, 5.5, 0, halfOH + 0.8, earZ + 3));
  } else if (cfg.accessory === 'mecha-fins') {
    // Swept dual mecha side fins + central crest
    for (const side of [-1, 1]) {
      const fin = extrudeProfile(
        [
          [0, -6],
          [8, -6],
          [4, accH],
          [-2, accH * 0.82],
        ],
        3.6,
        {
          bevel: 0.5,
          x: side * (halfOW + 1.4),
          y: halfOH * 0.55,
          z: centerZ - 4,
          ry: Math.PI / 2,
          rz: -side * 0.12,
        },
      );
      parts.push(fin);
    }
    const crest = extrudeProfile(
      [
        [-10, 0],
        [10, 0],
        [6, accH * 0.52],
        [-6, accH * 0.52],
      ],
      4.5,
      { bevel: 0.6, x: 0, y: mountY + accH * 0.25, z: frontZ - 7 },
    );
    parts.push(crest);
  } else if (cfg.accessory === 'round-ears') {
    const r = Math.min(11, accH * 0.72);
    for (const side of [-1, 1]) {
      const ear = new THREE.CylinderGeometry(r, r, 6.2, 24);
      ear.rotateX(Math.PI / 2);
      ear.translate(side * (halfOW - 11), mountY + r * 0.68, earZ);
      parts.push(ear);
    }
  }

  const geometry = mergeGeometries(parts);
  return { geometry, envelope: env };
}

// Build a visual reference group of the official M5Stack K151 StackChan (not exported to STL/3MF).
export function buildReferenceK151Group({ showKeepOut = false } = {}) {
  const group = new THREE.Group();
  group.name = 'k151-reference';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.52, metalness: 0.05 });
  const frontMat = new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.48, metalness: 0.08 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.2, metalness: 0.1 });
  const touchMat = new THREE.MeshStandardMaterial({ color: 0x4b535e, roughness: 0.45 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x7e848d, roughness: 0.58 });

  // MainBody (54 x 54 x 46.7)
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.mainBodyStlMm.width, K151_SPECS.mainBodyStlMm.height, K151_SPECS.mainBodyStlMm.depth),
    bodyMat,
  );
  mainBody.position.set(0, 0, -K151_SPECS.coreS3FrontMm.depth / 2);
  group.add(mainBody);

  // CoreS3 front module (54 x 54 x 14.8)
  const coreS3 = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.coreS3FrontMm.width, K151_SPECS.coreS3FrontMm.height, K151_SPECS.coreS3FrontMm.depth),
    frontMat,
  );
  coreS3.position.set(0, 0, K151_SPECS.headMm.depth / 2 - K151_SPECS.coreS3FrontMm.depth / 2);
  group.add(coreS3);

  // 2.0" IPS screen
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(K151_SPECS.screenOpeningMm.width, K151_SPECS.screenOpeningMm.height),
    screenMat,
  );
  screen.position.set(0, K151_SPECS.screenOpeningMm.centerYOffset, K151_SPECS.headMm.depth / 2 + 0.15);
  group.add(screen);

  // Front camera dot
  const cam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0x0b0d10 }));
  cam.rotation.x = Math.PI / 2;
  cam.position.set(0, K151_SPECS.cameraSensorZoneMm.centerYOffset, K151_SPECS.headMm.depth / 2 + 0.15);
  group.add(cam);

  // Top 32mm touch pad marker
  const touchPad = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.topTouchPadMm.width, 0.4, K151_SPECS.topTouchPadMm.depth),
    touchMat,
  );
  touchPad.position.set(0, K151_SPECS.headMm.height / 2 + 0.15, 0);
  group.add(touchPad);

  // 3 LEGO holes per side
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.7 });
  const holeY = K151_SPECS.headMm.height / 2 - K151_SPECS.legoHolesMm.fromTop;
  const backEdgeZ = -K151_SPECS.headMm.depth / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(K151_SPECS.legoHolesMm.diameter / 2, K151_SPECS.legoHolesMm.diameter / 2, 0.6, 16),
        holeMat,
      );
      hole.rotation.z = Math.PI / 2;
      hole.position.set(
        side * (K151_SPECS.headMm.width / 2 + 0.1),
        holeY,
        backEdgeZ + K151_SPECS.legoHolesMm.fromBack + i * K151_SPECS.legoHolesMm.pitch,
      );
      group.add(hole);
    }
  }

  // Neck + Base (overall height 70.5mm: head top +27, base bottom -43.5)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, K151_SPECS.neckClearanceMm.height, 20), baseMat);
  neck.position.set(0, -K151_SPECS.headMm.height / 2 - K151_SPECS.neckClearanceMm.height / 2, -2);
  group.add(neck);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.baseMm.width, K151_SPECS.baseMm.footHeight, K151_SPECS.baseMm.depth),
    baseMat,
  );
  base.position.set(0, -K151_SPECS.headMm.height / 2 - K151_SPECS.neckClearanceMm.height - K151_SPECS.baseMm.footHeight / 2, -2);
  group.add(base);

  if (showKeepOut) {
    const keepOutMat = new THREE.MeshBasicMaterial({
      color: 0xe64a19,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    // Neck pitch envelope
    const neckZone = new THREE.Mesh(new THREE.BoxGeometry(40, 12, 42), keepOutMat);
    neckZone.position.set(0, -K151_SPECS.headMm.height / 2 - 4, -2);
    group.add(neckZone);
    // Top touch keep-out
    const topZone = new THREE.Mesh(new THREE.BoxGeometry(32, 4, 42), keepOutMat);
    topZone.position.set(0, K151_SPECS.headMm.height / 2 + 2.5, 0);
    group.add(topZone);
    // Right IO keep-out
    const ioZone = new THREE.Mesh(new THREE.BoxGeometry(5, 26, 28), keepOutMat);
    ioZone.position.set(K151_SPECS.headMm.width / 2 + 2.5, -3, 12);
    group.add(ioZone);
  }

  return group;
}
