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
 *   - counts (agents/skills/commands) coerentes com README/package.json/plugin.json/os dois marketplace.json
 *   - manifestos em sync: mesma versao nos quatro e as duas copias do marketplace.json identicas
 *   - frontmatter `name` casa com pasta/arquivo (agents, skills)
 *   - PS1 tem UTF-8 BOM
 *   - spec frontmatter sanity (se `_LLM/specs/SPEC-*.md` presentes — no-op no repo do plugin)
 *
 * FORA de escopo (ficam como steps do workflow / gate inline do Claude Code):
 *   - shellcheck (.sh/.bash) e PSScriptAnalyzer (.ps1)   → steps do pp-gate.yml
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
const GATE_IMPL = path.join(__dirname, 'validate.cjs');

// Arquivos que documentam OS PRÓPRIOS checks e por isso contêm refs de EXEMPLO
// (ex.: `subagent="bar-engineer"` inexistente). Excluídos das varreduras de refs.
const META_FILES = new Set(['commands/pp-validate.md', 'tools/pp-gate/validate.cjs']);

// MCP servers bundled (.mcp.json) + host-injected documentados (github, computer-use).
// bundled:      ado, microsoft-learn, playwright, azure
// host-injected: github (integração GitHub), computer-use (browser-ops desktop fallback)
// Servidores MCP: os NOSSOS saem do .mcp.json (sem hardcode); host-injection nunca e bundlado.
const OWN_MCP_SERVERS = new Set(Object.keys((JSON.parse(fs.readFileSync(path.join(ROOT, '.mcp.json'), 'utf8')).mcpServers) || {}));
const HOST_MCP_SERVERS = new Set(['github', 'computer-use']);
const MCP_SERVERS = new Set([...OWN_MCP_SERVERS, ...HOST_MCP_SERVERS]);
const PLUGIN_NAME = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).name;
// Plugins de terceiros cujo MCP usamos de proposito. Cada entrada e uma decisao, nao um default:
// referenciar servidor de plugin fora desta lista reprova.
const EXTERNAL_PLUGIN_SERVERS = { 'powerbi-authoring': ['powerbi-modeling-mcp'] };
// Doc do Claude Code: no nome escopado, todo char fora de [A-Za-z0-9_-] vira "_".
const sanitizeMcp = (x) => x.replace(/[^A-Za-z0-9_-]/g, '_');

const SEV_RANK = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
const findings = [];
function add(severity, category, file, issue) {
  findings.push({ severity, category, file, issue });
}

function read(p) { return fs.readFileSync(p, 'utf8'); }
function rel(p) { return path.relative(ROOT, p).split(path.sep).join('/'); }

/** Lista arquivos recursivamente sob `dir`, pulando node_modules/.git. */
function walk(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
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

// Numeracao canonica: commands/pp-validate.md. Estes checks — ou PARTES deles — rodam fora daqui:
//   1  -> shellcheck (CI, lint-scripts): inteiro fora
//   2  -> PSScriptAnalyzer (CI, lint-scripts); a parte do BOM roda abaixo, sob o mesmo numero
//   6  -> enums em fluxo: exige julgamento do LLM, nao tem forma deterministica
//   11, 15 -> aposentados com o harness Copilot (v1.19.0); nao reutilize os numeros
// O check 18 confere, por `id:`, que a numeracao nao volte a divergir da spec.
// ---------- 5. JSON parseable (CRITICAL) · id: json-parseable ----------
for (const r of ['.claude-plugin/plugin.json', 'package.json', 'marketplace.json',
  '.claude-plugin/marketplace.json', '.mcp.json', 'hooks/hooks.json']) {
  const p = path.join(ROOT, r);
  if (!fs.existsSync(p)) continue;
  try { JSON.parse(read(p)); }
  catch (e) { add('CRITICAL', 'json', r, `JSON inválido: ${e.message}`); }
}

// ---------- 7. backlog paralelo proibido (CRITICAL) · id: no-parallel-backlog ----------
for (const f of walk(ROOT)) {
  const r = rel(f);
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

// ---------- 3. refs subagent="X" existem (CRITICAL) · id: agent-refs ----------
for (const f of sourceMd) {
  const content = read(f);
  for (const m of content.matchAll(/subagent="([a-z0-9-]+)"/g)) {
    if (!validAgents.has(m[1])) {
      add('CRITICAL', 'ref-existence', rel(f), `subagent="${m[1]}" mas agents/${m[1]}.md não existe`);
    }
  }
}

// ---------- 4. refs mcp__<server>__ usam server conhecido (HIGH) · id: mcp-refs ----------
// Servidor MCP bundlado por PLUGIN tem tool escopada: mcp__plugin_<plugin>_<server>__<tool>. A doc
// manda usar esse nome no `tools:` de subagent, no `allowed-tools`, em hook e em permissao — o nome
// curto nao resolve. Entrada de `tools:` que nao resolve some em silencio (o agent so falha ao subir
// se NENHUMA resolver), e foi assim que 10 agents ficaram sem MCP sem ninguem ver.
// Em PROSA o nome curto continua aceito: e convencao de legibilidade, declarada em cada agent.
{
  const ownPrefix = `mcp__plugin_${sanitizeMcp(PLUGIN_NAME)}_`;
  const extPrefixes = Object.entries(EXTERNAL_PLUGIN_SERVERS)
    .map(([plg, servers]) => [`mcp__plugin_${sanitizeMcp(plg)}_`, plg, new Set(servers)]);
  const SCOPED_RE = /mcp__plugin_[A-Za-z0-9_-]+?__(?:\*|[A-Za-z0-9_]+)/g;
  const BARE_RE = /mcp__(?!plugin_)([a-z0-9-]+)__(?:\*|[a-z0-9_]+)/g;

  for (const f of sourceMd) {
    const content = read(f);
    const seen = new Set();
    const once = (key, sev, msg) => { if (!seen.has(key)) { seen.add(key); add(sev, 'mcp-ref', rel(f), msg); } };

    // A) forma escopada: plugin e servidor tem de ser conhecidos
    for (const m of content.matchAll(SCOPED_RE)) {
      const ref = m[0];
      if (ref.startsWith(ownPrefix)) {
        const srv = ref.slice(ownPrefix.length).split('__')[0];
        if (!OWN_MCP_SERVERS.has(srv)) once(ref, 'HIGH', `\`${ref}\` aponta para o servidor \`${srv}\`, que nao existe no .mcp.json deste plugin`);
        continue;
      }
      const ext = extPrefixes.find(([pre]) => ref.startsWith(pre));
      if (ext) {
        const srv = ref.slice(ext[0].length).split('__')[0];
        if (!ext[2].has(srv)) once(ref, 'HIGH', `\`${ref}\`: o plugin \`${ext[1]}\` nao tem o servidor \`${srv}\` na allowlist EXTERNAL_PLUGIN_SERVERS`);
        continue;
      }
      once(ref, 'HIGH', `\`${ref}\` referencia MCP de um plugin fora da allowlist EXTERNAL_PLUGIN_SERVERS — usar MCP de terceiro e decisao explicita`);
    }

    // B) forma curta: servidor tem de existir (nosso ou host-injection)
    for (const m of content.matchAll(BARE_RE)) {
      if (!MCP_SERVERS.has(m[1])) once(`bare:${m[1]}`, 'HIGH', `mcp__${m[1]}__* referencia server não-bundled/não-documentado (bundled: ${[...OWN_MCP_SERVERS].join(', ')}; host: ${[...HOST_MCP_SERVERS].join(', ')})`);
    }

    // C) campos resolvidos por maquina (tools:/allowed-tools: no frontmatter): servidor NOSSO tem de
    //    estar escopado. E a regra que teria pego o bug.
    const fm = content.match(/^---\n([\s\S]*?)\n---/);
    if (fm) {
      const fields = fm[1].split('\n').filter((l) => /^(tools|allowed-tools):/.test(l)).join('\n');
      let n = 0, first = null;
      for (const m of fields.matchAll(BARE_RE)) {
        if (OWN_MCP_SERVERS.has(m[1])) { n++; first = first || m[0]; }
      }
      if (n) add('HIGH', 'mcp-ref', rel(f),
        `${n} entrada(s) de tools:/allowed-tools: com nome curto de servidor deste plugin (ex.: \`${first}\`) — instalado como plugin isso nao resolve e o agent fica sem a tool, sem erro. Use \`${ownPrefix}<server>__<tool>\``);
    }
  }
}

// ---------- 8. counts coerentes (MEDIUM) · id: counts ----------
// Só exige PRESENÇA do count correto (ignora números históricos de changelog).
const countDocs = ['README.md', 'package.json', '.claude-plugin/plugin.json', 'marketplace.json',
  '.claude-plugin/marketplace.json'];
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

// ---------- 10. frontmatter name casa com pasta/arquivo (LOW) · id: frontmatter ----------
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

// ---------- 2. PowerShell scripts: PS1 tem UTF-8 BOM (HIGH) · id: powershell ----------
for (const f of walk(ROOT)) {
  if (!f.endsWith('.ps1')) continue;
  const r = rel(f);
  const buf = fs.readFileSync(f);
  if (buf.length < 3 || !(buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF)) {
    add('HIGH', 'ps1-bom', r, 'PS1 sem UTF-8 BOM (PS 5.1 lê como Windows-1252 → mojibake)');
  }
}

// ---------- 9. spec frontmatter sanity (MEDIUM) — no-op se sem specs · id: spec-frontmatter ----------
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

// ---------- 12. literais de instância proibidos (HIGH) · id: instance-literals ----------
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

// ---------- 13. refs a skills existem (HIGH) · id: skill-refs ----------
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

// ---------- 14. qualidade da description (HIGH/MEDIUM/LOW) · id: description-quality ----------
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

// ---------- 16. contrato de delegacao: prompt x agent (HIGH) · id: delegation-contract ----------
// Modo de falha dominante do repo: um arquivo EXIGE o que o outro NAO PRODUZ. Cinco PRs seguidos
// (#42, #43, #46, #47 e a review do #47) tiveram uma instancia, sempre pega pela review humana e
// nunca pelo gate. Duas regras, ambas ancoradas em convencao que o repo ja usa:
//   R1) campo pedido no retorno ("Retorne JSON inline: a, b" / "retornar (a, b, c)") existe no agent
//   R2) parametro passado no prompt ("instance=<slug>") e conhecido pelo agent
// NAO pega: parametro que o agent exige e o prompt esquece de passar (a ausencia e invisivel), nem
// completude semantica de schema. E UMA FORMA da classe, nao a classe — ver spec do /pp-validate.
const DELEG_STOP = new Set([
  'tool', 'mode', 'phase', 'prompt', 'subagent', 'max', 'top', 'etc', 'ex', 'com', 'sem', 'por',
  'nao', 'que', 'dos', 'das', 'ver', 'usa', 'ate', 'sim', 'ids', 'url', 'org', 'via',
]);
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Expande "a, b{c,d}, e[]" numa lista de identificadores. */
function fieldTokens(list) {
  return list
    .replace(/[[\]]/g, '')
    .replace(/[{}]/g, ',')
    .split(',')
    .map((t) => t.trim().replace(/^[<`'"]+|[>`'".:;]+$/g, ''))
    .filter((t) => IDENT_RE.test(t) && t.length >= 3 && !DELEG_STOP.has(t.toLowerCase()));
}

for (const f of sourceMd) {
  const content = read(f);
  // So prompts de UMA linha: o bloco multi-linha e uma especificacao inteira, nao uma lista de
  // parametros, e varre-lo produziria ruido (conteudo de exemplo lido como parametro).
  for (const m of content.matchAll(/Task\(subagent="([a-z0-9-]+)",\s*prompt="([^"\n]*)"/g)) {
    const [, agent, prompt] = m;
    if (!validAgents.has(agent)) continue;   // check 3 ja cobre agent inexistente
    const agentSrc = read(path.join(ROOT, 'agents', `${agent}.md`));
    const missing = new Map();

    // R1 — listas de campos pedidas no retorno
    // Payload entre aspas simples (`handoffComment='... (tests_run, passed)'`) e conteudo do card,
    // nao contrato de retorno: sai antes de procurar listas.
    const noPayload = prompt.replace(/'[^']*'/g, "''");
    const lists = [];
    // Cobre as tres grafias que o repo ja usa: "Retorne JSON inline: a, b", "Retorne JSON com a, b"
    // e "Retorne JSON inline com: a, b". Sem lista ("Retorne JSON inline.") nao captura nada.
    for (const r of noPayload.matchAll(/Retorne\s+JSON(?:\s+inline)?(?:\s+com)?\s*:?\s*([^".]+(?:\.[a-z]|[^".])*)/gi)) lists.push(r[1]);
    // `retorne|retornar` imperativo/infinitivo — NAO `retornado`, que e prosa descritiva.
    for (const r of noPayload.matchAll(/\bretorn(?:e|ar)\b[^(.]{0,40}\(([^)]+)\)/gi)) lists.push(r[1]);
    for (const list of lists) {
      const toks = fieldTokens(list);
      // grupo so conta como lista de campos se a maioria for identificador (evita "(max <top> items)")
      if (toks.length < 2) continue;
      for (const t of toks) if (!agentSrc.includes(t)) missing.set(t, 'campo pedido no retorno');
    }

    // R2 — parametros passados no prompt. Regiao: so o preambulo — ate o primeiro ponto final ou
    // a primeira aspa simples. Depois disso vem prosa e PAYLOAD (`title='...', severity=High`), que
    // sao campos do card sendo criado, nao parametros da delegacao.
    const preamble = prompt.split(/\.\s|'/)[0];
    for (const r of preamble.matchAll(/\b([a-zA-Z][a-zA-Z0-9_]*)=/g)) {
      const t = r[1];
      if (!IDENT_RE.test(t) || t.length < 3 || DELEG_STOP.has(t.toLowerCase())) continue;
      if (!agentSrc.includes(t)) missing.set(t, 'parametro passado no prompt');
    }

    // R3 — parametro que o agent DECLARA exigir e o prompt nao passa. E a direcao que o check 16
    // declarou invisivel quando nasceu (#48) — e deixou de ser, porque o contrato passou a declarar
    // o que espera: cada modo abre com `**Recebe**: <lista>.` — LISTA PURA ate o primeiro ponto,
    // com a prosa no paragrafo seguinte (que o parser nunca le). Sem essa linha, o modo nao e
    // verificado: ausencia de convencao nao vira falso positivo.
    //   `x (opcional)`  -> ignorado
    //   `x (deskpro)`   -> condicional: basta o prompt MENCIONAR o nome, porque um prompt generico
    //                      que serve as 5 ferramentas satisfaz dizendo "em deskpro, passe instance"
    const modeM = prompt.match(/^\s*([A-Z_]{3,20})\s+mode\b/);
    if (modeM) {
      const modeSec = agentSrc.split(/\n(?=#{2,3} )/)
        .find((sec) => new RegExp(`^#{2,3}\\s+${modeM[1]}\\s+mode\\b`, 'i').test(sec)
                    || (new RegExp(`\\b${modeM[1]}\\b`).test(sec) && /^\*\*Recebe\*\*:/m.test(sec)));
      const recebe = modeSec && modeSec.match(/^\*\*Recebe\*\*:([^.\n]*)/m);
      if (recebe) {
        for (const r of recebe[1].matchAll(/`([a-zA-Z][a-zA-Z0-9_]*)`(?:\s*\((opcional|[a-z-]+)\))?/g)) {
          const [, tok, mark] = r;
          if (mark === 'opcional') continue;
          if (tok.length < 3 || DELEG_STOP.has(tok.toLowerCase())) continue;
          // Prompt fixado numa ferramenta concreta (`tool=ADO`) nao precisa do condicional de outra.
          // So o generico (`tool=<tool>`, ou sem `tool=`) serve as 5 e tem que cobrir o caso helpdesk.
          const pinned = prompt.match(/\btool\s*=\s*([a-zA-Z][a-zA-Z0-9-]*)/);
          if (mark && pinned && pinned[1].toLowerCase() !== mark) continue;
          const ok = mark
            ? new RegExp(`\\b${tok}\\b`).test(prompt)          // condicional: menção basta
            : new RegExp(`\\b${tok}\\s*=`).test(prompt);       // obrigatório: precisa ser passado
          if (!ok) {
            add('HIGH', 'delegation-contract', rel(f),
              `delega a '${agent}' em ${modeM[1]} mode sem \`${tok}\`, que o \`**Recebe**\` do modo declara exigir${mark ? ` em ${mark}` : ''}`);
          }
        }
      }
    }

    for (const [t, why] of missing) {
      add('HIGH', 'delegation-contract', rel(f),
        `delega a '${agent}' citando \`${t}\` (${why}), mas agents/${agent}.md nao menciona esse nome — prompt e contrato divergem`);
    }
  }
}

// ---------- 17. receita x schema: config referenciada e nao declarada (HIGH) · id: recipe-config ----------
// A receita e o bloco de config sao DOIS artefatos que precisam concordar, e nada os amarrava.
// Quebrou duas vezes na classe deskpro (#47 identity sem os campos de profiles-lookup, #49 tabela
// de comentarios sem colunas) e uma terceira ficou viva no main ate este PR.
// OPT-IN, como o R3: skill sem a secao `## Variaveis das receitas` nao e verificada — declarar e
// como a skill compra a protecao, e as outras nao geram falso positivo nenhum.
const RECIPE_FENCE = /```(?:bash|powershell)\n([\s\S]*?)```/g;
const SHELL_BUILTINS = new Set(['PSItem', 'true', 'false', 'null']);

for (const f of sourceMd) {
  const content = read(f);
  const varsSec = content.match(/\n## Vari[aá]veis das receitas\n([\s\S]*?)(?=\n## |$)/);
  if (!varsSec) continue;                       // sem convencao, sem check

  // 1. o que a skill DECLARA
  const declared = new Map();                   // `${x}` -> caminho (ou null quando runtime)
  let inRuntime = false;
  for (const line of varsSec[1].split('\n')) {
    if (/^###\s/.test(line)) inRuntime = /runtime/i.test(line);
    const row = line.match(/^\|\s*`\$\{(\w+)\}`[^|]*\|\s*([^|]*?)\s*\|/);
    // Alias repetido na tabela de runtime NAO apaga a declaracao de config: `${base}` aparece nas
    // duas (a Fase 0 o produz antes de existir trackerConfig) e sobrescrever com null desligava o R2
    // justamente para `environments[].baseUrl`.
    if (row && !(inRuntime && declared.has(row[1]))) declared.set(row[1], inRuntime ? null : row[2]);
    if (inRuntime) for (const m of line.matchAll(/`\$\{(\w+)\}`/g)) if (!declared.has(m[1])) declared.set(m[1], null);
  }

  // 2. o que as receitas USAM sem atribuir
  const assigned = new Set(), used = new Set();
  for (const b of content.matchAll(RECIPE_FENCE)) {
    const code = b[1].split('\n').map((l) => l.replace(/(^|\s)#.*$/, '$1')).join('\n');  // comentario nao conta
    for (const m of code.matchAll(/^\s*(?:local\s+)?([A-Za-z_]\w*)=/gm)) assigned.add(m[1]);
    for (const m of code.matchAll(/\$([A-Za-z_]\w*)\s*=/g)) assigned.add(m[1]);           // PowerShell
    for (const m of code.matchAll(/\bfor\s+([A-Za-z_]\w*)\s+in\b/g)) assigned.add(m[1]);
    for (const m of code.matchAll(/function\s+[\w-]+\(\[[^\]]*\]\$([A-Za-z_]\w*)/g)) assigned.add(m[1]);
    for (const m of code.matchAll(/\$\{?([A-Za-z_]\w*)/g)) used.add(m[1]);
  }

  // 3. R1 — usada e nao declarada
  for (const v of used) {
    if (assigned.has(v) || declared.has(v) || v.length < 3 || SHELL_BUILTINS.has(v)) continue;
    add('HIGH', 'recipe-config', rel(f),
      `receita usa \`\${${v}}\` sem declaracao em "Variaveis das receitas" — nao da para saber se sai do config (e de qual chave) ou do runtime`);
  }

  // 4. R2 — declarada apontando para caminho que o schema nao tem
  // Indexa os CAMINHOS COMPLETOS do schema. Procurar so a folha aprovava `commentFields.id`
  // enquanto `id` existisse sob `fields` — deixando passar parte do caso historico #49.
  // Comentario dentro do YAML nao declara nada.
  const paths = new Set();
  for (const blk of content.matchAll(/```yaml\n([\s\S]*?)```/g)) {
    const stack = [];   // [indent, nome]
    let carry = null;   // secao cujo valor e uma lista em prosa (`fields:` + linhas de nomes)
    for (const raw of blk[1].split('\n')) {
      const line = raw.replace(/\s#.*$/, '').replace(/\s+$/, '');
      if (!line.trim()) continue;
      const indent = line.match(/^ */)[0].length;
      const kv = line.match(/^ *([\w-]+):\s*(.*)$/);
      if (kv) {
        while (stack.length && stack[stack.length - 1][0] >= indent) stack.pop();
        stack.push([indent, kv[1]]);
        const base = stack.map((x) => x[1]).join('.');
        paths.add(base);
        carry = kv[2].trim() ? null : base;                       // sem valor: pode vir lista em prosa
        for (const im of kv[2].matchAll(/([\w-]+)\s*:/g)) paths.add(`${base}.${im[1]}`);  // inline {a: x}
      } else if (carry && /^[\w, -]+$/.test(line.trim())) {
        for (const n of line.split(',')) if (n.trim()) paths.add(`${carry}.${n.trim()}`);  // lista em prosa
      }
    }
  }
  for (const [v, path] of declared) {
    if (!path) continue;
    const clean = path.replace(/`/g, '').split(/\s+—|\s+-\s/)[0].trim();
    if (!/^[\w.[\]<>-]+$/.test(clean)) continue;
    // `environments[<env>].baseUrl` — o `[...]` significa exatamente UM segmento coringa
    // A tabela declara o caminho SEM a raiz (`commentFields.body`, nao `trackerConfig.commentFields.body`),
    // entao casa por sufixo em fronteira de segmento — o que ainda distingue `commentFields.id` de
    // `fields.id`, porque a sequencia inteira precisa bater no fim do caminho indexado.
    const rx = new RegExp('^(?:.*\\.)?' + clean.split('.').map((seg) =>
      seg.replace(/\[[^\]]*\]/, '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
         .replace('\u0000', '\\.[^.]+')).join('\\.') + '$');
    if (![...paths].some((pp) => rx.test(pp))) {
      add('HIGH', 'recipe-config', rel(f),
        `\`\${${v}}\` aponta para \`${clean}\`, que o bloco de schema desta skill nao declara`);
    }
  }
}

// ---------- 18. numeracao do gate: spec x impl (HIGH) · id: gate-numbering ----------
// O CLAUDE.md manda "ao adicionar/mudar um check, reflita nos dois" — e isso era disciplina pura.
// A disciplina falhou: em quatro PRs seguidos a numeracao da impl divergiu da spec sem ninguem ver,
// a ponto de "check 12" significar coisas diferentes conforme o arquivo aberto.
// A spec (commands/pp-validate.md) e a lista CANONICA e inclui checks que nao rodam aqui (shell,
// PowerShell, enums de fluxo). Por isso a regra e assimetrica: numero que so existe
// na spec e legitimo; numero da impl que nao existe la, ou com titulo que nao casa, e drift.
const SPEC_FILE = path.join(ROOT, 'commands', 'pp-validate.md');
if (fs.existsSync(SPEC_FILE) && fs.existsSync(GATE_IMPL)) {
  // Cada check carrega um `id:` estavel nos DOIS arquivos, e a comparacao e por id — nunca por
  // titulo. Comparar titulo por "algum token em comum" nao prova nada: trocar os numeros de 3 e 4
  // passaria (ambos tem "refs"), e "Shell scripts" numerado como 2 passaria contra "PowerShell
  // scripts" (ambos tem "scripts"). Ou seja, o check ficaria limpo diante do drift que existe para
  // barrar. O id resolve porque e explicito: quem renumera tem de mover o id junto.
  const ID_RE = /(\d+)\.[^\n]*?·\s*id:\s*([a-z][a-z0-9-]*)/;
  const specById = new Map();
  for (const line of read(SPEC_FILE).split('\n')) {
    if (!/^###\s/.test(line)) continue;
    const m = line.match(ID_RE);
    if (m) specById.set(m[2], m[1]);
  }
  for (const line of read(GATE_IMPL).split('\n')) {
    if (!/^\/\/ -{4,}\s*\d+\./.test(line)) continue;
    const m = line.match(ID_RE);
    if (!m) {                       // sem id nao ha o que conferir — opt-in, como no R3 e no 17
      add('HIGH', 'gate-numbering', rel(GATE_IMPL),
        `cabecalho de check sem \`id:\` — sem ele a numeracao nao e conferida contra a spec: ${line.trim().slice(0, 70)}`);
      continue;
    }
    const [, num, id] = m;
    const specNum = specById.get(id);
    if (!specNum) {
      add('HIGH', 'gate-numbering', rel(GATE_IMPL),
        `check \`${id}\` nao existe na spec — a numeracao canonica e commands/pp-validate.md`);
    } else if (specNum !== num) {
      add('HIGH', 'gate-numbering', rel(GATE_IMPL),
        `check \`${id}\` e ${num} aqui e ${specNum} na spec — o mesmo check com dois numeros`);
    }
  }
}

// ---------- 19. manifestos em sync: versao e marketplace (HIGH) · id: manifest-sync ----------
// O repo tem DUAS copias do marketplace: a da raiz, que o gate sempre conferiu, e a de
// `.claude-plugin/`, que e a que o `/plugin marketplace add` le. A segunda ficou congelada em
// 1.1.0 ("17 agentes, 47 skills, 19 commands") por 19 versoes, porque nenhum check olhava para
// ela — e com `strict: false` a entrada do marketplace e o que o usuario ve no Discover.
// Duas regras: a versao e a mesma nos quatro manifestos (referencia: plugin.json), e as duas
// copias do marketplace sao identicas. JSON invalido fica com o check 5.
{
  const MANIFEST_PLUGIN = '.claude-plugin/plugin.json';
  const MARKETPLACES = ['marketplace.json', '.claude-plugin/marketplace.json'];
  const load = (r) => {
    const p = path.join(ROOT, r);
    if (!fs.existsSync(p)) return null;
    try { return JSON.parse(read(p)); } catch { return null; }
  };
  // Comparacao independente da ordem das chaves.
  const canon = (v) => Array.isArray(v) ? v.map(canon)
    : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
    : v;

  const versions = [];
  for (const r of [MANIFEST_PLUGIN, 'package.json']) {
    const j = load(r);
    if (j && j.version) versions.push([r, j.version]);
  }
  for (const r of MARKETPLACES) {
    const m = load(r);
    if (!m) continue;
    const entry = (m.plugins || []).find((pl) => pl.name === PLUGIN_NAME);
    if (!entry) { add('HIGH', 'manifest-sync', r, `nenhuma entrada em \`plugins\` com name \`${PLUGIN_NAME}\``); continue; }
    if (entry.version) versions.push([r, entry.version]);
  }
  const ref = versions.find(([r]) => r === MANIFEST_PLUGIN);
  if (ref) {
    for (const [r, v] of versions) {
      if (v !== ref[1]) add('HIGH', 'manifest-sync', r, `versao ${v} != ${ref[1]} do ${MANIFEST_PLUGIN}`);
    }
  }
  const [a, b] = MARKETPLACES.map(load);
  if (a && b && JSON.stringify(canon(a)) !== JSON.stringify(canon(b))) {
    add('HIGH', 'manifest-sync', MARKETPLACES[1],
      `difere de ${MARKETPLACES[0]} — as duas copias do marketplace tem de ser identicas; esta e a que o \`/plugin marketplace add\` le`);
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
