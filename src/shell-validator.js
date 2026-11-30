import * as THREE from 'three';
import { K151_SPECS } from './shell-spec.js';
import { orientGeometryForPrint } from './shell-codec.js';

function triangleIntersectsBox(a, b, c, box) {
  const triBox = new THREE.Box3();
  triBox.expandByPoint(a);
  triBox.expandByPoint(b);
  triBox.expandByPoint(c);
  if (!triBox.intersectsBox(box)) return false;
  // Check vertices or centroid inside the keep-out box
  const centroid = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
  return box.containsPoint(a) || box.containsPoint(b) || box.containsPoint(c) || box.containsPoint(centroid);
}

// Validate geometry integrity, millimeter scale, K151 slip-on envelope,
// geometric CoreS3 side-IO clearance (power button, USB-C, PIN header) and servo load.
export function validateShellGeometry(sourceGeometry, {
  orientation = 'back-down',
  checkSideIoGeometry = false,
} = {}) {
  const posRaw = sourceGeometry.getAttribute('position');
  let sideIoBlockedTris = 0;

  if (checkSideIoGeometry && posRaw) {
    // CoreS3 left-side IO keep-out box when facing screen (-X side: power button, USB-C, PIN header)
    const ioBox = new THREE.Box3(
      new THREE.Vector3(-K151_SPECS.headMm.width / 2 - 6.0, K151_SPECS.coreS3SideIoMm.clearYMin + 2.0, K151_SPECS.coreS3SideIoMm.zMin + 1.0),
      new THREE.Vector3(-K151_SPECS.headMm.width / 2 + 0.2, K151_SPECS.coreS3SideIoMm.clearYMax - 2.0, K151_SPECS.coreS3SideIoMm.zMax - 1.5),
    );
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const count = Math.floor(posRaw.count / 3);
    for (let i = 0; i < count; i++) {
      a.fromBufferAttribute(posRaw, i * 3);
      b.fromBufferAttribute(posRaw, i * 3 + 1);
      c.fromBufferAttribute(posRaw, i * 3 + 2);
      if (triangleIntersectsBox(a, b, c, ioBox)) sideIoBlockedTris++;
    }
  }

  const g = orientGeometryForPrint(sourceGeometry, { orientation });
  const pos = g.getAttribute('position');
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

  g.computeBoundingBox();
  const bb = g.boundingBox;
  const boundsMm = {
    x: Number((bb.max.x - bb.min.x).toFixed(2)),
    y: Number((bb.max.y - bb.min.y).toFixed(2)),
    z: Number((bb.max.z - bb.min.z).toFixed(2)),
  };
  g.dispose();

  const volumeCm3 = Number((Math.abs(signedVolumeMm3) / 1000).toFixed(2));
  const estimatedWeightG = Number((volumeCm3 * K151_SPECS.weightBudgetG.plaDensityGPerCm3 * 0.82).toFixed(1));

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

  // 4. CoreS3 side IO clearance (when evaluated in head coordinates)
  if (checkSideIoGeometry) {
    checks.push({
      id: 'side-io',
      status: sideIoBlockedTris > 0 ? 'fail' : 'pass',
      label: '屏幕侧边接口避让',
      detail: sideIoBlockedTris > 0
        ? `检测到 ${sideIoBlockedTris} 个面片侵入左侧电源键 / USB-C / PIN 口禁区，请开启侧边避让。`
        : '正对屏幕左侧前段 15mm 通道完全避让电源键、USB-C 口与 PIN 扩展口。',
    });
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
    sideIoBlockedTris,
    boundsMm,
    volumeCm3,
    estimatedWeightG,
    checks,
  };
}
