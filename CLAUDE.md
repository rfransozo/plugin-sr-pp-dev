# CLAUDE.md — Plugin Sr Power Platform Dev

Instruções para sessões Claude Code trabalhando **neste repositório** (o plugin em si). Não afeta como o plugin se comporta em projetos de usuários.

## Plugin Architecture Rules

- **Tracker é a única fonte de verdade do backlog** — Azure DevOps / Planner / Jira / GitHub Projects / helpdesk (classe `deskpro`). Nunca crie `./backlog/<slug>.json`, `./backlog/<slug>-imported.json` ou qualquer arquivo paralelo de work items. Tasks vivem só no tracker. Em helpdesk, onde `capabilities.create` é `false`, o backlog vive no **plan-comment** do chamado — uma checklist idempotente num comentário **é** o tracker; arquivo local não é. Cache de IDs em `./_LLM/intake/<slug>.md` é OK (resumability), não é backlog paralelo.
- **State files dos fluxos de entrada vivem em `./_LLM/`** (canônico desde v1.8.0) — pasta gitignored na raiz do projeto que agrupa `intake/`, `context/`, `reports/`, `decisions/`, `proposed-skill-updates/`, etc. Tudo que o orchestrator escreve no working dir vai para lá. **Auto-migrate**: na primeira sessão num projeto que ainda tem paths legacy (`./intake/`, `./context/`, …), o orchestrator detecta e oferece mover para `./_LLM/` via `AskUserQuestion`. Hooks (`delegation-warn.ps1`) cobrem ambos os layouts durante a transição.
- **Skills count vs Commands count**: o plugin tem `77 skills` (arquivos `SKILL.md` em `skills/`, context-injected) e `31 commands` (arquivos `.md` em `commands/`, user-invocable). Quando `/reload-plugins` mostra "N skills", **na verdade é o count de slash-commands** — não confunda nas docs.
- **Plataforma**: Windows-only por design (hooks PowerShell, junctions, `pac CLI`). Caminhos com Google Drive shortcut têm latência conhecida.
- **PowerShell scripts (`.ps1`) DEVEM ter UTF-8 BOM** — sem BOM, PS 5.1 lê como Windows-1252 e mostra mojibake (`Ã¡` em vez de `á`). Validador deve checar **presença** do BOM (oposto de scripts shell `.sh` onde BOM é proibido).
- **`AGENTS.md` é lido pelo Claude Code desde a v2.1.277** — e isso mudou o peso do arquivo que o nosso bundle gera. Por padrão (`claude-md-or-agents-md`), o Claude Code lê `AGENTS.md` **quando não há `CLAUDE.md`, `.claude/CLAUDE.md` nem `CLAUDE.local.md` no working dir ou acima**; havendo qualquer um deles, só os `CLAUDE.md` valem. O `~/.claude/CLAUDE.md` e o managed **não** contam para esse teste — seguem carregando junto. Configurável em `/config` → **Project instructions** (`claude-md-and-agents-md` lê os dois). Consequências para nós: (a) **este repo tem `CLAUDE.md`, então nada muda aqui**; (b) o `AGENTS.md` do `copilot-bundle/` deixou de ser só do Copilot e o header dele diz isso; (c) o `install --repo` **não sobrescreve mais** um `AGENTS.md` existente e diferente — avisa e preserva, `--force` para forçar; (d) criar um `./CLAUDE.md` num projeto de usuário que depende de `AGENTS.md` **desliga o `AGENTS.md` dele** — se for fazer, avise antes.
- **Distribuição (repo público)**: instala direto do GitHub via `/plugin marketplace add rfransozo/plugin-sr-pp-dev` (zero-clone) ou tarball npm (`npm install -g https://github.com/rfransozo/plugin-sr-pp-dev/archive/refs/heads/main.tar.gz`). Multi-máquina/dev: `git clone` + Windows directory junction (`dev-install.cmd`) pra sync automático no `git pull`. Publicação em npm registry é opcional (não necessária — GitHub install funciona).
- **Dual-harness discipline (Claude Code + VS Code Copilot)** — o plugin roda em **dois harnesses a partir de uma única fonte**. O Claude Code (`agents/`, `skills/`, `commands/`, `.mcp.json`, `CLAUDE.md`) é a **fonte de verdade** e o motor orquestrado completo. O VS Code Copilot é um **alvo derivado** (`copilot-bundle/`, gerado por `tools/build-copilot/index.cjs`), honestamente um **knowledge-pack + CI gate** — NÃO o motor orquestrado (sem P10 gate inline, sem ledger `_LLM/`, sem verdict branching; essas garantias vivem só no Claude Code). **Hard rule**: `copilot-bundle/**` é **100% gerado — nunca edite à mão**. Toda edição em `agents/skills/commands/.mcp.json/CLAUDE.md` DEVE rodar `node tools/build-copilot/index.cjs build` **no mesmo PR**. O `check` (CI `dual-harness-check.yml` + `/pp-validate` check 11) recusa PRs onde o bundle está fora de sync — o sync é **mecânico, não por disciplina**. Contrato de saída + fatos verificados contra a doc oficial em `tools/build-copilot/COPILOT-FACTS.md`.
- **`work-tracker-engineer` é o único agent que toca tracker** — outros agents nunca chamam `az boards`, `mcp__ado__wit_*`, `gh project` etc. Hard rule. Vale igual para a REST do helpdesk: **nunca chame `/rest/v1/` ou `/auth/v1/` direto** — chamada fora do agent rompe o audit log (G10), os tetos de paginação (G4) e o filtro de identidade (G3). Hook em `hooks.json` avisa.
- **Hierarquia 4-level de contexto**: o plugin opera com cascata `me → consultoria → cliente → projeto`:
  - `~/.claude/plugin-sr-pp-dev/contexts/me.md` (você, cross-consultoria — calibração pessoal, idioma)
  - `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/consultancy.md` (standards da empresa)
  - `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/clients/<cliente>.md` (canônico — tenant + DLP + ADRs + identity duality)
  - `./_LLM/context/project.md` ou `./_LLM/intake/<slug>.md` no working dir (projeto/demanda específica)
  - **Compatibilidade**: legacy `./_LLM/context/<client>.md` no projeto continua funcionando; canônico ganha em conflito.
- **Identity duality (tracker user vs tenant user)**: o plugin reconhece que **quem está logado no tracker** (ADO/Jira/etc) pode **não ser** o mesmo que **executa actions no tenant do cliente** (Power Platform / Azure / M365). Pode ser SP, Application User, ou conta delegada. `client.md` declara `same_as_tracker: true|false`. Comments no tracker em 1ª pessoa do **operador** (tracker user); citam delegação cross-identity ("via SP X") só quando relevante para auditoria.
- **Verbosidade no tracker é enxuta** — descrições de card em 1-2 frases (quê + por quê); comments em ~5-7 linhas máx (resumo + bullets essenciais; sem seções vazias). Detalhe técnico completo vai pros reports internos (`./_LLM/reports/<date>.md`), specs (`./_LLM/specs/SPEC-*.md`) e PR description, **não pro card**. Templates canônicos em `skills/work-tracker-sync-flow/SKILL.md`. Hard rule do `work-tracker-engineer` é reescrever em shape enxuto se receber prompt verboso.

## Delegation Discipline

**Hard rule**: o `pp-orchestrator` (e qualquer agent não-owner) **NUNCA** cria/edita arquivos de domínio. Apenas **delega** via `Task` tool ao specialist correto. **Specialists criam scripts, código, IaC, configs** — sejam `.cs`, `.py`, `.bicep`, `.ps1`, `.tsx` PCF, `.pa.yaml`, JSON de Logic Apps, manifest Teams, `.kql`, etc.

Em sessões longas o LLM tende a **esquecer disso** (instruction decay) e começa a editar direto. Reforços ativos:

1. **Hook `PreToolUse Edit|Write|MultiEdit`** (`hooks/delegation-warn.ps1`) classifica o file_path e emite warning nomeando o specialist correto.
2. **Hook `SessionStart`** printa cheat-sheet inicial com a matriz top-level.
3. **Esta seção** + `agents/pp-orchestrator.md` → seção "File ownership matrix" (canônico).

**O orchestrator pode editar SOMENTE**:

- `./_LLM/intake/<slug>.md` (state files de demanda)
- `./_LLM/context/project.md` e `./_LLM/context/<cliente>.md` (legacy compat)
- `./_LLM/reports/<YYYY-MM-DD>.md`
- `~/.claude/plugin-sr-pp-dev/contexts/**` (config global hierárquica)
- `./_LLM/context/proposed-skill-updates/*.md`
- `./_LLM/specs/SPEC-*.md` (spec-driven artifacts — ver "Spec-Driven Discipline" abaixo)
- `./CLAUDE.md` (project-level rules — só com confirmação)

Para **TUDO O MAIS**, consulta a tabela em `pp-orchestrator.md` (File Ownership Matrix) ou `hooks/delegation-warn.ps1` (regex-driven matrix mantida em código).

> Os specialists, por sua vez, são livres para editar arquivos do seu domínio. O hook é informativo (não bloqueia) — sua função é treinar disciplina, não impedir trabalho legítimo.

### Graceful failure quando Task tool indisponível

Se o `pp-orchestrator` (ou qualquer agent não-owner) for invocado e descobrir que a `Task` tool **não está na toolbelt** na sessão corrente (Claude Code runtime bug de discovery, plugin não carregado etc.), o comportamento canônico é **abortar e reportar ao usuário** — NÃO executar trabalho de domínio inline como workaround. Reforçado em `agents/pp-orchestrator.md` Hard Rule #11.

Idem para tracker: se `work-tracker-engineer` falhar ou estiver indisponível, **NÃO chame `az boards`, `mcp__ado__wit_*`, `mcp__ado__work_*`, `gh project`, `jira-cli` diretamente** (lista não-exaustiva — qualquer outra ferramenta de tracker direta também é proibida). Surface o erro e pare. Workarounds via CLI direto rompem o audit trail e a identity duality. Hard rule #12 do orchestrator + linha "work-tracker-engineer é o único agent que toca tracker" acima.

E o orchestrator **NUNCA inventa fases** (P11, P12...) — o Intake Protocol tem 12 fases canônicas (Pré + P0..P10) + Execution Loop. Hard rule #13.

## Spec-Driven Discipline

**Hard rule**: para tasks `code-heavy` (`plugin-cs`, `custom-api`, `cwa`, `pcf`, `azure-func`, `logic-app`, `automate-flow`, `desktop-flow`, `copilot-agent`, `declarative-agent`, `api-plugin`, `mcp-bridge`, `dataverse-schema`, `code-app`, `virtual-table`, `agent-flow`), o `pp-orchestrator` gera uma spec formal em `./_LLM/specs/SPEC-NNN-<task-slug>.md` durante a fase P9.5 (ARTIFACTS_GEN). A spec serve de **ground truth** para o test gate — o `pp-test-engineer` consome `spec_id` no input, lê o arquivo, e o `verdict` final depende de cada acceptance criterion ter teste mapeado e passando.

**Ownership**: 

- `pp-orchestrator` é o **único owner** das specs. Cria em P9.5, transitiona status em P10 (`draft → approved`) e no Execution Loop (`approved → implemented` após `verdict: pass`).
- Specialists executores (`dataverse-plugin-engineer`, `pcf-engineer`, `azure-integration-engineer`, etc.) **lêem** specs para entender o contract antes de implementar, mas **nunca editam**. Hook `delegation-warn.ps1` lista o path em `orchestratorAllowed` (silent quando orchestrator edita); discipline é reforçada via `skills/pp-spec-authoring/SKILL.md` + agent files + esta seção.
- `pp-test-engineer` **lê** specs (passa para `Glob`/`Read`) mas nunca edita — incluindo Hard Rule #7 no agent file.

**Threshold**: subset de task.types do orchestrator (ver `agents/pp-orchestrator.md` → Delegation Matrix como source-of-truth). Mesma lista em 4 lugares (manter sincronizada):

1. `skills/pp-spec-authoring/SKILL.md` (`## Threshold` section)
2. `agents/pp-orchestrator.md` (P9.5 — tabela "Spec generation threshold")
3. Esta seção do CLAUDE.md
4. `commands/pp-validate.md` (check 9 — valida `task_type` no frontmatter)

**Tasks low-code** (`canvas`, `form`, `power-bi`, etc.) podem optar via `task.flags = ["spec"]` em P9.3 quando complexidade incomum. **Tasks de config/orquestração** (`alm`, `pipeline`, `tracker-*`, `architecture-decision`) sempre pulam (mesma lista que pula test gate).

**Schema canônico**: YAML frontmatter (`spec_id`, `task_id`, `task_external_id`, `task_type`, `status ∈ {draft,approved,implemented,deprecated}`, `created`, `demand_slug`) + body com seções `Inputs`, `Outputs`, `Acceptance criteria` (`**ACn**` bullets), `Edge cases` (`**ECn**`), `Test scenarios` (tabela AC ↔ test name), `Non-goals`, `Referências`. Detalhes em `skills/pp-spec-authoring/SKILL.md`.

**`spec_coverage` no test gate**: quando spec presente, `pp-test-engineer` retorna campo adicional no JSON:

```json
{
  "spec_id": "SPEC-NNN",
  "spec_coverage": {
    "acceptance_criteria_total": N,
    "acceptance_criteria_covered": K,
    "uncovered": [{ "ac": "AC3", "reason": "no test mapped|test not found|test failed" }]
  }
}
```

Verdict `fail` se `uncovered` não-vazio (mesmo com coverage % alto). Verdict `blocked` se `spec_id` referenciado mas arquivo ausente. Verdict `pass` exige todos AC cobertos + thresholds de coverage padrão.

**Anti-patterns** (ver `skills/pp-spec-authoring/SKILL.md` para lista completa):

- Prosa narrativa em AC ("plugin deve validar corretamente") — sem condição/comportamento esperado
- AC sem test scenario mapeado — vira documento morto
- Spec editada por specialist executor — viola ownership
- Reusar `spec_id` (delete + create novo) — numeração é append-only; use `status: deprecated`
- Spec fora de `./_LLM/specs/` — sempre nesse path

## Constitution Model (alignment com github/spec-kit)

Cada **projeto/demanda** pode manter um `./CONSTITUTION.md` versionado no working dir consolidando os princípios + Hard Rules específicas daquele contexto (top 8 rules + identity duality). O `pp-orchestrator` lê esse arquivo no **Execution Loop Step 2.5** e **prepend** as regras no prompt do executor antes de cada `Task(subagent=…)` — mitiga instruction decay em sessões longas. Opt-in: sem o arquivo, comportamento é idêntico (zero regressão).

| Camada | Arquivo | Quem mantém |
|--------|---------|-------------|
| Meta do plugin | `CLAUDE.md` (este arquivo) | Mantenedor do plugin |
| Você (cross-consultoria) | `~/.claude/plugin-sr-pp-dev/contexts/me.md` | Você |
| Consultoria | `…/contexts/<consultoria>/consultancy.md` | Líder técnico |
| Cliente | `…/contexts/<consultoria>/clients/<cliente>.md` | Operador no cliente |
| **Projeto/demanda** | **`./CONSTITUTION.md`** (no working dir, versionado) | **Time do projeto (ADR-level)** |

Precedência em runtime: `me → consultancy → client → CONSTITUTION` (mais específico ganha). Constitution **não duplica** as camadas acima — só **adiciona/override** o que é específico do projeto. Detalhes em `skills/pp-constitution-patterns/SKILL.md`; scaffold via `/pp-constitution-init`.

**Conceito absorvido** do [github/spec-kit](https://github.com/github/spec-kit) (constitution-driven SDD), sem importar o workflow `/specify`/`/plan`/`/tasks`/`/implement` — esses brigariam com Hard Rule #1 (orchestrator conduz sequência) e #7 (tracker é fonte única do backlog). Mapping conceitual: `constitution.md ↔ CONSTITUTION.md` (absorvido); demais slash-commands ↔ Intake Protocol P0..P10 + Execution Loop (não absorvidos — arquitetura própria).

## PR Review Standards

Antes de abrir QUALQUER PR, faça self-review pra evitar o ciclo "Copilot review pega bug → fix-PR de follow-up". Categorias recorrentes que aparecem:

### Bash / shell

- **Quoting POSIX**: regex em `grep -E '...'` com aspas simples e `'` literal interno **quebra a string**. Use aspas duplas externas com `[\"']` ou `'\''` escape conforme necessidade.
- **Process substitution `done < <(...)`** é bash-only, **não POSIX**. Falha em `/bin/sh`/dash. Use `find ... | while IFS= read -r ...; do ... done`.
- **Globs em `[ -f *.ext ]`**: o teste `-f` espera path literal; com glob, falha quando 0 ou ≥2 arquivos. Use `find ... -name '*.ext'`.
- **`find ./tests`** falha com stderr quando `./tests/` não existe. Sempre proteja com `[ -d ./tests ]` ou `2>/dev/null`.
- **Output isolado por iteração**: loops que rodam ferramenta com `--output PATH` fixo sobrescrevem entre iterações; isole por basename.
- **Rode `shellcheck` localmente** em qualquer `.sh`/`.bash` modificado antes do PR. Hook `PostToolUse` faz isso automaticamente quando configurado.

### Referências em markdown

- **Todo `mcp__<server>__<tool>` referenciado deve existir — e no campo certo, com o nome certo.** Servidor bundlado por plugin tem tool **escopada**: `mcp__plugin_plugin-sr-pp-dev_<server>__<tool>`. Essa é a forma obrigatória em campo **resolvido por máquina** — `tools:` de agent, `allowed-tools` de skill, hook matcher, regra de permissão —, porque o nome curto não resolve com o plugin instalado e a entrada some em silêncio. Em **prosa**, a forma curta `mcp__<server>__<tool>` continua, por legibilidade, com uma nota no topo de cada agent que usa MCP. Servidores nossos: os do `.mcp.json` (`ado`, `microsoft-learn`, `playwright`, `azure`). **GitHub MCP NÃO é bundled** — host-injection, nome curto (`commands/pp-review-pr.md`). MCP de **outro** plugin só com entrada na allowlist `EXTERNAL_PLUGIN_SERVERS` do `validate.cjs`. Check 4 do gate.
- **Todo `agents/<name>.md` referenciado em outro agent/skill/command deve existir como arquivo.** Antes de submeter, `grep -rEn 'subagent="[^"]+"' agents/ commands/ skills/` e cross-check com `ls agents/`.
- **Todo `<skill-name>` referenciado** deve corresponder a uma pasta em `skills/<skill-name>/SKILL.md`. `find skills -name SKILL.md | sed 's|.*/skills/||;s|/SKILL.md||'` lista os válidos.
- **Todo `task.type` em delegation matrices** deve aparecer em ≥2 lugares (orchestrator + agent ou skill referenciada). Tipos órfãos (mencionados só em uma lista) são geralmente bugs (ver PR #8: `foundry-rag-config-only` foi inventado e tive que remover).

### Schemas e enums

- **Enum value usado em decisão de fluxo deve estar declarado** no schema/contrato. Ex: orchestrator decide com base em `verdict ∈ {pass, warning, fail, blocked}` — todos os 4 devem aparecer no JSON return do `pp-test-engineer`. Mismatch = bug silencioso.
- **JSON em `hooks/hooks.json` e `.claude-plugin/plugin.json`**: rode `python3 -c "import json; json.load(open('<file>'))"` antes de commit. JSON malformado quebra plugin loading.

### Frontmatter de SKILL.md / agents / commands

- **`name`** deve casar com nome da pasta (`skills/<X>/SKILL.md` → `name: <X>`).
- **`description`**: mínimo ~80 chars, descritivo o suficiente para um agent decidir invocar a skill/agent. Nada de "padrões diversos".
- **Agents** têm `tools: [...]` e `model: opus|sonnet|haiku`. Verifique que tools referenciadas no prompt existam (ex: agent que usa `AskUserQuestion` precisa ter no array).

### Pre-PR checklist (ou rode `/pp-validate`)

- [ ] `shellcheck` em todo `.sh`/`.bash` modificado (zero warnings)
- [ ] `Invoke-ScriptAnalyzer` em todo `.ps1` modificado
- [ ] PS1 modificado: confirma BOM UTF-8 presente
- [ ] Refs `subagent="..."`, skills, commands, MCP tools — todas existem
- [ ] Enums em decisões de fluxo: declared no schema
- [ ] JSON files: parseable
- [ ] Sem `./backlog/*.json` criado
- [ ] Counts no README (agents / skills / commands) batem com `find ... | wc -l`

> **Enforcement no CI (`pp-gate`)**: o subset **machine-checkable** desses checks roda como **required status check** no PR via `.github/workflows/pp-gate.yml` (impl em `tools/pp-gate/validate.cjs` + shellcheck/PSScriptAnalyzer). Rode `node tools/pp-gate/validate.cjs --strict` localmente antes do PR — é o mesmo comando do CI. `commands/pp-validate.md` continua sendo a **spec** (prosa) + os checks que exigem julgamento LLM (refs fuzzy de skill/command, enums de fluxo); `validate.cjs` é a **impl** do subset determinístico. Ao adicionar/mudar um check, reflita nos dois — e a **numeração é canônica na spec**: o `validate.cjs` usa os mesmos números, com buracos onde o check roda fora dele (shellcheck/PSScriptAnalyzer no CI, `build-copilot check`, julgamento do LLM). Isso deixou de ser disciplina: o **check 18** reprova quando os dois divergem, que foi o que aconteceu em quatro PRs seguidos sem ninguém ver. O **`spec_coverage`** (verdict do `pp-test-engineer`) **não** roda no CI — precisa de test results + toolchain do projeto e as specs vivem em `_LLM/` (gitignored); permanece o gate inline do harness Claude Code. Detalhes em `tools/pp-gate/README.md`.

## Bash Tool Usage

- Se um comando Bash falhar **3 vezes com erro similar**, **PARE** e pergunte ao usuário antes de tentar de novo. Bash é a tool mais usada (top usage), e loops repetidos sem progresso são frustrantes.
- Resuma o que foi tentado e o erro recebido. Possíveis missing context típicos: auth (gh/az/pac login), env var não setada, path errado, permissão.
- Prefira **menos comandos bem formados** a muitos pequenos. `git status -s && git diff --stat` é melhor que 4 comandos separados.
- Para pulls de remote falhando: tente uma vez, se erro de auth, **pergunte** em vez de retry blind.

## Test Gate Conventions

- O `pp-test-engineer` é invocado automaticamente pelo `pp-orchestrator` após cada executor de implementação (task.type ∈ plugin-cs, cwa, custom-api, pcf, canvas, mda, custom-page, automate-flow, desktop-flow, azure-func, logic-app, code-app, virtual-table, agent-flow, power-pages).
- Verdict possíveis: **`pass`** | **`warning`** (coverage 70-79%) | **`fail`** | **`blocked`** (suite não roda).
- Tasks de configuração pulam o gate: `architecture-decision`, `alm`, `pipeline`, `solution`, `tracker-import`, `tracker-sync`.

## MCP Servers (bundled em `.mcp.json`)

| Server | Setup |
|--------|-------|
| `ado` (`@azure-devops/mcp`) | `az login` + `AZURE_DEVOPS_ORG=<org>`. O bug de expansão de env var em `.mcp.json` de plugin (#9427) foi **fechado como concluído em dez/2025**; quem copiou o `ado` para um `.mcp.json` local por causa dele pode remover a cópia — **depois** de conferir em `/mcp` que `plugin:plugin-sr-pp-dev:ado` aparece como *connected*. |
| `microsoft-learn` (HTTP) | Sem auth, sem setup. Endpoint público. |
| `playwright` (`@playwright/mcp`) | `npx playwright install` na primeira execução (~150MB Chromium). |

GitHub MCP **não é bundled**. Setup manual ou host-injection (Claude Code com integração GitHub).

**Nome das tools**: instalado como plugin, cada servidor acima expõe as tools como `mcp__plugin_plugin-sr-pp-dev_<server>__<tool>` — ver "Referências em markdown". MCP de terceiro que usamos de propósito: `powerbi-modeling-mcp`, do plugin `powerbi-authoring` da Microsoft, pelo `powerbi-dax-engineer`.

## Pasta-por-pasta

- `agents/` — 22 sub-agents especializados. Cada um auto-suficiente (workflow + tools + reference skills).
- `commands/` — 31 slash-commands user-invocable. Cada um delega a 1+ agent ou faz orquestração leve.
- `skills/` — 77 SKILL.md context-injected (não user-invocable). Domain knowledge que agents puxam por reference.
- `hooks/hooks.json` — hooks de workflow (PreToolUse / PostToolUse / SessionStart / Stop). Ver `## MCP servers bundled` no README.
- `.mcp.json` — MCP servers bundled.
- `scripts/` — scripts de instalação (PowerShell + Node CommonJS).
- `dev-install.cmd` / `dev-uninstall.cmd` — wrappers Windows.

## Idioma

- Comunicação com usuário: **português brasileiro (pt-BR)**.
- Código, identifiers, Power Fx keywords, Microsoft API names: canonical English / camelCase.
- Citações de docs Microsoft: resumo em pt-BR, mas product names + method signatures verbatim.

## Git workflow

- Branches: `claude/<short-slug-kebab>` (ex: `claude/test-engineer-and-gate`)
- Commits: usar HEREDOC para mensagens multi-linha. Acabar com `https://claude.ai/code/session_<id>` quando aplicável.
- PRs: criar como **draft** sempre. Testar plan listado no body.
- **Nunca** force push em branches mergeadas. **Nunca** push direto pra `main`.
