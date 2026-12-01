#!/usr/bin/env node
// Local official-WASM preview for a Stack-chan Grok-template MOD.
//   npm install
//   node build.mjs && node preview.mjs
// Prefers a machine-local Chrome / Chromium / Edge, headless, with a temporary
// profile. Does not attach to an already-open window or everyday profile.

import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const ACTIVITY_BUDGET = 256 * 1024;
const EXPECTED_XS = [17, 9, 2];

export const PANELS = [
  ['idle', '待机'],
  ['happy', '开心'],
  ['disturbed', '被打扰'],
  ['sleepy', '犯困'],
  ['gaze-left', '向左看'],
  ['gaze-right', '向右看'],
];

const RUNTIME_PINS = {
  pagesCommit: 'ac65506a8ca78ea369c9371ca491512894732624',
  sourceCommit: 'b050a44592ab847f0f4c2ceb6eb350a02bcb609a',
  files: {
    'simulator/mc.js': 'a673c4002f5ced12fc9b28c31cf5cd84f55f993268a68f763259c9d7b79bc83a',
    'simulator/mc.wasm': 'a51d01ab543c72e0df52ab137b7fa049856ff99647053830b3dc2a0e71124ee8',
    'simulator/bridge.mjs': 'f4a2a66baf6000d9c29597f570d9e23bf32057066aee47a136b35a10f00ba6c6',
  },
};

const BROWSER_PATHS = [
  process.env.CHROME_PATH,
  process.env.EDGE_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/microsoft-edge',
  '/usr/bin/microsoft-edge-stable',
  '/opt/google/chrome/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function log(...parts) {
  console.log('[preview]', ...parts);
}

function parseArgs(argv) {
  const args = { xsa: null, out: 'preview.png', noDownload: false, serve: false };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (item === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (item === '--no-download') args.noDownload = true;
    else if (item === '--serve') args.serve = true;
    else if (item.startsWith('-')) throw new Error('未知参数：' + item);
    else rest.push(item);
  }
  args.xsa = rest[0] ?? null;
  return args;
}

async function resolveArchive(explicit) {
  if (explicit) {
    const path = resolve(process.cwd(), explicit);
    if (!existsSync(path)) throw new Error('找不到 MOD：' + path);
    return path;
  }
  const names = (await readdir(process.cwd())).filter((name) => name.toLowerCase().endsWith('.xsa'));
  if (!names.length) {
    throw new Error('当前目录没有 .xsa。请先运行 node build.mjs，或传入路径：node preview.mjs role.xsa');
  }
  const ranked = [];
  for (const name of names) {
    const path = resolve(process.cwd(), name);
    ranked.push({ path, name, mtime: (await stat(path)).mtimeMs });
  }
  ranked.sort((a, b) => b.mtime - a.mtime);
  log('未指定文件，使用当前目录最新的 .xsa：' + ranked[0].name);
  return ranked[0].path;
}

export function inspectModArchive(name, bytes) {
  if (!/\.xsa$/i.test(name)) throw new Error('请提供 .xsa MOD 文件。');
  if (bytes.byteLength > 8 * 1024 * 1024) throw new Error('文件过大，不像是活动 MOD。');
  const text = (a, b) => String.fromCharCode(...bytes.subarray(a, b));
  if (bytes.length < 20 || text(4, 8) !== 'XS_A') throw new Error('这不是有效的 XS 归档。');
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.getUint32(0, false) !== bytes.length) throw new Error('归档长度不完整，请重新构建。');
  const atoms = new Set();
  let position = 8;
  let version;
  while (position < bytes.length) {
    if (position + 8 > bytes.length) throw new Error('归档结构不完整。');
    const size = data.getUint32(position, false);
    const kind = text(position + 4, position + 8);
    if (size < 8 || size > bytes.length - position || atoms.has(kind)) throw new Error('归档结构损坏。');
    atoms.add(kind);
    if (kind === 'VERS') {
      if (size !== 12) throw new Error('归档版本结构不正确。');
      version = Array.from(bytes.subarray(position + 8, position + 11));
    }
    position += size;
  }
  if (!version || !atoms.has('SYMB') || !atoms.has('MODS')) throw new Error('归档缺少必要的模块结构。');
  return { name, size: bytes.length, version };
}

export function staticChecks(info) {
  const failures = [];
  if (info.size > ACTIVITY_BUDGET) {
    failures.push(`包体 ${info.size} 字节超过活动预算 ${ACTIVITY_BUDGET} 字节（256 KiB）。`);
  }
  const xs = info.version.join('.');
  if (info.version[0] !== EXPECTED_XS[0] || info.version[1] !== EXPECTED_XS[1] || info.version[2] !== EXPECTED_XS[2]) {
    failures.push(`XS 版本是 ${xs}，活动要求 17.9.2。`);
  }
  return failures;
}

export function duplicateFrameFailure(hashes) {
  if (new Set(hashes).size !== hashes.length) return '六帧画面有重复，无法分辨全部状态或跟随方向。';
  return null;
}

function colorAt(data, x, y, width) {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

function chebyshev(a, b) {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

function quantKey(rgb) {
  return (rgb[0] >> 3) + ',' + (rgb[1] >> 3) + ',' + (rgb[2] >> 3);
}

function keyToRgb(key) {
  return key.split(',').map((n) => Number(n) * 8 + 4);
}

function distanceToOutside(silhouette, width, height) {
  const inf = 1e6;
  const dist = new Float32Array(width * height);
  for (let i = 0; i < dist.length; i++) dist[i] = silhouette[i] ? inf : 0;
  const consider = (i, candidate) => { if (candidate < dist[i]) dist[i] = candidate; };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x > 0) consider(i, dist[i - 1] + 1);
      if (y > 0) consider(i, dist[i - width] + 1);
      if (x > 0 && y > 0) consider(i, dist[i - width - 1] + 1.414);
      if (x + 1 < width && y > 0) consider(i, dist[i - width + 1] + 1.414);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (x + 1 < width) consider(i, dist[i + 1] + 1);
      if (y + 1 < height) consider(i, dist[i + width] + 1);
      if (x + 1 < width && y + 1 < height) consider(i, dist[i + width + 1] + 1.414);
      if (x > 0 && y + 1 < height) consider(i, dist[i + width - 1] + 1.414);
    }
  }
  return dist;
}

function flood(width, height, startX, startY, accept, visit) {
  const cells = [];
  const queue = [[startX, startY]];
  visit(startY * width + startX);
  while (queue.length) {
    const [x, y] = queue.pop();
    cells.push(x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (!accept(nx, ny, ni)) continue;
      visit(ni);
      queue.push([nx, ny]);
    }
  }
  return cells;
}

function componentStats(cells, dist, width) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let sumX = 0;
  let sumY = 0;
  const distances = [];
  let thin = 0;
  const count = cells.length / 2;
  for (let i = 0; i < cells.length; i += 2) {
    const x = cells[i];
    const y = cells[i + 1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    sumX += x;
    sumY += y;
    const distance = dist[y * width + x];
    distances.push(distance);
    if (distance <= 2.5) thin += 1;
  }
  distances.sort((a, b) => a - b);
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  return {
    pixels: count,
    medianDistance: distances[Math.floor((distances.length - 1) / 2)] ?? 0,
    thinRatio: count ? thin / count : 0,
    solidity: count / (boxW * boxH),
    centroidX: sumX / count,
    centroidY: sumY / count,
    boxW,
    boxH,
  };
}

export function analyzeFrame(pixels, width, height) {
  const data = pixels instanceof Uint8Array ? pixels : Uint8Array.from(pixels);
  if (data.length < width * height * 4) throw new Error('画面字节不足。');
  const counts = new Map();
  const bump = (x, y) => {
    const rgb = colorAt(data, x, y, width);
    if (rgb[3] < 16) return;
    const key = quantKey(rgb);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for (let x = 0; x < width; x++) { bump(x, 0); bump(x, height - 1); }
  for (let y = 1; y < height - 1; y++) { bump(0, y); bump(width - 1, y); }
  let backgroundKey = '31,31,31';
  let backgroundBest = 0;
  for (const [key, count] of counts) {
    if (count > backgroundBest) { backgroundKey = key; backgroundBest = count; }
  }
  const background = keyToRgb(backgroundKey);
  const isBg = (x, y) => {
    const rgb = colorAt(data, x, y, width);
    return rgb[3] < 16 || chebyshev(rgb, background) <= 26;
  };

  const seen = new Uint8Array(width * height);
  const components = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (seen[start] || isBg(x, y)) continue;
      const cells = flood(width, height, x, y, (nx, ny, ni) => !seen[ni] && !isBg(nx, ny), (ni) => { seen[ni] = 1; });
      components.push(cells);
    }
  }
  components.sort((a, b) => b.length - a.length);
  const face = new Uint8Array(width * height);
  const largest = components[0] ?? [];
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0; i < largest.length; i += 2) {
    const x = largest[i];
    const y = largest[i + 1];
    face[y * width + x] = 1;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const outsideReach = new Uint8Array(width * height);
  const reachQueue = [];
  const pushBg = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (outsideReach[i] || face[i] || !isBg(x, y)) return;
    outsideReach[i] = 1;
    reachQueue.push(x, y);
  };
  for (let x = 0; x < width; x++) { pushBg(x, 0); pushBg(x, height - 1); }
  for (let y = 0; y < height; y++) { pushBg(0, y); pushBg(width - 1, y); }
  while (reachQueue.length) {
    const y = reachQueue.pop();
    const x = reachQueue.pop();
    pushBg(x + 1, y); pushBg(x - 1, y); pushBg(x, y + 1); pushBg(x, y - 1);
  }
  // Silhouette is the largest foreground mass plus background-colored holes
  // inside it (eyes that match the page background). Other blobs stay outside.
  const silhouette = new Uint8Array(width * height);
  let silhouetteCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const enclosedHole = !face[i] && !outsideReach[i] && isBg(x, y);
      if (face[i] || enclosedHole) {
        silhouette[i] = 1;
        silhouetteCount += 1;
      }
    }
  }
  const dist = distanceToOutside(silhouette, width, height);
  let inradius = 0;
  for (let i = 0; i < dist.length; i++) if (silhouette[i] && dist[i] > inradius && dist[i] < 1e5) inradius = dist[i];

  const interiorCounts = new Map();
  const interiorCut = Math.max(6, inradius * 0.45);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!silhouette[i] || dist[i] < interiorCut) continue;
      const rgb = colorAt(data, x, y, width);
      if (isBg(x, y)) continue;
      const key = quantKey(rgb);
      interiorCounts.set(key, (interiorCounts.get(key) ?? 0) + 1);
    }
  }
  let bodyKey = backgroundKey;
  let bodyBest = 0;
  for (const [key, count] of interiorCounts) if (count > bodyBest) { bodyKey = key; bodyBest = count; }
  const body = keyToRgb(bodyKey);
  const isBody = (x, y) => chebyshev(colorAt(data, x, y, width), body) <= 48;

  const eyeSeen = new Uint8Array(width * height);
  const eyeBlobs = [];
  const faceW = maxX >= minX ? maxX - minX + 1 : 0;
  const faceH = maxY >= minY ? maxY - minY + 1 : 0;
  const minEye = Math.max(40, Math.round(silhouetteCount * 0.003));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (eyeSeen[start] || !silhouette[start] || isBody(x, y)) continue;
      const cells = flood(
        width, height, x, y,
        (nx, ny, ni) => !eyeSeen[ni] && silhouette[ni] && !isBody(nx, ny),
        (ni) => { eyeSeen[ni] = 1; },
      );
      const stats = componentStats(cells, dist, width);
      const coversFace = faceW > 0 && stats.boxW > faceW * 0.85 && stats.boxH > faceH * 0.85;
      if (stats.pixels < minEye || stats.solidity < 0.5 || coversFace) continue;
      eyeBlobs.push(stats);
    }
  }
  eyeBlobs.sort((a, b) => b.pixels - a.pixels);
  const eyes = eyeBlobs.slice(0, 2).map(({ boxW, boxH, ...eye }) => eye);
  let centroidX = null;
  if (eyes.length) {
    let weight = 0;
    let sum = 0;
    for (const eye of eyes) { sum += eye.centroidX * eye.pixels; weight += eye.pixels; }
    centroidX = sum / weight;
  }

  const looseSeen = new Uint8Array(width * height);
  let looseEyePixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (looseSeen[start] || silhouette[start] || isBg(x, y) || isBody(x, y)) continue;
      let near = 0;
      const cells = flood(
        width, height, x, y,
        (nx, ny, ni) => !looseSeen[ni] && !silhouette[ni] && !isBg(nx, ny) && !isBody(nx, ny),
        (ni) => { looseSeen[ni] = 1; },
      );
      const count = cells.length / 2;
      for (let i = 0; i < cells.length; i += 2) {
        const cx = cells[i];
        const cy = cells[i + 1];
        let close = false;
        for (let dy = -2; dy <= 2 && !close; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            if (silhouette[ny * width + nx]) { close = true; break; }
          }
        }
        if (close) near += 1;
      }
      if (count >= 20 && near / count < 0.8) looseEyePixels += count;
    }
  }

  const band = Math.min(40, height);
  let darkBand = 0;
  for (let y = 0; y < band; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = colorAt(data, x, y, width);
      if (rgb[3] >= 16 && rgb[0] < 72 && rgb[1] < 72 && rgb[2] < 72) darkBand += 1;
    }
  }

  return {
    silhouetteCount,
    inradius,
    hostBar: darkBand > width * band * 0.45,
    looseEyePixels,
    eyes,
    centroidX,
    body,
    background,
  };
}

export function checkEyes(frames) {
  const failures = [];
  const warnings = [];
  for (const frame of frames) {
    const report = analyzeFrame(frame.data, frame.width, frame.height);
    frame.analysis = report;
    const gaze = frame.id === 'gaze-left' || frame.id === 'gaze-right';
    if ((frame.id === 'idle' || gaze) && report.silhouetteCount < 1000) {
      failures.push(`${frame.label}：画面几乎是空白，没有检测出脸。`);
    }
    if (frame.id === 'idle' && report.hostBar) {
      failures.push(`${frame.label}：画面上方仍是 Host 顶栏，角色像素还没有铺开。`);
    }
    if (gaze && report.looseEyePixels >= 24) {
      failures.push(`${frame.label}：有 ${report.looseEyePixels} 个眼睛颜色的像素落在脸部剪影外。`);
    }
    if (!gaze) continue;
    if (!report.eyes.length) {
      warnings.push(`${frame.label}：没能从颜色里分出紧凑的眼睛色块。请打开 preview.png 目视确认眼睛仍在脸内。`);
      continue;
    }
    const limit = Math.max(3.2, report.inradius * 0.1);
    for (const eye of report.eyes) {
      if (eye.medianDistance < limit) {
        failures.push(`${frame.label}：眼睛中位距离轮廓仅 ${eye.medianDistance.toFixed(1)}px（脸的内接半径约 ${report.inradius.toFixed(0)}px），可能贴在耳朵等薄凸起上。`);
      } else if (eye.thinRatio > 0.45) {
        failures.push(`${frame.label}：约 ${Math.round(eye.thinRatio * 100)}% 的眼睛像素贴着轮廓边缘。`);
      }
    }
  }
  const byId = Object.fromEntries(frames.map((frame) => [frame.id, frame]));
  const idleX = byId.idle?.analysis?.centroidX;
  const leftX = byId['gaze-left']?.analysis?.centroidX;
  const rightX = byId['gaze-right']?.analysis?.centroidX;
  if (idleX != null && leftX != null && leftX > idleX - 6) {
    failures.push('向左看时眼睛没有明显移向画面左侧。');
  }
  if (idleX != null && rightX != null && rightX < idleX + 6) {
    failures.push('向右看时眼睛没有明显移向画面右侧。');
  }
  if ((byId['gaze-left'] || byId['gaze-right']) && idleX == null) {
    warnings.push('待机帧没能分出眼睛，无法核对跟随方向。请目视 preview.png。');
  }
  return { failures, warnings };
}

function cacheHasRuntime(dir) {
  return Boolean(dir) && existsSync(join(dir, 'simulator', 'mc.js')) && existsSync(join(dir, 'simulator', 'mc.wasm')) && existsSync(join(dir, 'simulator', 'bridge.mjs'));
}

async function ensureRuntime() {
  for (const candidate of [join(process.cwd(), 'upstream.mjs'), join(here, 'upstream.mjs')]) {
    if (!existsSync(candidate)) continue;
    const upstream = await import(pathToFileURL(candidate).href);
    if (typeof upstream.preparePreview !== 'function') continue;
    log('使用模板 upstream.mjs 下载并校验官方运行时');
    const returned = await upstream.preparePreview();
    const hinted = returned instanceof URL ? fileURLToPath(returned) : null;
    const base = dirname(candidate);
    for (const dir of [hinted, join(base, 'preview', '.xuenuo-cache'), join(base, 'preview', '.upstream-cache')]) {
      if (cacheHasRuntime(dir)) return dir;
    }
    throw new Error('官方运行时校验后仍找不到 mc.js / mc.wasm / bridge.mjs');
  }
  const cacheDir = join(here, 'preview', '.xuenuo-cache');
  await mkdir(join(cacheDir, 'simulator'), { recursive: true });
  const raw = 'https://raw.githubusercontent.com/stack-chan/stack-chan/';
  for (const [rel, digest] of Object.entries(RUNTIME_PINS.files)) {
    const destination = join(cacheDir, rel);
    const existing = await readFile(destination).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (existing && sha256(existing) === digest) continue;
    const commit = rel.endsWith('bridge.mjs') ? RUNTIME_PINS.sourceCommit : RUNTIME_PINS.pagesCommit;
    const url = `${raw}${commit}/web/${rel}`;
    log('下载官方运行时', rel);
    const { stdout: bytes } = await run('curl', [
      '--fail', '--silent', '--show-error', '--location', '--retry', '2',
      '--connect-timeout', '10', '--max-time', '60', url,
    ], { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
    if (sha256(bytes) !== digest) throw new Error('官方运行时 SHA-256 不匹配：' + rel);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
  }
  return cacheDir;
}

function browserName(path) {
  if (/edge/i.test(path)) return 'Edge';
  if (/chromium/i.test(path)) return 'Chromium';
  return 'Chrome';
}

function findLocalBrowser() {
  for (const path of BROWSER_PATHS) {
    if (existsSync(path)) return { kind: 'executable', name: browserName(path), path };
  }
  return null;
}

async function loadPlaywright() {
  try {
    const mod = await import('playwright-core');
    const chromium = mod.chromium ?? mod.default?.chromium;
    if (!chromium) throw new Error('playwright-core 没有 chromium 导出');
    return chromium;
  } catch (error) {
    log('无法加载 playwright-core：' + error.message);
    log('请在模板目录运行：npm install');
    return null;
  }
}

async function downloadChromium(noDownload) {
  if (noDownload) return null;
  const cli = [
    join(here, 'node_modules/playwright-core/cli.js'),
    join(process.cwd(), 'node_modules/playwright-core/cli.js'),
  ].find((path) => existsSync(path));
  if (!cli) return null;
  log('本机没有找到 Chrome / Chromium / Edge。即将下载 Playwright Chromium（大约 150 MB 或更大）。本次为新下载，只用于无界面预览。');
  await run(process.execPath, [cli, 'install', 'chromium'], { stdio: 'inherit' });
  return { kind: 'downloaded', name: 'Playwright Chromium', path: null };
}

async function resolveBrowser(noDownload) {
  const local = findLocalBrowser();
  const chromium = await loadPlaywright();
  if (!chromium) return { chromium: null, browser: local, reason: 'missing-playwright-core' };
  if (local) return { chromium, browser: local };
  for (const channel of ['chrome', 'msedge', 'chromium']) {
    try {
      const browser = await chromium.launch({ channel, headless: true, timeout: 20000 });
      await browser.close();
      const name = channel === 'msedge' ? 'Edge' : channel === 'chromium' ? 'Chromium' : 'Chrome';
      return { chromium, browser: { kind: 'channel', name, channel } };
    } catch { /* try the next channel */ }
  }
  const downloaded = await downloadChromium(noDownload);
  if (downloaded) return { chromium, browser: downloaded };
  return { chromium, browser: null, reason: 'no-browser' };
}

async function browserVersion(browser) {
  if (!browser?.path) return '';
  try {
    const { stdout } = await run(browser.path, ['--version'], { timeout: 8000 });
    return stdout.trim();
  } catch {
    return '';
  }
}

function contentType(filePath) {
  return ({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.wasm': 'application/wasm',
    '.xsa': 'application/octet-stream',
    '.png': 'image/png',
    '.json': 'application/json',
  })[extname(filePath)] ?? 'application/octet-stream';
}

async function startServer({ archivePath, cacheDir }) {
  const hostDir = join(here, 'host');
  const runtimeDir = join(cacheDir, 'simulator');
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      let filePath;
      if (url.pathname === '/' || url.pathname === '/index.html') filePath = join(hostDir, 'preview-host.html');
      else if (url.pathname === '/preview-host.mjs') filePath = join(hostDir, 'preview-host.mjs');
      else if (url.pathname === '/mod.xsa') filePath = archivePath;
      else if (url.pathname.startsWith('/runtime/')) filePath = join(runtimeDir, url.pathname.slice('/runtime/'.length));
      else { response.writeHead(404); response.end('not found'); return; }
      const body = await readFile(filePath);
      response.writeHead(200, {
        'Content-Type': contentType(filePath),
        'Cache-Control': 'no-store',
      });
      response.end(body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500);
      response.end(String(error.message));
    }
  });
  await new Promise((resolveReady) => server.listen(0, '127.0.0.1', resolveReady));
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}/` };
}

async function handoffAndExit(archivePath) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', archivePath], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = await new Promise((resolveUrl, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => reject(new Error('本地预览页没有启动。' + err)), 20000);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const found = out.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (found) { clearTimeout(timer); resolveUrl(found[0]); }
    });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('预览页进程退出 ' + code + ' ' + err));
    });
  });
  child.unref();
  log('没有可用的无界面浏览器。已在后台保留本地预览页：' + url);
  log('进程 ' + child.pid + '。硬检查没有执行。请安装 Chrome 或 Edge，或允许下载 Chromium 后重试。只有 Safari 的 Mac 不能用这条无界面流程。');
  process.exit(1);
}

async function composeSheet(page, frames) {
  return page.evaluate((items) => {
    const gap = 14;
    const labelH = 22;
    const cellW = 320;
    const cellH = 240;
    const cols = 3;
    const rows = 2;
    const canvas = document.getElementById('sheet');
    canvas.width = gap + cols * (cellW + gap);
    canvas.height = gap + rows * (cellH + labelH + gap);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '16px ui-sans-serif, system-ui, sans-serif';
    return Promise.all(items.map((item, index) => new Promise((done) => {
      const image = new Image();
      image.onload = () => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        const x = gap + col * (cellW + gap);
        const y = gap + row * (cellH + labelH + gap);
        ctx.drawImage(image, x, y);
        ctx.fillStyle = '#222';
        ctx.fillText(item.label, x, y + cellH + 16);
        done();
      };
      image.src = item.png;
    }))).then(() => canvas.toDataURL('image/png'));
  }, frames.map(({ label, png }) => ({ label, png })));
}

async function settle(page, { minMs = 100, stableMs = 140, maxMs = 480 } = {}) {
  const start = Date.now();
  let previous = null;
  let stableFor = 0;
  while (Date.now() - start < maxMs) {
    const hash = await page.evaluate(() => window.previewApi.frameHash());
    if (hash === previous) stableFor += 50;
    else { previous = hash; stableFor = 0; }
    if (stableFor >= stableMs && Date.now() - start >= minMs) return;
    await page.waitForTimeout(50);
  }
}

async function captureSequence(page) {
  await page.waitForFunction(() => window.previewApi?.ready || window.previewApi?.error, null, { timeout: 45000 });
  const bootError = await page.evaluate(() => window.previewApi.error);
  if (bootError) throw new Error(bootError);
  await page.evaluate(() => window.previewApi.waitForCharacter());
  await page.evaluate(() => window.previewApi.ensureIdle());
  await page.evaluate(() => window.previewApi.waitForCharacter());
  const wait = (state) => page.evaluate((name) => window.previewApi.waitForState(name), state);
  const grab = async (id, label) => {
    const frame = await page.evaluate(() => window.previewApi.grabPixels());
    const data = Buffer.from(frame.raw, 'base64');
    return { id, label, width: frame.width, height: frame.height, png: frame.png, data };
  };
  await settle(page, { maxMs: 360 });
  const frames = [await grab('idle', '待机')];
  await page.evaluate(() => window.previewApi.pushButton('a'));
  await wait('happy');
  await settle(page, { maxMs: 420 });
  frames.push(await grab('happy', '开心'));
  await page.evaluate(() => window.previewApi.pushButton('b'));
  await wait('disturbed');
  await settle(page, { minMs: 180, stableMs: 1000, maxMs: 420 });
  frames.push(await grab('disturbed', '被打扰'));
  await page.evaluate(() => window.previewApi.pushButton('c'));
  await wait('sleepy');
  await settle(page, { maxMs: 480 });
  frames.push(await grab('sleepy', '犯困'));
  await page.evaluate(() => window.previewApi.tap(160, 132));
  await wait('idle');
  await settle(page, { maxMs: 420 });
  await page.evaluate(() => window.previewApi.setGaze(-1, 0));
  await settle(page, { minMs: 180, maxMs: 460 });
  frames.push(await grab('gaze-left', '向左看'));
  await page.evaluate(() => window.previewApi.setGaze(1, 0));
  await settle(page, { minMs: 180, maxMs: 460 });
  frames.push(await grab('gaze-right', '向右看'));
  await page.evaluate(() => window.previewApi.endGaze());
  const info = await page.evaluate(() => ({
    metadata: window.previewApi.metadata,
    transitions: window.previewApi.transitions,
    bufferChangeCount: window.previewApi.bufferChangeCount,
  }));
  return { frames, info };
}

async function launchContext(chromium, browserSpec) {
  const profile = await mkdtemp(join(tmpdir(), 'stackchan-preview-'));
  const args = [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
  ];
  const options = {
    headless: true,
    viewport: { width: 1100, height: 800 },
    args,
    timeout: 30000,
  };
  if (browserSpec.path) options.executablePath = browserSpec.path;
  if (browserSpec.channel) options.channel = browserSpec.channel;
  try {
    const context = await chromium.launchPersistentContext(profile, options);
    return { context, profile, sandboxDisabled: false };
  } catch (error) {
    await rm(profile, { recursive: true, force: true });
    const retryProfile = await mkdtemp(join(tmpdir(), 'stackchan-preview-'));
    log('无界面启动失败，改用 --no-sandbox 再试：' + error.message.split('\n')[0]);
    const context = await chromium.launchPersistentContext(retryProfile, {
      ...options,
      args: [...args, '--no-sandbox', '--disable-dev-shm-usage'],
    });
    return { context, profile: retryProfile, sandboxDisabled: true };
  }
}

async function main() {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const archivePath = await resolveArchive(args.xsa);
  const bytes = await readFile(archivePath);
  const info = inspectModArchive(archivePath, bytes);
  const failures = staticChecks(info);
  if (args.serve) {
    const cacheDir = await ensureRuntime();
    const { url } = await startServer({ archivePath, cacheDir });
    console.log(url);
    return;
  }
  log('档案', archivePath);
  log('大小', info.size, '字节；SHA-256', sha256(bytes));
  log('XS', info.version.join('.'));

  const cacheDir = await ensureRuntime();
  const hosted = await startServer({ archivePath, cacheDir });
  log('本地预览页', hosted.url);

  const resolved = await resolveBrowser(args.noDownload);
  if (!resolved.chromium || !resolved.browser) {
    hosted.server.close();
    await handoffAndExit(archivePath);
    return;
  }

  const downloaded = resolved.browser.kind === 'downloaded';
  const version = await browserVersion(resolved.browser);
  log('浏览器：' + resolved.browser.name + (version ? ' ' + version : ''));
  log(downloaded
    ? '本次新下载了 Playwright Chromium。'
    : '使用本机已有浏览器，没有下载 Chromium。无界面启动，临时配置，不使用日常窗口和登录。');
  if (resolved.browser.path) log('可执行文件', resolved.browser.path);

  let launched;
  const report = {
    archivePath,
    size: info.size,
    sha256: sha256(bytes),
    xs: info.version.join('.'),
    browser: { ...resolved.browser, version },
    downloadedChromium: downloaded,
    url: hosted.url,
    failures,
    warnings: [],
  };
  try {
    launched = await launchContext(resolved.chromium, resolved.browser);
    report.profile = launched.profile;
    report.sandboxDisabled = launched.sandboxDisabled;
    const page = launched.context.pages()[0] ?? await launched.context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await page.goto(hosted.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const captured = await captureSequence(page);
    report.metadata = captured.info.metadata;
    report.transitions = captured.info.transitions;
    report.bufferChangeCount = captured.info.bufferChangeCount;
    report.pageErrors = pageErrors;
    if (!captured.info.metadata) {
      failures.push('运行日志里没有 [stackchan-mod] 声明。请在 onContextCreated 里按提示词输出该声明。');
    }
    if (pageErrors.length) failures.push('页面出错：' + pageErrors.join('；'));
    const hashes = captured.frames.map((frame) => sha256(frame.data));
    report.frameHashes = Object.fromEntries(captured.frames.map((frame, index) => [frame.id, hashes[index]]));
    const duplicate = duplicateFrameFailure(hashes);
    if (duplicate) failures.push(duplicate);
    const eye = checkEyes(captured.frames);
    failures.push(...eye.failures);
    report.warnings.push(...eye.warnings);
    report.eye = Object.fromEntries(captured.frames.map((frame) => [frame.id, {
      silhouetteCount: frame.analysis.silhouetteCount,
      inradius: Number(frame.analysis.inradius.toFixed(2)),
      hostBar: frame.analysis.hostBar,
      looseEyePixels: frame.analysis.looseEyePixels,
      centroidX: frame.analysis.centroidX == null ? null : Number(frame.analysis.centroidX.toFixed(2)),
      eyes: frame.analysis.eyes.map((item) => ({
        pixels: item.pixels,
        medianDistance: Number(item.medianDistance.toFixed(2)),
        thinRatio: Number(item.thinRatio.toFixed(3)),
        solidity: Number(item.solidity.toFixed(3)),
      })),
    }]));
    const dataUrl = await composeSheet(page, captured.frames);
    const outPath = resolve(process.cwd(), args.out);
    await writeFile(outPath, Buffer.from(dataUrl.split(',')[1], 'base64'));
    report.out = outPath;
    log('已写出', outPath);
  } catch (error) {
    failures.push('预览运行失败：' + (error.stack || error.message));
    log(error);
  } finally {
    await launched?.context?.close().catch(() => {});
    if (launched?.profile) await rm(launched.profile, { recursive: true, force: true }).catch(() => {});
    await new Promise((resolveClose) => hosted.server.close(resolveClose));
  }

  report.failures = failures;
  report.elapsedMs = Date.now() - started;
  const reportPath = resolve(process.cwd(), 'preview-report.json');
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  for (const warning of report.warnings) log('提醒：' + warning);
  if (failures.length) {
    log('检查未通过：');
    for (const failure of failures) log('  -', failure);
    process.exitCode = 1;
  } else {
    log('硬检查通过（包体、XS 17.9.2、[stackchan-mod] 声明、六帧可分辨、待机非空、跟随未飞出轮廓）。');
    log('轮廓检查是启发式，仍请目视', report.out || 'preview.png');
    process.exitCode = 0;
  }
  log('耗时', report.elapsedMs, 'ms');
  log(downloaded ? '浏览器来源：本次下载的 Playwright Chromium。' : '浏览器来源：本机已安装，未下载 Chromium。');
}

const isDirect = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main().catch((error) => {
    console.error('[preview] 失败：', error);
    process.exit(1);
  });
}
