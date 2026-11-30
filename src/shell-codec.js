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

async function extract3MFModelXml(input) {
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
  let modelBytes = null;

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

    if (/\.model$/i.test(name)) {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawSlice = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) modelBytes = rawSlice;
      else if (method === 8) modelBytes = await inflateRawBytes(rawSlice);
      else throw new Error(`3MF 压缩方式不支持（method=${method}）。`);
      break;
    }
  }

  if (!modelBytes) throw new Error('3MF 包中未找到 3D .model 网格文件。');
  return decoder.decode(modelBytes);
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

// Parse standard .3mf preserving each named <object> and its <basematerials> color.
export async function parse3MFParts(input) {
  const xml = await extract3MFModelXml(input);

  const materials = [];
  const baseRegex = /<base\s+([^>]+)\/?>/g;
  let bm;
  while ((bm = baseRegex.exec(xml)) !== null) {
    const attrs = bm[1];
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const colorMatch = attrs.match(/\bdisplaycolor="(#[0-9a-fA-F]{6})[0-9a-fA-F]{0,2}"/);
    materials.push({
      name: nameMatch ? nameMatch[1] : `Material-${materials.length + 1}`,
      color: colorMatch ? colorMatch[1].toUpperCase() : '#D8D1C5',
    });
  }

  const parts = [];
  const objRegex = /<object\s+([^>]*)>([\s\S]*?)<\/object>/g;
  let om;
  while ((om = objRegex.exec(xml)) !== null) {
    const attrs = om[1];
    const body = om[2];
    const meshMatch = body.match(/<mesh>[\s\S]*?<\/mesh>/);
    if (!meshMatch) continue;
    const positions = parseMeshBlockPositions(meshMatch[0]);
    if (positions.length < 9) continue;

    const idMatch = attrs.match(/\bid="([^"]*)"/);
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const pindexMatch = attrs.match(/\bpindex="(\d+)"/);
    const matIdx = pindexMatch ? Number(pindexMatch[1]) : 0;
    const mat = materials[matIdx] || { name: 'Default', color: '#D8D1C5' };

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    parts.push({
      id: idMatch ? idMatch[1] : String(parts.length + 1),
      name: nameMatch ? nameMatch[1] : `Part-${parts.length + 1}`,
      color: mat.color,
      materialName: mat.name,
      geometry,
    });
  }

  if (parts.length === 0) {
    const geometry = await parse3MF(input);
    return [{ id: '1', name: 'Model', color: materials[0]?.color || '#D8D1C5', materialName: materials[0]?.name || 'Default', geometry }];
  }
  return parts;
}

// Parse standard .3mf (single or multi-object) into a merged THREE.BufferGeometry.
export async function parse3MF(input) {
  const xml = await extract3MFModelXml(input);
  const positions = [];

  // Parse each <mesh> block independently so multi-object 3MF vertex indices stay scoped to their mesh!
  const meshBlocks = xml.match(/<mesh>[\s\S]*?<\/mesh>/g) || [xml];
  for (const block of meshBlocks) {
    positions.push(...parseMeshBlockPositions(block));
  }

  if (positions.length < 9) throw new Error('3MF 模型中未解析到有效三角形。');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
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
