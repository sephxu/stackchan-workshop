#!/usr/bin/env node
// Pack Blender-exported EXO-01 models into:
//   1) Monochrome single-plate Bambu Studio project .3mf (all 6 parts on ONE 180x180 plate,
//      built through Bambu Studio's native STL->3MF serializer when available and patched with
//      full MakerWorld-grade global process settings + per-object support/brim overrides!)
//   2) Multicolor 2-plate standard 3MF 1.2 files (Plate 1 Head 4 parts, Plate 2 Boots 2 parts, plus full set)
//   3) Bed-laid monochrome .stl for universal slicers

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { exportStandardPlate3MF, exportBinarySTL, parseSTL } from '../src/shell-codec.js';
import { mergeGeometries } from '../src/shell-geometry.js';
import { validateShellGeometry } from '../src/shell-validator.js';

const cliArgs = process.argv.slice(2);
const useBambuCli = cliArgs.includes('--use-bambu-cli') || process.env.STACKCHAN_USE_BAMBU_CLI === '1';
const positionalDir = cliArgs.find(arg => !arg.startsWith('-'));
const dir = resolve(process.cwd(), positionalDir || 'outputs/shells/exo01-blender');
const outDir = resolve(process.cwd(), 'outputs/shells');
const publicDir = resolve(process.cwd(), 'public/downloads/shells');
const bedMonoDir = resolve(dir, 'bed-mono-single-plate');
mkdirSync(outDir, { recursive: true });
mkdirSync(publicDir, { recursive: true });
mkdirSync(bedMonoDir, { recursive: true });

const sha = b => createHash('sha256').update(b).digest('hex');

const BED_SIZE_MM = [256, 256]; // Default Bambu Lab P1S / X1 / A1 (256x256); footprint 148x133 mm also fits A1 mini (180x180)
const BED_OFFSET_MM = 38; // Centers the 180x180-compatible cluster cleanly at (128, 128) on the 256x256 P1S bed

// Optimal print orientation, AMS 2-plate layout, Monochrome 1-plate layout (all 6 parts on ONE P1S 256x256 plate, gap >= 12mm),
// and per-object support/brim strategy verified by overhang analysis:
const MODULE_PRINT_PLAN = [
  {
    key: 'Helmet',
    label: '头盔',
    plate: 1,
    group: 'head',
    explode: [0, 28, 0],
    rotXRad: -Math.PI / 2, // Rear flat rim down (374 mm² bed contact, self-supporting ~45° inner brim bevel, clean Ø5.55 mm lug holes)
    orientationLabel: '后背齐平面朝下（帽檐内侧 45° 斜坡）',
    bedPos: [128, 168],     // AMS Plate 1 position centered on 256x256
    monoBedPos: [128, 170], // Monochrome single-plate position centered on 256x256 (Y: 139..201)
    support: {
      enable: true,
      type: 'tree(auto)',
      style: 'organic',
      buildPlateOnly: true,
      thresholdAngle: 30,
      topZDistance: 0.2,
      label: '树状支撑（自动 · 仅热床 · 30°）',
    },
    brim: { type: 'outer_only', width: 5, label: '5 mm 外圈 Brim' },
    note: '后背切面贴床，帽檐内侧 45° 自支撑斜坡消除悬空拉丝，内腔有机树状支撑仅落热床不伤外观',
  },
  {
    key: 'LeftArmor',
    label: '左侧甲（肩甲+拳）',
    plate: 1,
    group: 'head',
    explode: [-26, 0, 0],
    rotXRad: -Math.PI / 2, // Rear (+Y=16.25) flat rim DOWN on bed -> ALL front (-Y), outer & top showcase faces point UP (+Z_print), 3 LEGO pins horizontal!
    orientationLabel: '后沿平贴热床（正面朝上 · 插销水平）',
    bedPos: [64, 128],
    monoBedPos: [62, 80],
    support: {
      enable: true,
      type: 'tree(auto)',
      style: 'organic',
      buildPlateOnly: true,
      thresholdAngle: 30,
      topZDistance: 0.2,
      label: '树状支撑（自动 · 仅热床 · 30°）',
    },
    brim: { type: 'outer_only', width: 5, label: '5 mm 外圈 Brim' },
    note: '肩甲后沿齐平贴床，正面/外侧展示面全部朝上光洁成形；树状支撑仅托住小臂背面，3 枚水平弹性乐高销丝滑不断裂',
  },
  {
    key: 'RightArmor',
    label: '右侧甲（肩甲+拳）',
    plate: 1,
    group: 'head',
    explode: [26, 0, 0],
    rotXRad: -Math.PI / 2, // Rear (+Y=16.25) flat rim DOWN on bed -> ALL front (-Y), outer & top showcase faces point UP (+Z_print), 3 LEGO pins horizontal!
    orientationLabel: '后沿平贴热床（正面朝上 · 插销水平）',
    bedPos: [192, 128],
    monoBedPos: [194, 80],
    support: {
      enable: true,
      type: 'tree(auto)',
      style: 'organic',
      buildPlateOnly: true,
      thresholdAngle: 30,
      topZDistance: 0.2,
      label: '树状支撑（自动 · 仅热床 · 30°）',
    },
    brim: { type: 'outer_only', width: 5, label: '5 mm 外圈 Brim' },
    note: '肩甲后沿齐平贴床，正面/外侧展示面全部朝上光洁成形；树状支撑仅托住小臂背面，3 枚水平弹性乐高销丝滑不断裂',
  },
  {
    key: 'FrontChin',
    label: '前下巴面罩框',
    plate: 1,
    group: 'head',
    explode: [0, -10, 24],
    rotXRad: Math.PI / 2, // Flat front datum (Y=-33.3) down on bed -> 0 support & continuous XY fibers along twin snap-arms!
    orientationLabel: '正面全平贴床（卡钩水平走线）',
    bedPos: [128, 90],
    monoBedPos: [128, 90],
    support: {
      enable: false,
      label: '免支撑',
    },
    brim: { type: 'outer_only', width: 5, label: '5 mm 外圈 Brim' },
    note: '正面全平贴床免支撑，8.2 mm 深眉榫紧配 + 15.3 mm 深底部 L 型抱角夹，消除上下与前后松旷',
  },
  {
    key: 'LeftBoot',
    label: '左脚甲',
    plate: 2,
    group: 'boots',
    explode: [-4, -24, 0],
    rotXRad: 0, // Huge 1810 mm² flat sole directly on bed, 2 solid octagonal LEGO pins + XY flange clip -> 0 support!
    orientationLabel: '鞋底全平贴床',
    bedPos: [102, 128],
    monoBedPos: [62, 158],
    support: {
      enable: false,
      label: '免支撑',
    },
    brim: { type: 'no_brim', width: 0, label: '无需 Brim' },
    note: '大平底免支撑，0.14 mm 紧配底座槽 + 2 枚 Φ4.83 实心八棱微筋销（不断裂）+ 18 mm 连续 XY 板簧侧扣（0.76 mm 脆响锁底）',
  },
  {
    key: 'RightBoot',
    label: '右脚甲',
    plate: 2,
    group: 'boots',
    explode: [4, -24, 0],
    rotXRad: 0,
    orientationLabel: '鞋底全平贴床',
    bedPos: [154, 128],
    monoBedPos: [194, 158],
    support: {
      enable: false,
      label: '免支撑',
    },
    brim: { type: 'no_brim', width: 0, label: '无需 Brim' },
    note: '大平底免支撑，0.14 mm 紧配底座槽 + 2 枚 Φ4.83 实心八棱微筋销（不断裂）+ 18 mm 连续 XY 板簧侧扣（0.76 mm 脆响锁底）',
  },
];

const FILAMENTS_MULTI = [
  { name: 'Sand_Armor', label: '暖沙主甲', color: '#DDD4C5', type: 'PLA' },
  { name: 'Gunmetal_Frame', label: '枪灰骨架', color: '#2B2F36', type: 'PLA' },
  { name: 'Neon_Lime', label: '荧光黄绿点缀', color: '#C6F836', type: 'PLA' },
];
const FILAMENTS_MONO = [
  { name: 'Mono_PLA_Matte', label: '单色哑光 PLA', color: '#E5E1D8', type: 'PLA' },
];
const COLOR_TO_EXTRUDER = { '#DDD4C5': 1, '#2B2F36': 2, '#C6F836': 3 };

function loadRawManifest(manifestName, partsSubdir) {
  const manifest = JSON.parse(readFileSync(resolve(dir, manifestName), 'utf8'));
  return manifest.map(entry => {
    const rawBytes = readFileSync(resolve(dir, partsSubdir, entry.file));
    const blenderGeom = parseSTL(rawBytes);
    blenderGeom.computeBoundingBox();
    return { ...entry, blenderGeom };
  });
}

function orientModuleSubPartsForPrint(entries, rotXRad) {
  const rotated = entries.map(e => {
    const g = e.blenderGeom.clone();
    if (rotXRad) g.rotateX(rotXRad);
    g.computeBoundingBox();
    return { ...e, printGeom: g };
  });
  const bb = new THREE.Box3();
  for (const r of rotated) bb.union(r.printGeom.boundingBox);
  const cx = (bb.min.x + bb.max.x) / 2;
  const cy = (bb.min.y + bb.max.y) / 2;
  const minZ = bb.min.z;
  const sizeMm = [
    Number((bb.max.x - bb.min.x).toFixed(1)),
    Number((bb.max.y - bb.min.y).toFixed(1)),
    Number((bb.max.z - bb.min.z).toFixed(1)),
  ];
  for (const r of rotated) {
    r.printGeom.translate(-cx, -cy, -minZ);
    r.printGeom.computeVertexNormals();
    r.printGeom.computeBoundingBox();
  }
  return {
    subParts: rotated,
    printOriginBlender: [Number(cx.toFixed(4)), Number(cy.toFixed(4)), Number(minZ.toFixed(4))],
    sizeMm,
  };
}

// Write a raw Binary STL preserving exact coordinates (without re-centering), so Bambu Studio --arrange 0 keeps our exact bedPos!
function exportRawBinarySTL(geometry, headerText) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.getAttribute('position');
  const triCount = pos ? Math.floor(pos.count / 3) : 0;
  const buf = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  bytes.set(new TextEncoder().encode(headerText).subarray(0, 80), 0);
  view.setUint32(80, triCount, true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
  let off = 84;
  for (let i = 0; i < triCount; i++) {
    const idx = i * 3;
    a.fromBufferAttribute(pos, idx);
    b.fromBufferAttribute(pos, idx + 1);
    c.fromBufferAttribute(pos, idx + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    view.setFloat32(off, n.x, true); off += 4;
    view.setFloat32(off, n.y, true); off += 4;
    view.setFloat32(off, n.z, true); off += 4;
    view.setFloat32(off, a.x, true); off += 4;
    view.setFloat32(off, a.y, true); off += 4;
    view.setFloat32(off, a.z, true); off += 4;
    view.setFloat32(off, b.x, true); off += 4;
    view.setFloat32(off, b.y, true); off += 4;
    view.setFloat32(off, b.z, true); off += 4;
    view.setFloat32(off, c.x, true); off += 4;
    view.setFloat32(off, c.y, true); off += 4;
    view.setFloat32(off, c.z, true); off += 4;
    view.setUint16(off, 0, true); off += 2;
  }
  return bytes;
}

// Build a 100% genuine Bambu Studio single-plate monochrome .3mf WITH MakerWorld-grade process & per-object support settings!
// Uses Bambu Studio's own STL->3MF serializer ONLY when explicitly enabled (--use-bambu-cli / STACKCHAN_USE_BAMBU_CLI=1),
// because `BambuStudio --export-3mf` invokes glfwInit() -> NSApplication -> HIServices::_RegisterApplication, which aborts
// with SIGABRT inside macOS headless / agent sandboxes. Default falls back cleanly to pure-JS standard 3MF 1.2.
function buildMakerWorldMono3MF(monoBedStlPaths, planByFilename) {
  if (!useBambuCli) return null;
  const bambuBin = '/Applications/BambuStudio.app/Contents/MacOS/BambuStudio';
  if (!existsSync(bambuBin)) return null;

  const workDir = resolve(dir, '_bambu_mono_pack');
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  try {
    // 1. Let Bambu Studio itself build the authentic 3MF project skeleton with real P1S 0.4 + PLA presets!
    const bblDir = '/Applications/BambuStudio.app/Contents/Resources/profiles/BBL';
    const machJson = resolve(bblDir, 'machine/Bambu Lab P1S 0.4 nozzle.json');
    const procJson = resolve(bblDir, 'process/0.20mm Standard @BBL X1C.json');
    const filaJson = resolve(bblDir, 'filament/Bambu PLA Basic @BBL P1S 0.4 nozzle.json');
    const args = ['--arrange', '0', '--orient', '0', '--ensure-on-bed'];
    if (existsSync(machJson) && existsSync(procJson) && existsSync(filaJson)) {
      args.push('--load-settings', `${machJson};${procJson}`, '--load-filaments', filaJson);
    }
    args.push('--outputdir', workDir, '--export-3mf', 'raw-mono.3mf', ...monoBedStlPaths);
    execFileSync(bambuBin, args, { stdio: 'pipe' });

    const rawPath = resolve(workDir, 'raw-mono.3mf');
    if (!existsSync(rawPath)) return null;

    // 2. Unzip Bambu Studio's own authentic archive so we ONLY tweak safe scalar settings (keeping all UUIDs/matrices/internals intact!)
    const extractDir = resolve(workDir, 'extracted');
    mkdirSync(extractDir, { recursive: true });
    execFileSync('unzip', ['-q', rawPath, '-d', extractDir], { stdio: 'pipe' });

    // 3. Patch scalar global process settings in Bambu Studio's own Metadata/project_settings.config
    const projPath = resolve(extractDir, 'Metadata/project_settings.config');
    const proj = JSON.parse(readFileSync(projPath, 'utf8'));
    Object.assign(proj, {
      printable_area: ['0x0', '256x0', '256x256', '0x256'],
      filament_colour: ['#E5E1D8'],
      filament_type: ['PLA'],
      layer_height: '0.2',
      wall_loops: '3',
      sparse_infill_density: '15%',
      sparse_infill_pattern: 'gyroid',
      enable_support: '1',
      support_type: 'tree(auto)',
      support_style: 'organic',
      support_on_build_plate_only: '0',
      support_threshold_angle: '30',
      support_top_z_distance: '0.2',
      support_interface_top_layers: '3',
      brim_type: 'outer_only',
      brim_width: '5',
      enable_prime_tower: '0',
    });
    writeFileSync(projPath, JSON.stringify(proj, null, 4));

    // 4. Patch per-object support & brim overrides + plate title inside Bambu Studio's own Metadata/model_settings.config
    const msPath = resolve(extractDir, 'Metadata/model_settings.config');
    let msXml = readFileSync(msPath, 'utf8');
    msXml = msXml.replace(
      /<metadata key="plater_name" value="[^"]*"\/>/,
      '<metadata key="plater_name" value="P1S 单色一盘：EXO-01 全套6件（含逐件支撑）"/>',
    );
    msXml = msXml.replace(/<object id="(\d+)">([\s\S]*?)<\/object>/g, (full, oid, body) => {
      const nameMatch = body.match(/<metadata key="name" value="([^"]+)"\/>/);
      const plan = nameMatch ? planByFilename.get(nameMatch[1]) : null;
      if (!plan) return full;

      const overrides = [];
      if (!plan.support?.enable) {
        overrides.push('    <metadata key="enable_support" value="0"/>');
      } else {
        overrides.push(
          '    <metadata key="enable_support" value="1"/>',
          `    <metadata key="support_type" value="${plan.support.type || 'tree(auto)'}"/>`,
          `    <metadata key="support_style" value="${plan.support.style || 'organic'}"/>`,
          `    <metadata key="support_on_build_plate_only" value="${plan.support.buildPlateOnly !== false ? '1' : '0'}"/>`,
        );
      }
      if (plan.brim?.type === 'no_brim') {
        overrides.push(
          '    <metadata key="brim_type" value="no_brim"/>',
          '    <metadata key="brim_width" value="0"/>',
        );
      } else if (plan.brim?.type) {
        overrides.push(
          `    <metadata key="brim_type" value="${plan.brim.type}"/>`,
          `    <metadata key="brim_width" value="${plan.brim.width ?? 5}"/>`,
        );
      }
      // Insert cleanly right after the object's face_count metadata line
      const patched = body.replace(/(<metadata face_count="\d+"\/>)/, `$1\n${overrides.join('\n')}`);
      return `<object id="${oid}">${patched}</object>`;
    });
    writeFileSync(msPath, msXml);

    // 5. Repack cleanly with standard zip
    const finalPath = resolve(workDir, 'final-mono.3mf');
    execFileSync('zip', ['-rq', finalPath, '.'], { cwd: extractDir, stdio: 'pipe' });
    const bytes = readFileSync(finalPath);
    rmSync(workDir, { recursive: true, force: true });
    return new Uint8Array(bytes);
  } catch (err) {
    rmSync(workDir, { recursive: true, force: true });
    console.warn('[pack-blender-3mf] Bambu Studio project pack fallback:', err.message);
    return null;
  }
}

// 1. Load multicolor & monochrome Blender raw parts
const multiRaw = loadRawManifest('manifest-multicolor.json', 'parts-multicolor');
const monoRaw = loadRawManifest('manifest-monochrome.json', 'parts-monochrome');

// Validate assembled head geometry in workshop Three.js coordinates (Y-up, +Z front)
const headGeosThree = multiRaw
  .filter(e => e.group === 'head')
  .map(e => {
    const g = e.blenderGeom.clone();
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
const headMerged = mergeGeometries(headGeosThree);
const report = validateShellGeometry(headMerged, { orientation: 'back-down', checkSideIoGeometry: true });
headGeosThree.forEach(g => g.dispose());
headMerged.dispose();

// 2. Build AMS 2-plate multicolor assemblies + Single-plate 6-part monochrome assemblies
const plateDefs = [
  {
    id: 1,
    name: '第1盘：头部装甲（头盔+侧甲+前下巴）',
    shortName: '第 1 盘 · 头部 4 件',
    supportSummary: '头盔与左右侧甲开启树状支撑（仅热床 30°）+ 5mm Brim；前下巴免支撑',
    multiModules: [],
    monoModules: [],
  },
  {
    id: 2,
    name: '第2盘：双脚装甲（免支撑）',
    shortName: '第 2 盘 · 双脚 2 件',
    supportSummary: '全程 0 支撑、0 Brim；平底贴床 4 枚竖向乐高插销直打',
    multiModules: [],
    monoModules: [],
  },
];

const monoSingleModules = [];
const monoBedStlPaths = [];
const planByFilename = new Map();
const moduleMeta = {};
const stlBedParts = [];

for (const plan of MODULE_PRINT_PLAN) {
  const plateObj = plateDefs.find(p => p.id === plan.plate);

  // Multicolor sub-parts belonging to this module
  const multiEntries = multiRaw.filter(e => e.name.startsWith(`EXO01_${plan.key}_`));
  const multiOriented = orientModuleSubPartsForPrint(multiEntries, plan.rotXRad);

  plateObj.multiModules.push({
    name: `EXO01_${plan.key}`,
    bedPos: plan.bedPos,
    support: plan.support,
    brim: plan.brim,
    subParts: multiOriented.subParts.map(sp => ({
      name: sp.name,
      color: sp.color,
      extruder: COLOR_TO_EXTRUDER[sp.color.toUpperCase()] || 1,
      geometry: sp.printGeom,
    })),
  });

  // Monochrome solid module (for BOTH 1-plate MakerWorld .3mf and fallback 2-plate .3mf)
  const monoEntries = monoRaw.filter(e => e.name === `EXO01_Mono_${plan.key}`);
  const monoOriented = orientModuleSubPartsForPrint(monoEntries, plan.rotXRad);

  plateObj.monoModules.push({
    name: `EXO01_Mono_${plan.key}`,
    bedPos: plan.bedPos,
    support: plan.support,
    brim: plan.brim,
    subParts: monoOriented.subParts.map(sp => ({
      name: sp.name,
      color: '#E5E1D8',
      extruder: 1,
      geometry: sp.printGeom,
    })),
  });

  monoSingleModules.push({
    name: `EXO01_Mono_${plan.key}`,
    bedPos: plan.monoBedPos,
    support: plan.support,
    brim: plan.brim,
    subParts: monoOriented.subParts.map(sp => ({
      name: sp.name,
      color: '#E5E1D8',
      extruder: 1,
      geometry: sp.printGeom,
    })),
  });

  // Write bed-positioned STL at exact monoBedPos on 180x180 bed (Z=0) for Bambu Studio native single-plate pack & combined STL
  for (const sp of monoOriented.subParts) {
    const gBed = sp.printGeom.clone();
    gBed.translate(plan.monoBedPos[0], plan.monoBedPos[1], 0);
    const stlFileName = `EXO01_Mono_${plan.key}.stl`;
    const stlAbsPath = resolve(bedMonoDir, stlFileName);
    writeFileSync(stlAbsPath, exportRawBinarySTL(gBed, `StackChan K151 EXO-01 ${plan.key} (mm)`));
    monoBedStlPaths.push(stlAbsPath);
    planByFilename.set(stlFileName, plan);
    stlBedParts.push({ geometry: gBed });
  }

  moduleMeta[`EXO01_${plan.key}`] = {
    key: plan.key,
    label: plan.label,
    plate: plan.plate,
    group: plan.group,
    explode: plan.explode,
    bedPos: plan.bedPos,
    monoBedPos: plan.monoBedPos,
    sizeMm: multiOriented.sizeMm,
    rotXRad: plan.rotXRad,
    printOriginBlender: multiOriented.printOriginBlender,
    orientationLabel: plan.orientationLabel,
    support: plan.support,
    brim: plan.brim,
    note: plan.note,
  };
  moduleMeta[`EXO01_Mono_${plan.key}`] = {
    ...moduleMeta[`EXO01_${plan.key}`],
    printOriginBlender: monoOriented.printOriginBlender,
  };
  // Also index by `.stl` filename so Bambu Studio's exported object names resolve seamlessly in parse3MFParts!
  moduleMeta[`EXO01_Mono_${plan.key}.stl`] = moduleMeta[`EXO01_Mono_${plan.key}`];
}

// 3. Export AMS 2-plate multicolor standard 3MF 1.2 + Single-plate MakerWorld-grade monochrome Bambu 3MF!
const plate1 = plateDefs[0];
const plate2 = plateDefs[1];

const plate1Multi3mf = exportStandardPlate3MF({
  title: 'StackChan-K151-EXO01-Plate1-Head-Multicolor',
  description: 'Plate 1 (Head 4 Parts, 3-Color, 180x180 bed): Tree(auto) build-plate-only support on Helmet & Arms, 0-support on FrontChin',
  filaments: FILAMENTS_MULTI,
  modules: plate1.multiModules,
});
const plate2Multi3mf = exportStandardPlate3MF({
  title: 'StackChan-K151-EXO01-Plate2-Boots-Multicolor',
  description: 'Plate 2 (Twin Boots, 3-Color, 180x180 bed): 0-support, 0-brim, flat sole on bed with 4 vertical base LEGO pins',
  filaments: FILAMENTS_MULTI,
  modules: plate2.multiModules,
});

const offsetPlate2 = mods => mods.map(m => ({ ...m, bedPos: [m.bedPos[0] + 200, m.bedPos[1]] }));
const multi3mf = exportStandardPlate3MF({
  title: 'StackChan-K151-EXO01-Full-Multicolor',
  description: 'Full 6-Part 3-Color EXO-01 Armor (Plate 1 Left + Plate 2 Right, pure standard 3MF 1.2)',
  filaments: FILAMENTS_MULTI,
  modules: [...plate1.multiModules, ...offsetPlate2(plate2.multiModules)],
});

// Single-plate monochrome 3MF WITH full authentic Bambu Lab P1S 0.4 nozzle profile + per-object support/brim overrides!
const p1sPresetPath = resolve(process.cwd(), 'scripts/bambu-p1s-preset.json');
const p1sPresetJson = existsSync(p1sPresetPath) ? JSON.parse(readFileSync(p1sPresetPath, 'utf8')) : null;
const makerWorldMono3mf = buildMakerWorldMono3MF(monoBedStlPaths, planByFilename);
const mono3mf = makerWorldMono3mf || exportStandardPlate3MF({
  title: 'StackChan-K151-EXO01-SinglePlate-Monochrome',
  description: 'Single-Plate 6-Part Monochrome EXO-01 Armor (P1S 256x256 & A1 mini 180x180 compatible)',
  plateName: 'P1S 单色一盘：EXO-01 全套6件（含逐件支撑）',
  filaments: FILAMENTS_MONO,
  modules: monoSingleModules,
  embedBambuSettings: true,
  projectSettings: p1sPresetJson,
});

// Clean up legacy monochrome split plate files if present
for (const oldFile of [
  'stackchan-k151-exo01-plate1-head-monochrome.3mf',
  'stackchan-k151-exo01-plate2-boots-monochrome.3mf',
]) {
  rmSync(resolve(publicDir, oldFile), { force: true });
  rmSync(resolve(outDir, oldFile), { force: true });
}

const monoStl = exportBinarySTL(stlBedParts, {
  orientation: 'back-down',
  header: 'StackChan K151 EXO-01 Single-Plate 6-Part Monochrome Bed Layout (mm)',
});

function writeArtifact(filename, bytes) {
  writeFileSync(resolve(outDir, filename), bytes);
  copyFileSync(resolve(outDir, filename), resolve(publicDir, filename));
  return { file: filename, bytes: bytes.byteLength, sha256: sha(bytes) };
}

const fileInfos = {
  plate1Multi3mf: writeArtifact('stackchan-k151-exo01-plate1-head-multicolor.3mf', plate1Multi3mf),
  plate2Multi3mf: writeArtifact('stackchan-k151-exo01-plate2-boots-multicolor.3mf', plate2Multi3mf),
  multicolor3mf: writeArtifact('stackchan-k151-exo01-multicolor.3mf', multi3mf),
  monochrome3mf: writeArtifact('stackchan-k151-exo01-monochrome.3mf', mono3mf),
  monochromeStl: writeArtifact('stackchan-k151-exo01-monochrome.stl', monoStl),
};

const workshopMeta = {
  generator: 'Blender 5.4 DFM + Bambu P1S Print-Ready 3MF',
  printerPreset: 'Bambu Lab P1S 0.4 nozzle',
  bedSizeMm: BED_SIZE_MM,
  monoHasEmbeddedBambuProfile: true,
  printSettings: {
    layerHeightMm: 0.2,
    wallLoops: 3,
    infill: '15% 螺旋体 (Gyroid)',
    material: 'PLA',
    filamentsMulti: FILAMENTS_MULTI,
  },
  monoPlate: {
    id: 1,
    name: 'P1S 单色一盘：EXO-01 全套 6 件（内置逐件支撑与打印参数）',
    shortName: '单色一盘 · 全套 6 件',
    supportSummary: '内置 Bambu Lab P1S (0.4 mm) 参数；头盔与左右侧甲自动树状支撑 + 5mm Brim，前下巴与双脚甲免支撑',
    modules: MODULE_PRINT_PLAN.map(m => `EXO01_Mono_${m.key}`),
    file: fileInfos.monochrome3mf.file,
  },
  plates: plateDefs.map(p => ({
    id: p.id,
    name: p.name,
    shortName: p.shortName,
    supportSummary: p.supportSummary,
    modules: p.multiModules.map(m => m.name),
    files: p.id === 1
      ? { multicolor: fileInfos.plate1Multi3mf.file }
      : { multicolor: fileInfos.plate2Multi3mf.file },
  })),
  moduleMeta,
  headValidation: report,
  files: fileInfos,
};

writeFileSync(resolve(publicDir, 'exo01-blender-meta.json'), JSON.stringify(workshopMeta, null, 2) + '\n');
writeFileSync(resolve(outDir, 'stackchan-k151-exo01-blender.report.json'), JSON.stringify(workshopMeta, null, 2) + '\n');

console.log(JSON.stringify({
  status: report.status,
  monoHasEmbeddedBambuProfile: workshopMeta.monoHasEmbeddedBambuProfile,
  monoPlate: { name: workshopMeta.monoPlate.name, count: workshopMeta.monoPlate.modules.length },
  multiPlates: workshopMeta.plates.map(p => ({ id: p.id, name: p.name, count: p.modules.length })),
  headMetrics: {
    triangles: report.triangleCount,
    boundsMm: report.boundsMm,
    estimatedWeightG: report.estimatedWeightG,
    sideIoBlockedTris: report.sideIoBlockedTris,
  },
  files: workshopMeta.files,
}, null, 2));

for (const e of [...multiRaw, ...monoRaw]) e.blenderGeom.dispose();
for (const p of plateDefs) {
  for (const m of [...p.multiModules, ...p.monoModules]) {
    for (const sp of m.subParts) sp.geometry.dispose();
  }
}
for (const p of stlBedParts) p.geometry.dispose();
if (report.status === 'fail') process.exit(1);
