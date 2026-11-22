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

/** Escapa aspas duplas em string YAML entre aspas. Quota também quando começa com
 * indicador YAML (`[`, `{`, `-`, `|`, `>`, `#`, `*`, `&`, `!`, `?`, `:`, `,`, `@`, `%`, `` ` ``, aspas)
 * — senão `argument-hint: [--strict]` viraria uma flow sequence em vez de string. */
function yamlStr(s) {
  if (s == null) return '""';
  const str = String(s);
  const needsQuote = /[:#"'\n]|^\s|\s$/.test(str) || /^[-?:,[\]{}#&*!|>%@`"']/.test(str);
  if (!needsQuote) return str;
  return '"' + str.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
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

function buildInstructions(outRoot, skillCount, agentCount) {
  const hardRules = extractHardRules();
  const personaRows = buildPersonaIndex();
  const md = `# Copilot instructions — Power Platform delivery (pt-BR)

> Gerado por \`tools/build-copilot\` a partir da fonte do plugin **sr-pp-dev** (harness Claude Code). NÃO editar à mão — edite a fonte e rode o generator.
>
> **Escopo deste arquivo**: conhecimento (skills), specialists (personas) e gate de merge no CI. O **motor orquestrado completo** (intake 12-fases, delegação sequenciada, ledger auditável) vive no harness **Claude Code**, com o plugin instalado.
>
> **Se você é o Claude Code lendo isto como project instructions**: desde a v2.1.277 o Claude Code lê \`AGENTS.md\` quando o repositório não tem \`CLAUDE.md\` no working dir ou acima — então este arquivo pode ter chegado até você por esse caminho. Ele é o espelho gerado para o VS Code Copilot. Com o plugin \`sr-pp-dev\` instalado, **o plugin é a fonte de verdade** e este arquivo é redundante; sem o plugin, use-o como knowledge-pack e não como motor.

## Convenções
- Comunicação com o usuário em **português brasileiro (pt-BR)**; código, identifiers, Power Fx keywords e nomes de API Microsoft em canonical English.
- Stack: Power Platform + Azure + M365 (Microsoft-first).
- Antes de gerar código server-side (plugin C#, Custom API, PCF, Code App, etc.), **liste premissas críticas** (schema/tabelas, versões de SDK, contratos de API, ambiente/DLP) e sinalize incertezas antes do happy path (gatekeeper).

## Hard Rules
${hardRules.map((r, i) => `${i + 1}. ${r}`).join('\n') || '1. Tracker é a única fonte de verdade do backlog.'}

## Índice de specialists (${personaRows.length})
Pra cada domínio, o conhecimento vive na skill/persona correspondente (auto-carregadas por relevância; ${skillCount} skills disponíveis). Os ${agentCount} specialists abaixo também estão disponíveis como **custom agents** em \`.github/agents/\` (selecione no seletor de agent do Chat); os commands viram **prompt files** (\`/nome\` no Chat):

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

// ---------- 4. agents ----------

const AGENT_BODY_CAP = 30000; // COPILOT-FACTS §2.3/§6 — hard cap do corpo do .agent.md

// Secoes que NUNCA podem sumir do bundle: sao regra de operacao que so existe no agent file.
// As receitas por ferramenta, ao contrario, estao duplicadas nas skills — que vao inteiras no
// bundle. Por isso, quando o corpo estoura o cap, o corte sai do MEIO e nao do fim: truncar a
// cauda derrubava `Approval Criteria`, o contrato de output e a proibicao de `./backlog/`,
// regredindo o harness Copilot em silencio (o `check` passa, porque o bundle *esta* em sync).
// Protegido = tudo que e regra de operacao ou contrato, e so existe aqui. Sobra como droppable
// apenas a RECEITA por ferramenta (as subsecoes `### <ferramenta>` dos modos), cujo conteudo
// tambem vive nas skills incluidas no bundle. Efeito colateral desejado: agents sem receita por
// ferramenta (ex.: pp-orchestrator) nao tem nada droppable e caem no truncamento de cauda de
// sempre — este mecanismo nao muda o bundle deles.
// Droppable = a RECEITA por ferramenta, e so ela: esse conteudo ja vai inteiro no bundle, nas
// skills azure-devops-patterns / jira-patterns / microsoft-planner-patterns / github-projects-patterns.
// Descartar por TAMANHO seria errado — `phase=verify` e maior que a receita do Jira e nao existe em
// lugar nenhum alem daqui. O criterio e VALOR: o que esta duplicado sai primeiro, na ordem do arquivo.
const AGENT_DROPPABLE = /^###\s+.*\b(Azure DevOps|Jira|Planner|GitHub Project)/i;

/**
 * Mapa de tools Claude Code → Copilot (COPILOT-FACTS §6b). Tool indisponível é
 * silently ignored no Copilot, então mapear é seguro; o que não tem equivalente
 * (AskUserQuestion, ExitPlanMode, Skill, …) é dropado.
 */
const TOOL_ALIAS = {
  Read: 'read',
  Grep: 'search', Glob: 'search',
  Bash: 'execute',
  Edit: 'edit', Write: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit',
  WebFetch: 'web', WebSearch: 'web',
  TodoWrite: 'todo',
  Task: 'agent',
};

function unquote(s) { return String(s || '').trim().replace(/^["']|["']$/g, ''); }

/** Parse do campo `tools:` do frontmatter (formato observado: array JSON numa linha). */
function parseToolsField(raw) {
  if (!raw) return [];
  const s = raw.trim();
  if (s.startsWith('[')) { try { return JSON.parse(s); } catch { return []; } }
  return s.split(',').map((x) => unquote(x)).filter(Boolean);
}

/** Traduz tools Claude Code → Copilot: `mcp__srv__tool`→`srv/tool` individual (preserva
 * o subset exato — Delegation Discipline); aliases pros built-ins; dropa o resto. Dedup. */
// Nome escopado do Claude Code para MCP bundlado por plugin: mcp__plugin_<plugin>_<server>__<tool>.
// O Copilot nao tem esse escopo — o .vscode/mcp.json do bundle usa a chave curta do servidor.
const OWN_PLUGIN_MCP_PREFIX = `mcp__plugin_${JSON.parse(read(path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'))).name.replace(/[^A-Za-z0-9_-]/g, '_')}_`;

function mapTools(tools, agentName) {
  const out = [];
  const seen = new Set();
  const push = (t) => { if (t && !seen.has(t)) { seen.add(t); out.push(t); } };
  for (const t of tools) {
    // servidor NOSSO, escopado -> forma curta do Copilot (mesmo resultado de antes do escopo)
    if (t.startsWith(OWN_PLUGIN_MCP_PREFIX)) {
      const rest = t.slice(OWN_PLUGIN_MCP_PREFIX.length);   // <server>__<tool>
      const i = rest.indexOf('__');
      if (i > 0) { push(`${rest.slice(0, i)}/${rest.slice(i + 2)}`); continue; }
    }
    // servidor de OUTRO plugin: nao existe no bundle Copilot — descarta, mas avisa
    if (t.startsWith('mcp__plugin_')) {
      console.log(`  (bundle) ${agentName || '?'}: descartada ${t} — MCP de outro plugin, ausente no harness Copilot`);
      continue;
    }
    const mcp = /^mcp__([a-z0-9-]+)__(.+)$/.exec(t);
    if (mcp) { push(`${mcp[1]}/${mcp[2]}`); continue; }
    if (TOOL_ALIAS[t]) { push(TOOL_ALIAS[t]); }
    // sem alias conhecido → drop (silently ignored no Copilot de qualquer forma)
  }
  return out;
}

/**
 * Emite .github/agents/<name>.agent.md por agent-fonte. `description` obrigatório (§6a);
 * `model` OMITIDO de propósito (§3.3 — display-names driftam / bug de array no CLI #2133);
 * corpo truncado no cap de 30k com marcador honesto quando excede (só o pp-orchestrator).
 */
/**
 * Encaixa o corpo no cap preservando as secoes protegidas (AGENT_PROTECTED). Corta do MEIO, nao
 * da cauda: a granularidade e a SUBSECAO `### ` (a receita por ferramenta), que tambem vive nas
 * skills incluidas no bundle — assim o contrato de retorno da secao `## ` pai sobrevive. Remove
 * da maior para a menor ate caber e deixa um marcador nomeando o que saiu.
 * Deterministico: mesma fonte -> mesmo bundle (requisito do `check`).
 * Fallback em cascata: subsecoes -> secoes inteiras nao protegidas -> truncar a cauda.
 */
function fitAgentBody(body, srcFile) {
  const HEAD_RE = /\n(?=### )/;
  const secs = body.split(/\n(?=## )/);
  const units = [];  // {si, bi, len, heading} — so receita por ferramenta, em ordem de arquivo
  secs.forEach((sec, si) => {
    sec.split(HEAD_RE).forEach((sub, bi) => {
      if (bi === 0) return;                    // cabeca da secao carrega o contrato: fica
      const heading = sub.split('\n')[0];
      if (!AGENT_DROPPABLE.test(heading)) return;
      units.push({ si, bi, len: sub.length, heading: heading.replace(/^###\s+/, '') });
    });
  });

  const budget = AGENT_BODY_CAP - 400;
  const drop = new Set();
  let size = body.length;
  for (const u of units) {
    if (size <= budget) break;
    drop.add(`${u.si}.${u.bi}`);
    size -= u.len + 1;
  }

  if (size > budget) {
    const marker = `\n\n> Truncado no limite de 30.000 chars do Copilot. Fonte completa: \`agents/${srcFile}\` (harness Claude Code).\n`;
    return body.slice(0, AGENT_BODY_CAP - marker.length).replace(/\s+\S*$/, '') + marker;
  }
  if (!drop.size) return body;

  const names = units.filter((u) => drop.has(`${u.si}.${u.bi}`)).map((u) => u.heading);
  const kept = secs.map((sec, si) => sec.split(HEAD_RE)
    .filter((_, bi) => !drop.has(`${si}.${bi}`)).join('\n')).join('\n');
  const note = `\n\n> **Secoes omitidas neste bundle** para caber no limite de 30.000 chars do Copilot: ${names.join(', ')}. Sao receitas por ferramenta, cujo conteudo tambem vive nas skills incluidas aqui. Fonte completa: \`agents/${srcFile}\` (harness Claude Code).\n`;
  return kept + note;
}

function buildAgents(outRoot) {
  const dir = path.join(PLUGIN_ROOT, 'agents');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  for (const f of files) {
    const name = f.replace(/\.md$/, '');
    const { fm, body } = parseFrontmatter(read(path.join(dir, f)));
    const desc = unquote(fm.description);
    if (!desc) throw new Error(`agent '${name}': description vazia (required no Copilot §6a)`);
    const tools = mapTools(parseToolsField(fm.tools), name);

    let outBody = body.replace(/^\n+/, '');
    if (outBody.length > AGENT_BODY_CAP) outBody = fitAgentBody(outBody, f);

    const fmLines = [`description: ${yamlStr(desc)}`, `name: ${name}`];
    if (tools.length) fmLines.push('tools:', ...tools.map((t) => `  - ${t}`));
    writeFile(path.join(outRoot, '.github', 'agents', `${name}.agent.md`),
      `---\n${fmLines.join('\n')}\n---\n\n${outBody}`);
  }
  return files.length;
}

// ---------- 5. prompt files (commands) ----------

/**
 * Emite .github/prompts/<name>.prompt.md por command-fonte. `agent: agent` (§4a — `agent`,
 * NÃO `mode` legado); `$ARGUMENTS` (Claude Code) → `${input:args}` (§4b). Corpo passa como
 * guidance (refs a subagent="X"/slash-commands viram prosa — Copilot não tem Task-delegation).
 */
function buildPrompts(outRoot) {
  const dir = path.join(PLUGIN_ROOT, 'commands');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  for (const f of files) {
    const name = f.replace(/\.md$/, '');
    const { fm, body } = parseFrontmatter(read(path.join(dir, f)));
    const fmLines = [];
    const desc = unquote(fm.description);
    if (desc) fmLines.push(`description: ${yamlStr(desc)}`);
    fmLines.push('agent: agent');
    if (fm['argument-hint']) fmLines.push(`argument-hint: ${yamlStr(unquote(fm['argument-hint']))}`);
    const outBody = body.replace(/^\n+/, '').replace(/\$ARGUMENTS/g, '${input:args}');
    writeFile(path.join(outRoot, '.github', 'prompts', `${name}.prompt.md`),
      `---\n${fmLines.join('\n')}\n---\n\n${outBody}`);
  }
  return files.length;
}

// ---------- 6. issue template (intake via @copilot em issues) ----------

function buildIssueTemplate(outRoot) {
  const yml = `name: Power Platform intake
description: Inicia uma demanda Power Platform (intake estruturado) — mencione @copilot.
title: "[intake] "
labels: ["pp-intake"]
body:
  - type: markdown
    attributes:
      value: |
        Aciona o fluxo de intake do plugin sr-pp-dev (harness Copilot). Preencha o
        objetivo e mencione \`@copilot\` no issue para iniciar. Detalhe técnico completo
        vai pros artefatos internos, não no card.
  - type: textarea
    id: objetivo
    attributes:
      label: Objetivo de negócio
      description: O que a demanda precisa entregar e por quê (1-2 frases).
      placeholder: "Ex.: validar credit limit no plugin Account para reduzir retrabalho."
    validations:
      required: true
  - type: textarea
    id: contexto
    attributes:
      label: Contexto (sistemas, dados, restrições)
      description: Tenant/ambiente, DLP, tracker, integrações relevantes.
    validations:
      required: false
`;
  writeFile(path.join(outRoot, '.github', 'ISSUE_TEMPLATE', 'pp-intake.yml'), yml);
}

// ---------- orquestração ----------

function build(outRoot) {
  rmrf(outRoot);
  ensureDir(outRoot);
  const nSkills = buildSkills(outRoot);
  const nMcp = buildMcp(outRoot);
  const nAgents = buildAgents(outRoot);
  const nPrompts = buildPrompts(outRoot);
  buildIssueTemplate(outRoot);
  buildInstructions(outRoot, nSkills, nAgents);
  writeFile(path.join(outRoot, 'README.md'),
    `# copilot-bundle — bundle Copilot gerado (NÃO editar à mão)\n\n`
    + `Derivado da fonte do plugin sr-pp-dev por \`tools/build-copilot\`. `
    + `${nSkills} skills, ${nMcp} MCP servers, ${nAgents} agents, ${nPrompts} prompt-file commands.\n`
    + `Instale com \`node tools/build-copilot/index.cjs install --repo <path>\` (per-repo) ou \`--profile\` (global VS Code).\n`
    + `Regenerar: \`node tools/build-copilot/index.cjs build\`. Verificar sync: \`... check\`.\n`);
  return { nSkills, nMcp, nAgents, nPrompts };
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
  // Espelha arquivos flat (agents/prompts) preservando os não-gerados no destino.
  const mirrorFiles = (fromDir, toDir) => {
    if (!exists(fromDir)) return 0;
    for (const name of fs.readdirSync(fromDir)) copyFile(path.join(fromDir, name), path.join(toDir, name));
    return fs.readdirSync(fromDir).length;
  };

  let agentsSkipped = false;
  if (repoIdx !== -1) {
    const target = path.resolve(argv[repoIdx + 1] || '.');
    // Só espelha os paths GERADOS — nunca rmrf .github/ ou .vscode/ inteiros
    // (isso apagaria workflows/templates do repo alvo).
    const nS = mirrorSkills(path.join(OUT, '.github', 'skills'), path.join(target, '.github', 'skills'));
    const nA = mirrorFiles(path.join(OUT, '.github', 'agents'), path.join(target, '.github', 'agents'));
    const nP = mirrorFiles(path.join(OUT, '.github', 'prompts'), path.join(target, '.github', 'prompts'));
    copyFile(path.join(OUT, '.github', 'copilot-instructions.md'), path.join(target, '.github', 'copilot-instructions.md'));
    if (exists(path.join(OUT, '.vscode', 'mcp.json'))) copyFile(path.join(OUT, '.vscode', 'mcp.json'), path.join(target, '.vscode', 'mcp.json'));
    // AGENTS.md virou padrao cross-tool: desde o Claude Code v2.1.277 ele e lido como project
    // instructions quando o repo nao tem CLAUDE.md. Sobrescrever o do usuario deixou de ser
    // "trocar instrucao do Copilot" e passou a ser sequestrar as instrucoes do projeto inteiro.
    // Por isso: so escreve se nao existir, ou com --force explicito.
    const agentsSrc = path.join(OUT, 'AGENTS.md');
    const agentsDst = path.join(target, 'AGENTS.md');
    if (exists(agentsSrc)) {
      const theirs = exists(agentsDst) ? read(agentsDst) : null;
      if (theirs === null || theirs === read(agentsSrc) || argv.includes('--force')) {
        copyFile(agentsSrc, agentsDst);
      } else {
        agentsSkipped = true;
        console.warn(`AVISO: ${agentsDst} ja existe e e diferente — NAO foi sobrescrito.`);
        console.warn('  Desde o Claude Code v2.1.277 esse arquivo tambem vale como project instructions');
        console.warn('  do repo (quando nao ha CLAUDE.md), entao sobrescrever mudaria o comportamento');
        console.warn('  de outras ferramentas. Faca o merge a mao, ou rode de novo com --force.');
      }
    }
    if (exists(path.join(OUT, '.github', 'ISSUE_TEMPLATE', 'pp-intake.yml'))) {
      copyFile(path.join(OUT, '.github', 'ISSUE_TEMPLATE', 'pp-intake.yml'), path.join(target, '.github', 'ISSUE_TEMPLATE', 'pp-intake.yml'));
    }
    console.log(`Instalado per-repo em ${target}: ${nS} skills + ${nA} agents + ${nP} prompts + copilot-instructions.md + .vscode/mcp.json + ${agentsSkipped ? 'AGENTS.md PRESERVADO (ver aviso acima)' : 'AGENTS.md'} + ISSUE_TEMPLATE/pp-intake.yml.`);
    console.log('(.github/ e .vscode/ do repo alvo preservados — só os paths gerados foram tocados.)');
  } else if (profIdx !== -1) {
    const dir = argv[profIdx + 1] && !argv[profIdx + 1].startsWith('-')
      ? path.resolve(argv[profIdx + 1]) : path.join(os.homedir(), '.copilot', 'skills');
    const n = mirrorSkills(path.join(OUT, '.github', 'skills'), dir);
    console.log(`${n} skills instaladas no perfil: ${dir} (cross-repo, espelhado por-skill — outras skills preservadas).`);
    // agents cross-repo → ~/.copilot/agents (§2.6)
    const nA = mirrorFiles(path.join(OUT, '.github', 'agents'), path.join(os.homedir(), '.copilot', 'agents'));
    if (nA) console.log(`${nA} agents instalados no perfil: ${path.join(os.homedir(), '.copilot', 'agents')}.`);
    console.log('Nota: prompts user-profile e MCP global — ver COPILOT-FACTS §2.6.');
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
      const { nSkills, nMcp, nAgents, nPrompts } = build(OUT);
      console.log(`build OK: ${nSkills} skills + ${nMcp} MCP servers + ${nAgents} agents + ${nPrompts} prompts + instructions em copilot-bundle/`);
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
