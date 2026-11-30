#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { buildShellAssembly, SHELL_PRESETS } from '../src/shell-geometry.js';
import { exportBambu3MF, exportBinarySTL, parseShellFile } from '../src/shell-codec.js';
import { validateShellGeometry } from '../src/shell-validator.js';

function parseArgs(argv) {
  const args = {
    preset: 'cat-slipon',
    mode: undefined,
    orientation: 'back-down',
    input: undefined,
    outDir: 'outputs/shells',
    name: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--preset') args.preset = argv[++i];
    else if (token === '--mode') args.mode = argv[++i];
    else if (token === '--orientation') args.orientation = argv[++i];
    else if (token === '--input') args.input = argv[++i];
    else if (token === '--out-dir') args.outDir = argv[++i];
    else if (token === '--name') args.name = argv[++i];
    else if (token === '--wall') args.wallThicknessMm = Number(argv[++i]);
    else if (token === '--clearance') args.clearanceMm = Number(argv[++i]);
    else if (token === '--accessory') args.accessory = argv[++i];
    else if (token === '--accessory-height') args.accessoryHeightMm = Number(argv[++i]);
    else if (token === '--all-presets') args.allPresets = true;
    else if (token === '--help' || token === '-h') args.help = true;
  }
  return args;
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function emitOne({ parts, headGeometry, name, mode, orientation, outDir, isCustomInput = false }) {
  mkdirSync(outDir, { recursive: true });
  const stlBytes = exportBinarySTL(parts, { orientation, header: `StackChan K151 ${name} (${mode}) mm` });
  const threemfBytes = exportBambu3MF(parts, { name, mode, orientation });
  const report = validateShellGeometry(headGeometry, { orientation, checkSideIoGeometry: !isCustomInput });

  const stlPath = resolve(outDir, `${name}.stl`);
  const threemfPath = resolve(outDir, `${name}.3mf`);
  const reportPath = resolve(outDir, `${name}.report.json`);

  writeFileSync(stlPath, stlBytes);
  writeFileSync(threemfPath, threemfBytes);
  const summary = {
    name,
    mode,
    orientation,
    partCount: parts.length,
    status: report.status,
    files: {
      stl: { file: basename(stlPath), bytes: stlBytes.byteLength, sha256: sha256(stlBytes) },
      threemf: { file: basename(threemfPath), bytes: threemfBytes.byteLength, sha256: sha256(threemfBytes) },
    },
    metrics: {
      triangleCount: report.triangleCount,
      boundsMm: report.boundsMm,
      volumeCm3: report.volumeCm3,
      estimatedWeightG: report.estimatedWeightG,
    },
    checks: report.checks,
  };
  writeFileSync(reportPath, JSON.stringify(summary, null, 2) + '\n');
  parts.forEach(p => p.geometry.dispose());
  headGeometry.dispose();
  return summary;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  node scripts/build-shell.mjs --preset <cat-slipon|owl-crest|mecha-replace|capsule-replace> [--out-dir outputs/shells]
  node scripts/build-shell.mjs --all-presets [--out-dir outputs/shells]
  node scripts/build-shell.mjs --input <custom.stl|.3mf> --mode <slip-on|replacement> [--name my-shell] [--out-dir outputs/shells]`);
  process.exit(0);
}

const outDir = resolve(process.cwd(), args.outDir);

if (args.input) {
  const inputPath = resolve(process.cwd(), args.input);
  const bytes = readFileSync(inputPath);
  const geometry = await parseShellFile(inputPath, bytes);
  const baseName = args.name || basename(inputPath).replace(/\.(stl|3mf)$/i, '') + '-k151';
  const mode = args.mode || 'slip-on';
  const result = await emitOne({
    parts: [{ name: baseName, color: '#dfd7ca', geometry: geometry.clone() }],
    headGeometry: geometry,
    name: baseName,
    mode,
    orientation: args.orientation,
    outDir,
    isCustomInput: true,
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'fail') process.exit(1);
} else if (args.allPresets) {
  const results = [];
  for (const preset of Object.values(SHELL_PRESETS)) {
    const assembly = buildShellAssembly({ preset: preset.id });
    assembly.geometry.dispose();
    results.push(await emitOne({
      parts: assembly.parts,
      headGeometry: assembly.headGeometry,
      name: `stackchan-k151-${preset.id}`,
      mode: assembly.envelope.config.mode,
      orientation: args.orientation,
      outDir,
    }));
  }
  console.log(JSON.stringify(results, null, 2));
  if (results.some(r => r.status === 'fail')) process.exit(1);
} else {
  const overrides = { preset: args.preset };
  if (args.mode) overrides.mode = args.mode;
  if (args.wallThicknessMm) overrides.wallThicknessMm = args.wallThicknessMm;
  if (args.clearanceMm) overrides.clearanceMm = args.clearanceMm;
  if (args.accessory) overrides.accessory = args.accessory;
  if (args.accessoryHeightMm) overrides.accessoryHeightMm = args.accessoryHeightMm;
  const assembly = buildShellAssembly(overrides);
  assembly.geometry.dispose();
  const name = args.name || `stackchan-k151-${assembly.envelope.config.preset}`;
  const result = await emitOne({
    parts: assembly.parts,
    headGeometry: assembly.headGeometry,
    name,
    mode: assembly.envelope.config.mode,
    orientation: args.orientation,
    outDir,
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'fail') process.exit(1);
}
