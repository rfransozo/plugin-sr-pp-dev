#!/usr/bin/env node
/**
 * pp-gate/validate — validador machine-checkable do repositório DO PLUGIN.
 *
 * Implementa em código os checks do `commands/pp-validate.md` que são
 * verificáveis por máquina sobre arquivos commitados — pra rodar como
 * required status check no CI (`.github/workflows/pp-gate.yml`) e localmente.
 * Previne o ciclo "merge → Copilot review → fix-PR de follow-up".
 *
 * Cobertura (subset machine-checkable, sem toolchain externo):
 *   - JSON parseable (plugin.json, package.json, marketplace.json, .mcp.json, hooks.json)
 *   - refs `subagent="X"` apontam pra agents existentes
 *   - refs `mcp__<server>__` usam um server bundled/documentado
 *   - proibição de `backlog/*.json` (tracker é fonte única)
 *   - counts (agents/skills/commands) coerentes com README/package.json/plugin.json/marketplace.json
 *   - frontmatter `name` casa com pasta/arquivo (agents, skills)
 *   - PS1 tem UTF-8 BOM
 *   - spec frontmatter sanity (se `_LLM/specs/SPEC-*.md` presentes — no-op no repo do plugin)
 *
 * FORA de escopo (ficam como steps do workflow / gate inline do Claude Code):
 *   - shellcheck (.sh/.bash) e PSScriptAnalyzer (.ps1)   → steps do pp-gate.yml
 *   - dual-harness sync (copilot-bundle)                 → dual-harness-check.yml
 *   - spec_coverage (verdict do pp-test-engineer)        → precisa de test results + toolchain
 *                                                          do projeto; permanece o gate inline
 *                                                          do harness Claude Code (ver CLAUDE.md)
 *
 * Uso:
 *   node tools/pp-gate/validate.cjs            # exit 1 se houver CRITICAL/HIGH
 *   node tools/pp-gate/validate.cjs --strict   # exit 1 em qualquer finding (incl. MEDIUM/LOW)
 *   node tools/pp-gate/validate.cjs --json      # output JSON estruturado
 *
 * CommonJS puro, só stdlib.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

// Arquivos que documentam OS PRÓPRIOS checks e por isso contêm refs de EXEMPLO
// (ex.: `subagent="bar-engineer"` inexistente). Excluídos das varreduras de refs.
const META_FILES = new Set(['commands/pp-validate.md', 'tools/pp-gate/validate.cjs']);

// MCP servers bundled (.mcp.json) + host-injected documentados (github, computer-use).
// bundled:      ado, microsoft-learn, playwright, azure
// host-injected: github (integração GitHub), computer-use (browser-ops desktop fallback)
const MCP_SERVERS = new Set(['ado', 'microsoft-learn', 'playwright', 'azure', 'github', 'computer-use']);

const SEV_RANK = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
const findings = [];
function add(severity, category, file, issue) {
  findings.push({ severity, category, file, issue });
}

function read(p) { return fs.readFileSync(p, 'utf8'); }
function rel(p) { return path.relative(ROOT, p).split(path.sep).join('/'); }

/** Lista arquivos recursivamente sob `dir`, pulando node_modules/.git/copilot-bundle. */
function walk(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    // copilot-bundle é gerado (~80 arquivos) e validado à parte por dual-harness-check;
    // pular no traversal evita varredura desnecessária em todo PR.
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'copilot-bundle') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Parse do frontmatter YAML-ish (só `key: value` simples). */
function frontmatterName(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const line = m[1].split('\n').find((l) => /^name:\s*/.test(l));
  return line ? line.replace(/^name:\s*/, '').trim().replace(/^["']|["']$/g, '') : null;
}

function mdFiles(dir) {
  return walk(path.join(ROOT, dir)).filter((f) => f.endsWith('.md'));
}

// ---------- 1. JSON parseable (CRITICAL) ----------
for (const r of ['.claude-plugin/plugin.json', 'package.json', 'marketplace.json',
  '.claude-plugin/marketplace.json', '.mcp.json', 'hooks/hooks.json']) {
  const p = path.join(ROOT, r);
  if (!fs.existsSync(p)) continue;
  try { JSON.parse(read(p)); }
  catch (e) { add('CRITICAL', 'json', r, `JSON inválido: ${e.message}`); }
}

// ---------- 2. backlog paralelo proibido (CRITICAL) ----------
for (const f of walk(ROOT)) {
  const r = rel(f);
  if (r.startsWith('copilot-bundle/')) continue; // bundle é gerado
  if (/(^|\/)backlog\/[^/]+\.json$/.test(r)) {
    add('CRITICAL', 'backlog', r, 'backlog/*.json proibido — tracker é a única fonte de verdade do backlog');
  }
}

// ---------- valid agents/skills/commands ----------
const validAgents = new Set(
  fs.readdirSync(path.join(ROOT, 'agents')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const skillDirs = fs.readdirSync(path.join(ROOT, 'skills'))
  .filter((d) => fs.existsSync(path.join(ROOT, 'skills', d, 'SKILL.md')));
const commandNames = fs.readdirSync(path.join(ROOT, 'commands'))
  .filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''));

const counts = { agents: validAgents.size, skills: skillDirs.length, commands: commandNames.length };

// arquivos-fonte varridos por refs (agents/, commands/, skills/), menos META.
const sourceMd = [...mdFiles('agents'), ...mdFiles('commands'), ...mdFiles('skills')]
  .filter((f) => !META_FILES.has(rel(f)));

// ---------- 3. refs subagent="X" existem (CRITICAL) ----------
for (const f of sourceMd) {
  const content = read(f);
  for (const m of content.matchAll(/subagent="([a-z0-9-]+)"/g)) {
    if (!validAgents.has(m[1])) {
      add('CRITICAL', 'ref-existence', rel(f), `subagent="${m[1]}" mas agents/${m[1]}.md não existe`);
    }
  }
}

// ---------- 4. refs mcp__<server>__ usam server conhecido (HIGH) ----------
for (const f of sourceMd) {
  const content = read(f);
  const seen = new Set();
  for (const m of content.matchAll(/mcp__([a-z0-9-]+)__[a-z0-9_]+/g)) {
    if (!MCP_SERVERS.has(m[1]) && !seen.has(m[1])) {
      seen.add(m[1]);
      add('HIGH', 'mcp-ref', rel(f), `mcp__${m[1]}__* referencia server não-bundled/não-documentado (bundled: ${[...MCP_SERVERS].join(', ')})`);
    }
  }
}

// ---------- 5. counts coerentes (MEDIUM) ----------
// Só exige PRESENÇA do count correto (ignora números históricos de changelog).
const countDocs = ['README.md', 'package.json', '.claude-plugin/plugin.json', 'marketplace.json'];
for (const r of countDocs) {
  const p = path.join(ROOT, r);
  if (!fs.existsSync(p)) continue;
  const txt = read(p);
  // skills/commands têm phrasing consistente "N skills"/"N commands".
  if (!txt.includes(`${counts.skills} skills`)) {
    add('MEDIUM', 'counts', r, `esperado "${counts.skills} skills" (count real) não encontrado — possível drift`);
  }
  if (!txt.includes(`${counts.commands} commands`)) {
    add('MEDIUM', 'counts', r, `esperado "${counts.commands} commands" (count real) não encontrado — possível drift`);
  }
  // agents aparece como "N agentes" | "N sub-agentes" | "N agents".
  const agentRe = new RegExp(`${counts.agents}\\s+(sub-)?agentes?|${counts.agents}\\s+agents`);
  if (!agentRe.test(txt)) {
    add('MEDIUM', 'counts', r, `esperado "${counts.agents} agentes" (count real) não encontrado — possível drift`);
  }
}

// ---------- 6. frontmatter name casa com pasta/arquivo (LOW) ----------
for (const name of validAgents) {
  const fm = frontmatterName(read(path.join(ROOT, 'agents', `${name}.md`)));
  if (fm !== null && fm !== name) {
    add('LOW', 'frontmatter', `agents/${name}.md`, `frontmatter name="${fm}" != arquivo "${name}"`);
  }
}
for (const d of skillDirs) {
  const fm = frontmatterName(read(path.join(ROOT, 'skills', d, 'SKILL.md')));
  if (fm !== null && fm !== d) {
    add('LOW', 'frontmatter', `skills/${d}/SKILL.md`, `frontmatter name="${fm}" != pasta "${d}"`);
  }
}

// ---------- 7. PS1 tem UTF-8 BOM (HIGH) ----------
for (const f of walk(ROOT)) {
  if (!f.endsWith('.ps1')) continue;
  const r = rel(f);
  if (r.startsWith('copilot-bundle/')) continue;
  const buf = fs.readFileSync(f);
  if (buf.length < 3 || !(buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF)) {
    add('HIGH', 'ps1-bom', r, 'PS1 sem UTF-8 BOM (PS 5.1 lê como Windows-1252 → mojibake)');
  }
}

// ---------- 8. spec frontmatter sanity (MEDIUM) — no-op se sem specs ----------
const specsDir = path.join(ROOT, '_LLM', 'specs');
if (fs.existsSync(specsDir)) {
  const VALID_STATUS = new Set(['draft', 'approved', 'implemented', 'deprecated']);
  for (const f of fs.readdirSync(specsDir).filter((n) => /^SPEC-.*\.md$/.test(n))) {
    const content = read(path.join(specsDir, f));
    const fm = (content.match(/^---\n([\s\S]*?)\n---/) || [, ''])[1];
    const get = (k) => (fm.split('\n').find((l) => l.startsWith(`${k}:`)) || '').replace(`${k}:`, '').trim();
    if (!/^SPEC-\d{3}$/.test(get('spec_id'))) add('MEDIUM', 'spec', `_LLM/specs/${f}`, `spec_id inválido: "${get('spec_id')}" (esperado SPEC-NNN)`);
    if (!VALID_STATUS.has(get('status'))) add('MEDIUM', 'spec', `_LLM/specs/${f}`, `status inválido: "${get('status')}"`);
    if (!/## Acceptance criteria/.test(content)) add('MEDIUM', 'spec', `_LLM/specs/${f}`, 'seção "## Acceptance criteria" ausente');
    if (!/## Test scenarios/.test(content)) add('MEDIUM', 'spec', `_LLM/specs/${f}`, 'seção "## Test scenarios" ausente');
  }
}

// ---------- 9. literais de instância proibidos (HIGH) ----------
// O plugin é genérico: endpoint, chave e host de uma instância concreta de cliente
// pertencem ao trackerConfig (em ~/.claude/.../contexts/), nunca ao repo.
// Os padrões exigem o VALOR concreto — placeholders (`<ref>`, `${baseUrl}`) e as
// próprias regexes documentadas nas skills não casam.
const INSTANCE_LITERALS = [
  [/[a-z0-9]{15,30}\.supabase\.co/, 'endpoint de projeto Supabase concreto'],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT completo (chave ou token)'],
  [/sb_(publishable|secret)_[A-Za-z0-9_-]{20,}/, 'chave Supabase de formato novo'],
  [/[a-z0-9][a-z0-9-]{2,}\.lovable\.app/, 'host concreto de app Lovable'],
];
// Sem allowlist de extensão: a promessa é "nenhum literal no repo", e allowlist
// deixa passar formato não previsto (.cmd, .env, .tsx, .xml, extensão maiúscula,
// ou qualquer um que ainda não exista). Binário é descartado por heurística.
const MAX_SCAN_BYTES = 2 * 1024 * 1024;
function isProbablyBinary(buf) {
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}
for (const f of walk(ROOT)) {
  const r = rel(f);
  if (r.startsWith('copilot-bundle/')) continue; // gerado a partir da fonte já varrida
  if (META_FILES.has(r)) continue;
  let buf;
  try { buf = fs.readFileSync(f); } catch { continue; }
  if (buf.length > MAX_SCAN_BYTES || isProbablyBinary(buf)) continue;
  const content = buf.toString('utf8');
  for (const [re, what] of INSTANCE_LITERALS) {
    const m = content.match(re);
    if (m) {
      add('HIGH', 'instance-literal', r, `${what} hardcoded ("${m[0].slice(0, 24)}…") — mova para o trackerConfig da instância e use placeholder aqui`);
    }
  }
}

// ---------- 10. refs a skills existem (HIGH) ----------
// O check 3 cobre so `subagent="X"`. Sem isto, remover/renomear uma skill e deixar
// a referencia orfa passa no CI limpo — o que ja aconteceu duas vezes neste repo.
// Tres regras, todas de baixo falso-positivo:
//   A) `algo-patterns` em backtick que nao e pasta de skill (60+ das skills usam esse sufixo)
//   B) `algo` em backtick seguido da palavra "skill"
//   C) forma preposta — "Skill correlata: `x`", "Skills: `a`, `b`" (a grafia dominante no repo)
const skillSet = new Set(skillDirs);
for (const f of sourceMd) {
  const content = read(f);
  const bad = new Map();
  for (const m of content.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)*-patterns)`/g)) {
    if (!skillSet.has(m[1])) bad.set(m[1], 'sufixo -patterns');
  }
  for (const m of content.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)+)`\s+skill\b/g)) {
    if (!skillSet.has(m[1])) bad.set(m[1], 'citada como "skill"');
  }
  // Regra C: forma PREPOSTA, que e a dominante no repo e escapava das outras duas —
  // "Skill correlata: `x`", "Skill de referencia: `a`, `b`", "Skills: `a`, `b`.".
  // Sem isto o check aprovava `pp-licensing-cost` (o nome real termina em -patterns).
  for (const m of content.matchAll(/\bskills?\b[^`\n]{0,40}?:((?:\s*`[a-z0-9][a-z0-9-]*`\s*,?)+)/gi)) {
    for (const t of m[1].matchAll(/`([a-z0-9][a-z0-9-]*)`/g)) {
      // Token puramente numerico nunca e nome de skill — e status HTTP, versao, contagem.
      // Sem esta guarda, "(ver a skill): `401` ..." vira finding. Zero perda de cobertura:
      // nenhuma skill do repo (nem plausivel) se chama so com digitos.
      if (/^[0-9]+$/.test(t[1])) continue;
      if (!skillSet.has(t[1])) bad.set(t[1], 'listada apos "Skill(s):"');
    }
  }
  for (const [name, why] of bad) {
    add('HIGH', 'skill-ref', rel(f), `referencia a skill inexistente \`${name}\` (${why}) — skills/${name}/SKILL.md nao existe`);
  }
}

// ---------- 11. qualidade da description (HIGH/MEDIUM/LOW) ----------
// A description E o mecanismo de selecao: o modelo ve name+description e decide
// se puxa a skill / invoca o agent. Description ruim = conteudo inalcancavel —
// falha silenciosa que passa em todos os outros checks.
const DESC_MIN = 80; // CLAUDE.md: "minimo ~80 chars, descritivo o suficiente"
const DESC_STOP = new Set(('de da do das dos e ou para por com sem em no na nos nas a o os as um uma que se como via ao aos ' +
  'the and for with of to in on is are power platform microsoft skill patterns quando cada mais entre sobre pra tem ser ' +
  'usar uso quais qual anti reference activate when to use core principles exemplo exemplos').split(' '));
const descSeen = new Map();
function descTokens(s) {
  return new Set((s.toLowerCase().match(/[a-zà-ÿ][\wà-ÿ.-]{2,}/g) || []).filter((w) => !DESC_STOP.has(w)));
}
function frontmatterField(content, key) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const re = new RegExp(`^${key}:\\s*(.*(?:\\n(?!\\w+:)(?!---).*)*)`, 'm');
  const f = m[1].match(re);
  if (!f) return null;
  // Remove aspas do escalar YAML: sem isto, uma description "..." de 78 chars conta 80,
  // e a mesma frase quoted vs unquoted nao e detectada como duplicada.
  return f[1].trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}
for (const f of [...mdFiles('skills'), ...mdFiles('agents'), ...mdFiles('commands')]) {
  const r = rel(f);
  if (META_FILES.has(r)) continue;
  if (r.startsWith('skills/') && !r.endsWith('/SKILL.md')) continue; // templates/examples
  const content = read(f);
  const desc = frontmatterField(content, 'description');
  const isCommand = r.startsWith('commands/');

  if (!desc) { add('HIGH', 'description', r, 'sem `description` no frontmatter — o modelo nao tem como decidir invocar'); continue; }
  if (!isCommand && desc.length < DESC_MIN) {
    add('MEDIUM', 'description', r, `description com ${desc.length} chars (< ${DESC_MIN}) — curta demais para discriminar`);
  }
  const key = desc.toLowerCase().replace(/\s+/g, ' ').trim();
  if (descSeen.has(key)) add('HIGH', 'description', r, `description identica a ${descSeen.get(key)} — os dois competem pelo mesmo gatilho`);
  else descSeen.set(key, r);

  // Heuristica: os proprios headings da skill deveriam ter alguma presenca na description.
  // Limite deliberadamente baixo — so pega o caso egregio, sem punir heading de processo.
  if (r.endsWith('/SKILL.md')) {
    const body = content.replace(/^---\n[\s\S]*?\n---\n/, '');
    // Headings de cache datado ("## X — fetched 2026-04-26") sao DADO, nao topico
    // ensinado; contar seus termos puniria description correta. Excluidos.
    const heads = (body.match(/^#{2,3}\s+(.+)$/gm) || []).filter((h) => !/\d{4}-\d{2}-\d{2}/.test(h));
    const ht = new Set();
    for (const h of heads) for (const t of descTokens(h.replace(/[`(){}[\]|<>*#]/g, ' '))) ht.add(t);
    if (ht.size >= 15) {
      const dt = descTokens(desc);
      let hit = 0;
      for (const t of ht) if (dt.has(t)) hit++;
      const cov = hit / ht.size;
      if (cov < 0.10) {
        add('LOW', 'description', r, `description cobre ${(cov * 100).toFixed(1)}% dos termos dos proprios headings (${ht.size} termos) — provavelmente nao representa o que a skill ensina`);
      }
    }
  }
}

// ---------- output ----------
const strict = process.argv.includes('--strict');
const asJson = process.argv.includes('--json');

// ---------- 15. agent gerado truncado na cauda (HIGH) ----------
// O `build-copilot check` so garante que o bundle esta EM SYNC — nao que esta INTEIRO. Quando um
// agent passa de 30k chars, o gerador corta; se o corte for na CAUDA, somem as secoes finais, que
// e onde moram `Approval Criteria`, o contrato de output e a proibicao de `./backlog/`. O harness
// Copilot regride em silencio e o CI passa limpo — foi o que aconteceu no #47.
// Corte por SUBSECAO (marcador "omitidas neste bundle") e a degradacao DESENHADA: o contrato fica,
// sai so a receita por ferramenta, que tambem vive nas skills do bundle. Esse caso nao e finding.
const TAIL_TRUNC_OK = new Set(['pp-orchestrator']);  // grande por natureza; corte de cauda conhecido
const bundleAgentsDir = path.join(ROOT, 'copilot-bundle', '.github', 'agents');
if (fs.existsSync(bundleAgentsDir)) {
  for (const f of fs.readdirSync(bundleAgentsDir).filter((x) => x.endsWith('.agent.md'))) {
    const name = f.replace(/\.agent\.md$/, '');
    if (TAIL_TRUNC_OK.has(name)) continue;
    if (read(path.join(bundleAgentsDir, f)).includes('Truncado no limite')) {
      add('HIGH', 'bundle-truncated', `copilot-bundle/.github/agents/${f}`,
        `agent '${name}' estourou o cap de 30k e foi truncado na CAUDA — as secoes finais (Approval Criteria, contrato de output, proibicao de ./backlog/) sumiram do harness Copilot. Compacte agents/${name}.md ou torne as receitas por ferramenta subsecoes '### ' droppaveis`);
    }
  }
}

findings.sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity]);
const summary = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
for (const f of findings) summary[f.severity]++;

const blocking = findings.filter((f) => strict || SEV_RANK[f.severity] >= SEV_RANK.HIGH);

if (asJson) {
  console.log(JSON.stringify({
    summary, counts,
    findings,
    verdict: blocking.length ? 'fail' : (findings.length ? 'warnings' : 'clean'),
  }, null, 2));
} else {
  const icon = { CRITICAL: '🔴', HIGH: '🟠', MEDIUM: '🟡', LOW: '🟢' };
  console.log(`# pp-gate validate — ${counts.agents} agents / ${counts.skills} skills / ${counts.commands} commands`);
  if (!findings.length) {
    console.log('\n✅ Clean — nenhum finding.');
  } else {
    console.log(`\nSumário: 🔴 ${summary.CRITICAL} · 🟠 ${summary.HIGH} · 🟡 ${summary.MEDIUM} · 🟢 ${summary.LOW}\n`);
    for (const f of findings) {
      console.log(`${icon[f.severity]} ${f.severity} — ${f.file} (${f.category})`);
      console.log(`   ${f.issue}`);
    }
    console.log('');
    if (blocking.length) console.log(`🛑 ${blocking.length} finding(s) bloqueante(s)${strict ? ' (--strict)' : ' (CRITICAL/HIGH)'}.`);
    else console.log('⚠️  Só findings não-bloqueantes (MEDIUM/LOW). Use --strict pra falhar neles.');
  }
}

process.exit(blocking.length ? 1 : 0);
