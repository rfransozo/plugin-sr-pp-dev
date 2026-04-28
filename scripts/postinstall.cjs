#!/usr/bin/env node
const { spawnSync } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const tag = '[plugin-sr-pp-dev:postinstall]';

if (process.platform !== 'win32') {
  console.log(`${tag} Skipping: this plugin is Windows-only.`);
  process.exit(0);
}

const packageRoot = path.resolve(__dirname, '..');
const cacheRoot = path.join(os.homedir(), '.claude', 'plugins', 'cache');

if (!fs.existsSync(cacheRoot)) {
  console.log(`${tag} Cache do Claude Code ainda não existe (${cacheRoot}).`);
  console.log(`${tag} Próximos passos por máquina:`);
  console.log(`${tag}   1. No Claude Code: /plugin marketplace add "${packageRoot}"`);
  console.log(`${tag}   2. No Claude Code: /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev`);
  console.log(`${tag}   3. No PowerShell:  pp-dev-link`);
  console.log(`${tag}   4. No Claude Code: /reload-plugins`);
  process.exit(0);
}

const ps1 = path.join(__dirname, 'dev-install.ps1');
const result = spawnSync(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Source', packageRoot, '-Force'],
  { stdio: 'inherit' }
);

if (result.error) {
  console.log(`${tag} Não consegui rodar PowerShell automaticamente: ${result.error.message}`);
  console.log(`${tag} Rode manualmente: pp-dev-link`);
  process.exit(0);
}

if (result.status !== 0) {
  console.log(`${tag} dev-install.ps1 saiu com código ${result.status}.`);
  console.log(`${tag} Se for a primeira instalação, no Claude Code rode:`);
  console.log(`${tag}   /plugin marketplace add "${packageRoot}"`);
  console.log(`${tag}   /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev`);
  console.log(`${tag} E depois pp-dev-link no PowerShell.`);
  process.exit(0);
}

process.exit(0);
