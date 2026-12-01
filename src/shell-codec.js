import * as THREE from 'three';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Normalize geometry or part list to standard 3D-printing millimeter coordinates: XY centered at origin, minZ = 0.
export function orientGeometryForPrint(sourceGeometry, { orientation = 'back-down' } = {}) {
  const g = sourceGeometry.index ? sourceGeometry.toNonIndexed() : sourceGeometry.clone();
  if (orientation === 'upright') {
    g.rotateX(Math.PI / 2);
  }
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const cx = (bb.min.x + bb.max.x) / 2;
  const cy = (bb.min.y + bb.max.y) / 2;
  g.translate(-cx, -cy, -bb.min.z);
  g.computeBoundingBox();
  g.computeVertexNormals();
  return g;
}

function orientPartsForPrint(parts, { orientation = 'back-down' } = {}) {
  const cloned = parts.map(part => {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (orientation === 'upright') g.rotateX(Math.PI / 2);
    g.computeBoundingBox();
    return { ...part, geometry: g };
  });
  const combinedBox = new THREE.Box3();
  for (const p of cloned) combinedBox.union(p.geometry.boundingBox);
  const cx = (combinedBox.min.x + combinedBox.max.x) / 2;
  const cy = (combinedBox.min.y + combinedBox.max.y) / 2;
  const minZ = combinedBox.min.z;
  for (const p of cloned) {
    p.geometry.translate(-cx, -cy, -minZ);
    p.geometry.computeBoundingBox();
    p.geometry.computeVertexNormals();
  }
  return cloned;
}

// Export BufferGeometry (or array of { geometry }) to standard Binary STL (mm).
export function exportBinarySTL(source, { orientation = 'back-down', header = 'Stack-chan Workshop K151 DIY Shell (mm)' } = {}) {
  let parts;
  if (Array.isArray(source)) {
    parts = orientPartsForPrint(source, { orientation });
  } else {
    parts = [{ geometry: orientGeometryForPrint(source, { orientation }) }];
  }

  let triCount = 0;
  for (const p of parts) {
    const pos = p.geometry.getAttribute('position');
    if (pos) triCount += Math.floor(pos.count / 3);
  }

  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  const headerBytes = encoder.encode(header).subarray(0, 80);
  bytes.set(headerBytes, 0);
  view.setUint32(80, triCount, true);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  let offset = 84;
  for (const p of parts) {
    const pos = p.geometry.getAttribute('position');
    const count = pos ? Math.floor(pos.count / 3) : 0;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      a.fromBufferAttribute(pos, idx);
      b.fromBufferAttribute(pos, idx + 1);
      c.fromBufferAttribute(pos, idx + 2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      n.crossVectors(ab, ac).normalize();

      view.setFloat32(offset, n.x, true); offset += 4;
      view.setFloat32(offset, n.y, true); offset += 4;
      view.setFloat32(offset, n.z, true); offset += 4;

      view.setFloat32(offset, a.x, true); offset += 4;
      view.setFloat32(offset, a.y, true); offset += 4;
      view.setFloat32(offset, a.z, true); offset += 4;

      view.setFloat32(offset, b.x, true); offset += 4;
      view.setFloat32(offset, b.y, true); offset += 4;
      view.setFloat32(offset, b.z, true); offset += 4;

      view.setFloat32(offset, c.x, true); offset += 4;
      view.setFloat32(offset, c.y, true); offset += 4;
      view.setFloat32(offset, c.z, true); offset += 4;

      view.setUint16(offset, 0, true); offset += 2;
    }
    p.geometry.dispose();
  }

  return bytes;
}

// Parse Binary or ASCII STL bytes into a THREE.BufferGeometry.
export function parseSTL(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 84) throw new Error('STL 文件过小或已损坏。');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  const expectedBinarySize = 84 + triCount * 50;

  if (triCount > 0 && Math.abs(bytes.byteLength - expectedBinarySize) <= 4 && triCount < 5_000_000) {
    const positions = new Float32Array(triCount * 9);
    const normals = new Float32Array(triCount * 9);
    let off = 84;
    for (let i = 0; i < triCount; i++) {
      const nx = view.getFloat32(off, true);
      const ny = view.getFloat32(off + 4, true);
      const nz = view.getFloat32(off + 8, true);
      off += 12;
      for (let v = 0; v < 3; v++) {
        const base = i * 9 + v * 3;
        positions[base] = view.getFloat32(off, true);
        positions[base + 1] = view.getFloat32(off + 4, true);
        positions[base + 2] = view.getFloat32(off + 8, true);
        normals[base] = nx;
        normals[base + 1] = ny;
        normals[base + 2] = nz;
        off += 12;
      }
      off += 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  const text = decoder.decode(bytes);
  if (!/^\s*solid\b/i.test(text)) {
    throw new Error('无法识别 STL 格式（既非有效二进制 STL 也非 ASCII STL）。');
  }
  const verts = [];
  const regex = /vertex\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    verts.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (verts.length < 9 || verts.length % 9 !== 0) {
    throw new Error('ASCII STL 顶点数量不合法。');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipStore(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = encoder.encode(name);
    const payload = data instanceof Uint8Array ? data : encoder.encode(String(data));
    const crc = crc32(payload);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, payload.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localChunks.push(local, payload);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, payload.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralChunks.push(central);

    offset += local.length + payload.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function escapeXml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function normalizeHexColor(color, fallback = '#D8D1C5') {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) return color.toUpperCase();
  return fallback;
}

function encodeMeshXml(geometry) {
  const pos = geometry.getAttribute('position');
  const triCount = pos ? Math.floor(pos.count / 3) : 0;
  const vertexMap = new Map();
  const vertices = [];
  const triangles = [];
  const keyOf = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;

  for (let i = 0; i < triCount; i++) {
    const idx = [];
    for (let v = 0; v < 3; v++) {
      const p = i * 3 + v;
      const x = pos.getX(p);
      const y = pos.getY(p);
      const z = pos.getZ(p);
      const k = keyOf(x, y, z);
      let vi = vertexMap.get(k);
      if (vi === undefined) {
        vi = vertices.length;
        vertexMap.set(k, vi);
        vertices.push([x, y, z]);
      }
      idx.push(vi);
    }
    if (idx[0] !== idx[1] && idx[1] !== idx[2] && idx[2] !== idx[0]) {
      triangles.push(idx);
    }
  }

  const fmt = n => (Math.abs(n) < 1e-6 ? '0' : Number(n.toFixed(4)).toString());
  const vertXml = vertices.map(([x, y, z]) => `          <vertex x="${fmt(x)}" y="${fmt(y)}" z="${fmt(z)}" />`).join('\n');
  const triXml = triangles.map(([v1, v2, v3]) => `          <triangle v1="${v1}" v2="${v2}" v3="${v3}" />`).join('\n');
  return { vertXml, triXml };
}

// Export standard millimeter 3MF model file (supports both single BufferGeometry and multi-part colored assemblies).
// Imports directly into Bambu Studio with preserved per-part object names and material colors for AMS or split printing.
export function exportBambu3MF(source, {
  name = 'StackChan-K151-Shell',
  mode = 'slip-on',
  orientation = 'back-down',
  color = '#D8D1C5',
} = {}) {
  const rawParts = Array.isArray(source)
    ? source.filter(p => p?.geometry)
    : [{ name, color, geometry: source }];

  const orientedParts = orientPartsForPrint(rawParts, { orientation });

  // Deduplicate base materials
  const colorList = [];
  const colorToIndex = new Map();
  for (const part of orientedParts) {
    const hex = normalizeHexColor(part.color, color);
    if (!colorToIndex.has(hex)) {
      colorToIndex.set(hex, colorList.length);
      colorList.push({ name: part.materialName || hex, hex });
    }
  }

  const baseMaterialsXml = colorList
    .map((m, idx) => `      <base name="${escapeXml(m.name || `Material-${idx + 1}`)}" displaycolor="${m.hex}FF" />`)
    .join('\n');

  const objectBlocks = [];
  const buildItems = [];
  let nextObjId = 2;

  for (const part of orientedParts) {
    const objId = nextObjId++;
    const pIndex = colorToIndex.get(normalizeHexColor(part.color, color)) ?? 0;
    const partName = part.name || `${name}-part-${objId}`;
    const { vertXml, triXml } = encodeMeshXml(part.geometry);
    objectBlocks.push(`    <object id="${objId}" name="${escapeXml(partName)}" type="model" pid="1" pindex="${pIndex}">
      <mesh>
        <vertices>
${vertXml}
        </vertices>
        <triangles>
${triXml}
        </triangles>
      </mesh>
    </object>`);
    buildItems.push(`    <item objectid="${objId}" />`);
    part.geometry.dispose();
  }

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${escapeXml(name)}</metadata>
  <metadata name="Designer">Stack-chan Workshop</metadata>
  <metadata name="Description">M5Stack K151 StackChan DIY Shell (${escapeXml(mode)})</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialsXml}
    </basematerials>
${objectBlocks.join('\n')}
  </resources>
  <build>
${buildItems.join('\n')}
  </build>
</model>
`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;

  return buildZipStore([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: relsXml },
    { name: '3D/3dmodel.model', data: modelXml },
  ]);
}

// Export a pure standard 3MF 1.2 Core single-plate (or grouped multi-module) file:
// - Standard <basematerials> + <components> keeps multi-color sub-parts locked inside each module
// - Exact bed placement via <build><item transform="1 0 0 0 1 0 0 0 1 tx ty 0"/> (Z=0 flat on bed)
// - Zero vendor-private XML extensions -> 100% safe across Bambu Studio, OrcaSlicer, PrusaSlicer, Blender
export function exportStandardPlate3MF({
  title = 'StackChan-K151-EXO01-Plate',
  description = 'M5Stack K151 StackChan EXO-01 Print-Ready Plate (mm)',
  plateName = '',
  filaments = [{ name: 'PLA_Matte', color: '#E5E1D8' }],
  modules = [],
  embedBambuSettings = false,
  projectSettings = null,
} = {}) {
  const fmt = n => (Math.abs(n) < 1e-6 ? '0' : Number(n.toFixed(4)).toString());
  const baseMaterialsXml = filaments
    .map((f, i) => `      <base name="${escapeXml(f.name || `Material-${i + 1}`)}" displaycolor="${normalizeHexColor(f.color)}FF" />`)
    .join('\n');

  const colorToPIndex = new Map();
  filaments.forEach((f, idx) => colorToPIndex.set(normalizeHexColor(f.color), idx));

  const meshObjectsXml = [];
  const assemblyObjectsXml = [];
  const buildItemsXml = [];
  const settingsObjectsXml = [];
  const settingsInstancesXml = [];
  let nextSubId = 2;
  let nextAsmId = 100;

  function recordModuleSettings(topObjId, mod, faceCount) {
    if (!embedBambuSettings) return;
    const sup = mod.support || {};
    const brim = mod.brim || {};
    const metaLines = [
      `    <metadata key="name" value="${escapeXml(mod.name)}"/>`,
      `    <metadata key="extruder" value="1"/>`,
      `    <metadata face_count="${faceCount}"/>`,
    ];
    if (sup.enable) {
      metaLines.push(
        `    <metadata key="enable_support" value="1"/>`,
        `    <metadata key="support_type" value="${escapeXml(sup.type || 'tree(auto)')}"/>`,
        `    <metadata key="support_style" value="${escapeXml(sup.style || 'organic')}"/>`,
        `    <metadata key="support_on_build_plate_only" value="${sup.buildPlateOnly !== false ? '1' : '0'}"/>`,
      );
      if (sup.thresholdAngle != null) {
        metaLines.push(`    <metadata key="support_threshold_angle" value="${sup.thresholdAngle}"/>`);
      }
      if (sup.topZDistance != null) {
        metaLines.push(`    <metadata key="support_top_z_distance" value="${sup.topZDistance}"/>`);
      }
    } else {
      metaLines.push(`    <metadata key="enable_support" value="0"/>`);
    }
    if (brim.type === 'no_brim') {
      metaLines.push(
        `    <metadata key="brim_type" value="no_brim"/>`,
        `    <metadata key="brim_width" value="0"/>`,
      );
    } else if (brim.type) {
      metaLines.push(
        `    <metadata key="brim_type" value="${escapeXml(brim.type)}"/>`,
        `    <metadata key="brim_width" value="${brim.width ?? 5}"/>`,
      );
    }
    settingsObjectsXml.push(`  <object id="${topObjId}">\n${metaLines.join('\n')}\n  </object>`);
    settingsInstancesXml.push(
      `    <model_instance>\n      <metadata key="object_id" value="${topObjId}"/>\n      <metadata key="instance_id" value="0"/>\n    </model_instance>`,
    );
  }

  for (const mod of modules) {
    const subParts = (mod.subParts || []).filter(sp => sp?.geometry);
    if (!subParts.length) continue;

    const [bx, by] = mod.bedPos || [90, 90];
    if (subParts.length === 1) {
      // Single-color module: emit direct mesh object + build item
      const sp = subParts[0];
      const objId = nextSubId++;
      const pIndex = colorToPIndex.get(normalizeHexColor(sp.color, filaments[0]?.color)) ?? 0;
      const g = sp.geometry.index ? sp.geometry.toNonIndexed() : sp.geometry;
      const faceCount = Math.floor((g.getAttribute('position')?.count || 0) / 3);
      const { vertXml, triXml } = encodeMeshXml(g);
      meshObjectsXml.push(`    <object id="${objId}" name="${escapeXml(mod.name)}" type="model" pid="1" pindex="${pIndex}">
      <mesh>
        <vertices>
${vertXml}
        </vertices>
        <triangles>
${triXml}
        </triangles>
      </mesh>
    </object>`);
      buildItemsXml.push(`    <item objectid="${objId}" transform="1 0 0 0 1 0 0 0 1 ${fmt(bx)} ${fmt(by)} 0" />`);
      recordModuleSettings(objId, mod, faceCount);
      continue;
    }

    // Multi-color module: sub-meshes grouped under one standard 3MF <components> assembly so colors stay locked together
    const compRefs = [];
    let totalFaces = 0;
    for (const sp of subParts) {
      const subId = nextSubId++;
      const pIndex = colorToPIndex.get(normalizeHexColor(sp.color, filaments[0]?.color)) ?? 0;
      const g = sp.geometry.index ? sp.geometry.toNonIndexed() : sp.geometry;
      totalFaces += Math.floor((g.getAttribute('position')?.count || 0) / 3);
      const { vertXml, triXml } = encodeMeshXml(g);
      meshObjectsXml.push(`    <object id="${subId}" name="${escapeXml(sp.name || `${mod.name}_${subId}`)}" type="model" pid="1" pindex="${pIndex}">
      <mesh>
        <vertices>
${vertXml}
        </vertices>
        <triangles>
${triXml}
        </triangles>
      </mesh>
    </object>`);
      compRefs.push(`        <component objectid="${subId}" />`);
    }

    const asmId = nextAsmId++;
    assemblyObjectsXml.push(`    <object id="${asmId}" name="${escapeXml(mod.name)}" type="model">
      <components>
${compRefs.join('\n')}
      </components>
    </object>`);
    buildItemsXml.push(`    <item objectid="${asmId}" transform="1 0 0 0 1 0 0 0 1 ${fmt(bx)} ${fmt(by)} 0" />`);
    recordModuleSettings(asmId, mod, totalFaces);
  }

  const bambuXmlns = embedBambuSettings ? ' xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"' : '';
  const bambuMetaXml = embedBambuSettings
    ? '\n  <metadata name="Application">BambuStudio-02.09.01.70</metadata>\n  <metadata name="BambuStudio:3mfVersion">1</metadata>'
    : '';

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${bambuXmlns}>${bambuMetaXml}
  <metadata name="Title">${escapeXml(title)}</metadata>
  <metadata name="Designer">Stack-chan Workshop</metadata>
  <metadata name="Description">${escapeXml(description)}</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialsXml}
    </basematerials>
${meshObjectsXml.join('\n')}
${assemblyObjectsXml.join('\n')}
  </resources>
  <build>
${buildItemsXml.join('\n')}
  </build>
</model>
`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />${embedBambuSettings ? '\n  <Default Extension="config" ContentType="text/xml" />' : ''}
</Types>
`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;

  const zipFiles = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: relsXml },
    { name: '3D/3dmodel.model', data: modelXml },
  ];

  if (embedBambuSettings) {
    const defaultProjSettings = {
      from: 'project',
      version: '02.09.01.70',
      printer_model: 'Bambu Lab P1S',
      printer_settings_id: 'Bambu Lab P1S 0.4 nozzle',
      print_settings_id: '0.20mm Standard @BBL X1C',
      filament_settings_id: filaments.map(() => 'Bambu PLA Basic @BBL P1S 0.4 nozzle'),
      printable_area: ['0x0', '256x0', '256x256', '0x256'],
      printable_height: '250',
      nozzle_diameter: ['0.4'],
      ...(projectSettings || {}),
      filament_colour: filaments.map(f => normalizeHexColor(f.color)),
      filament_type: filaments.map(f => f.type || 'PLA'),
      layer_height: '0.2',
      initial_layer_print_height: '0.2',
      wall_loops: '3',
      sparse_infill_density: '15%',
      sparse_infill_pattern: 'gyroid',
      enable_support: '1',
      support_type: 'tree(auto)',
      support_style: 'organic',
      support_on_build_plate_only: '1',
      support_threshold_angle: '30',
      support_top_z_distance: '0.2',
      support_interface_top_layers: '3',
      brim_type: 'outer_only',
      brim_width: '5',
      enable_prime_tower: '0',
    };
    const modelSettingsXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${settingsObjectsXml.join('\n')}
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value="${escapeXml(plateName || title)}"/>
    <metadata key="locked" value="false"/>
${settingsInstancesXml.join('\n')}
  </plate>
</config>
`;
    const sliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="02.09.01.70"/>
  </header>
</config>
`;
    zipFiles.push(
      { name: 'Metadata/project_settings.config', data: JSON.stringify(defaultProjSettings, null, 2) },
      { name: 'Metadata/model_settings.config', data: modelSettingsXml },
      { name: 'Metadata/slice_info.config', data: sliceInfoXml },
    );
  }

  return buildZipStore(zipFiles);
}

async function inflateRawBytes(compressed) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }
  const { inflateRawSync } = await import('node:zlib');
  return new Uint8Array(inflateRawSync(compressed));
}

async function read3MFZipEntries(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('无效的 3MF 文件（未找到 ZIP 目录）。');

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map();

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (/\.(model|config)$/i.test(name)) {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawSlice = bytes.subarray(dataStart, dataStart + compSize);
      let raw;
      if (method === 0) raw = rawSlice;
      else if (method === 8) raw = await inflateRawBytes(rawSlice);
      else throw new Error(`3MF 压缩方式不支持（method=${method}）。`);
      entries.set(name.replace(/^\/+/, ''), decoder.decode(raw));
    }
  }
  return entries;
}

function parseMeshBlockPositions(block) {
  const vertices = [];
  const vRegex = /<vertex\s+[^>]*x="([^"]+)"[^>]*y="([^"]+)"[^>]*z="([^"]+)"/g;
  let m;
  while ((m = vRegex.exec(block)) !== null) {
    vertices.push(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  const positions = [];
  const tRegex = /<triangle\s+[^>]*v1="(\d+)"[^>]*v2="(\d+)"[^>]*v3="(\d+)"/g;
  while ((m = tRegex.exec(block)) !== null) {
    for (const idx of [Number(m[1]), Number(m[2]), Number(m[3])]) {
      const base = idx * 3;
      if (base + 2 >= vertices.length) throw new Error('3MF 三角形索引越界。');
      positions.push(vertices[base], vertices[base + 1], vertices[base + 2]);
    }
  }
  return positions;
}

function apply3MFTransform(geometry, transformStr) {
  if (!transformStr) return;
  const nums = transformStr.trim().split(/\s+/).map(Number);
  if (nums.length !== 12 || !nums.every(Number.isFinite)) return;
  // 3MF 3x4 row-vector affine matrix [m00 m01 m02 m10 m11 m12 m20 m21 m22 tx ty tz]
  const m = new THREE.Matrix4().set(
    nums[0], nums[3], nums[6], nums[9],
    nums[1], nums[4], nums[7], nums[10],
    nums[2], nums[5], nums[8], nums[11],
    0, 0, 0, 1,
  );
  geometry.applyMatrix4(m);
}

// Parse standard .3mf OR Bambu Studio multi-plate .3mf preserving named parts, plates, and colors.
export async function parse3MFParts(input) {
  const entries = await read3MFZipEntries(input);
  const mainXml = entries.get('3D/3dmodel.model') || [...entries.entries()].find(([k]) => /\.model$/i.test(k))?.[1];
  if (!mainXml) throw new Error('3MF 包中未找到 3D .model 网格文件。');

  const materials = [];
  const baseRegex = /<base\s+([^>]+)\/?>/g;
  let bm;
  while ((bm = baseRegex.exec(mainXml)) !== null) {
    const attrs = bm[1];
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const colorMatch = attrs.match(/\bdisplaycolor="(#[0-9a-fA-F]{6})[0-9a-fA-F]{0,2}"/);
    materials.push({
      name: nameMatch ? nameMatch[1] : `Material-${materials.length + 1}`,
      color: colorMatch ? colorMatch[1].toUpperCase() : '#D8D1C5',
    });
  }

  // Optional Bambu Studio project_settings.config filament colors & model_settings.config plate/extruder mapping
  let filamentColors = [];
  const projStr = entries.get('Metadata/project_settings.config');
  if (projStr) {
    try {
      const proj = JSON.parse(projStr);
      if (Array.isArray(proj.filament_colour)) {
        filamentColors = proj.filament_colour.map(c => normalizeHexColor(c));
      }
    } catch { /* ignore */ }
  }

  const objPlateMap = new Map();
  const objSettingsMap = new Map();
  const partExtruderMap = new Map();
  const settingsXml = entries.get('Metadata/model_settings.config');
  if (settingsXml) {
    const plateRegex = /<plate>([\s\S]*?)<\/plate>/g;
    let pm;
    while ((pm = plateRegex.exec(settingsXml)) !== null) {
      const body = pm[1];
      const pidMatch = body.match(/key="plater_id"\s+value="(\d+)"/);
      const plateNum = pidMatch ? Number(pidMatch[1]) : 1;
      const instRegex = /<model_instance>([\s\S]*?)<\/model_instance>/g;
      let im;
      while ((im = instRegex.exec(body)) !== null) {
        const oidMatch = im[1].match(/key="object_id"\s+value="([^"]+)"/);
        if (oidMatch) objPlateMap.set(oidMatch[1], plateNum);
      }
    }

    const sObjRegex = /<object\s+id="([^"]+)">([\s\S]*?)<\/object>/g;
    let sm;
    while ((sm = sObjRegex.exec(settingsXml)) !== null) {
      const oid = sm[1];
      const body = sm[2];
      const supMatch = body.match(/key="enable_support"\s+value="([^"]+)"/);
      const nameMatch = body.match(/key="name"\s+value="([^"]+)"/);
      objSettingsMap.set(oid, {
        name: nameMatch?.[1] || '',
        enableSupport: supMatch?.[1] === '1',
      });
      const pRegex = /<part\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/part>/g;
      let prm;
      while ((prm = pRegex.exec(body)) !== null) {
        const exMatch = prm[2].match(/key="extruder"\s+value="(\d+)"/);
        if (exMatch) partExtruderMap.set(`${oid}:${prm[1]}`, Number(exMatch[1]));
      }
    }
  }

  // Parse build items (order & transform per objectid)
  const buildItems = [];
  const itemRegex = /<item\s+([^>]+)\/?>/g;
  let itm;
  while ((itm = itemRegex.exec(mainXml)) !== null) {
    const oid = itm[1].match(/\bobjectid="([^"]+)"/)?.[1];
    const xform = itm[1].match(/\btransform="([^"]+)"/)?.[1] || '';
    if (oid) buildItems.push({ objectid: oid, transform: xform });
  }

  // Index all <object> blocks inside 3D/3dmodel.model first (supports standard 3MF 1.2 inline <components>!)
  const mainObjects = new Map();
  const objRegex = /<object\s+([^>]*)>([\s\S]*?)<\/object>/g;
  let om;
  while ((om = objRegex.exec(mainXml)) !== null) {
    const attrs = om[1];
    const body = om[2];
    const id = attrs.match(/\bid="([^"]*)"/)?.[1];
    if (!id) continue;
    const name = attrs.match(/\bname="([^"]*)"/)?.[1] || objSettingsMap.get(id)?.name || `Part-${id}`;
    const pindexMatch = attrs.match(/\bpindex="(\d+)"/);
    const matIdx = pindexMatch ? Number(pindexMatch[1]) : 0;
    const compMatches = [...body.matchAll(/<component\s+([^>]+)\/?>/g)];
    const meshMatch = compMatches.length ? null : body.match(/<mesh>[\s\S]*?<\/mesh>/);
    mainObjects.set(id, {
      id,
      name,
      matIdx,
      compMatches: compMatches.map(cm => cm[1]),
      meshBlock: meshMatch ? meshMatch[0] : null,
    });
  }

  // Helper to resolve external /3D/Objects/*.model objects
  const externalModelCache = new Map();
  function getExternalObject(pathKey, subId) {
    const norm = pathKey.replace(/^\/+/, '');
    if (!externalModelCache.has(norm)) {
      const map = new Map();
      const xml = entries.get(norm);
      if (xml) {
        const r = /<object\s+([^>]*)>([\s\S]*?)<\/object>/g;
        let m;
        while ((m = r.exec(xml)) !== null) {
          const id = m[1].match(/\bid="([^"]*)"/)?.[1];
          const name = m[1].match(/\bname="([^"]*)"/)?.[1];
          const mesh = m[2].match(/<mesh>[\s\S]*?<\/mesh>/)?.[0];
          if (id && mesh) map.set(id, { id, name: name || `Part-${id}`, positions: parseMeshBlockPositions(mesh) });
        }
      }
      externalModelCache.set(norm, map);
    }
    return externalModelCache.get(norm).get(subId);
  }

  // Emit only top-level <build><item> entries when present (prevents double-counting <components> sub-meshes!)
  const targets = buildItems.length > 0
    ? buildItems
    : [...mainObjects.keys()].map(id => ({ objectid: id, transform: '' }));

  const parts = [];
  for (const item of targets) {
    const obj = mainObjects.get(item.objectid);
    if (!obj) continue;
    const plate = objPlateMap.get(obj.id) || 1;

    if (obj.compMatches.length > 0) {
      for (const cAttrs of obj.compMatches) {
        const path = cAttrs.match(/p:path="([^"]+)"/)?.[1];
        const subId = cAttrs.match(/\bobjectid="([^"]+)"/)?.[1];
        const compTransform = cAttrs.match(/\btransform="([^"]+)"/)?.[1];
        if (!subId) continue;

        let subName;
        let positions;
        let mat;
        let extruder;
        if (path) {
          const ext = getExternalObject(path, subId);
          if (!ext || ext.positions.length < 9) continue;
          subName = ext.name;
          positions = ext.positions;
          extruder = partExtruderMap.get(`${obj.id}:${subId}`) || 1;
          mat = materials[extruder - 1] || { name: `Filament-${extruder}`, color: filamentColors[extruder - 1] || '#D8D1C5' };
        } else {
          const subObj = mainObjects.get(subId);
          if (!subObj || !subObj.meshBlock) continue;
          positions = parseMeshBlockPositions(subObj.meshBlock);
          if (positions.length < 9) continue;
          subName = subObj.name;
          extruder = subObj.matIdx + 1;
          mat = materials[subObj.matIdx] || { name: 'Default', color: '#D8D1C5' };
        }

        const localGeometry = new THREE.BufferGeometry();
        localGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
        apply3MFTransform(localGeometry, compTransform);
        localGeometry.computeVertexNormals();
        localGeometry.computeBoundingBox();
        localGeometry.computeBoundingSphere();

        const geometry = localGeometry.clone();
        apply3MFTransform(geometry, item.transform);
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        parts.push({
          id: `${obj.id}:${subId}`,
          name: subName,
          moduleName: obj.name,
          plate,
          extruder,
          enableSupport: objSettingsMap.get(obj.id)?.enableSupport ?? false,
          color: filamentColors[extruder - 1] || mat.color,
          materialName: mat.name,
          geometry,
          localGeometry,
        });
      }
      continue;
    }

    if (!obj.meshBlock) continue;
    const positions = parseMeshBlockPositions(obj.meshBlock);
    if (positions.length < 9) continue;
    const mat = materials[obj.matIdx] || { name: 'Default', color: '#D8D1C5' };

    const localGeometry = new THREE.BufferGeometry();
    localGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    localGeometry.computeVertexNormals();
    localGeometry.computeBoundingBox();
    localGeometry.computeBoundingSphere();

    const geometry = localGeometry.clone();
    apply3MFTransform(geometry, item.transform);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    parts.push({
      id: obj.id,
      name: obj.name,
      moduleName: obj.name,
      plate,
      extruder: obj.matIdx + 1,
      enableSupport: objSettingsMap.get(obj.id)?.enableSupport ?? false,
      color: mat.color,
      materialName: mat.name,
      geometry,
      localGeometry,
    });
  }

  if (parts.length === 0) {
    const geometry = await parse3MF(input);
    return [{ id: '1', name: 'Model', moduleName: 'Model', plate: 1, extruder: 1, color: materials[0]?.color || '#D8D1C5', materialName: materials[0]?.name || 'Default', geometry }];
  }
  return parts;
}

// Parse standard or multi-plate .3mf into a merged THREE.BufferGeometry.
export async function parse3MF(input) {
  const parts = await parse3MFParts(input);
  const chunks = [];
  let totalLen = 0;
  for (const p of parts) {
    const pos = p.geometry.getAttribute('position');
    if (pos) {
      chunks.push(pos.array);
      totalLen += pos.array.length;
    }
    p.geometry.dispose();
    p.localGeometry?.dispose();
  }
  if (totalLen < 9) throw new Error('3MF 模型中未解析到有效三角形。');
  const merged = new Float32Array(totalLen);
  let off = 0;
  for (const arr of chunks) {
    merged.set(arr, off);
    off += arr.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export async function parseShellFile(filename, bytes) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.3mf')) return parse3MF(bytes);
  if (lower.endsWith('.stl')) return parseSTL(bytes);
  throw new Error('仅支持 .stl 或 .3mf 三维模型文件。');
}
