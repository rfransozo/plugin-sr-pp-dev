#!/usr/bin/env node
const { spawnSync } = require('child_process');
const path = require('path');

if (process.platform !== 'win32') {
  console.error('pp-dev-unlink: this command is Windows-only.');
  process.exit(1);
}

const packageRoot = path.resolve(__dirname, '..');
const ps1 = path.join(__dirname, 'dev-uninstall.ps1');

const result = spawnSync(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Source', packageRoot],
  { stdio: 'inherit' }
);
process.exit(result.status ?? 1);
