#!/usr/bin/env node
const { spawnSync } = require('child_process');
const path = require('path');

if (process.platform !== 'win32') {
  console.error('pp-dev-link: this command is Windows-only.');
  process.exit(1);
}

const packageRoot = path.resolve(__dirname, '..');
const ps1 = path.join(__dirname, 'dev-install.ps1');

const args = process.argv.slice(2);
const force = args.includes('--force') || args.includes('-f');

const psArgs = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Source', packageRoot];
if (force) psArgs.push('-Force');

const result = spawnSync('powershell.exe', psArgs, { stdio: 'inherit' });
process.exit(result.status ?? 1);
