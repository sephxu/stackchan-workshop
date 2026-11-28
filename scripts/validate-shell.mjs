#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseShellFile } from '../src/shell-codec.js';
import { validateShellGeometry } from '../src/shell-validator.js';

const argv = process.argv.slice(2);
let filePath;
let mode = 'slip-on';
let orientation = 'back-down';

for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--mode') mode = argv[++i];
  else if (argv[i] === '--orientation') orientation = argv[++i];
  else if (!filePath) filePath = argv[i];
}

if (!filePath) {
  console.error('Usage: node scripts/validate-shell.mjs <model.stl|model.3mf> [--mode slip-on|replacement]');
  process.exit(2);
}

const fullPath = resolve(process.cwd(), filePath);
const bytes = readFileSync(fullPath);
const geometry = await parseShellFile(fullPath, bytes);
const report = validateShellGeometry(geometry, { mode, orientation });
geometry.dispose();

console.log(JSON.stringify({ file: filePath, ...report }, null, 2));
if (report.status === 'fail') process.exit(1);
