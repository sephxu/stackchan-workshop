#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parse3MFParts, parseSTL } from '../src/shell-codec.js';
import { validateUploadedShell } from '../src/shell-validator.js';

const argv = process.argv.slice(2);
let filePath;

for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--mode' || argv[i] === '--orientation') {
    i++;
  } else if (!filePath) {
    filePath = argv[i];
  }
}

if (!filePath) {
  console.error('Usage: node scripts/validate-shell.mjs <model.stl|model.3mf>');
  process.exit(2);
}

const fullPath = resolve(process.cwd(), filePath);
const bytes = new Uint8Array(readFileSync(fullPath));
const lower = fullPath.toLowerCase();
let parts;
if (lower.endsWith('.3mf')) {
  parts = await parse3MFParts(bytes);
} else if (lower.endsWith('.stl')) {
  parts = [{ id: 'cli', name: basename(fullPath), geometry: parseSTL(bytes) }];
} else {
  console.error('Only .stl and .3mf files are supported.');
  process.exit(2);
}

const report = validateUploadedShell(parts);
for (const p of parts) {
  p.geometry?.dispose();
  p.localGeometry?.dispose();
}

console.log(JSON.stringify({ file: filePath, ...report }, null, 2));
if (report.status === 'fail') process.exit(1);
