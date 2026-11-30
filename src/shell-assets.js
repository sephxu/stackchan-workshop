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

export async function loadBlenderExo01(printMode = 'multicolor') {
  const mode = printMode === 'monochrome' ? 'monochrome' : 'multicolor';
  if (!modeCache.has(mode)) {
    const task = (async () => {
      const meta = await loadExo01Meta();
      const fileInfo = mode === 'monochrome' ? meta.files.monochrome3mf : meta.files.multicolor3mf;
      const res = await fetch(assetUrl(`./downloads/shells/${fileInfo.file}`));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw3mfBytes = new Uint8Array(await res.arrayBuffer());
      const parsed = await parse3MFParts(raw3mfBytes);
      const [ox, oy, oz] = meta.previewOffsetThree || [0, -43.5, 0];
      const lookup = mode === 'monochrome' ? (meta.monoPartsMeta || {}) : (meta.partsMeta || {});

      const templateParts = parsed.map(p => {
        // Restore upright print 3MF (Z-up, minZ=0) back to workshop Three.js head-centered coordinates
        p.geometry.rotateX(-Math.PI / 2);
        p.geometry.translate(ox, oy, oz);
        p.geometry.computeVertexNormals();
        p.geometry.computeBoundingBox();
        const pm = lookup[p.name] || {};
        return {
          id: p.name,
          name: p.name,
          group: pm.group || (/boot/i.test(p.name) ? 'boots' : 'head'),
          color: pm.color || p.color,
          materialName: p.materialName,
          explode: pm.explode || [0, 0, 0],
          geometry: p.geometry,
        };
      });

      return {
        mode,
        fileName: fileInfo.file,
        raw3mfBytes,
        headValidation: meta.headValidation,
        templateParts,
      };
    })().catch(err => {
      modeCache.delete(mode);
      throw err;
    });
    modeCache.set(mode, task);
  }

  const cached = await modeCache.get(mode);
  return {
    mode: cached.mode,
    fileName: cached.fileName,
    raw3mfBytes: cached.raw3mfBytes,
    headValidation: cached.headValidation,
    parts: cached.templateParts.map(p => ({ ...p, geometry: p.geometry.clone() })),
  };
}

export async function loadBlenderExo01MonoStl() {
  if (!monoStlPromise) {
    monoStlPromise = (async () => {
      const meta = await loadExo01Meta();
      const file = meta.files.monochromeStl.file;
      const res = await fetch(assetUrl(`./downloads/shells/${file}`));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { fileName: file, bytes: new Uint8Array(await res.arrayBuffer()) };
    })().catch(err => {
      monoStlPromise = null;
      throw err;
    });
  }
  return monoStlPromise;
}
