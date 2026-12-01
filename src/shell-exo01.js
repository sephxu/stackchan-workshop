import * as THREE from 'three';
import { K151_SPECS } from './shell-spec.js';

export const EXO01_COLORS = Object.freeze({
  armor: '#dfd7ca',    // Matte tactical warm sand
  frame: '#2e3238',    // Deep gunmetal inner frame & vents
  accent: '#c7f73a',   // Workshop neon lime accent strips
});

function mergeClean(geometries) {
  const clean = [];
  let total = 0;
  for (const raw of geometries) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    const pos = g.getAttribute('position');
    if (!pos || pos.count < 3) continue;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    clean.push(g);
    total += pos.count;
  }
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

// Create a closed faceted solid by lofting between two 2D polygons along local Z (ensures outward normals).
function loftQuads(backPoly, frontPoly, zBack, zFront, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const n = backPoly.length;
  // Ensure CCW winding in XY so front (+Z) normal points +Z and side walls point outward
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = frontPoly[i];
    const [x2, y2] = frontPoly[(i + 1) % n];
    area2 += x1 * y2 - x2 * y1;
  }
  const bp = area2 < 0 ? [...backPoly].reverse() : backPoly;
  const fp = area2 < 0 ? [...frontPoly].reverse() : frontPoly;

  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const backPts = bp.map(([px, py]) => [px, py, zBack]);
  const frontPts = fp.map(([px, py]) => [px, py, zFront]);

  for (let i = 1; i < n - 1; i++) pushTri(frontPts[0], frontPts[i], frontPts[i + 1]);
  for (let i = 1; i < n - 1; i++) pushTri(backPts[0], backPts[i + 1], backPts[i]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pushTri(backPts[i], backPts[j], frontPts[j]);
    pushTri(backPts[i], frontPts[j], frontPts[i]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.computeVertexNormals();
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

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
  const b = Math.min(bevel, depth * 0.25);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.3, depth - b * 2),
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

function mirrorX(poly) {
  return poly.map(([x, y]) => [-x, y]).reverse();
}

// High-fidelity modular EXO-01 armor designed directly from the concept sheet:
//   - OPEN BACK (no rear cover blocking Y-axis tilt or rear Grove/USB-C!)
//   - HELMET: chamfered top crown + open 32mm touch frame + arched V-brow + recessed dark vents +
//             trapezoidal gunmetal forehead crest with neon lime core + twin 25° swept blade antennas
//   - SIDE ARMOR (left & right): LEGO-pin mounted hollow pauldrons with 3-slat dark vents + lime slash +
//             articulated dark forearm & faceted mecha fists; left front 15mm left 100% open for power/USB-C/PIN
//   - CHEEKS: slim front-edge lower cheek armor tabs with vertical lime accents
//   - FOOT COVERS: chunky twin mecha boots wrapping K151 base (48x56x11.1mm), open at rear center for base USB-C
export function buildExo01AssemblyParts({
  clearanceMm = 0.4,
  accH = 16.5,
  armorColor = EXO01_COLORS.armor,
  legoRetentionPins = true,
  topTouchCutout = true,
} = {}) {
  const hw = K151_SPECS.headMm.width / 2 + clearanceMm;  // 27.4 mm (fits snugly around 54mm K151)
  const hh = K151_SPECS.headMm.height / 2 + clearanceMm; // 27.4 mm
  const frontZ = K151_SPECS.headMm.depth / 2;            // +30.75 mm
  const backZ = -K151_SPECS.headMm.depth / 2;            // -30.75 mm
  const midZ = 0;

  const helmetArmor = [];
  const helmetFrame = [];
  const helmetAccent = [];

  // =========================================================================
  // 1. HELMET (Modular top cap — NO back wall, clips onto top & upper-rear sides)
  // =========================================================================

  // 1a. Chamfered main top crown rails (left & right sloped armor flanking the open 32mm touch window)
  const crownDepthStart = backZ + 6.0; // Stops 6mm before back edge so tilt never hits rear cables
  const crownDepthEnd = frontZ - 2.0;
  const crownCenterZ = (crownDepthStart + crownDepthEnd) / 2;
  const crownLen = crownDepthEnd - crownDepthStart;

  for (const side of [-1, 1]) {
    const outerRailBack = [
      [16.2, 0.0],
      [hw + 2.8, 0.0],
      [hw + 2.8, 2.2],
      [hw - 0.6, 7.6],
      [16.8, 7.6],
    ];
    const outerRailFront = [
      [16.2, 0.0],
      [hw + 2.4, 0.0],
      [hw + 2.4, 1.8],
      [hw - 1.2, 6.8],
      [16.8, 6.8],
    ];
    helmetArmor.push(loftQuads(
      side > 0 ? outerRailBack : mirrorX(outerRailBack),
      side > 0 ? outerRailFront : mirrorX(outerRailFront),
      -crownLen / 2, crownLen / 2,
      { x: 0, y: hh, z: crownCenterZ },
    ));

    // Side temple armor skirt hugging upper-rear sides ONLY (Z strictly <= +13.5mm so front 15mm side IO is 100% clear!)
    const skirtBack = [
      [0, -10.5],
      [3.0, -9.2],
      [3.0, 2.5],
      [0, 2.5],
    ];
    const skirtFront = [
      [0, -9.0],
      [2.6, -7.8],
      [2.6, 2.5],
      [0, 2.5],
    ];
    helmetArmor.push(loftQuads(
      side > 0 ? skirtBack : mirrorX(skirtBack),
      side > 0 ? skirtFront : mirrorX(skirtFront),
      -17.0, 12.5,
      { x: side * hw, y: hh - 0.8, z: -2.0 },
    ));

    // 3 tiny dark angled temple vents on upper rear helmet sides (visible in hero 3/4 view!)
    for (let k = 0; k < 3; k++) {
      helmetFrame.push(box(1.2, 2.6, 1.2, side * (hw + 2.8), hh - 4.2, -13.5 + k * 3.0, { rx: 0.28 }));
    }

    // Internal LEGO upper pin on rear-most hole to anchor helmet without any back wall
    if (legoRetentionPins) {
      const pinR = K151_SPECS.legoHolesMm.pinDiameter / 2;
      const pin = new THREE.CylinderGeometry(pinR, pinR * 0.94, 2.4, 14);
      pin.rotateZ(Math.PI / 2);
      pin.translate(side * (hw - 1.1), hh - K151_SPECS.legoHolesMm.fromTop, backZ + K151_SPECS.legoHolesMm.fromBack);
      helmetArmor.push(pin);
    }
  }

  // Front & rear slim top armor bridges connecting left & right crown rails around the 32mm touch window
  helmetArmor.push(box(34.0, 5.2, 5.5, 0, hh + 2.6, crownDepthStart + 2.75));
  if (!topTouchCutout) {
    helmetArmor.push(box(33.0, 1.4, crownLen - 10, 0, hh + 0.7, crownCenterZ));
  }

  // Dark gunmetal recessed frame outlining the 32mm top touch pad (just like the dark top bezel in concept!)
  helmetFrame.push(box(33.5, 2.0, 2.4, 0, hh + 5.8, crownDepthStart + 6.5));
  helmetFrame.push(box(33.5, 2.0, 2.4, 0, hh + 5.8, frontZ - 11.5));
  for (const side of [-1, 1]) {
    helmetFrame.push(box(2.2, 2.0, crownLen - 14.5, side * 16.5, hh + 5.8, crownCenterZ - 0.8));
  }

  // 1b. Signature EXO-01 Sculpted Forehead Visor (arched angular brow with flared corner horns!)
  const browZ = frontZ - 1.0;

  // Main upper brow bridge curving slightly down at center and flaring up at outer brow corners
  helmetArmor.push(loftQuads(
    [
      [-hw - 2.6, -1.0],
      [hw + 2.6, -1.0],
      [hw - 0.8, 7.6],
      [-hw + 0.8, 7.6],
    ],
    [
      [-hw - 1.2, -3.6],
      [-10.5, 0.2],
      [0, -3.2],
      [10.5, 0.2],
      [hw + 1.2, -3.6],
      [hw - 2.6, 5.6],
      [15.0, 4.2],
      [12.0, 6.2],
      [-12.0, 6.2],
      [-15.0, 4.2],
      [-hw + 2.6, 5.6],
    ].slice(0, 4), // Use clean 4-vertex upper hood loft
    -5.0, 3.8,
    { x: 0, y: hh, z: browZ },
  ));

  // Flared angular brow plate (front face silhouette matching concept's iconic angry-cute mecha brow!)
  helmetArmor.push(extrudePoly(
    [
      [-hw - 2.2, -3.8],
      [-hw - 0.2, 5.0],
      [-hw + 5.5, 8.2],
      [-14.5, 4.2],
      [14.5, 4.2],
      [hw - 5.5, 8.2],
      [hw + 0.2, 5.0],
      [hw + 2.2, -3.8],
      [hw - 2.8, -5.8],
      [10.5, -1.8],
      [0, -5.4],
      [-10.5, -1.8],
      [-hw + 2.8, -5.8],
    ],
    3.6,
    { bevel: 0.65, x: 0, y: hh - 0.4, z: browZ + 2.6 },
  ));

  // Deep gunmetal recessed brow intake channels (angled upward outward like eyebrows) + 4 fine louvers each side
  for (const side of [-1, 1]) {
    helmetFrame.push(box(13.2, 3.4, 2.2, side * 15.2, hh - 2.6, browZ + 3.8, { rz: side * 0.24 }));
    for (let i = 0; i < 4; i++) {
      helmetArmor.push(box(
        0.95, 3.4, 1.8,
        side * (10.8 + i * 2.8),
        hh - 3.3 + i * 0.65,
        browZ + 4.7,
        { rz: side * 0.28 },
      ));
    }
  }

  // Iconic central trapezoidal gunmetal forehead crest (angled downward cleanly) + bright neon lime core jewel
  helmetFrame.push(loftQuads(
    [[-7.2, 4.6], [7.2, 4.6], [5.0, -4.4], [-5.0, -4.4]],
    [[-4.8, 3.2], [4.8, 3.2], [3.0, -3.4], [-3.0, -3.4]],
    -3.2, 4.6,
    { x: 0, y: hh + 0.6, z: browZ + 2.4 },
  ));
  helmetAccent.push(loftQuads(
    [[-3.0, 1.6], [3.0, 1.6], [1.8, -1.8], [-1.8, -1.8]],
    [[-2.2, 1.1], [2.2, 1.1], [1.2, -1.3], [-1.2, -1.3]],
    -0.8, 1.8,
    { x: 0, y: hh - 2.2, z: browZ + 6.4 },
  ));

  // 1c. Twin dual-tone blade antennas angled outward ~26° & swept back (high-recognition silhouette from front!)
  const antH = Math.max(13, accH);
  for (const side of [-1, 1]) {
    // Charcoal outer blade
    helmetFrame.push(extrudePoly(
      [[-2.4, 0], [3.8, 0], [1.5, antH], [-2.6, antH * 0.9]],
      3.4,
      {
        bevel: 0.4,
        x: side * (hw - 0.5),
        y: hh + 4.5 + antH * 0.36,
        z: backZ + 18.0,
        ry: Math.PI / 2,
        rx: -0.22,
        rz: -side * 0.44,
      },
    ));
    // Neon lime inner glowing blade face
    helmetAccent.push(extrudePoly(
      [[-1.0, 2.0], [2.4, 2.0], [0.8, antH * 0.86], [-1.2, antH * 0.8]],
      1.2,
      {
        bevel: 0.15,
        x: side * (hw - 1.8),
        y: hh + 4.5 + antH * 0.36,
        z: backZ + 18.8,
        ry: Math.PI / 2,
        rx: -0.22,
        rz: -side * 0.44,
      },
    ));
  }

  // =========================================================================
  // 2. FRONT LOWER CHEEK ARMOR TABS (Thin angled tabs flanking lower screen bezel, clear of side IO)
  // =========================================================================
  const cheekArmor = [];
  const cheekAccent = [];
  for (const side of [-1, 1]) {
    const tabBack = [[0, -10.5], [3.6, -8.5], [3.6, 6.5], [0, 8.5]];
    const tabFront = [[0, -9.0], [2.4, -7.2], [2.4, 5.2], [0, 7.0]];
    cheekArmor.push(loftQuads(
      side > 0 ? tabBack : mirrorX(tabBack),
      side > 0 ? tabFront : mirrorX(tabFront),
      0.0, 2.6,
      { x: side * (hw - 2.4), y: -11.5, z: frontZ - 0.1 },
    ));
    // Diagonal neon lime cheek accent bar
    cheekAccent.push(box(
      1.1, 6.8, 1.2,
      side * (hw - 0.2),
      -12.5,
      frontZ + 1.8,
      { rz: side * 0.16 },
    ));
  }

  // =========================================================================
  // 3. SIDE ARMOR — COMPACT HOLLOW PAULDRONS & SCULPTED MECHA FISTS
  //    Anchored directly to K151 side LEGO holes (Z in [-11.85, +4.15]);
  //    Left front 15.5mm (Z >= +15.25mm) stays 100% OPEN for power button, USB-C cable & PIN header!
  // =========================================================================
  const buildSideUnit = (side) => {
    const sArmor = [];
    const sFrame = [];
    const sAccent = [];
    const armZ = -3.85; // Centered dead-on over the 3 MainBody LEGO holes (-11.85, -3.85, +4.15)

    // Direct LEGO-hole retention pins (2 pins into middle & front-most LEGO holes on MainBody)
    if (legoRetentionPins) {
      const pinR = K151_SPECS.legoHolesMm.pinDiameter / 2;
      const pinY = hh - K151_SPECS.legoHolesMm.fromTop;
      const z0 = backZ + K151_SPECS.legoHolesMm.fromBack;
      for (const offset of [K151_SPECS.legoHolesMm.pitch, K151_SPECS.legoHolesMm.pitch * 2]) {
        const pin = new THREE.CylinderGeometry(pinR, pinR * 0.94, 2.6, 14);
        pin.rotateZ(Math.PI / 2);
        pin.translate(side * (hw - 1.2), pinY, z0 + offset);
        sFrame.push(pin);
      }
    }

    // Dark gunmetal shoulder mounting bracket & cylindrical joint core
    sFrame.push(box(4.2, 11.0, 14.5, side * (hw + 1.4), 9.0, armZ));
    const joint = new THREE.CylinderGeometry(4.8, 4.8, 3.6, 16);
    joint.rotateZ(Math.PI / 2);
    joint.translate(side * (hw + 3.4), 7.8, armZ);
    sFrame.push(joint);

    // Sculpted CLOSED-FRONT arched mecha pauldron (solid exterior silhouette, hollow inner pocket against body!)
    const pBack = [
      [0.0, -8.5],
      [7.6, -9.8],
      [12.2, -2.5],
      [10.6, 7.8],
      [3.0, 12.6],
      [0.0, 11.0],
    ];
    const pFront = [
      [1.2, -7.2],
      [6.4, -8.2],
      [10.0, -1.8],
      [8.6, 6.4],
      [2.6, 10.4],
      [1.2, 9.2],
    ];
    // Front & rear closed endcaps + outer sloped shell via tapered loft (100% solid exterior, zero see-through holes!)
    sArmor.push(loftQuads(
      side > 0 ? pBack : mirrorX(pBack),
      side > 0 ? pFront : mirrorX(pFront),
      -9.6, 9.6,
      { x: side * (hw + 2.4), y: 8.6, z: armZ },
    ));
    // Upper bevelled shoulder armor cap plate
    sArmor.push(loftQuads(
      side > 0 ? [[0.5, 6.0], [9.5, 4.5], [10.8, 8.2], [2.8, 12.4]] : mirrorX([[0.5, 6.0], [9.5, 4.5], [10.8, 8.2], [2.8, 12.4]]),
      side > 0 ? [[1.4, 5.4], [8.2, 4.2], [9.2, 7.2], [2.6, 10.8]] : mirrorX([[1.4, 5.4], [8.2, 4.2], [9.2, 7.2], [2.6, 10.8]]),
      -7.8, 7.8,
      { x: side * (hw + 2.8), y: 9.2, z: armZ },
    ));

    // Recessed dark gunmetal vent bay + 3 crisp horizontal-angled sand slats on outer shoulder face
    sFrame.push(box(2.6, 9.8, 10.6, side * (hw + 12.4), 9.0, armZ, { rz: -side * 0.14 }));
    for (let i = 0; i < 3; i++) {
      sArmor.push(box(1.6, 1.4, 11.2, side * (hw + 13.3), 6.0 + i * 2.9, armZ, { rz: -side * 0.24 }));
    }

    // Crisp neon lime slash across lower shoulder flank
    sAccent.push(box(2.2, 2.0, 12.8, side * (hw + 11.2), 1.6, armZ + 1.0, { rz: -side * 0.2 }));

    // Dark gunmetal lower arm bracket (positioned below USB-C cable path!)
    sFrame.push(box(4.2, 8.5, 8.2, side * (hw + 4.4), -6.5, armZ - 1.5, { rz: side * 0.14 }));
    const wrist = new THREE.CylinderGeometry(3.2, 3.6, 4.4, 14);
    wrist.translate(side * (hw + 6.6), -10.8, armZ);
    sFrame.push(wrist);

    // Compact multi-color sculpted mecha fist (dark palm core + warm sand closed knuckle gauntlet + lime dot)
    sFrame.push(loftQuads(
      [[-3.8, -4.6], [3.8, -4.6], [4.6, 0.4], [3.2, 4.6], [-3.2, 4.6], [-4.6, 0.4]],
      [[-3.2, -3.8], [3.2, -3.8], [3.8, 0.3], [2.6, 3.8], [-2.6, 3.8], [-3.8, 0.3]],
      -4.8, 4.8,
      { x: side * (hw + 7.2), y: -15.2, z: armZ + 1.0, ry: side * 0.18 },
    ));
    const gauntlet = [
      [-1.0, -5.2],
      [5.0, -4.4],
      [5.8, 1.0],
      [3.6, 5.4],
      [-1.4, 4.8],
      [-1.0, 2.0],
      [2.2, 1.6],
      [2.4, -2.0],
      [-1.0, -2.6],
    ];
    sArmor.push(extrudePoly(
      side > 0 ? gauntlet : mirrorX(gauntlet),
      9.2,
      { bevel: 0.65, x: side * (hw + 7.8), y: -15.2, z: armZ + 1.2, ry: side * 0.18 },
    ));
    sAccent.push(box(1.8, 2.8, 1.8, side * (hw + 11.0), -15.6, armZ + 4.6, { ry: side * 0.22 }));

    return {
      armor: mergeClean(sArmor),
      frame: mergeClean(sFrame),
      accent: mergeClean(sAccent),
    };
  };

  const leftSide = buildSideUnit(-1);
  const rightSide = buildSideUnit(1);

  // =========================================================================
  // 4. FOOT COVERS — CHUNKY TWIN MECHA BOOTS (slips over K151 Base 48x56x11.1 mm)
  //    Mounts on base (does NOT load head servos!), open at rear center for base USB-C cable!
  // =========================================================================
  const bootsArmor = [];
  const bootsFrame = [];
  const bootsAccent = [];
  const baseY = -K151_SPECS.headMm.height / 2 - K151_SPECS.neckClearanceMm.height - K151_SPECS.baseMm.footHeight / 2; // -36.4 mm

  // Front tie-bar joining twin boots snugly around the front lip of StackChan-Base (back center stays open for base USB-C)
  bootsFrame.push(box(50.0, 6.2, 2.6, 0, baseY - 2.2, 26.5));

  for (const side of [-1, 1]) {
    const bx = side * 14.8;

    // Dark gunmetal ankle collar
    bootsFrame.push(loftQuads(
      [[-9.2, -3.2], [9.2, -3.2], [8.2, 4.2], [-8.2, 4.2]],
      [[-8.2, -2.8], [8.2, -2.8], [7.4, 3.8], [-7.4, 3.8]],
      -12.0, 12.0,
      { x: bx, y: baseY + 6.4, z: -0.5 },
    ));

    // Upper warm sand shin guard cuff + thin lime trim bar
    bootsArmor.push(loftQuads(
      [[-10.4, -3.4], [10.4, -3.4], [9.2, 3.2], [-9.2, 3.2]],
      [[-9.6, -3.0], [9.6, -3.0], [8.4, 2.8], [-8.4, 2.8]],
      -13.5, 13.5,
      { x: bx, y: baseY + 3.0, z: 0.8 },
    ));
    bootsAccent.push(box(7.2, 1.5, 1.8, bx, baseY + 4.0, 14.3));

    // Chunky faceted mecha boot hull (warm sand)
    bootsArmor.push(loftQuads(
      [[-12.4, -5.6], [12.4, -5.6], [11.0, 3.0], [7.2, 6.2], [-7.2, 6.2], [-11.0, 3.0]],
      [[-11.2, -5.0], [11.2, -5.0], [9.4, 1.5], [6.0, 4.4], [-6.0, 4.4], [-9.4, 1.5]],
      -26.0, 22.0,
      { x: bx, y: baseY - 2.2, z: 5.5 },
    ));

    // Heavy gunmetal sole plate + front toe bumper
    bootsFrame.push(box(25.2, 3.6, 49.6, bx, baseY - 7.4, 5.5));
    // Bright neon lime front toe-light strip
    bootsAccent.push(box(12.6, 2.2, 2.4, bx, baseY - 5.2, 28.2));

    // 3 dark side vent grooves on outer side of each boot
    for (let k = 0; k < 3; k++) {
      bootsFrame.push(box(1.5, 4.4, 1.5, bx + side * 12.2, baseY - 3.0, 9.5 + k * 3.4, { rx: 0.2 }));
    }
  }

  return [
    { id: 'helmet-armor', name: 'EXO01-Helmet-Armor', group: 'head', color: armorColor, materialName: 'Sand-Armor', explode: [0, 24, 0], geometry: mergeClean(helmetArmor) },
    { id: 'helmet-frame', name: 'EXO01-Helmet-Frame', group: 'head', color: EXO01_COLORS.frame, materialName: 'Gunmetal-Frame', explode: [0, 24, 0], geometry: mergeClean(helmetFrame) },
    { id: 'helmet-accent', name: 'EXO01-Helmet-Accent', group: 'head', color: EXO01_COLORS.accent, materialName: 'Lime-Accent', explode: [0, 24, 0], geometry: mergeClean(helmetAccent) },

    { id: 'cheeks-armor', name: 'EXO01-Cheeks-Armor', group: 'head', color: armorColor, materialName: 'Sand-Armor', explode: [0, 0, 14], geometry: mergeClean(cheekArmor) },
    { id: 'cheeks-accent', name: 'EXO01-Cheeks-Accent', group: 'head', color: EXO01_COLORS.accent, materialName: 'Lime-Accent', explode: [0, 0, 14], geometry: mergeClean(cheekAccent) },

    { id: 'side-left-armor', name: 'EXO01-LeftArmor-Sand', group: 'head', color: armorColor, materialName: 'Sand-Armor', explode: [-22, 0, 0], geometry: leftSide.armor },
    { id: 'side-left-frame', name: 'EXO01-LeftArmor-Frame', group: 'head', color: EXO01_COLORS.frame, materialName: 'Gunmetal-Frame', explode: [-22, 0, 0], geometry: leftSide.frame },
    { id: 'side-left-accent', name: 'EXO01-LeftArmor-Accent', group: 'head', color: EXO01_COLORS.accent, materialName: 'Lime-Accent', explode: [-22, 0, 0], geometry: leftSide.accent },

    { id: 'side-right-armor', name: 'EXO01-RightArmor-Sand', group: 'head', color: armorColor, materialName: 'Sand-Armor', explode: [22, 0, 0], geometry: rightSide.armor },
    { id: 'side-right-frame', name: 'EXO01-RightArmor-Frame', group: 'head', color: EXO01_COLORS.frame, materialName: 'Gunmetal-Frame', explode: [22, 0, 0], geometry: rightSide.frame },
    { id: 'side-right-accent', name: 'EXO01-RightArmor-Accent', group: 'head', color: EXO01_COLORS.accent, materialName: 'Lime-Accent', explode: [22, 0, 0], geometry: rightSide.accent },

    { id: 'boots-armor', name: 'EXO01-Boots-Sand', group: 'boots', color: armorColor, materialName: 'Sand-Armor', explode: [0, -22, 0], geometry: mergeClean(bootsArmor) },
    { id: 'boots-frame', name: 'EXO01-Boots-Frame', group: 'boots', color: EXO01_COLORS.frame, materialName: 'Gunmetal-Frame', explode: [0, -22, 0], geometry: mergeClean(bootsFrame) },
    { id: 'boots-accent', name: 'EXO01-Boots-Accent', group: 'boots', color: EXO01_COLORS.accent, materialName: 'Lime-Accent', explode: [0, -22, 0], geometry: mergeClean(bootsAccent) },
  ];
}

export function buildExo01BootsGeometry() {
  const all = buildExo01AssemblyParts();
  const bootGeos = all.filter(p => p.group === 'boots').map(p => p.geometry);
  all.filter(p => p.group !== 'boots').forEach(p => p.geometry.dispose());
  return mergeClean(bootGeos);
}
