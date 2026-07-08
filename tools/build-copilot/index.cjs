#!/usr/bin/env node
/**
 * build-copilot — dual-harness generator.
 *
 * Deriva o bundle GitHub Copilot (alvo VS Code) da fonte única do plugin
 * Claude Code (skills/, .mcp.json, CLAUDE.md, agents/). O Claude Code continua
 * sendo a verdade; este script só PROJETA pro segundo harness.
 *
 * Contrato de saída: ver tools/build-copilot/COPILOT-FACTS.md (source-cited).
 *
 * Uso:
 *   node tools/build-copilot/index.cjs build            # gera copilot-bundle/
 *   node tools/build-copilot/index.cjs check            # falha (exit 1) se copilot-bundle/ != fonte
 *   node tools/build-copilot/index.cjs install --repo <path>     # copia .github/** + .vscode/ pro repo alvo
 *   node tools/build-copilot/index.cjs install --profile [dir]   # copia skills/ pro perfil (~/.copilot/skills por default)
 *
 * CommonJS puro, só stdlib. Windows/Linux/macOS.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(PLUGIN_ROOT, 'copilot-bundle');

// ---------- util ----------

function read(p) { return fs.readFileSync(p, 'utf8'); }
function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function writeFile(p, content) { ensureDir(path.dirname(p)); fs.writeFileSync(p, content); }

function rmrf(p) {
  if (!exists(p)) return;
  fs.rmSync(p, { recursive: true, force: true });
}

/** Parse YAML-ish frontmatter (só os campos simples que usamos). Retorna {fm, body}. */
function parseFrontmatter(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { fm: {}, body: content };
  const fm = {};
  const lines = m[1].split('\n');
  let curKey = null;
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s?(.*)$/);
    if (kv) {
      curKey = kv[1];
      fm[curKey] = kv[2];
    } else if (curKey && /^\s+\S/.test(line)) {
      // continuação de valor multi-linha (raro nos nossos frontmatters)
      fm[curKey] = (fm[curKey] + ' ' + line.trim()).trim();
    }
  }
  return { fm, body: m[2] };
}

/** Escapa aspas duplas em string YAML entre aspas. */
function yamlStr(s) {
  if (s == null) return '""';
  const needsQuote = /[:#"'\n]|^\s|\s$/.test(s);
  if (!needsQuote) return s;
  return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

// ---------- 1. skills ----------

/**
 * Emite .github/skills/<name>/SKILL.md com frontmatter só `name`+`description`
 * (validador do VS Code flagga chaves desconhecidas — COPILOT-FACTS §1c).
 * `origin:` (e qualquer extra) vai pro corpo como blockquote, pra não perder proveniência.
 */
function buildSkills(outRoot) {
  const skillsDir = path.join(PLUGIN_ROOT, 'skills');
  const names = fs.readdirSync(skillsDir).filter((d) => exists(path.join(skillsDir, d, 'SKILL.md')));
  const errors = [];
  for (const name of names) {
    const { fm, body } = parseFrontmatter(read(path.join(skillsDir, name, 'SKILL.md')));
    // validações (COPILOT-FACTS §2.1)
    if (fm.name !== name) errors.push(`skill '${name}': frontmatter name='${fm.name}' != folder`);
    if (!/^[a-z0-9-]{1,64}$/.test(name)) errors.push(`skill '${name}': name viola ^[a-z0-9-]{1,64}$ (VS Code silently fails)`);
    const desc = (fm.description || '').trim();
    if (!desc) errors.push(`skill '${name}': description vazia`);
    if (desc.length > 1024) errors.push(`skill '${name}': description ${desc.length} chars > 1024`);

    const extras = Object.keys(fm).filter((k) => k !== 'name' && k !== 'description');
    let provenance = '';
    if (extras.length) {
      provenance = '> Derivado de `skills/' + name + '/SKILL.md` (harness Claude Code). '
        + extras.map((k) => `${k}: ${fm[k]}`).join(' · ') + '\n\n';
    }
    const out = `---\nname: ${name}\ndescription: ${yamlStr(desc)}\n---\n\n${provenance}${body.replace(/^\n+/, '')}`;
    writeFile(path.join(outRoot, '.github', 'skills', name, 'SKILL.md'), out);
  }
  if (errors.length) throw new Error('Skills inválidas:\n  - ' + errors.join('\n  - '));
  return names.length;
}

// ---------- 2. mcp ----------

/**
 * Converte .mcp.json (root key mcpServers) -> .vscode/mcp.json (root key "servers").
 * ${AZURE_DEVOPS_ORG} -> ${env:AZURE_DEVOPS_ORG} (fiel ao setup atual, que já usa env var).
 * http servers precisam de "type":"http" explícito (COPILOT-FACTS §2.2).
 */
function buildMcp(outRoot) {
  const src = JSON.parse(read(path.join(PLUGIN_ROOT, '.mcp.json')));
  const servers = {};
  for (const [name, cfg] of Object.entries(src.mcpServers || {})) {
    const out = {};
    if (cfg.type === 'http' || cfg.url) {
      out.type = cfg.type || 'http';
      out.url = cfg.url;
      if (cfg.headers) out.headers = cfg.headers;
    } else {
      // stdio (type inferido quando command presente)
      out.command = cfg.command;
      out.args = (cfg.args || []).map((a) => a.replace(/\$\{([A-Z_][A-Z0-9_]*)\}/g, '${env:$1}'));
      if (cfg.env) out.env = cfg.env;
    }
    servers[name] = out;
  }
  const doc = {
    // gerado por tools/build-copilot — não editar à mão
    servers,
  };
  writeFile(path.join(outRoot, '.vscode', 'mcp.json'),
    '// Gerado por tools/build-copilot (dual-harness). Fonte: .mcp.json. NÃO editar à mão.\n'
    + JSON.stringify(doc, null, 2) + '\n');
  return Object.keys(servers).length;
}

// ---------- 3. instructions + AGENTS.md ----------

/** Extrai as Hard Rules do CLAUDE.md (bullets da seção Plugin Architecture Rules). */
function extractHardRules() {
  const claude = read(path.join(PLUGIN_ROOT, 'CLAUDE.md'));
  const keys = [
    'Tracker é a única fonte de verdade',
    'Identity duality',
    'Verbosidade no tracker',
    '`work-tracker-engineer` é o único',
  ];
  const seen = new Set();
  const rules = [];
  for (const key of keys) {
    const line = claude.split('\n').find((l) => l.includes(key) && l.trim().startsWith('-'));
    if (!line) continue;
    const clean = line.trim().replace(/^-\s*/, '');
    if (!seen.has(clean)) { seen.add(clean); rules.push(clean); }
  }
  return rules;
}

/** Índice de personas a partir do frontmatter dos agents (mantém sempre em sync). */
function buildPersonaIndex() {
  const agentsDir = path.join(PLUGIN_ROOT, 'agents');
  const files = fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md'));
  const rows = [];
  for (const f of files.sort()) {
    const { fm } = parseFrontmatter(read(path.join(agentsDir, f)));
    const name = fm.name || f.replace(/\.md$/, '');
    let desc = (fm.description || '').replace(/^"|"$/g, '');
    desc = desc.split(/\.\s|\. /)[0]; // primeira frase
    if (desc.length > 160) desc = desc.slice(0, 157).replace(/\s+\S*$/, '') + '…';
    rows.push(`| \`${name}\` | ${desc} |`);
  }
  return rows;
}

function buildInstructions(outRoot, skillCount) {
  const hardRules = extractHardRules();
  const personaRows = buildPersonaIndex();
  const md = `# Copilot instructions — Power Platform delivery (pt-BR)

> Gerado por \`tools/build-copilot\` a partir da fonte do plugin **sr-pp-dev** (harness Claude Code). NÃO editar à mão — edite a fonte e rode o generator.
>
> **Este é o harness VS Code Copilot**: você tem o conhecimento (skills), os specialists (personas) e um gate de merge no CI. O **motor orquestrado completo** (intake 12-fases, delegação sequenciada, ledger auditável) vive no harness Claude Code.

## Convenções
- Comunicação com o usuário em **português brasileiro (pt-BR)**; código, identifiers, Power Fx keywords e nomes de API Microsoft em canonical English.
- Stack: Power Platform + Azure + M365 (Microsoft-first).
- Antes de gerar código server-side (plugin C#, Custom API, PCF, Code App, etc.), **liste premissas críticas** (schema/tabelas, versões de SDK, contratos de API, ambiente/DLP) e sinalize incertezas antes do happy path (gatekeeper).

## Hard Rules
${hardRules.map((r, i) => `${i + 1}. ${r}`).join('\n') || '1. Tracker é a única fonte de verdade do backlog.'}

## Índice de specialists (${personaRows.length})
Pra cada domínio, o conhecimento vive na skill/persona correspondente (auto-carregadas por relevância; ${skillCount} skills disponíveis):

| Specialist | Domínio |
|------------|---------|
${personaRows.join('\n')}

## Enforcement
Neste harness (VS Code Copilot) as disciplinas acima são **guidance** — não há gate inline. O enforcement machine-checkable (refs, JSON, PS1-BOM, anti-\`backlog/*.json\`, counts, shellcheck/PSScriptAnalyzer) roda como **required status check** no repositório-fonte do plugin (\`pp-gate\` + \`dual-harness-check\`). O gate **duro de qualidade** do seu projeto de entrega (test coverage, \`spec_coverage\`) permanece inline no harness **Claude Code** via \`pp-test-engineer\` — não porta pro VS Code.
`;
  writeFile(path.join(outRoot, '.github', 'copilot-instructions.md'), md);
  // AGENTS.md = mesmo conteúdo (VS Code lê por default chat.useAgentsMdFile)
  writeFile(path.join(outRoot, 'AGENTS.md'), md);
}

// ---------- orquestração ----------

function build(outRoot) {
  rmrf(outRoot);
  ensureDir(outRoot);
  const nSkills = buildSkills(outRoot);
  const nMcp = buildMcp(outRoot);
  buildInstructions(outRoot, nSkills);
  writeFile(path.join(outRoot, 'README.md'),
    `# copilot-bundle — bundle Copilot gerado (NÃO editar à mão)\n\n`
    + `Derivado da fonte do plugin sr-pp-dev por \`tools/build-copilot\`. ${nSkills} skills, ${nMcp} MCP servers.\n`
    + `Instale com \`node tools/build-copilot/index.cjs install --repo <path>\` (per-repo) ou \`--profile\` (global VS Code).\n`
    + `Regenerar: \`node tools/build-copilot/index.cjs build\`. Verificar sync: \`... check\`.\n`);
  return { nSkills, nMcp };
}

/** Compara copilot-bundle commitado com uma regeneração limpa. Exit 1 se diverge. */
function check() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-check-'));
  build(tmp);
  const diffs = [];
  function walk(rel) {
    const a = path.join(OUT, rel), b = path.join(tmp, rel);
    const inA = exists(a), inB = exists(b);
    if (inB && fs.statSync(b).isDirectory()) {
      const names = new Set([...(inA ? fs.readdirSync(a) : []), ...fs.readdirSync(b)]);
      for (const n of names) walk(path.join(rel, n));
      return;
    }
    if (!inA && inB) { diffs.push(`FALTA no copilot-bundle/: ${rel}`); return; }
    if (inA && !inB) { diffs.push(`EXTRA no copilot-bundle/: ${rel}`); return; }
    if (read(a) !== read(b)) diffs.push(`DIVERGE: ${rel}`);
  }
  walk('');
  rmrf(tmp);
  if (!exists(OUT)) { console.error('copilot-bundle/ não existe — rode `build` e commite.'); process.exit(1); }
  if (diffs.length) {
    console.error('dual-harness OUT OF SYNC — rode `node tools/build-copilot/index.cjs build` e commite:\n  - ' + diffs.join('\n  - '));
    process.exit(1);
  }
  console.log('dual-harness OK: copilot-bundle/ em sync com a fonte.');
}

function install(argv) {
  const repoIdx = argv.indexOf('--repo');
  const profIdx = argv.indexOf('--profile');
  if (!exists(OUT)) { console.error('copilot-bundle/ não existe — rode `build` primeiro.'); process.exit(1); }

  // Copia um arquivo criando o diretório pai se faltar. NUNCA remove o pai —
  // preserva o conteúdo não-gerado do repo alvo (workflows, issue templates, etc.).
  const copyFile = (from, to) => { ensureDir(path.dirname(to)); fs.copyFileSync(from, to); };
  // Espelha as skills geradas por-skill: rmrf só de cada <dest>/<name> (nosso namespace),
  // deixando skills não-relacionadas no destino intactas.
  const mirrorSkills = (fromDir, toDir) => {
    ensureDir(toDir);
    for (const name of fs.readdirSync(fromDir)) {
      const dst = path.join(toDir, name);
      rmrf(dst);
      fs.cpSync(path.join(fromDir, name), dst, { recursive: true });
    }
    return fs.readdirSync(fromDir).length;
  };

  if (repoIdx !== -1) {
    const target = path.resolve(argv[repoIdx + 1] || '.');
    // Só espelha os paths GERADOS — nunca rmrf .github/ ou .vscode/ inteiros
    // (isso apagaria workflows/templates do repo alvo).
    const n = mirrorSkills(path.join(OUT, '.github', 'skills'), path.join(target, '.github', 'skills'));
    copyFile(path.join(OUT, '.github', 'copilot-instructions.md'), path.join(target, '.github', 'copilot-instructions.md'));
    if (exists(path.join(OUT, '.vscode', 'mcp.json'))) copyFile(path.join(OUT, '.vscode', 'mcp.json'), path.join(target, '.vscode', 'mcp.json'));
    if (exists(path.join(OUT, 'AGENTS.md'))) copyFile(path.join(OUT, 'AGENTS.md'), path.join(target, 'AGENTS.md'));
    console.log(`Instalado per-repo em ${target}: ${n} skills + copilot-instructions.md + .vscode/mcp.json + AGENTS.md.`);
    console.log('(.github/ e .vscode/ do repo alvo preservados — só os paths gerados foram tocados.)');
  } else if (profIdx !== -1) {
    const dir = argv[profIdx + 1] && !argv[profIdx + 1].startsWith('-')
      ? path.resolve(argv[profIdx + 1]) : path.join(os.homedir(), '.copilot', 'skills');
    const n = mirrorSkills(path.join(OUT, '.github', 'skills'), dir);
    console.log(`${n} skills instaladas no perfil: ${dir} (cross-repo, espelhado por-skill — outras skills preservadas).`);
    console.log('Nota: prompts/agents user-profile e MCP global — ver COPILOT-FACTS §2.6.');
  } else {
    console.error('install requer --repo <path> ou --profile [dir].');
    process.exit(1);
  }
}

// ---------- CLI ----------

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || 'build';
  try {
    if (cmd === 'build') {
      const { nSkills, nMcp } = build(OUT);
      console.log(`build OK: ${nSkills} skills + ${nMcp} MCP servers + instructions em copilot-bundle/`);
    } else if (cmd === 'check') {
      check();
    } else if (cmd === 'install') {
      install(argv);
    } else {
      console.error(`comando desconhecido: ${cmd}. Use build | check | install.`);
      process.exit(1);
    }
  } catch (e) {
    console.error('ERRO:', e.message);
    process.exit(1);
  }
}

main();
