import { parse3MFParts } from './shell-codec.js';

let metaPromise = null;
const modeCache = new Map();
let monoStlPromise = null;

function assetUrl(relPath) {
  return new URL(relPath, typeof document !== 'undefined' ? document.baseURI : import.meta.url).href;
}

export async function loadExo01Meta() {
  if (!metaPromise) {
    metaPromise = fetch(assetUrl('./downloads/shells/exo01-blender-meta.json')).then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  }
  return metaPromise;
}

async function fetchBytes(relFile) {
  const res = await fetch(assetUrl(`./downloads/shells/${relFile}`));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function buildAssembledGeometry(localCenteredGeometry, modInfo) {
  const g = localCenteredGeometry.clone();
  const [cx, cy, minZ] = modInfo?.printOriginBlender || [0, 0, 0];
  const rotXRad = modInfo?.rotXRad || 0;
  g.translate(cx, cy, minZ);
  if (rotXRad) g.rotateX(-rotXRad);
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

function buildBedGeometryFromCentered(localCenteredGeometry, bedPos, bedSizeMm) {
  const g = localCenteredGeometry.clone();
  const [bedW, bedD] = bedSizeMm || [180, 180];
  const [bx, by] = bedPos || [bedW / 2, bedD / 2];
  g.translate(bx - bedW / 2, by - bedD / 2, 0);
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

export async function loadBlenderExo01(printMode = 'multicolor') {
  const mode = printMode === 'monochrome' ? 'monochrome' : 'multicolor';
  if (!modeCache.has(mode)) {
    const task = (async () => {
      const meta = await loadExo01Meta();
      const bedSizeMm = meta.bedSizeMm || [180, 180];
      const [bedW, bedD] = bedSizeMm;

      if (mode === 'monochrome') {
        const monoInfo = meta.files.monochrome3mf;
        const monoBytes = await fetchBytes(monoInfo.file);
        const parsedList = await parse3MFParts(monoBytes);

        const assembledTemplates = [];
        const plate1Templates = [];

        for (const p of parsedList) {
          const modName = p.moduleName || p.name;
          const cleanName = modName.replace(/\.stl$/i, '');
          const modInfo = meta.moduleMeta?.[modName] || meta.moduleMeta?.[cleanName] || {};
          const [mbx, mby] = modInfo.monoBedPos || [bedW / 2, bedD / 2];

          // Bambu-exported monochrome 3MF stores each part directly at (monoBedPos[0], monoBedPos[1], Z>=0)
          const bedGeo = p.geometry.clone();
          bedGeo.translate(-bedW / 2, -bedD / 2, 0);
          bedGeo.rotateX(-Math.PI / 2);
          bedGeo.computeVertexNormals();
          bedGeo.computeBoundingBox();

          const localCentered = p.geometry.clone();
          localCentered.translate(-mbx, -mby, 0);
          const assembledGeo = buildAssembledGeometry(localCentered, modInfo);
          localCentered.dispose();
          p.geometry.dispose();
          p.localGeometry?.dispose();

          const baseMeta = {
            id: cleanName,
            name: cleanName,
            moduleName: cleanName,
            plate: 1,
            group: modInfo.group || (/boot/i.test(cleanName) ? 'boots' : 'head'),
            color: p.color,
            materialName: p.materialName,
            explode: modInfo.explode || [0, 0, 0],
            support: modInfo.support || { enable: false },
            brim: modInfo.brim || { type: 'no_brim', width: 0 },
            bedPos: modInfo.monoBedPos || [bedW / 2, bedD / 2],
            sizeMm: modInfo.sizeMm || [0, 0, 0],
          };

          assembledTemplates.push({ ...baseMeta, geometry: assembledGeo });
          plate1Templates.push({ ...baseMeta, geometry: bedGeo });
        }

        return {
          mode,
          bedSizeMm,
          hasEmbeddedBambuProfile: Boolean(meta.monoHasEmbeddedBambuProfile),
          printSettings: meta.printSettings,
          platesMeta: [meta.monoPlate],
          moduleMeta: meta.moduleMeta,
          fileName: monoInfo.file,
          raw3mfBytes: monoBytes,
          plateFiles: { 1: { fileName: monoInfo.file, bytes: monoBytes } },
          headValidation: meta.headValidation,
          assembledTemplates,
          plateTemplates: { 1: plate1Templates },
        };
      }

      // Multicolor AMS 2-plate loading (Plate 1 Head 4 parts + Plate 2 Boots 2 parts)
      const p1Info = meta.files.plate1Multi3mf;
      const p2Info = meta.files.plate2Multi3mf;
      const fullInfo = meta.files.multicolor3mf;

      const [p1Bytes, p2Bytes, fullBytes] = await Promise.all([
        fetchBytes(p1Info.file),
        fetchBytes(p2Info.file),
        fetchBytes(fullInfo.file),
      ]);

      const [p1Parsed, p2Parsed] = await Promise.all([
        parse3MFParts(p1Bytes),
        parse3MFParts(p2Bytes),
      ]);

      const assembledTemplates = [];
      const plateTemplates = { 1: [], 2: [] };

      for (const [plateNum, parsedList] of [[1, p1Parsed], [2, p2Parsed]]) {
        for (const p of parsedList) {
          const modName = p.moduleName || p.name;
          const modInfo = meta.moduleMeta?.[modName] || {};
          const src = p.localGeometry || p.geometry;

          const assembledGeo = buildAssembledGeometry(src, modInfo);
          const bedGeo = buildBedGeometryFromCentered(src, modInfo.bedPos, bedSizeMm);
          p.geometry.dispose();
          p.localGeometry?.dispose();

          const baseMeta = {
            id: p.name,
            name: p.name,
            moduleName: modName,
            plate: plateNum,
            group: modInfo.group || (/boot/i.test(modName) ? 'boots' : 'head'),
            color: p.color,
            materialName: p.materialName,
            explode: modInfo.explode || [0, 0, 0],
            support: modInfo.support || { enable: false },
            brim: modInfo.brim || { type: 'no_brim', width: 0 },
            bedPos: modInfo.bedPos || [90, 90],
            sizeMm: modInfo.sizeMm || [0, 0, 0],
          };

          assembledTemplates.push({ ...baseMeta, geometry: assembledGeo });
          plateTemplates[plateNum].push({ ...baseMeta, geometry: bedGeo });
        }
      }

      return {
        mode,
        bedSizeMm,
        hasEmbeddedBambuProfile: false,
        printSettings: meta.printSettings,
        platesMeta: meta.plates,
        moduleMeta: meta.moduleMeta,
        fileName: fullInfo.file,
        raw3mfBytes: fullBytes,
        plateFiles: {
          1: { fileName: p1Info.file, bytes: p1Bytes },
          2: { fileName: p2Info.file, bytes: p2Bytes },
        },
        headValidation: meta.headValidation,
        assembledTemplates,
        plateTemplates,
      };
    })().catch(err => {
      modeCache.delete(mode);
      throw err;
    });
    modeCache.set(mode, task);
  }

  const cached = await modeCache.get(mode);
  const plateParts = {};
  for (const [k, list] of Object.entries(cached.plateTemplates)) {
    plateParts[k] = list.map(p => ({ ...p, geometry: p.geometry.clone() }));
  }
  return {
    mode: cached.mode,
    bedSizeMm: cached.bedSizeMm,
    hasEmbeddedBambuProfile: cached.hasEmbeddedBambuProfile,
    printSettings: cached.printSettings,
    platesMeta: cached.platesMeta,
    moduleMeta: cached.moduleMeta,
    fileName: cached.fileName,
    raw3mfBytes: cached.raw3mfBytes,
    plateFiles: cached.plateFiles,
    headValidation: cached.headValidation,
    parts: cached.assembledTemplates.map(p => ({ ...p, geometry: p.geometry.clone() })),
    plateParts,
  };
}

export async function loadBlenderExo01MonoStl() {
  if (!monoStlPromise) {
    monoStlPromise = (async () => {
      const meta = await loadExo01Meta();
      const file = meta.files.monochromeStl.file;
      return { fileName: file, bytes: await fetchBytes(file) };
    })().catch(err => {
      monoStlPromise = null;
      throw err;
    });
  }
  return monoStlPromise;
}
