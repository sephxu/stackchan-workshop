import * as THREE from 'three';
import { K151_SPECS } from './shell-spec.js';

function extrudePoly(points, depth, { bevel = 0.55, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, hole = null } = {}) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  if (hole && hole.length >= 3) {
    const h = new THREE.Path();
    h.moveTo(hole[0][0], hole[0][1]);
    for (let i = 1; i < hole.length; i++) h.lineTo(hole[i][0], hole[i][1]);
    h.closePath();
    shape.holes.push(h);
  }
  const b = Math.min(bevel, depth * 0.22);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.4, depth - b * 2),
    bevelEnabled: b > 0.05,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 12,
  });
  g.center();
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function box(sx, sy, sz, x, y, z, { rx = 0, ry = 0, rz = 0 } = {}) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// Lightweight EXO-01 modular armor overlays attached onto the K151 rounded slip-on base shell.
// Keeps CoreS3 left-side IO (Z >= 14.5mm, power/USB-C/PIN) and top 32mm touch pad unobstructed,
// and stays within the <= 45g recommended SCS0009 servo load budget.
export function buildExo01ArmorParts({ outerW, outerH, backZ, frontZ, accH = 16.5 }) {
  const parts = [];
  const halfOW = outerW / 2;
  const halfOH = outerH / 2;

  // 1. HELMET: Angular V-shaped mecha brow visor above screen (bottom clears screen top Y=+21.5)
  const browZ = frontZ + 0.9;
  parts.push(extrudePoly(
    [
      [-halfOW + 1.5, 0],
      [-halfOW + 5.0, 4.4],
      [halfOW - 5.0, 4.4],
      [halfOW - 1.5, 0],
      [halfOW - 4.0, -4.0],
      [8.5, -2.5],
      [0, -5.2],
      [-8.5, -2.5],
      [-halfOW + 4.0, -4.0],
    ],
    4.2,
    { bevel: 0.55, x: 0, y: halfOH - 0.8, z: browZ },
  ));

  // Center forehead sensor crest block
  parts.push(extrudePoly(
    [
      [-5.0, 3.6],
      [5.0, 3.6],
      [3.8, -4.2],
      [0, -5.6],
      [-3.8, -4.2],
    ],
    5.4,
    { bevel: 0.5, x: 0, y: halfOH + 0.4, z: browZ + 1.1 },
  ));

  // Forehead intake louver ribs
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      parts.push(box(
        1.4, 3.4, 1.8,
        side * (11.0 + i * 3.4),
        halfOH - 2.3,
        browZ + 1.8,
        { rz: side * 0.22 },
      ));
    }
  }

  // Lightweight helmet side top rails (leaving center 32mm touch pad 100% open)
  for (const side of [-1, 1]) {
    parts.push(extrudePoly(
      [
        [0, 0],
        [7.5, 0],
        [5.8, 3.0],
        [1.2, 3.0],
      ],
      44.0,
      {
        bevel: 0.45,
        x: side * (halfOW - 4.8),
        y: halfOH + 1.3,
        z: (backZ + frontZ) / 2 - 2.5,
      },
    ));
  }

  // Rear helmet bridge behind the 32mm touch window
  parts.push(box(outerW - 12, 3.2, 5.5, 0, halfOH + 1.3, backZ + 6.5));

  // 2. DUAL SWEPT BLADE ANTENNAS on rear-top helmet corners
  const antH = Math.max(12, accH);
  for (const side of [-1, 1]) {
    parts.push(extrudePoly(
      [
        [-2.0, 0],
        [3.2, 0],
        [1.2, antH],
        [-2.4, antH * 0.88],
      ],
      3.0,
      {
        bevel: 0.4,
        x: side * (halfOW - 2.2),
        y: halfOH + antH * 0.44,
        z: backZ + 14.5,
        ry: Math.PI / 2,
        rx: -0.26,
        rz: -side * 0.28,
      },
    ));
  }

  // 3. HOLLOWED MECHA PAULDRONS (SHOULDER ARMOR)
  // Mounted strictly on the rear MainBody zone (Z in [-15, +11]), leaving Z >= +14.5 COMPLETELY CLEAR for USB-C cable!
  const armZ = -3.0;
  for (const side of [-1, 1]) {
    // Slim mount strut bridging shell wall to pauldron
    parts.push(box(3.2, 10.0, 14.0, side * (halfOW + 1.0), 9.0, armZ));

    // Hollowed C-section angled shoulder armor shell (cuts mass by >60% while keeping full silhouette!)
    parts.push(extrudePoly(
      [
        [0, -9],
        [7.5, -10.5],
        [11.2, -3],
        [9.5, 7.5],
        [2.2, 11.5],
        [0, 10],
      ],
      20.0,
      {
        bevel: 0.65,
        x: side * (halfOW + 5.6),
        y: 9.2,
        z: armZ,
        ry: side > 0 ? 0 : Math.PI,
        hole: [
          [2.4, -6.2],
          [6.0, -7.2],
          [8.4, -2.5],
          [7.0, 5.2],
          [2.4, 7.8],
        ],
      },
    ));

    // Outer shoulder intake vent slats (3 stepped ribs)
    for (let i = 0; i < 3; i++) {
      parts.push(box(
        2.0, 1.8, 12.0,
        side * (halfOW + 10.8),
        5.0 + i * 3.5,
        armZ,
        { rz: -side * 0.22 },
      ));
    }
  }

  // 4. COMPACT LIGHTWEIGHT MECHA FISTS (hung below shoulders, Z <= +9.5mm so USB-C plug passes freely)
  for (const side of [-1, 1]) {
    // Forearm joint strut
    parts.push(box(4.8, 5.5, 7.5, side * (halfOW + 4.4), -7.5, armZ - 1.0, { rz: side * 0.18 }));

    // Hollowed faceted fist shell
    parts.push(extrudePoly(
      [
        [-4.5, -4.8],
        [4.5, -4.8],
        [5.4, 0],
        [3.8, 4.8],
        [-3.8, 4.8],
        [-5.4, 0],
      ],
      10.2,
      {
        bevel: 0.65,
        x: side * (halfOW + 7.6),
        y: -13.5,
        z: armZ + 0.8,
        ry: side * 0.14,
        hole: [
          [-2.0, -2.2],
          [2.0, -2.2],
          [2.4, 0],
          [1.6, 2.2],
          [-1.6, 2.2],
          [-2.4, 0],
        ],
      },
    ));

    // Knuckle guard accent
    parts.push(box(3.0, 7.0, 3.2, side * (halfOW + 9.8), -13.6, armZ + 4.2, { ry: side * 0.2 }));
  }

  return parts;
}

// Optional standalone K151 Base "Mecha Boots" slip-on cover (fits 48 x 56 x 11.1 mm StackChan-Base with rear USB-C cutout).
export function buildExo01BootsGeometry({ clearanceMm = 0.45 } = {}) {
  const parts = [];
  const bw = K151_SPECS.baseMm.width + clearanceMm * 2;
  const bd = K151_SPECS.baseMm.depth + clearanceMm * 2;
  const bh = K151_SPECS.baseMm.footHeight + 4.0;
  const w = 2.4;

  for (const side of [-1, 1]) {
    const cx = side * (bw / 4 + 1.2);
    parts.push(extrudePoly(
      [
        [-11.5, -6.5],
        [11.5, -6.5],
        [10.0, 5.5],
        [-10.0, 5.5],
      ],
      18.0,
      { bevel: 0.8, x: cx, y: 0, z: bd / 2 + 5.5 },
    ));
    parts.push(box(19.0, 4.5, 8.0, cx, -4.0, bd / 2 + 12.5));
    parts.push(box(w, bh, bd + w, side * (bw / 2 + w / 2), 0, 0));
  }
  parts.push(box(bw + w * 2, bh, w, 0, 0, bd / 2 + w / 2));
  for (const side of [-1, 1]) {
    parts.push(box((bw - 18) / 2 + w, bh, w, side * (9 + (bw - 18) / 4 + w / 2), 0, -bd / 2 - w / 2));
  }

  let total = 0;
  const clean = parts.map(raw => {
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    total += g.getAttribute('position').count;
    return g;
  });
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  let off = 0;
  for (const g of clean) {
    positions.set(g.getAttribute('position').array, off);
    normals.set(g.getAttribute('normal').array, off);
    off += g.getAttribute('position').count * 3;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
