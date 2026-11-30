import * as THREE from 'three';
import { K151_SPECS } from './shell-spec.js';
import { buildExo01AssemblyParts, EXO01_COLORS } from './shell-exo01.js';
import { grokFrame, eyeContour } from '../mods/grok/grok-geometry.js';

export const SHELL_DEFAULTS = Object.freeze({
  preset: 'cat-slipon',
  mode: 'slip-on',
  accessory: 'cat-ears', // 'cat-ears' | 'owl-crest' | 'retro-tv' | 'bear-headphones' | 'none'
  wallThicknessMm: 2.0,
  clearanceMm: 0.4,
  cornerRadiusMm: 5.2,
  accessoryHeightMm: 16.0,
  topTouchCutout: true,
  sideIoCutout: true,
  backGroveCutout: true,
  legoRetentionPins: true,
  visorBrim: false,
  color: '#f4f2ec',
});

export const SHELL_PRESETS = Object.freeze({
  'exo-01': Object.freeze({
    id: 'exo-01',
    name: 'EXO-01 机甲外骨骼',
    mode: 'slip-on',
    accessory: 'exo-01',
    wallThicknessMm: 2.0,
    clearanceMm: 0.4,
    cornerRadiusMm: 4.5,
    accessoryHeightMm: 16.5,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    openBack: true,
    legoRetentionPins: true,
    visorBrim: false,
    color: EXO01_COLORS.armor,
  }),
  'cat-slipon': Object.freeze({
    id: 'cat-slipon',
    name: '猫耳套壳',
    mode: 'slip-on',
    accessory: 'cat-ears',
    wallThicknessMm: 2.0,
    clearanceMm: 0.4,
    cornerRadiusMm: 5.5,
    accessoryHeightMm: 16.5,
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
    cornerRadiusMm: 5.0,
    accessoryHeightMm: 17.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: true,
    visorBrim: true,
    color: '#d8e0c8',
  }),
  'retro-tv': Object.freeze({
    id: 'retro-tv',
    name: '复古小电视',
    mode: 'slip-on',
    accessory: 'retro-tv',
    wallThicknessMm: 2.2,
    clearanceMm: 0.4,
    cornerRadiusMm: 6.0,
    accessoryHeightMm: 18.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: true,
    visorBrim: true,
    color: '#e5dcd1',
  }),
  'bear-headphones': Object.freeze({
    id: 'bear-headphones',
    name: '圆耳耳机壳',
    mode: 'slip-on',
    accessory: 'bear-headphones',
    wallThicknessMm: 2.0,
    clearanceMm: 0.4,
    cornerRadiusMm: 6.0,
    accessoryHeightMm: 14.0,
    topTouchCutout: true,
    sideIoCutout: true,
    backGroveCutout: true,
    legoRetentionPins: true,
    visorBrim: false,
    color: '#343942',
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
  const validAccessories = ['none', 'exo-01', 'cat-ears', 'owl-crest', 'retro-tv', 'bear-headphones'];
  return {
    preset: SHELL_PRESETS[merged.preset] ? merged.preset : 'custom',
    mode: 'slip-on',
    accessory: validAccessories.includes(merged.accessory) ? merged.accessory : 'cat-ears',
    wallThicknessMm: clamp(merged.wallThicknessMm, 1.6, 3.4, 2.0),
    clearanceMm: clamp(merged.clearanceMm, 0.2, 0.8, 0.4),
    cornerRadiusMm: clamp(merged.cornerRadiusMm, 3.0, 7.5, 5.2),
    accessoryHeightMm: clamp(merged.accessoryHeightMm, 8.0, 26.0, 16.0),
    topTouchCutout: Boolean(merged.topTouchCutout),
    sideIoCutout: Boolean(merged.sideIoCutout),
    backGroveCutout: Boolean(merged.backGroveCutout),
    legoRetentionPins: Boolean(merged.legoRetentionPins),
    visorBrim: Boolean(merged.visorBrim),
    color: typeof merged.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(merged.color) ? merged.color : SHELL_DEFAULTS.color,
  };
}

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

function roundedRectShape(w, h, r) {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw - 0.5, hh - 0.5);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function roundedRectPath(w, h, r, cx = 0, cy = 0) {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw - 0.3, hh - 0.3);
  const p = new THREE.Path();
  p.moveTo(cx - hw + cr, cy - hh);
  p.lineTo(cx + hw - cr, cy - hh);
  p.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + cr);
  p.lineTo(cx + hw, cy + hh - cr);
  p.quadraticCurveTo(cx + hw, cy + hh, cx + hw - cr, cy + hh);
  p.lineTo(cx - hw + cr, cy + hh);
  p.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - cr);
  p.lineTo(cx - hw, cy - hh + cr);
  p.quadraticCurveTo(cx - hw, cy - hh, cx - hw + cr, cy - hh);
  return p;
}

function extrudeRingZ({ outerW, outerH, outerR, innerW, innerH, innerR, zStart, zEnd, bevel = 0.45 }) {
  const depth = zEnd - zStart;
  if (depth <= 0.4) return null;
  const b = Math.min(bevel, depth * 0.2);
  const shape = roundedRectShape(outerW, outerH, outerR);
  shape.holes.push(roundedRectPath(innerW, innerH, innerR));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.2, depth - b * 2),
    bevelEnabled: b > 0.05,
    bevelThickness: b,
    bevelSize: Math.min(b, 0.35),
    bevelSegments: 2,
    curveSegments: 14,
  });
  g.translate(0, 0, zStart + b);
  return g;
}

// Extrude a rounded U-shell (open on bottom for neck clearance, open on top for touch cutout if requested).
function extrudeOpenBandZ({
  outerW, outerH, outerR, innerW, innerH, innerR,
  zStart, zEnd,
  openBottomW = 42,
  openTopW = 0,
  openSides = false,
  sideOpenYMin = -21,
  sideOpenYMax = 19.5,
}) {
  const depth = zEnd - zStart;
  if (depth <= 0.4) return null;
  const hw = outerW / 2;
  const hh = outerH / 2;
  const ihw = innerW / 2;
  const ihh = innerH / 2;
  const wall = hw - ihw;
  const parts = [];

  // Build clean rounded corner profiles or strips depending on which sides are open.
  if (!openSides && openTopW === 0) {
    // Full rounded ring except bottom neck cutout: use top + left + right rounded U-shape
    const shape = new THREE.Shape();
    const bw = openBottomW / 2;
    const or = Math.min(outerR, hw - 1, hh - 1);
    const ir = Math.min(innerR, ihw - 1, ihh - 1);

    // Outer boundary clockwise from bottom-left neck edge
    shape.moveTo(-bw, -hh);
    shape.lineTo(-hw + or, -hh);
    shape.quadraticCurveTo(-hw, -hh, -hw, -hh + or);
    shape.lineTo(-hw, hh - or);
    shape.quadraticCurveTo(-hw, hh, -hw + or, hh);
    shape.lineTo(hw - or, hh);
    shape.quadraticCurveTo(hw, hh, hw, hh - or);
    shape.lineTo(hw, -hh + or);
    shape.quadraticCurveTo(hw, -hh, hw - or, -hh);
    shape.lineTo(bw, -hh);
    // Step up to inner boundary counter-clockwise
    shape.lineTo(bw, -ihh);
    shape.lineTo(ihw - ir, -ihh);
    shape.quadraticCurveTo(ihw, -ihh, ihw, -ihh + ir);
    shape.lineTo(ihw, ihh - ir);
    shape.quadraticCurveTo(ihw, ihh, ihw - ir, ihh);
    shape.lineTo(-ihw + ir, ihh);
    shape.quadraticCurveTo(-ihw, ihh, -ihw, ihh - ir);
    shape.lineTo(-ihw, -ihh + ir);
    shape.quadraticCurveTo(-ihw, -ihh, -ihw + ir, -ihh);
    shape.lineTo(-bw, -ihh);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 14,
    });
    g.translate(0, 0, zStart);
    return [g];
  }

  // Side-open or top-open band: split cleanly into left & right C-brackets (and top bridges if not openTopW)
  const bw = openBottomW / 2;
  const tw = openTopW > 0 ? openTopW / 2 : 0;
  const or = Math.min(outerR, hw - 1, hh - 1);
  const ir = Math.min(innerR, ihw - 1, ihh - 1);

  if (!openSides) {
    // Left & right C-brackets wrapping from bottom-neck rail around side wall to top-touch rail
    for (const side of [-1, 1]) {
      const s = new THREE.Shape();
      const sgn = side;
      s.moveTo(sgn * bw, -hh);
      s.lineTo(sgn * (hw - or), -hh);
      s.quadraticCurveTo(sgn * hw, -hh, sgn * hw, -hh + or);
      s.lineTo(sgn * hw, hh - or);
      s.quadraticCurveTo(sgn * hw, hh, sgn * (hw - or), hh);
      s.lineTo(sgn * tw, hh);
      s.lineTo(sgn * tw, ihh);
      s.lineTo(sgn * (ihw - ir), ihh);
      s.quadraticCurveTo(sgn * ihw, ihh, sgn * ihw, ihh - ir);
      s.lineTo(sgn * ihw, -ihh + ir);
      s.quadraticCurveTo(sgn * ihw, -ihh, sgn * (ihw - ir), -ihh);
      s.lineTo(sgn * bw, -ihh);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
      g.translate(0, 0, zStart);
      parts.push(g);
    }
    return parts;
  }

  // Front CoreS3 band with COMPLETE side IO clearance:
  // Upper rounded corner caps (above sideOpenYMax) + lower corner caps (below sideOpenYMin),
  // leaving the entire side band [sideOpenYMin, sideOpenYMax] 100% open for power button, USB-C, PIN header & speaker!
  const topDropY = Math.max(sideOpenYMax, ihh - 7.0);
  const botRiseY = Math.min(sideOpenYMin, -ihh + 6.0);

  for (const side of [-1, 1]) {
    // Upper corner arch
    const upper = new THREE.Shape();
    upper.moveTo(side * hw, topDropY);
    upper.lineTo(side * hw, hh - or);
    upper.quadraticCurveTo(side * hw, hh, side * (hw - or), hh);
    upper.lineTo(side * tw, hh);
    upper.lineTo(side * tw, ihh);
    upper.lineTo(side * (ihw - ir), ihh);
    upper.quadraticCurveTo(side * ihw, ihh, side * ihw, ihh - ir);
    upper.lineTo(side * ihw, topDropY);
    upper.closePath();
    const ug = new THREE.ExtrudeGeometry(upper, { depth, bevelEnabled: false, curveSegments: 14 });
    ug.translate(0, 0, zStart);
    parts.push(ug);

    // Lower corner arch
    const lower = new THREE.Shape();
    lower.moveTo(side * bw, -hh);
    lower.lineTo(side * (hw - or), -hh);
    lower.quadraticCurveTo(side * hw, -hh, side * hw, -hh + or);
    lower.lineTo(side * hw, botRiseY);
    lower.lineTo(side * ihw, botRiseY);
    lower.lineTo(side * ihw, -ihh + ir);
    lower.quadraticCurveTo(side * ihw, -ihh, side * (ihw - ir), -ihh);
    lower.lineTo(side * bw, -ihh);
    lower.closePath();
    const lg = new THREE.ExtrudeGeometry(lower, { depth, bevelEnabled: false, curveSegments: 14 });
    lg.translate(0, 0, zStart);
    parts.push(lg);
  }

  // If top is not cut out in this band, add the top bridge connecting left & right upper arches
  if (openTopW === 0) {
    const bridge = new THREE.BoxGeometry(wall * 0.1 + 1, wall, depth);
    bridge.dispose();
  }
  return parts;
}

function extrudeProfile(points, depth, { bevel = 0.7, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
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
    bevelSegments: 3,
    curveSegments: 18,
  });
  g.center();
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function boxPart(sx, sy, sz, x, y, z) {
  if (sx <= 0.05 || sy <= 0.05 || sz <= 0.05) return null;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

export function computeShellEnvelope(rawConfig = {}) {
  const cfg = normalizeShellConfig(rawConfig);
  const w = cfg.wallThicknessMm;
  const c = cfg.clearanceMm;
  const innerW = K151_SPECS.headMm.width + c * 2;
  const innerH = K151_SPECS.headMm.height + c * 2;
  const innerD = K151_SPECS.headMm.depth + c;
  const outerW = innerW + w * 2;
  const outerH = innerH + w * 2;
  const outerD = innerD + w;
  const frontZ = K151_SPECS.headMm.depth / 2 + 0.3;
  const backZ = frontZ - outerD;
  const centerZ = (frontZ + backZ) / 2;

  return {
    config: cfg,
    inner: { width: innerW, height: innerH, depth: innerD },
    outer: { width: outerW, height: outerH, depth: outerD },
    boundsZ: { backZ, frontZ, centerZ },
  };
}

// Build full multi-part, multi-color shell assembly (supports modular backless EXO-01 + boots and classic slip-on shells).
export function buildShellAssembly(rawConfig = {}) {
  const env = computeShellEnvelope(rawConfig);
  const cfg = env.config;

  // EXO-01 is a pure modular open-back armor set (Helmet + Left/Right Side Armor + Cheeks + Base Boots)
  // that clips directly onto K151's native body & LEGO holes without any rear back-plate blocking tilt!
  if (cfg.accessory === 'exo-01') {
    const parts = buildExo01AssemblyParts({
      clearanceMm: cfg.clearanceMm,
      accH: cfg.accessoryHeightMm,
      armorColor: cfg.color,
      legoRetentionPins: cfg.legoRetentionPins,
      topTouchCutout: cfg.topTouchCutout,
    });
    const headParts = parts.filter(p => p.group === 'head');
    const headGeometry = mergeGeometries(headParts.map(p => p.geometry));
    const geometry = mergeGeometries(parts.map(p => p.geometry));
    return { parts, headParts, headGeometry, geometry, envelope: env };
  }

  const built = buildSingleShellBody(rawConfig);
  const parts = [{
    id: 'main-shell',
    name: `StackChan-K151-${cfg.preset}`,
    group: 'head',
    color: cfg.color,
    materialName: 'Main-Shell',
    explode: [0, 12, 0],
    geometry: built.geometry.clone(),
  }];
  return {
    parts,
    headParts: parts,
    headGeometry: built.geometry.clone(),
    geometry: built.geometry,
    envelope: built.envelope,
  };
}

// Build a rounded, slip-on K151 shell with full front-side IO clearance (power button, USB-C, PIN header, speaker).
export function buildShellGeometry(rawConfig = {}) {
  const cfg = normalizeShellConfig(rawConfig);
  if (cfg.accessory === 'exo-01') {
    const assembly = buildShellAssembly(rawConfig);
    assembly.parts.forEach(p => p.geometry.dispose());
    assembly.geometry.dispose();
    // Return headGeometry for head-load & side-IO validation
    return { geometry: assembly.headGeometry, envelope: assembly.envelope };
  }
  return buildSingleShellBody(rawConfig);
}

function buildSingleShellBody(rawConfig = {}) {
  const env = computeShellEnvelope(rawConfig);
  const cfg = env.config;
  const w = cfg.wallThicknessMm;
  const { width: ow, height: oh } = env.outer;
  const { width: iw, height: ih } = env.inner;
  const { backZ, frontZ, centerZ } = env.boundsZ;
  const outerR = cfg.cornerRadiusMm;
  const innerR = Math.max(2.5, outerR - w * 0.65);
  const parts = [];

  // Key Z planes along depth:
  // backZ .. backPlateEnd: rear plate with rounded Grove/USB-C lower opening
  // backPlateEnd .. rearBandEnd: rear MainBody band (solid sides with LEGO pins, top rail + 32mm touch cutout)
  // rearBandEnd .. frontBezelStart: front CoreS3 band (Z >= 14.5mm) with FULL side IO open channel!
  // frontBezelStart .. frontZ: rounded front retaining lip framing screen & camera without touching side IO
  const backPlateEnd = backZ + w;
  const backTopBridgeEnd = backPlateEnd + 7.0;
  const coreSeamZ = K151_SPECS.coreS3SideIoMm.zMin - 0.5; // +14.5 mm (safely behind CoreS3 side IO)
  const frontBezelDepth = 2.6;
  const frontBezelStart = frontZ - frontBezelDepth;
  const touchCutW = cfg.topTouchCutout ? K151_SPECS.topTouchPadMm.width : 0;

  // 1. Optional rear plate (skipped when backGroveCutout + openBack so tilt never collides)
  if (!cfg.backGroveCutout) {
    const shape = roundedRectShape(ow, oh, outerR);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: w,
      bevelEnabled: true,
      bevelThickness: 0.4,
      bevelSize: 0.35,
      bevelSegments: 2,
      curveSegments: 14,
    });
    g.translate(0, 0, backZ);
    parts.push(g);
  }

  // 2. Rear top-bridge band (backPlateEnd .. backTopBridgeEnd): closed top rail behind touch pad
  parts.push(...extrudeOpenBandZ({
    outerW: ow, outerH: oh, outerR,
    innerW: iw, innerH: ih, innerR,
    zStart: backPlateEnd, zEnd: backTopBridgeEnd,
    openBottomW: 42, openTopW: 0, openSides: false,
  }));

  // 3. MainBody mid-rear band (backTopBridgeEnd .. coreSeamZ):
  //    Solid left/right walls (hosting LEGO pins) + optional 32mm top touch window + bottom neck opening
  parts.push(...extrudeOpenBandZ({
    outerW: ow, outerH: oh, outerR,
    innerW: iw, innerH: ih, innerR,
    zStart: backTopBridgeEnd, zEnd: coreSeamZ,
    openBottomW: 42, openTopW: touchCutW, openSides: false,
  }));

  // 4. Front CoreS3 band (coreSeamZ .. frontBezelStart):
  //    When sideIoCutout is enabled, BOTH left (speaker) & right (power button / USB-C / PIN header)
  //    are completely open across the entire 15mm CoreS3 side zone!
  parts.push(...extrudeOpenBandZ({
    outerW: ow, outerH: oh, outerR,
    innerW: iw, innerH: ih, innerR,
    zStart: coreSeamZ, zEnd: frontBezelStart,
    openBottomW: 42,
    openTopW: touchCutW,
    openSides: cfg.sideIoCutout,
    sideOpenYMin: K151_SPECS.coreS3SideIoMm.clearYMin,
    sideOpenYMax: K151_SPECS.coreS3SideIoMm.clearYMax,
  }));

  // 5. Front top/bottom rounded retaining bezel (frontBezelStart .. frontZ):
  //    Retains the shell against CoreS3 front face while keeping side IO completely open!
  if (cfg.sideIoCutout) {
    // Top front lip + bottom front lip (does not drop down over side IO!)
    const lipH = 3.2;
    const lipW = ow - 6.0;
    const topLip = new THREE.ExtrudeGeometry(roundedRectShape(lipW, lipH + w, 2.2), {
      depth: frontBezelDepth, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.3, bevelSegments: 2, curveSegments: 10,
    });
    topLip.translate(0, oh / 2 - (lipH + w) / 2, frontBezelStart);
    parts.push(topLip);

    // Bottom left & right corner retaining tabs (center open for neck)
    for (const side of [-1, 1]) {
      const tab = boxPart(10.5, lipH + w * 0.6, frontBezelDepth, side * (ow / 2 - 5.25), -oh / 2 + (lipH + w * 0.6) / 2, frontBezelStart + frontBezelDepth / 2);
      parts.push(tab);
    }
  } else {
    parts.push(extrudeRingZ({
      outerW: ow, outerH: oh, outerR,
      innerW: iw - 5.2, innerH: ih - 5.2, innerR: 2.5,
      zStart: frontBezelStart, zEnd: frontZ,
    }));
  }

  // 6. Internal LEGO retention pins in the MainBody rear zone (Z around -14..-6 mm, safely behind CoreS3)
  if (cfg.legoRetentionPins) {
    const pinR = K151_SPECS.legoHolesMm.pinDiameter / 2;
    const pinLen = 2.4;
    const pinY = ih / 2 - K151_SPECS.legoHolesMm.fromTop;
    const pinZBase = -K151_SPECS.headMm.depth / 2 + K151_SPECS.legoHolesMm.fromBack;
    for (const side of [-1, 1]) {
      for (const offset of [0, K151_SPECS.legoHolesMm.pitch]) {
        const pin = new THREE.CylinderGeometry(pinR, pinR * 0.94, pinLen, 16);
        pin.rotateZ(Math.PI / 2);
        pin.translate(side * (iw / 2 - pinLen / 2 + 0.1), pinY, pinZBase + offset);
        parts.push(pin);
      }
    }
  }

  // 7. Optional visor brim above screen (never blocks camera/sensors below screen)
  if (cfg.visorBrim) {
    const brimDepth = 5.5;
    const brim = new THREE.ExtrudeGeometry(roundedRectShape(ow - 4, 2.6, 1.2), {
      depth: brimDepth, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.35, bevelSegments: 2, curveSegments: 10,
    });
    brim.translate(0, oh / 2 - 1.3, frontZ - 1.0);
    parts.push(brim);
  }

  // 8. Sculpted character accessories (mounted on top side rails, clear of 32mm center touch window!)
  const halfOW = ow / 2;
  const halfOH = oh / 2;
  const accH = cfg.accessoryHeightMm;
  const mountY = halfOH - 0.8;
  const earZ = centerZ - 4; // Seated over the solid MainBody rear section

  if (cfg.accessory === 'cat-ears') {
    for (const side of [-1, 1]) {
      // Outer cat ear silhouette
      const outerEar = extrudeProfile(
        [
          [-9.5, 0],
          [9.5, 0],
          [side * 3.0, accH],
          [-side * 1.5, accH * 0.92],
        ],
        8.0,
        {
          bevel: 1.2,
          x: side * (halfOW - 10.5),
          y: mountY + accH * 0.44,
          z: earZ,
          rz: -side * 0.15,
        },
      );
      // Raised inner-ear rim accent on the front face
      const innerAccent = extrudeProfile(
        [
          [-5.0, 1.5],
          [5.0, 1.5],
          [side * 1.4, accH * 0.66],
        ],
        2.0,
        {
          bevel: 0.4,
          x: side * (halfOW - 10.5),
          y: mountY + accH * 0.42,
          z: earZ + 3.4,
          rz: -side * 0.15,
        },
      );
      parts.push(outerEar, innerAccent);
    }
  } else if (cfg.accessory === 'owl-crest') {
    // Layered asymmetric owl ear tufts
    const leftMain = extrudeProfile(
      [
        [-8.5, 0],
        [7.0, 0],
        [3.5, accH * 0.68],
        [-5.5, accH],
      ],
      7.2,
      { bevel: 1.0, x: -(halfOW - 9.5), y: mountY + accH * 0.46, z: earZ + 2, rz: 0.18 },
    );
    const leftSub = extrudeProfile(
      [
        [-5.5, 0],
        [4.5, 0],
        [-2.5, accH * 0.65],
      ],
      5.0,
      { bevel: 0.7, x: -(halfOW - 6.0), y: mountY + accH * 0.36, z: earZ + 5.5, rz: 0.34 },
    );
    const rightMain = extrudeProfile(
      [
        [-7.0, 0],
        [8.5, 0],
        [6.0, accH * 0.88],
        [-2.5, accH * 0.56],
      ],
      7.2,
      { bevel: 1.0, x: +(halfOW - 9.5), y: mountY + accH * 0.42, z: earZ + 2, rz: -0.22 },
    );
    const rightSub = extrudeProfile(
      [
        [-4.5, 0],
        [5.5, 0],
        [2.5, accH * 0.62],
      ],
      5.0,
      { bevel: 0.7, x: +(halfOW - 6.0), y: mountY + accH * 0.34, z: earZ + 5.5, rz: -0.36 },
    );
    // Rear feather bridge (behind the 32mm touch window!)
    const rearBridge = boxPart(ow - 12, 2.8, 5.5, 0, halfOH + 0.6, backPlateEnd + 3.5);
    parts.push(leftMain, leftSub, rightMain, rightSub, rearBridge);
  } else if (cfg.accessory === 'retro-tv') {
    // Retro rabbit-ear antennas mounted on the rear top rail (clear of 32mm touch pad)
    const antZ = backPlateEnd + 4.0;
    const baseHub = new THREE.CylinderGeometry(7.0, 8.2, 3.2, 20);
    baseHub.translate(0, halfOH + 1.2, antZ);
    parts.push(baseHub);
    for (const side of [-1, 1]) {
      const rod = new THREE.CylinderGeometry(1.3, 1.6, accH, 12);
      rod.translate(0, accH / 2, 0);
      rod.rotateZ(-side * 0.42);
      rod.translate(side * 3.2, halfOH + 2.0, antZ);
      parts.push(rod);

      const tip = new THREE.SphereGeometry(2.6, 16, 12);
      tip.translate(
        side * (3.2 + Math.sin(0.42) * accH),
        halfOH + 2.0 + Math.cos(0.42) * accH,
        antZ,
      );
      parts.push(tip);

      // Decorative vintage speaker ribs on rear MainBody side walls (behind CoreS3 IO!)
      for (let i = 0; i < 3; i++) {
        parts.push(boxPart(1.4, 2.2, 18.0, side * (halfOW + 0.5), -10 + i * 5.0, centerZ - 11));
      }
    }
  } else if (cfg.accessory === 'bear-headphones') {
    // Round bear ears + sleek headphone earcups mounted strictly on rear MainBody sides (clear of CoreS3 side IO!)
    const r = Math.min(10.5, accH * 0.72);
    for (const side of [-1, 1]) {
      const ear = new THREE.CylinderGeometry(r, r, 6.4, 24);
      ear.rotateX(Math.PI / 2);
      ear.translate(side * (halfOW - 10), mountY + r * 0.66, earZ);
      parts.push(ear);

      // Headphone cup on rear side wall (Z centered at -6mm, well behind CoreS3 IO at Z >= +15mm)
      const cup = new THREE.CylinderGeometry(11.0, 12.2, 4.2, 24);
      cup.rotateZ(Math.PI / 2);
      cup.translate(side * (halfOW + 1.8), -2, -6);
      parts.push(cup);
    }
  }

  const geometry = mergeGeometries(parts);
  return { geometry, envelope: env };
}

function drawContour(ctx, contour) {
  ctx.beginPath();
  for (const [op, ...pts] of contour) {
    if (op === 'M') ctx.moveTo(pts[0], pts[1]);
    else if (op === 'L') ctx.lineTo(pts[0], pts[1]);
    else if (op === 'C') ctx.bezierCurveTo(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5]);
    else if (op === 'Z') ctx.closePath();
  }
  ctx.fill();
}

function createGrokScreenTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 640, 480);

  // Render authentic Grok Bot looking up-right using the MOD's spherical-gaze vector geometry
  const frame = grokFrame('idle', 0, 0, { x: 0.78, y: -0.62 });
  ctx.save();
  ctx.scale(2, 2);
  ctx.translate(160, 120);
  ctx.scale(1.06, 1.06);
  ctx.translate(-160, -132);
  ctx.fillStyle = '#000000';
  drawContour(ctx, frame.body);
  ctx.fillStyle = '#ffffff';
  for (const eye of frame.eyes) {
    drawContour(ctx, eyeContour(eye));
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// High-clarity K151 StackChan reference model with explicit CoreS3 side IO (power button, USB-C, PIN header),
// right speaker grille, top 32mm touch pad, 3x LEGO holes and bottom neck clearance.
export function buildReferenceK151Group({ showKeepOut = false } = {}) {
  const group = new THREE.Group();
  group.name = 'k151-reference';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc8c2b7, roughness: 0.56, metalness: 0.04 });
  const frontMat = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.42, metalness: 0.08 });
  const screenTex = createGrokScreenTexture();
  const screenMat = screenTex
    ? new THREE.MeshBasicMaterial({ map: screenTex })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const touchMat = new THREE.MeshStandardMaterial({ color: 0x454c56, roughness: 0.48 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x858b94, roughness: 0.58 });
  const portMat = new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.3, metalness: 0.6 });
  const btnMat = new THREE.MeshStandardMaterial({ color: 0xe64a19, roughness: 0.45 });
  const pinMat = new THREE.MeshStandardMaterial({ color: 0x2b7a4b, roughness: 0.5 });

  // MainBody (54 x 54 x 46.7)
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.mainBodyStlMm.width, K151_SPECS.mainBodyStlMm.height, K151_SPECS.mainBodyStlMm.depth),
    bodyMat,
  );
  mainBody.position.set(0, 0, -K151_SPECS.coreS3FrontMm.depth / 2);
  group.add(mainBody);

  // CoreS3 front module (54 x 54 x 14.8)
  const coreZCenter = K151_SPECS.headMm.depth / 2 - K151_SPECS.coreS3FrontMm.depth / 2;
  const coreS3 = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.coreS3FrontMm.width, K151_SPECS.coreS3FrontMm.height, K151_SPECS.coreS3FrontMm.depth),
    frontMat,
  );
  coreS3.position.set(0, 0, coreZCenter);
  group.add(coreS3);

  // 2.0" IPS screen + front camera
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(K151_SPECS.screenOpeningMm.width, K151_SPECS.screenOpeningMm.height),
    screenMat,
  );
  screen.position.set(0, K151_SPECS.screenOpeningMm.centerYOffset, K151_SPECS.headMm.depth / 2 + 0.15);
  group.add(screen);

  const cam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0x0b0d10 }));
  cam.rotation.x = Math.PI / 2;
  cam.position.set(0, K151_SPECS.cameraSensorZoneMm.centerYOffset, K151_SPECS.headMm.depth / 2 + 0.15);
  group.add(cam);

  // CoreS3 LEFT SIDE (-X, when facing screen): Power button, USB-C port, PIN/Grove header
  const leftX = -K151_SPECS.headMm.width / 2 - 0.25;
  const powerBtn = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4.2, 2.4), btnMat);
  powerBtn.position.set(leftX, K151_SPECS.coreS3SideIoMm.powerButtonY, coreZCenter + 1.0);
  group.add(powerBtn);

  const usbC = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9.0, 3.4), portMat);
  usbC.position.set(leftX, K151_SPECS.coreS3SideIoMm.usbCY, coreZCenter + 0.5);
  group.add(usbC);

  const pinHeader = new THREE.Mesh(new THREE.BoxGeometry(0.9, 12.0, 5.2), pinMat);
  pinHeader.position.set(leftX, K151_SPECS.coreS3SideIoMm.pinHeaderY, coreZCenter);
  group.add(pinHeader);

  // CoreS3 RIGHT SIDE (+X, when facing screen): M5 speaker dot grille
  const rightX = K151_SPECS.headMm.width / 2 + 0.15;
  const spkPanel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 24.0, 8.0), touchMat);
  spkPanel.position.set(rightX, -2.0, coreZCenter);
  group.add(spkPanel);

  // Top 32mm touch pad marker
  const touchPad = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.topTouchPadMm.width, 0.4, K151_SPECS.topTouchPadMm.depth),
    touchMat,
  );
  touchPad.position.set(0, K151_SPECS.headMm.height / 2 + 0.15, 0);
  group.add(touchPad);

  // Back dual Grove ports + base USB-C
  const backZ = -K151_SPECS.headMm.depth / 2 - 0.2;
  for (const gx of [-11, 11]) {
    const grove = new THREE.Mesh(new THREE.BoxGeometry(10.0, 5.5, 0.8), portMat);
    grove.position.set(gx, -18.0, backZ);
    group.add(grove);
  }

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

  // Neck + Base (with verified 4 vertical corner LEGO Technic through-holes)
  const baseZCenter = K151_SPECS.baseMm.centerZOffset ?? -3.3;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, K151_SPECS.neckClearanceMm.height, 20), baseMat);
  neck.position.set(0, -K151_SPECS.headMm.height / 2 - K151_SPECS.neckClearanceMm.height / 2, baseZCenter);
  group.add(neck);

  const baseYCenter = -K151_SPECS.headMm.height / 2 - K151_SPECS.neckClearanceMm.height - K151_SPECS.baseMm.footHeight / 2;
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(K151_SPECS.baseMm.width, K151_SPECS.baseMm.footHeight, K151_SPECS.baseMm.depth),
    baseMat,
  );
  base.position.set(0, baseYCenter, baseZCenter);
  group.add(base);

  for (const bx of K151_SPECS.baseLegoHolesMm.xOffsets) {
    for (const bz of K151_SPECS.baseLegoHolesMm.zOffsets) {
      const bHole = new THREE.Mesh(
        new THREE.CylinderGeometry(K151_SPECS.baseLegoHolesMm.diameter / 2, K151_SPECS.baseLegoHolesMm.diameter / 2, K151_SPECS.baseMm.footHeight + 0.3, 16),
        holeMat,
      );
      bHole.position.set(bx, baseYCenter, baseZCenter + bz);
      group.add(bHole);
    }
  }

  if (showKeepOut) {
    const keepOutMat = new THREE.MeshBasicMaterial({
      color: 0xe64a19,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    // Left CoreS3 IO keep-out (power button + USB-C + PIN header, -X side when facing screen)
    const ioZone = new THREE.Mesh(new THREE.BoxGeometry(8, 38, 15.5), keepOutMat);
    ioZone.position.set(-K151_SPECS.headMm.width / 2 - 4, -1, coreZCenter);
    group.add(ioZone);
    // Right CoreS3 speaker keep-out (+X side when facing screen)
    const spkZone = new THREE.Mesh(new THREE.BoxGeometry(6, 30, 14), keepOutMat);
    spkZone.position.set(K151_SPECS.headMm.width / 2 + 3, -2, coreZCenter);
    group.add(spkZone);
    // Top touch keep-out
    const topZone = new THREE.Mesh(new THREE.BoxGeometry(32, 4, 42), keepOutMat);
    topZone.position.set(0, K151_SPECS.headMm.height / 2 + 2.5, 0);
    group.add(topZone);
    // Neck pitch envelope
    const neckZone = new THREE.Mesh(new THREE.BoxGeometry(40, 12, 42), keepOutMat);
    neckZone.position.set(0, -K151_SPECS.headMm.height / 2 - 4, -2);
    group.add(neckZone);
  }

  return group;
}
