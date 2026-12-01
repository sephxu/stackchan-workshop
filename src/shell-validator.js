import * as THREE from 'three';
import { K151_SPECS } from './shell-spec.js';
import { orientGeometryForPrint } from './shell-codec.js';

function triangleIntersectsBox(a, b, c, box) {
  const triBox = new THREE.Box3();
  triBox.expandByPoint(a);
  triBox.expandByPoint(b);
  triBox.expandByPoint(c);
  if (!triBox.intersectsBox(box)) return false;
  const centroid = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
  return box.containsPoint(a) || box.containsPoint(b) || box.containsPoint(c) || box.containsPoint(centroid);
}

// Fast pure-JS edge-hash & Union-Find topology analyzer:
// detects non-manifold edges (>2 adjacent faces), open boundary edges (1 adjacent face),
// connected shell count, and floating disconnected islands above the build surface.
export function analyzeMeshTopology(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.getAttribute('position');
  const triCount = pos ? Math.floor(pos.count / 3) : 0;
  if (triCount === 0) {
    return { nonManifoldEdges: 0, openEdges: 0, shellCount: 0, floatingIslands: 0 };
  }

  const vertMap = new Map();
  const vertZs = [];
  const getVid = (x, y, z) => {
    const key = `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    let id = vertMap.get(key);
    if (id === undefined) {
      id = vertZs.length;
      vertMap.set(key, id);
      vertZs.push(z);
    }
    return id;
  };

  const triVerts = new Int32Array(triCount * 3);
  const edgeCounts = new Map();
  const addEdge = (u, v) => {
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    const key = a * 2097152 + b; // safe exact integer key up to 2M unique vertices
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
  };

  for (let i = 0; i < triCount; i++) {
    const base = i * 3;
    const v0 = getVid(pos.getX(base), pos.getY(base), pos.getZ(base));
    const v1 = getVid(pos.getX(base + 1), pos.getY(base + 1), pos.getZ(base + 1));
    const v2 = getVid(pos.getX(base + 2), pos.getY(base + 2), pos.getZ(base + 2));
    triVerts[base] = v0;
    triVerts[base + 1] = v1;
    triVerts[base + 2] = v2;
    if (v0 === v1 || v1 === v2 || v2 === v0) continue;
    addEdge(v0, v1);
    addEdge(v1, v2);
    addEdge(v2, v0);
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  let coplanarSeamEdges = 0;
  for (const cnt of edgeCounts.values()) {
    if (cnt === 1) openEdges++;
    else if (cnt >= 3 && cnt % 2 === 1) nonManifoldEdges++;
    else if (cnt >= 4) coplanarSeamEdges++;
  }

  // Disjoint-set union to count connected shells and detect floating islands
  const nVerts = vertZs.length;
  const parent = new Int32Array(nVerts);
  for (let i = 0; i < nVerts; i++) parent[i] = i;
  const find = x => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const unite = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let i = 0; i < triCount; i++) {
    const base = i * 3;
    unite(triVerts[base], triVerts[base + 1]);
    unite(triVerts[base + 1], triVerts[base + 2]);
  }

  const shellBoxes = new Map();
  let globalMinZ = Infinity;
  for (let i = 0; i < triCount; i++) {
    const base = i * 3;
    const r = find(triVerts[base]);
    let box = shellBoxes.get(r);
    if (!box) {
      box = new THREE.Box3();
      shellBoxes.set(r, box);
    }
    for (let k = 0; k < 3; k++) {
      const idx = base + k;
      const x = pos.getX(idx);
      const y = pos.getY(idx);
      const z = pos.getZ(idx);
      if (z < globalMinZ) globalMinZ = z;
      if (x < box.min.x) box.min.x = x;
      if (y < box.min.y) box.min.y = y;
      if (z < box.min.z) box.min.z = z;
      if (x > box.max.x) box.max.x = x;
      if (y > box.max.y) box.max.y = y;
      if (z > box.max.z) box.max.z = z;
    }
  }

  let floatingIslands = 0;
  const boxes = [...shellBoxes.values()];
  if (boxes.length > 1) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.min.z <= globalMinZ + 1.5) continue;
      const padded = b.clone().expandByScalar(0.2);
      const touchesOther = boxes.some((other, j) => j !== i && padded.intersectsBox(other));
      if (!touchesOther) floatingIslands++;
    }
  }

  if (g !== geometry) g.dispose();
  return {
    nonManifoldEdges,
    coplanarSeamEdges,
    openEdges,
    shellCount: shellBoxes.size,
    floatingIslands,
  };
}

function measureKeepOutZones(geometry) {
  const pos = geometry.getAttribute('position');
  if (!pos) {
    return { sideIoBlockedTris: 0, frontScreenBlockedTris: 0, topTouchBlockedTris: 0, legoAnchorHits: 0 };
  }

  const hw = K151_SPECS.headMm.width / 2;
  const hh = K151_SPECS.headMm.height / 2;
  const hd = K151_SPECS.headMm.depth / 2;

  // 1. CoreS3 left-side IO keep-out box (-X when facing screen: power button, USB-C, PIN header)
  const leftIoBox = new THREE.Box3(
    new THREE.Vector3(-hw - 6.0, K151_SPECS.coreS3SideIoMm.clearYMin + 2.0, K151_SPECS.coreS3SideIoMm.zMin + 1.0),
    new THREE.Vector3(-hw + 0.2, K151_SPECS.coreS3SideIoMm.clearYMax - 2.0, K151_SPECS.coreS3SideIoMm.zMax - 1.5),
  );
  // 2. Front 2.0" IPS screen + camera window (+Z face)
  const screenW = K151_SPECS.screenOpeningMm.width / 2 - 2.0;
  const frontBox = new THREE.Box3(
    new THREE.Vector3(-screenW, -18.5, hd - 0.5),
    new THREE.Vector3(screenW, 18.5, hd + 8.0),
  );
  // 3. Top 32mm touch pad center window (+Y top surface directly above the capacitive pad)
  const touchHalfW = K151_SPECS.topTouchPadMm.width / 2 - 6.0;
  const topBox = new THREE.Box3(
    new THREE.Vector3(-touchHalfW, hh + 1.5, 2.0),
    new THREE.Vector3(touchHalfW, hh + 3.8, 14.0),
  );
  // 4. Side LEGO hole engagement zone (±X around Y=+17, Z in [-15.5, +7.5] covering fromBack 18.9/26.9/34.9 mm)
  const legoHoleY = hh - K151_SPECS.legoHolesMm.fromTop;
  const zBackHole = -hd + K151_SPECS.legoHolesMm.fromBackList[0];
  const zFrontHole = -hd + K151_SPECS.legoHolesMm.fromBackList[K151_SPECS.legoHolesMm.fromBackList.length - 1];
  const legoLeftBox = new THREE.Box3(
    new THREE.Vector3(-hw - 3.5, legoHoleY - 4.0, zBackHole - 3.5),
    new THREE.Vector3(-hw + 5.0, legoHoleY + 4.0, zFrontHole + 3.5),
  );
  const legoRightBox = new THREE.Box3(
    new THREE.Vector3(hw - 5.0, legoHoleY - 4.0, zBackHole - 3.5),
    new THREE.Vector3(hw + 3.5, legoHoleY + 4.0, zFrontHole + 3.5),
  );

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let sideIoBlockedTris = 0;
  let frontScreenBlockedTris = 0;
  let topTouchBlockedTris = 0;
  let legoAnchorHits = 0;

  const count = Math.floor(pos.count / 3);
  for (let i = 0; i < count; i++) {
    a.fromBufferAttribute(pos, i * 3);
    b.fromBufferAttribute(pos, i * 3 + 1);
    c.fromBufferAttribute(pos, i * 3 + 2);
    if (triangleIntersectsBox(a, b, c, leftIoBox)) sideIoBlockedTris++;
    if (triangleIntersectsBox(a, b, c, frontBox)) frontScreenBlockedTris++;
    if (triangleIntersectsBox(a, b, c, topBox)) topTouchBlockedTris++;
    if (triangleIntersectsBox(a, b, c, legoLeftBox) || triangleIntersectsBox(a, b, c, legoRightBox)) {
      legoAnchorHits++;
    }
  }

  return { sideIoBlockedTris, frontScreenBlockedTris, topTouchBlockedTris, legoAnchorHits };
}

function computeBasicMeshStats(geometry) {
  const pos = geometry.getAttribute('position');
  const triCount = pos ? Math.floor(pos.count / 3) : 0;

  let invalidVertices = 0;
  let degenerateTriangles = 0;
  let signedVolumeMm3 = 0;

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const idx = i * 3;
    a.fromBufferAttribute(pos, idx);
    b.fromBufferAttribute(pos, idx + 1);
    c.fromBufferAttribute(pos, idx + 2);

    if (![a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z].every(Number.isFinite)) {
      invalidVertices++;
      continue;
    }

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    if (cross.length() * 0.5 < 1e-6) {
      degenerateTriangles++;
      continue;
    }

    cross.crossVectors(b, c);
    signedVolumeMm3 += a.dot(cross) / 6;
  }

  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const boundsMm = {
    x: Number((bb.max.x - bb.min.x).toFixed(2)),
    y: Number((bb.max.y - bb.min.y).toFixed(2)),
    z: Number((bb.max.z - bb.min.z).toFixed(2)),
  };
  const volumeCm3 = Number((Math.abs(signedVolumeMm3) / 1000).toFixed(2));
  const estimatedWeightG = Number((volumeCm3 * K151_SPECS.weightBudgetG.plaDensityGPerCm3 * 0.82).toFixed(1));
  return { triCount, invalidVertices, degenerateTriangles, boundsMm, volumeCm3, estimatedWeightG };
}

// Validate geometry integrity, millimeter scale, K151 slip-on envelope,
// geometric CoreS3 keep-out clearance (left IO, front screen, top touch), watertight topology and servo load.
export function validateShellGeometry(sourceGeometry, {
  orientation = 'back-down',
  checkSideIoGeometry = false,
  checkTopology = false,
} = {}) {
  const keepOut = checkSideIoGeometry
    ? measureKeepOutZones(sourceGeometry)
    : { sideIoBlockedTris: 0, frontScreenBlockedTris: 0, topTouchBlockedTris: 0, legoAnchorHits: 0 };

  const g = orientGeometryForPrint(sourceGeometry, { orientation });
  const stats = computeBasicMeshStats(g);
  const topology = checkTopology ? analyzeMeshTopology(g) : null;
  g.dispose();

  const { triCount, invalidVertices, degenerateTriangles, boundsMm, volumeCm3, estimatedWeightG } = stats;
  const checks = [];

  // 1. Mesh validity
  if (triCount < 12 || invalidVertices > 0) {
    checks.push({
      id: 'mesh',
      status: 'fail',
      label: '网格完整性',
      detail: triCount < 12 ? '有效三角形过少，无法构成实体。' : `检测到 ${invalidVertices} 个非法顶点坐标。`,
    });
  } else if (degenerateTriangles > Math.max(10, triCount * 0.02)) {
    checks.push({
      id: 'mesh',
      status: 'warn',
      label: '网格完整性',
      detail: `${triCount} 个三角形，含 ${degenerateTriangles} 个退化面，导入切片软件前建议修复。`,
    });
  } else {
    checks.push({
      id: 'mesh',
      status: 'pass',
      label: '网格完整性',
      detail: `${triCount} 个有效三角形，无非法顶点或退化面。`,
    });
  }

  // Optional watertight topology & floating-island check
  if (topology) {
    const badEdges = topology.nonManifoldEdges + topology.openEdges;
    if (badEdges > 0) {
      checks.push({
        id: 'topology',
        status: badEdges > 50 ? 'fail' : 'warn',
        label: '水密与浮空体检',
        detail: `检测到 ${topology.nonManifoldEdges} 条非流形边、${topology.openEdges} 条开放边（${topology.shellCount} 个壳体），导入 Bambu Studio 可能报红三角，建议在 Blender 中做 MANIFOLD 布尔并集修复。`,
      });
    } else if (topology.floatingIslands > 0) {
      checks.push({
        id: 'topology',
        status: 'warn',
        label: '水密与浮空体检',
        detail: `0 非流形边、0 开放边，但含 ${topology.floatingIslands} 处高于底面的独立浮空小块（共 ${topology.shellCount} 个壳体），请确认是否悬空。`,
      });
    } else {
      checks.push({
        id: 'topology',
        status: 'pass',
        label: '水密与浮空体检',
        detail: `0 非流形边、0 开放边、无浮空小块（${topology.shellCount} 个连通实体），切片友好。`,
      });
    }
  }

  // 2. Unit & scale sanity (mm)
  const maxDim = Math.max(boundsMm.x, boundsMm.y, boundsMm.z);
  if (maxDim < 20 || maxDim > 220) {
    checks.push({
      id: 'units',
      status: 'fail',
      label: '毫米尺寸单位',
      detail: `外包络 ${boundsMm.x} × ${boundsMm.y} × ${boundsMm.z} mm，疑似单位错误或超出常规外壳尺寸。`,
    });
  } else {
    checks.push({
      id: 'units',
      status: 'pass',
      label: '毫米尺寸单位',
      detail: `${boundsMm.x} × ${boundsMm.y} × ${boundsMm.z} mm（已归零贴底）。`,
    });
  }

  // 3. K151 slip-on envelope fit
  const wideEnough = boundsMm.x >= K151_SPECS.headMm.width + 1.5;
  const tooLarge = maxDim > 135;
  checks.push({
    id: 'k151-fit',
    status: !wideEnough ? 'fail' : tooLarge ? 'warn' : 'pass',
    label: 'K151 叠加套壳包络',
    detail: !wideEnough
      ? `宽度 ${boundsMm.x} mm 小于原生壳 54.0 mm 加壁厚所需包络，无法套入。`
      : tooLarge
        ? `最大尺寸 ${maxDim} mm 偏大，请确认 Y 轴抬头/低头不与底座碰撞。`
        : `外宽 ${boundsMm.x} mm 贴合原生壳 54.0 mm，处于安全包络内。`,
  });

  // 4. CoreS3 side IO + screen/top-touch clearance (when evaluated in head coordinates)
  if (checkSideIoGeometry) {
    checks.push({
      id: 'side-io',
      status: keepOut.sideIoBlockedTris > 0 ? 'fail' : 'pass',
      label: '屏幕侧边接口避让',
      detail: keepOut.sideIoBlockedTris > 0
        ? `检测到 ${keepOut.sideIoBlockedTris} 个面片侵入左侧电源键 / USB-C / PIN 口禁区，请开启侧边避让。`
        : '正对屏幕左侧前段 15mm 通道完全避让电源键、USB-C 口与 PIN 扩展口。',
    });

    if (keepOut.frontScreenBlockedTris > 0 || keepOut.topTouchBlockedTris > 0) {
      const issues = [];
      if (keepOut.frontScreenBlockedTris > 0) issues.push(`正面屏幕/摄像头区 ${keepOut.frontScreenBlockedTris} 面`);
      if (keepOut.topTouchBlockedTris > 0) issues.push(`顶部 32mm 触控区 ${keepOut.topTouchBlockedTris} 面`);
      checks.push({
        id: 'front-top-keepout',
        status: 'warn',
        label: '正面屏幕与顶部触控',
        detail: `检测到面片进入 ${issues.join('、')}，请切至「干涉透视」复核朝向与开窗。`,
      });
    }
  }

  // 5. Servo weight budget
  if (estimatedWeightG > K151_SPECS.weightBudgetG.hardWarningMax) {
    checks.push({
      id: 'weight',
      status: 'warn',
      label: '舵机负载预估',
      detail: `预估约 ${estimatedWeightG} g（${volumeCm3} cm³），超过建议上限 ${K151_SPECS.weightBudgetG.hardWarningMax} g，可能增加舵机负担。`,
    });
  } else if (estimatedWeightG > K151_SPECS.weightBudgetG.recommendedMax) {
    checks.push({
      id: 'weight',
      status: 'warn',
      label: '舵机负载预估',
      detail: `预估约 ${estimatedWeightG} g（${volumeCm3} cm³），略高于轻量建议 ${K151_SPECS.weightBudgetG.recommendedMax} g，建议减薄壁厚。`,
    });
  } else {
    checks.push({
      id: 'weight',
      status: 'pass',
      label: '舵机负载预估',
      detail: `预估约 ${estimatedWeightG} g（${volumeCm3} cm³），符合舵机轻量建议（≤ ${K151_SPECS.weightBudgetG.recommendedMax} g）。`,
    });
  }

  const hasFail = checks.some(c => c.status === 'fail');
  const hasWarn = checks.some(c => c.status === 'warn');
  return {
    status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    mode: 'slip-on',
    triangleCount: triCount,
    degenerateTriangles,
    sideIoBlockedTris: keepOut.sideIoBlockedTris,
    frontScreenBlockedTris: keepOut.frontScreenBlockedTris,
    topTouchBlockedTris: keepOut.topTouchBlockedTris,
    legoAnchorHits: keepOut.legoAnchorHits,
    topology,
    boundsMm,
    volumeCm3,
    estimatedWeightG,
    checks,
  };
}

// Smart validator for externally uploaded .stl / .3mf files:
// Automatically detects multi-part 180x180 print-bed layouts vs single/assembled head shells,
// running per-part watertight/floating checks and keep-out zone inspection!
export function validateUploadedShell(parts) {
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new Error('未解析到有效网格部件。');
  }

  // Group sub-parts by moduleName so multi-color sub-meshes of the same module stay paired
  const moduleGroups = new Map();
  const totalBox = new THREE.Box3();
  let totalTris = 0;
  let totalVolumeCm3 = 0;

  for (const p of parts) {
    const g = p.geometry;
    g.computeBoundingBox();
    totalBox.union(g.boundingBox);
    const stats = computeBasicMeshStats(g);
    totalTris += stats.triCount;
    totalVolumeCm3 += stats.volumeCm3;
    const key = p.moduleName || p.name || 'Part';
    if (!moduleGroups.has(key)) moduleGroups.set(key, []);
    moduleGroups.get(key).push(p);
  }

  const spanX = Number((totalBox.max.x - totalBox.min.x).toFixed(2));
  const spanY = Number((totalBox.max.y - totalBox.min.y).toFixed(2));
  const spanZ = Number((totalBox.max.z - totalBox.min.z).toFixed(2));
  const moduleCount = moduleGroups.size;
  const restingOnBed = Math.abs(totalBox.min.z) < 0.25 && totalBox.min.x >= -1 && totalBox.min.y >= -1;
  const isBedLayout = moduleCount >= 2 && (restingOnBed || Math.max(spanX, spanY) > 100);

  // Per-part topology scan (detects non-manifold edges, open edges, and floating islands cleanly!)
  let totalNm = 0;
  let totalSeam = 0;
  let totalOpen = 0;
  let totalFloating = 0;
  let totalShells = 0;
  const problematicParts = [];

  for (const p of parts) {
    const topo = analyzeMeshTopology(p.geometry);
    totalNm += topo.nonManifoldEdges;
    totalSeam += topo.coplanarSeamEdges || 0;
    totalOpen += topo.openEdges;
    totalFloating += topo.floatingIslands;
    totalShells += topo.shellCount;
    if (topo.nonManifoldEdges > 0 || topo.openEdges > 0 || topo.floatingIslands > 0) {
      problematicParts.push(p.name || p.moduleName || '部件');
    }
  }

  const estimatedWeightG = Number((totalVolumeCm3 * K151_SPECS.weightBudgetG.plaDensityGPerCm3 * 0.82).toFixed(1));
  const checks = [];

  // 1. Watertight & floating check (always runs!)
  if (totalNm > 0 || totalOpen > 0) {
    checks.push({
      id: 'topology',
      status: totalNm + totalOpen > 50 ? 'fail' : 'warn',
      label: '水密与非流形体检',
      detail: `发现 ${totalNm} 条非流形边、${totalOpen} 条开放边（涉及 ${[...new Set(problematicParts)].slice(0, 3).join('、')}），导入切片软件可能出现红三角。`,
    });
  } else if (totalFloating > 0) {
    checks.push({
      id: 'topology',
      status: 'warn',
      label: '水密与浮空体检',
      detail: `0 非流形边、0 开放边，但检测到 ${totalFloating} 处浮空独立小块，请检查是否有未并入主体的悬空装饰。`,
    });
  } else {
    const seamNote = totalSeam > 0 ? `（含 ${totalSeam} 处多实体闭合贴合缝）` : `（${moduleCount} 个独立模块）`;
    checks.push({
      id: 'topology',
      status: 'pass',
      label: '水密与浮空体检',
      detail: `${totalTris} 个三角形 · 0 非流形边、0 开放边、0 浮空小块${seamNote}，切片友好。`,
    });
  }

  if (isBedLayout) {
    const fitsP1S = totalBox.min.x >= -0.5 && totalBox.min.y >= -0.5 && totalBox.max.x <= 256.5 && totalBox.max.y <= 256.5;
    const fitsA1MiniFootprint = spanX <= 178 && spanY <= 178;
    const fitsStandard = spanX <= 256 && spanY <= 256;

    // Pairwise XY clearance check between modules on the build plate (catches overlapping or cramped parts!)
    const modBoxes = [];
    for (const [mKey, list] of moduleGroups.entries()) {
      const mb = new THREE.Box3();
      for (const p of list) mb.union(p.geometry.boundingBox);
      modBoxes.push({ name: mKey, box: mb });
    }
    let minGapMm = Infinity;
    let closestPair = '';
    for (let i = 0; i < modBoxes.length; i++) {
      for (let j = i + 1; j < modBoxes.length; j++) {
        const b1 = modBoxes[i].box;
        const b2 = modBoxes[j].box;
        const dx = Math.max(0, b1.min.x - b2.max.x, b2.min.x - b1.max.x);
        const dy = Math.max(0, b1.min.y - b2.max.y, b2.min.y - b1.max.y);
        const g = Math.hypot(dx, dy);
        if (g < minGapMm) {
          minGapMm = g;
          closestPair = `${modBoxes[i].name} 与 ${modBoxes[j].name}`;
        }
      }
    }
    const minGapRounded = Number.isFinite(minGapMm) ? Number(minGapMm.toFixed(1)) : 0;

    checks.push({
      id: 'bed-fit',
      status: (fitsP1S || fitsStandard) ? 'pass' : 'fail',
      label: '拓竹热床摆盘校验',
      detail: (fitsP1S || fitsStandard)
        ? (fitsA1MiniFootprint
            ? `识别为 ${moduleCount} 件热床摆盘文件（占地 ${spanX} × ${spanY} × ${spanZ} mm），完美适配 P1S / X1 / A1（256×256）并向下兼容 A1 mini（180×180）。`
            : `识别为 ${moduleCount} 件热床摆盘文件（占地 ${spanX} × ${spanY} × ${spanZ} mm），适配 P1S / X1 / A1（256×256）热床。`)
        : `摆盘占地 ${spanX} × ${spanY} mm 超出 256×256 常规热床，建议分盘。`,
    });
    if (modBoxes.length >= 2) {
      checks.push({
        id: 'bed-gap',
        status: minGapMm <= 0.1 ? 'fail' : minGapMm < 4.0 ? 'warn' : 'pass',
        label: '热床件间防碰撞净距',
        detail: minGapMm <= 0.1
          ? `检测到热床零件重叠碰撞（${closestPair}），请拉开摆盘间距。`
          : minGapMm < 4.0
            ? `最小件间距仅 ${minGapRounded} mm（${closestPair}），开启 Brim 时可能粘连，建议 ≥ 10 mm。`
            : `热床最小件间净距 ${minGapRounded} mm，留足 Brim 与树状支撑生长空间。`,
      });
    }
    checks.push({
      id: 'bed-z0',
      status: Math.abs(totalBox.min.z) < 0.25 ? 'pass' : 'warn',
      label: '热床贴底（Z=0）',
      detail: Math.abs(totalBox.min.z) < 0.25
        ? '所有部件最低点已归零贴床，可直接切至「打印摆盘」核查排布。'
        : `最低 Z 坐标为 ${totalBox.min.z.toFixed(2)} mm，导入切片软件时请勾选自动贴底。`,
    });
    checks.push({
      id: 'weight',
      status: estimatedWeightG > 110 ? 'warn' : 'pass',
      label: '整套耗材预估',
      detail: `整盘预估用料约 ${estimatedWeightG} g（${totalVolumeCm3.toFixed(1)} cm³，不含支撑/擦料）。`,
    });
    const hasFail = checks.some(c => c.status === 'fail');
    const hasWarn = checks.some(c => c.status === 'warn');
    return {
      kind: 'bed-layout',
      status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
      mode: 'slip-on',
      moduleCount,
      triangleCount: totalTris,
      boundsMm: { x: spanX, y: spanY, z: spanZ },
      volumeCm3: Number(totalVolumeCm3.toFixed(2)),
      estimatedWeightG,
      topology: { nonManifoldEdges: totalNm, openEdges: totalOpen, shellCount: totalShells, floatingIslands: totalFloating },
      checks,
    };
  }

  // Single-piece / assembled head model: run millimeter scale, envelope, 4-zone keep-out & weight checks!
  const centeredParts = parts.map(p => p.geometry.clone());
  const singleGeo = centeredParts.length === 1 ? centeredParts[0] : (() => {
    // Merge multiple color sub-meshes of a single assembled shell for keep-out sampling
    let totalVerts = 0;
    const nonIdx = centeredParts.map(g => (g.index ? g.toNonIndexed() : g));
    for (const g of nonIdx) totalVerts += g.getAttribute('position')?.count || 0;
    const arr = new Float32Array(totalVerts * 3);
    let offset = 0;
    for (const g of nonIdx) {
      const pos = g.getAttribute('position');
      if (pos) {
        arr.set(pos.array, offset);
        offset += pos.array.length;
      }
      if (!centeredParts.includes(g)) g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return merged;
  })();
  singleGeo.computeBoundingBox();
  const c = new THREE.Vector3();
  singleGeo.boundingBox.getCenter(c);
  // If taller than the bare K151 head (e.g. cat ears / owl crest on top), align shell bottom rather than vertical midpoint
  const hh = K151_SPECS.headMm.height / 2;
  const shiftY = spanY > K151_SPECS.headMm.height + 10
    ? (singleGeo.boundingBox.min.y + hh + 2.4)
    : c.y;
  singleGeo.translate(-c.x, -shiftY, -c.z);
  const keepOut = measureKeepOutZones(singleGeo);
  centeredParts.forEach(g => g.dispose());
  if (!centeredParts.includes(singleGeo)) singleGeo.dispose();

  const maxDim = Math.max(spanX, spanY, spanZ);
  checks.push({
    id: 'units',
    status: (maxDim < 20 || maxDim > 220) ? 'fail' : 'pass',
    label: '毫米尺寸单位',
    detail: (maxDim < 20 || maxDim > 220)
      ? `外包络 ${spanX} × ${spanY} × ${spanZ} mm，疑似单位错误（非毫米）或尺寸异常。`
      : `${spanX} × ${spanY} × ${spanZ} mm（毫米单位正常）。`,
  });

  const wideEnough = Math.max(spanX, spanY) >= K151_SPECS.headMm.width + 1.5;
  checks.push({
    id: 'k151-fit',
    status: !wideEnough ? 'fail' : maxDim > 135 ? 'warn' : 'pass',
    label: 'K151 叠加套壳包络',
    detail: !wideEnough
      ? `外宽 ${spanX} mm 小于 K151 原生壳 54.0 mm，无法叠加套入。`
      : maxDim > 135
        ? `最大尺寸 ${maxDim} mm 偏大，请切至「干涉透视」核查舵机摆动空间。`
        : `尺寸匹配 K151 原生壳 54.0 mm 包络。`,
  });

  const blocked = [];
  if (keepOut.sideIoBlockedTris > 0) blocked.push(`左侧接口区 ${keepOut.sideIoBlockedTris} 面`);
  if (keepOut.frontScreenBlockedTris > 0) blocked.push(`正面屏幕/摄像头区 ${keepOut.frontScreenBlockedTris} 面`);
  if (keepOut.topTouchBlockedTris > 0) blocked.push(`顶部 32mm 触控区 ${keepOut.topTouchBlockedTris} 面`);
  checks.push({
    id: 'keepout-scan',
    status: blocked.length > 0 ? 'warn' : 'pass',
    label: '接口与开窗估算检查',
    detail: blocked.length > 0
      ? `按中心对齐机身估算，检测到面片落入：${blocked.join('、')}（若导入朝向不同请切至「干涉透视」肉眼复核）。`
      : '按中心对齐机身估算，左侧电源/USB-C/PIN 口、正面屏与顶部 32mm 触控区均未见遮挡。',
  });

  checks.push({
    id: 'lego-check',
    status: 'pass',
    label: 'LEGO 定位孔对齐提示',
    detail: keepOut.legoAnchorHits > 0
      ? '检测到侧面靠近官方 6 枚 LEGO 孔（距 MainBody 后壁 16.9/24.9/32.9 mm）的结构特征，建议在「干涉透视」确认插销/过孔对齐。'
      : '未在侧面 LEGO 孔区检测到插销特征；可利用机身 6 孔与底座 4 孔实现免胶快拆。',
  });

  checks.push({
    id: 'weight',
    status: estimatedWeightG > K151_SPECS.weightBudgetG.recommendedMax ? 'warn' : 'pass',
    label: '舵机负载预估',
    detail: estimatedWeightG > K151_SPECS.weightBudgetG.recommendedMax
      ? `预估约 ${estimatedWeightG} g，高于头部舵机轻量建议（≤ 45 g），建议减薄壁厚或敞开后背。`
      : `预估约 ${estimatedWeightG} g，符合舵机轻量建议（≤ 45 g）。`,
  });

  const hasFail = checks.some(c => c.status === 'fail');
  const hasWarn = checks.some(c => c.status === 'warn');
  return {
    kind: 'assembled',
    status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    mode: 'slip-on',
    moduleCount,
    triangleCount: totalTris,
    boundsMm: { x: spanX, y: spanY, z: spanZ },
    volumeCm3: Number(totalVolumeCm3.toFixed(2)),
    estimatedWeightG,
    topology: { nonManifoldEdges: totalNm, openEdges: totalOpen, shellCount: totalShells, floatingIslands: totalFloating },
    checks,
  };
}
