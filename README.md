# Plugin Sr Power Platform Dev

> **Plugin Claude Code que se comporta como um desenvolvedor sênior em Microsoft Power Platform**, com **22 sub-agentes** especializados (`pp-orchestrator` com **5 entry modes**: intake / single-task / resume-demand / pickup / onboard, **+ Delegation Discipline canônica via File Ownership Matrix**, **+ Spec-Driven mode opt-in por task.type** com `pp-test-engineer` consumindo spec como ground truth do verdict), **77 skills** (5 portadas de [github/awesome-copilot](https://github.com/github/awesome-copilot) MIT, 6 portadas + 3 enriquecidas de [microsoft/azure-skills](https://github.com/microsoft/azure-skills) MIT — RBAC / compliance-azqr / App Insights / diagnostics / cost / AKS / Event Hubs / AZD-Terraform / Foundry agent lifecycle / Entra ID; **6 para workflow apps** — process-modeling / workflow-orchestration / evidence-management / uat-formal / end-user-documentation / wireframing; **3 pra dev PP sênior 2026** — power-apps-code-apps / dataverse-virtual-tables / process-mining; **`power-pages-pro-patterns`** — pac pages CLI + ALM + SPA + Server Logic 2026; **`figma-to-powerapps-patterns`** — design→Power Apps handoff (Figma Dev Mode MCP → Code App; Figma-to-App deprecado out/2025); **constitution model** alinhado com [github/spec-kit](https://github.com/github/spec-kit) — `pp-constitution-patterns` + injection no Execution Loop; `pp-architect` com WAF 5-pillars; `pp-spec-authoring`), **30 commands** (`/pp-intake`, `/pp-task <id>`, `/pp-resume-demand <slug>`, `/pp-pickup`, `/pp-onboard <scope>`, `/pp-workflow-init`, `/pp-codeapp-init`, `/pp-constitution-init`, `/pp-review-pr`, `/pp-validate`, `/pp-pr-preflight`, `/pp-fanout-features`, etc.), 4 MCP servers bundled (Azure DevOps + Microsoft Learn Docs + Playwright + Azure), `CLAUDE.md` com PR Review Standards + Delegation Discipline, **hierarquia 4-level de contexto** (`me → consultoria → cliente → projeto`, suporte a **multi-cliente / multi-consultoria** numa máquina) com **identity duality** (tracker user vs tenant user), **`work-tracker-engineer` posta comments em PRIMEIRA PESSOA do usuário**, **hook `PreToolUse Edit|Write|MultiEdit` que classifica file_path por extensão+path e nomeia o specialist owner** (mitiga decay de delegação em sessões longas — orchestrator só edita state files / intake / context / reports; tudo o resto delega), e hooks de workflow (`shellcheck`/`PSScriptAnalyzer`, validators de ADR/BOM, gates de PRD, TDD iteration limit). Saída em **pt-BR**, código/identifiers em inglês.

---

## Como começar

**Toda demanda começa por `/pp-intake`.**

O `pp-orchestrator` é a porta de entrada: conduz uma entrevista estruturada de 12 fases auditáveis, monta plano + backlog + arquitetura + ADRs, integra com sua ferramenta de gestão de tasks (Azure DevOps / Planner / Jira / GitHub Projects), e delega cada task ao especialista certo.

```
/pp-intake
```

---

## Dual-harness — Claude Code **e** VS Code Copilot

O plugin roda em **dois harnesses a partir de uma única fonte**:

| Harness | O que é | Superfície |
|---------|---------|------------|
| **Claude Code** (fonte de verdade) | O **motor orquestrado completo** — `pp-orchestrator` com intake 12-fases + P10 gate + test gate + ledger `_LLM/` + Delegation Discipline. | `agents/`, `skills/`, `commands/`, `.mcp.json`, `CLAUDE.md` |
| **VS Code Copilot** (alvo derivado) | Um **knowledge-pack + CI gate** — 77 skills + 4 MCP servers + 22 custom agents + 30 prompt-file commands + instructions com as Hard Rules e o índice das personas. | `copilot-bundle/` (gerado) |

> **Nota honesta**: o alvo VS Code Copilot é **knowledge-pack + CI gate**, **não** o motor orquestrado. As garantias duras (P10 gate inline, verdict bloqueando progressão, ledger `_LLM/`, constitution/gatekeeper per-invocation) vivem **só no harness Claude Code**. No VS Code o conhecimento e os MCP conectam, e o enforcement machine-checkable vai pro **CI (required status checks)**. Quem quer o motor completo usa o Claude Code; quem está no VS Code ganha o conhecimento + gate. É **aditivo**, não uma pivotagem.

**Single-source**: `copilot-bundle/**` é **derivado** de `agents/skills/commands/.mcp.json/CLAUDE.md` pelo generator `tools/build-copilot/index.cjs` — **nunca editar à mão**. Toda edição na fonte roda `node tools/build-copilot/index.cjs build` no mesmo PR; o CI (`dual-harness-check.yml`) recusa PRs onde o bundle está fora de sync. Detalhes em [`tools/build-copilot/README.md`](tools/build-copilot/README.md).

**Usar no VS Code** (uma vez pronto o bundle):

```bash
# Modo A — por-repo: copia .github/** (skills/agents/prompts/instructions/issue-template) + .vscode/mcp.json + AGENTS.md
node tools/build-copilot/index.cjs install --repo /caminho/do/repo

# Modo B — perfil (cross-repo): instala skills + agents no perfil VS Code (vale em todos os repos)
node tools/build-copilot/index.cjs install --profile
```

No VS Code: as **skills** auto-carregam por relevância, os **custom agents** aparecem no seletor de agent do Chat, os **commands** viram prompt files (`/pp-intake`, `/pp-task`, …), e os **MCP servers** conectam via `.vscode/mcp.json`. As garantias duras de orquestração continuam só no Claude Code.

---

## Agentes incluídos (22)

| Agente | Modelo | Função |
|--------|--------|--------|
| **pp-orchestrator** | opus | **Porta de entrada.** Intake 12-fases, plano, backlog, delegação, test gate, status reports |
| **pp-architect** | opus | Decisões cross-cutting + ADRs + estimativa de licenciamento/custo |
| power-apps-engineer | sonnet | Canvas Apps + Model-Driven Apps + Code Apps + AI Builder (FormXml, Power Fx, ribbon, web resources) |
| **power-pages-engineer** | sonnet | **Power Pages dedicado** — Liquid, Web Roles + Table Permissions, Web API, pac pages CLI, Bootstrap 5, SPA embedding (GA fev/2026), Server Logic (GA abr/2026), ALM solutions/PP Pipelines, Entra External ID |
| dataverse-plugin-engineer | sonnet | C# plugins, Custom Workflow Activities, Custom APIs |
| pcf-engineer | sonnet | PCF controls (TypeScript/React, Fluent UI) |
| power-automate-engineer | haiku | Cloud + Desktop flows |
| powerbi-dax-engineer | sonnet | DAX, Power Query M, modelagem semântica |
| fabric-engineer | sonnet | Lakehouse, Notebooks, Pipelines, KQL, Direct Lake |
| pp-alm-engineer | sonnet | Solutions, pac cli, Azure DevOps + GitHub + PP-native Pipelines, DLP |
| **sharepoint-engineer** | sonnet | SP completo + SPFx + PnP + Lists/Libraries/Pages/Hub Sites |
| m365-integration-engineer | sonnet | Graph API + Teams Toolkit + Office Add-ins + Adaptive Cards |
| copilot-engineer | sonnet | Copilot Studio (autonomous + classic) + M365 Copilot extensibility (declarative agents, API plugins) |
| azure-integration-engineer | sonnet | Functions, Logic Apps, Service Bus, Key Vault, APIM, Bicep |
| **azure-ai-engineer** | opus | Foundry, OpenAI, Cognitive Services, AI Search, RAG patterns |
| **work-tracker-engineer** | sonnet | Azure DevOps / Planner / Jira / GitHub Projects (inspect + provision + sync) |
| **browser-ops-engineer** | sonnet | **Fallback UI-only**: tenants restritivos, admin centers, Copilot Studio visual, XrmToolBox, Plugin Registration Tool. Playwright MCP (preferred) / Claude in Chrome / computer-use. CLI-first sempre. |
| **learn-watcher** | sonnet | **Continuous improvement**: pesquisa Microsoft Learn (via MCP) proativamente, cache + diff, detecta API/SKU changes, propõe updates de skills. Triggers: SessionStart, on-demand, auto por error pattern. |
| **pp-test-engineer** | sonnet | **QA gate independente** com 2 modos: (1) **test-after** (default) invocado AFTER cada executor — verifica coverage, gera tests faltantes (FakeXrmEasy / Jest / Test Engine / Playwright E2E), roda suite, reporta verdict (pass/warning/fail/blocked); (2) **test-first** (opt-in via `task.flags`) invocado BEFORE executor — escreve tests RED primeiro, executor implementa contra tests, agent valida GREEN com cap de 5 iterações. |
| **pp-security-reviewer** | opus | **Security review cross-cutting**: lê diff (PR ou branch), busca secrets vazados, OWASP Top 10 (especialmente IDOR/BOLA em Power Pages), DLP risks, LGPD/GDPR PII sem classification, plugin FLS bypass, Azure misconfigs (MI ausente, secrets em App Settings claro). Output: findings classificados por CRITICAL/HIGH/MEDIUM/LOW com path:line + remediation. Invocado pelo `/pp-review-pr` ou direto. |
| **pp-pr-preflight** | sonnet | **Pre-flight LLM reviewer**: simula o Copilot reviewer ANTES do PR ser aberto. Cobre coerência semântica de markdown, fictional refs (`subagent="X"`/skill/MCP que não existe), schema vs uso (enum mismatch), antipatterns do plugin, secrets. Mais profundo que `/pp-validate` (shell-only). Use via `/pp-pr-preflight` antes de `gh pr create`. |
| **azure-logic-apps-expert** | sonnet | **Logic Apps expert** (portado de [github/awesome-copilot](https://github.com/github/awesome-copilot) MIT): especialista WDL JSON, integration patterns enterprise (Mediator/B2B EDI/Saga/Claim Check), Logic Apps Consumption vs Standard vs ISE, hybrid connectivity (on-prem gateway, VNet), DevOps (ARM/Bicep, CI/CD), error handling avançado (retry policies, dead-letter, circuit breakers), cost optimization. |

**Distribuição:** 4 opus + 16 sonnet + 1 haiku.

### Test Gate

Após **cada** executor (power-apps-engineer, dataverse-plugin-engineer, pcf-engineer, etc.) terminar uma task de implementação, o `pp-orchestrator` invoca **automaticamente** o `pp-test-engineer` antes de marcar a task como `done`. O test-engineer:

1. Lê os artefatos produzidos pelo executor
2. **Lê a spec** em `./_LLM/specs/SPEC-NNN-<task-slug>.md` se a task foi gerada com `spec_required: true` em P9.5 (ver "Spec-Driven mode" abaixo)
3. Identifica gaps de cobertura
4. Gera tests faltantes (framework apropriado por task.type)
5. Roda a suite end-to-end
6. Retorna verdict estruturado nos 4 valores canônicos: `pass` (segue), `warning` (coverage 70-79%, AskUserQuestion antes de seguir), `fail` (bloqueia + post no card; em modo `test-first-green` pode vir com `action: iterate` para nova tentativa do executor, capped em 5 iterações), `blocked` (suite não roda / ambiente quebrado / dependência externa indisponível — distinto de `fail` porque não atesta o estado funcional; **também quando spec referenciada mas arquivo ausente**)
7. Quando spec presente: inclui campo `spec_coverage` no JSON com `acceptance_criteria_total/covered/uncovered`. Verdict `fail` se algum AC declarado na spec não tem teste mapeado ou teste falhou.

Tasks puramente de configuração (`alm`, `pipeline`, `solution`, `tracker-import`, `architecture-decision`) pulam o gate.

### Spec-Driven mode (opt-in por task.type)

Para tasks code-heavy (`plugin-cs`, `custom-api`, `cwa`, `pcf`, `azure-func`, `logic-app`, `automate-flow`, `desktop-flow`, `copilot-agent`, `declarative-agent`, `api-plugin`, `mcp-bridge`, `dataverse-schema`), o `pp-orchestrator` gera automaticamente uma spec formal em `./_LLM/specs/SPEC-NNN-<task-slug>.md` durante a fase **P9.5 ARTIFACTS_GEN** (após provisionar cards no tracker). Tasks low-code (`canvas`, `form`, `power-bi`, etc.) entram via flag `task.flags = ["spec"]` quando complexidade incomum.

**Schema canônico** (YAML frontmatter + markdown body):
- `spec_id` (SPEC-NNN), `task_id`, `task_external_id`, `task_type`, `status ∈ {draft, approved, implemented, deprecated}`, `created`, `demand_slug`
- Seções: `Inputs`, `Outputs`, `Acceptance criteria` (AC1, AC2, ...), `Edge cases` (EC1, EC2, ...), `Test scenarios` (tabela `Ref | Test name | Framework | Notes`), `Non-goals`, `Referências`

**Ground truth do test gate**: cada `**ACn**` da spec deve ter pelo menos um test name mapeado na tabela `Test scenarios`. `pp-test-engineer` parsea a spec, compara com test results, e bloqueia (`verdict: fail`) se AC sem teste / teste falho. Verdict `pass` exige 100% de AC cobertos + thresholds de coverage padrão.

**Status transitions**: `draft` (criada em P9.5) → `approved` (em P10 quando demanda aprovada) → `implemented` (após `verdict: pass` no Execution Loop). Tasks canceladas → `status: deprecated` (arquivo preservado para auditoria).

Detalhes completos em `skills/pp-spec-authoring/SKILL.md` (template + 2 exemplos: `SPEC-001-plugin-cs-example.md`, `SPEC-002-azure-func-example.md`). Disciplina canônica em `CLAUDE.md` → "Spec-Driven Discipline".

---

## Skills incluídas (77)

Agrupadas em 11 categorias:

- **Orchestration (3)**: pp-delivery-flow, work-tracker-sync-flow, **`pp-spec-authoring`** *(spec-driven mode opt-in por task.type)*
- **Domain PP/M365/Azure (27)**: powerfx, canvas-apps, model-driven, ribbon, form-scripting, dataverse *(expandido: PreImage/PostImage code patterns)*, **dataverse-elastic-tables**, **dataverse-odata-webapi**, **`dataverse-python-sdk`** *(awesome-copilot)*, pcf, power-automate *(expandido: Concurrency Control, throttling, singleton/mutex, DLP impact)*, **`logic-apps-wdl-patterns`** *(awesome-copilot)*, powerbi-dax, fabric, office-scripts, power-pages *(expandido)*, copilot-studio, m365-copilot-extensibility *(expandido — awesome-copilot)*, **`declarative-agents-m365`** *(awesome-copilot)*, graph-api, teams-integration, adaptive-cards, sharepoint, azure-integration *(expandido: Event Hubs, AZD recipes, Terraform — microsoft/azure-skills)*, custom-connector, azure-ai-foundry *(expandido: agent lifecycle, RBAC, eval — microsoft/azure-skills)*, cognitive-services, azure-ai-search
- **PP-native AI (2)**: ai-builder, ai-prompts
- **Auth/Security/Compliance (6)**: dataverse-auth, secrets-management *(expandido: Entra ID app-registration, Workload Identity Federation, Agent Identity — microsoft/azure-skills)*, lgpd-data-classification, power-pages-security, **`azure-rbac-patterns`** *(NEW — microsoft/azure-skills)*, **`azure-compliance-azqr`** *(NEW — microsoft/azure-skills)*
- **ALM/Quality (11)**: pp-alm-verification *(expandido)*, pp-pipelines, **`azure-devops-pipelines-patterns`** *(awesome-copilot)*, pp-tdd, pp-test-engine, pp-localization, xrmtoolbox, pp-migration, accessibility, pp-monitoring, coe-starter-kit
- **Governance & Senior cross-cutting (2)**: pp-licensing-cost, pp-governance-dlp
- **Architecture (1)**: **`power-platform-architect`** *(awesome-copilot)* — 5-fase architectural decision flow + Mermaid diagrams + component catalog
- **Azure Operations (4)**: **`appinsights-instrumentation-patterns`** *(NEW — microsoft/azure-skills)*, **`azure-diagnostics-patterns`** *(NEW — microsoft/azure-skills)*, **`azure-cost-patterns`** *(NEW — microsoft/azure-skills)*, **`azure-aks-patterns`** *(NEW — microsoft/azure-skills)*
- **Workflow Apps (6)**: **`process-modeling-patterns`** *(NEW — SIPOC + RACI + BPMN + paramétrico)*, **`workflow-orchestration-patterns`** *(NEW — data model multi-stage + state machine + SLA + audit trail)*, **`evidence-management-patterns`** *(NEW — evidence pack + storage strategy + código sistema externo SAP/Silk)*, **`uat-formal-patterns`** *(NEW — UAT scenarios + sign-off + defect log)*, **`end-user-documentation-patterns`** *(NEW — manual + treinamento + plano de implantação + suporte pós-go-live)*, **`wireframing-patterns`** *(NEW — wireframe → Canvas naming canônico)*
- **Trackers (4)**: azure-devops, microsoft-planner, jira, github-projects
- **Browser & Continuous Improvement (3)**: browser-automation, microsoft-learn-research, pp-knowledge-curation

> Skills marcadas **NEW — awesome-copilot** foram portadas de [github/awesome-copilot](https://github.com/github/awesome-copilot) (MIT license, atribuição preservada no frontmatter `origin:` de cada SKILL.md). Skills marcadas **NEW — microsoft/azure-skills** foram portadas de [microsoft/azure-skills](https://github.com/microsoft/azure-skills) (MIT, Copyright Microsoft 2025; mesmo padrão de atribuição). Skills marcadas **(expandido: ... — <fonte>)** preservam o `origin:` original do plugin e declaram a origem do delta via campo `delta:` no frontmatter.

---

## Commands (30)

### Entry points (5 modos diferentes de iniciar trabalho)

| Command | Quando usar |
|---------|-------------|
| `/pp-intake` | **Demanda nova** ponta-a-ponta — 12 fases auditáveis (P0 TRACKER_DISCOVERY → ... → P10 VALIDATION_GATE); flag `--resume <demanda>` retoma intake interrompida |
| `/pp-task <id>` | **Single card** do tracker — pula intake completo, fetch via MCP, contextualiza, delega ao engineer correto, test gate, sync close-out. Aceita ID puro ou URL completa |
| `/pp-resume-demand <slug>` | **Continuar demanda já aprovada** (P10 OK em sessão anterior) — lista tasks pendentes do tracker, AskUserQuestion, executa próximas; flag `--max-tasks N` (default 3) |
| `/pp-pickup` | **Lista da fila** — cards Active/To Do atribuídos a você no tracker (cap default 10), AskUserQuestion para escolher → delega ao `/pp-task <id>`. Flags `--tool`, `--state`, `--top` |
| `/pp-onboard <scope>` | **NEW**: **bootstrap em projeto pré-existente no tracker** (sem ter passado por intake) — pulls cards do escopo (epic/area/tag/query), gera summary do projeto, cria `./_LLM/intake/<slug>.md` retroativo com P10 marcado como `imported-pre-approved`. Após onboard, `/pp-resume-demand` e `/pp-pickup` funcionam normalmente. Flags `--slug`, `--client` |
| `/pp-intake-status` | Imprime estado atual da intake em curso |

### Code review

| Command | Ação |
|---------|------|
| `/pp-review <path>` | Triage local por extensão → delega ao engineer correto |
| `/pp-review-pr <pr-url \| #N \| N>` | Review end-to-end de PR remota (GitHub ou ADO). Lê diff via MCP, despacha engineers + pp-security-reviewer em paralelo, posta consolidação como comment(s) de volta no PR. Flags: `--no-security`, `--inline`. |
| `/pp-validate` | Pre-PR self-check shell-only. Roda `shellcheck`, `PSScriptAnalyzer`, valida refs de agent/skill/MCP, JSON parseable, BOM em PS1, ausência de `./backlog/*.json`, counts coerentes. Flags `--strict` (exit 1 em finding) e `--json`. |
| `/pp-pr-preflight` | **NEW**: pre-flight LLM-driven review. Roda `/pp-validate` primeiro (shell), depois delega ao `pp-pr-preflight` agent (semantic). Reporta findings priorizados que o Copilot pegaria, deixando você corrigir antes do PR. Flags `--base <branch>`, `--no-validate`, `--strict`. |
| `/pp-fanout-features` | **NEW**: parallel feature delivery via git worktrees + Task subagents. Recebe lista pipe-separated, cria worktree+branch por feature, spawna agents em paralelo, abre PRs draft, reconcilia conflitos. Flags `--max-parallel N`, `--dry-run`, `--no-pr`. |
| `/pp-build` | Detecta tipo (.cs, pcf, teamsapp, host.json, bicep) e roda build correspondente |
| `/pp-test` | FakeXrmEasy + Jest |
| `/pp-test-init` | Scaffold Power Apps Test Engine + workflow CI |
| `/pp-deploy` | Solution export → pack → import com confirmação |
| `/pp-solution-export` | Export + unpack para versionar diff |
| `/pp-pcf-init <nome>` | Scaffold PCF control |
| `/pp-graph-scope <feature>` | Lista scopes Graph mínimos |
| `/pp-az-func-init <nome>` | Scaffold Azure Function |
| `/pp-rag-init <nome>` | Scaffold RAG completo (AI Search + Function + cliente Canvas) |
| `/pp-copilot-init <nome>` | Scaffold agente Copilot Studio |
| `/pp-tracker-import <url>` | Importa plano de Azure DevOps / Planner / Jira / GitHub Projects |
| `/pp-tracker-sync` | Push do backlog para a ferramenta; flag `--final` close-out |
| `/pp-tracker-status` | Pull de status atualizado da ferramenta + atualiza `./_LLM/intake/<slug>.md` (P9 + Auditoria) e `./_LLM/reports/<YYYY-MM-DD>.md` (Em andamento + Bloqueios) |
| `/pp-browser-do <task>` | **NEW**: delega tarefa UI-only para browser-ops-engineer (web ou desktop). Útil quando CLI bloqueado ou feature exclusiva de UI |
| `/pp-learn-check <topic>` | **NEW**: pesquisa pontual no Microsoft Learn (invoca learn-watcher). Cache em `./_LLM/context/learn-cache.md` |
| `/pp-learn-refresh` | **NEW**: refresh global do learn-cache + propostas de skill update |

---

## Instalação

### Modo simples (uma máquina)

```
/plugin marketplace add <caminho local do plugin>
/plugin install plugin-sr-pp-dev@plugin-sr-pp-dev
```

### Modo multi-máquina (git clone + symlink)

Para usar em várias máquinas com sync automático sem reinstalar a cada update, clone o repo em local fixo e deixe um symlink (Windows directory junction) cuidar do sync entre o clone e o cache do Claude Code.

> Repo é privado — distribuição via `npm install -g github:...` ou via tarball URL pública não funciona (404). Use git clone, que respeita as credenciais git já configuradas localmente.

**Setup uma vez por máquina:**

```powershell
mkdir C:\dev -ErrorAction SilentlyContinue
cd C:\dev
git clone https://github.com/rfransozo/plugin-sr-pp-dev.git
```

No Claude Code (uma vez):

```
/plugin marketplace add C:\dev\plugin-sr-pp-dev
/plugin install plugin-sr-pp-dev@plugin-sr-pp-dev
```

No PowerShell ou cmd:

```
cd C:\dev\plugin-sr-pp-dev
.\dev-install.cmd
```

(O wrapper `.cmd` chama o PowerShell com `-ExecutionPolicy Bypass`, evitando ter que mexer na policy global.)

No Claude Code:

```
/reload-plugins
```

**Atualizações depois disso:**

```powershell
cd C:\dev\plugin-sr-pp-dev
git pull
```

Em qualquer Claude Code aberto: `/reload-plugins` (sem `/plugin install` de novo). Como a pasta cacheada do Claude Code é uma junction para o clone, qualquer arquivo novo aparece in-place.

**Para reverter ao modo de cópia normal:**

```
cd C:\dev\plugin-sr-pp-dev
.\dev-uninstall.cmd
```

**Caveats:**
- Caminho exato do cache do Claude Code para installs de path local não é documentado; o script localiza por nome (`plugin-sr-pp-dev`).
- Se um futuro update do Claude Code resetar a junction, basta rodar `.\scripts\dev-install.ps1` de novo.
- Windows-only (junction + PowerShell).
- Caso o repo se torne público no futuro, `npm install -g <tarball-url>` passa a funcionar como alternativa (e os comandos `pp-dev-link` / `pp-dev-unlink` ficam disponíveis globalmente via npm bin shims).

---

## Hierarquia 4-level de contexto (multi-consultoria, multi-cliente)

O plugin opera com **4 níveis em cascata**: `me → consultoria → cliente → projeto`. Permite trabalhar com múltiplas consultorias e clientes na mesma máquina sem mistura de contexto.

### Estrutura

```
~/.claude/plugin-sr-pp-dev/contexts/             # GLOBAL per-machine (canônico)
├── me.md                                        # NÍVEL 1: VOCÊ
│   # idioma, modelo default, calibração pessoal cross-cliente
│
├── <consultoria-A>/                             # NÍVEL 2: CONSULTORIA
│   ├── consultancy.md                           # standards, ADR template, billing rate
│   └── clients/
│       ├── <cliente-X>.md                       # NÍVEL 3: CLIENTE (canônico)
│       └── <cliente-Y>.md
│
└── <consultoria-B>/
    ├── consultancy.md                           # padrões da consultoria-B (sempre presente quando há cliente nela)
    └── clients/
        └── <cliente-Z>.md

C:\dev\<consultoria>\<cliente>\<projeto>\        # PER-PROJETO (working dir)
├── .mcp.json                                    # config MCP per-projeto (ex: tracker org hardcoded)
├── context\
│   ├── project.md                               # NÍVEL 4: PROJETO
│   └── <client>.md                              # LEGACY (compat) — equivalente ao canônico
├── intake\<slug>.md                             # state file da demanda
├── decisions\ADR-NNN-*.md
└── reports\<YYYY-MM-DD>.md
```

### Identity duality (tracker user vs tenant user)

O `client.md` declara **duas identidades distintas**:

- **Tracker user** = quem está logado no Azure DevOps / Jira / Planner / GitHub que recebe o trabalho (ex: conta corporate da consultoria)
- **Tenant user** = quem efetivamente executa actions nos ambientes Power Platform / Azure / M365 do cliente (Service Principal, Application User no Dataverse, ou conta delegada)

Podem coincidir (`same_as_tracker: true`) ou não (`false`). O plugin não precisa do nome literal das identidades — só precisa saber se elas coincidem para decidir o tom dos comments postados:

- Mesma identidade: comments em 1ª pessoa direto
- Identidades diferentes: comments em 1ª pessoa do operador, citando delegação cross-identity quando relevante (ex: "Implementei o validator e fiz deploy via SP `acme-deploy-sp`")

Veja skill `pp-knowledge-curation-patterns` para schema completo dos 4 arquivos.

### Cascata de carregamento

Plugin carrega em ordem `me → consultoria → cliente → projeto`. Específico ganha em conflitos. Aditivos (ADRs, calibração, learnings) são merged.

### Compatibilidade legacy

Path `./_LLM/context/<client>.md` no projeto continua funcionando. Quando ambos canônico (`~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/clients/<X>.md`) e legacy existem para o mesmo cliente, **canônico ganha**.

### Multi-cliente per-MCP-server

Combine com `.mcp.json` per-projeto (ex: `AZURE_DEVOPS_ORG=acme` hardcoded em `C:\dev\consultoriaX\acme\portal\.mcp.json`) para isolar tracker org por cliente.

---

## Pré-requisitos

**Essenciais:**
- `pac cli` (Power Platform CLI) — `dotnet tool install --global Microsoft.PowerApps.CLI.Tool`
- `.NET SDK 8+`
- `Node.js 20+` + npm

**Por funcionalidade:**
- `az cli` + `func cli` (Azure Functions/Bicep)
- `gh cli` (GitHub Projects tracker)
- `m365 cli` (PnP/SharePoint) — `npm install -g @pnp/cli-microsoft365`
- `gulp` (SPFx) — `npm install -g gulp-cli`
- `pbi-tools` (Power BI dev workflow — opcional)
- `pf` (prompt flow CLI — Azure AI)
- `jira-cli` (tracker — opcional, há fallback REST)

**Variáveis de ambiente esperadas (conforme uso):**
- `AZURE_DEVOPS_ORG` — nome curto da org (ex: `acme`) usado pelo MCP server bundled
- `AZDO_PAT` — Personal Access Token Azure DevOps (fallback CLI quando MCP não disponível)
- `JIRA_TOKEN` — API token Jira
- `JIRA_EMAIL` — email Jira
- `GH_TOKEN` — gerenciado pelo `gh auth login`

---

## MCP servers bundled

O plugin declara quatro MCP servers em `.mcp.json` (raiz). Os agentes preferem MCP ao CLI/WebFetch quando disponível — schema tipado, idempotência nativa, sem parsing de `stdout`.

> **Nota sobre v1.9.0/v1.9.1**: a v1.9.0 incluía também `fabric` e `foundry` (remote HTTP), mas o Claude Code ainda não suporta MCP remoto que usa Microsoft Entra ID — o auth flow exige Dynamic Client Registration (RFC 7591) que Entra não implementa por decisão de produto ([anthropics/claude-code#2527](https://github.com/anthropics/claude-code/issues/2527)). v1.9.1 removeu esses 2 do bundle. Cobertura prática mostrada na seção "MCPs opcionais por demanda" abaixo.

### 1. `@azure-devops/mcp` (Microsoft, preview)

Usado por: `work-tracker-engineer` (modos INSPECT/PROVISION/SYNC/STATUS).

Ativação:

1. `az login` (uma vez por máquina) — o MCP usa o token do Azure CLI
2. Setar `AZURE_DEVOPS_ORG` apontando pro **nome curto** da organização (sufixo após `dev.azure.com/`):

   ```powershell
   # PowerShell (persistente para o usuário — afeta novos terminais)
   [Environment]::SetEnvironmentVariable("AZURE_DEVOPS_ORG", "contoso", "User")

   # OU só na sessão atual (efêmero)
   $env:AZURE_DEVOPS_ORG = "contoso"
   ```

3. **Reabrir o Claude Code dessa shell** (env vars são lidas no spawn do MCP)

Verificação rápida — em qualquer sessão Claude Code:

```
/mcp        # deve listar 'ado' como connected; se "Failed to reconnect", env var não tá presente
```

No PowerShell: `echo $env:AZURE_DEVOPS_ORG` deve retornar o nome da org.

Tools disponíveis (prefixo `mcp__ado__`): `wit_query_by_wiql`, `wit_get_work_items_batch_by_ids`, `wit_create_work_item`, `wit_update_work_item`, `wit_add_work_item_comment`, `wit_work_items_link`, `wit_link_work_item_to_pull_request`, etc.

Fallback: `az devops` + `curl` com `AZDO_PAT` quando MCP indisponível.

> **Sintoma típico de env var ausente**: `/mcp` mostra `Failed to reconnect to plugin:plugin-sr-pp-dev:ado`, e qualquer command que precise do tracker (`/pp-onboard`, `/pp-pickup`, `/pp-task`) trava sem output ou aborta. Causa: o MCP é spawnado com `npx -y @azure-devops/mcp@latest ${AZURE_DEVOPS_ORG}` — sem a env var, o argumento fica vazio e o processo falha.

> **Nota sobre env vars em plugin `.mcp.json`**: a expansão de `${AZURE_DEVOPS_ORG}` em `.mcp.json` de plugin tem bug conhecido ([anthropics/claude-code#9427](https://github.com/anthropics/claude-code/issues/9427)). Se o método 2 acima não funcionar na sua versão do Claude Code, workaround: copiar o conteúdo de `.mcp.json` para um `.mcp.json` local no projeto (ou em `~/.mcp.json`) substituindo `${AZURE_DEVOPS_ORG}` pelo nome literal da org.

### 2. Microsoft Learn Docs MCP (Microsoft, GA — remoto HTTP)

Usado por: `learn-watcher` (continuous improvement) e qualquer agente que precise consultar `learn.microsoft.com` durante research.

Ativação: nenhuma. Endpoint público (`https://learn.microsoft.com/api/mcp`), sem auth, sem env var, sem instalação local. Funciona desde que a sessão tenha rede.

Tools disponíveis (prefixo `mcp__microsoft-learn__`): `microsoft_docs_search`, `microsoft_docs_fetch`, `microsoft_code_sample_search`.

Fallback: `WebSearch site:learn.microsoft.com` + `WebFetch` quando o endpoint estiver fora do ar ou a versão do Claude Code não suportar remote MCP HTTP.

### 3. `@playwright/mcp` (Microsoft, GA)

Usado por: `browser-ops-engineer` (UI fallback para tenants restritivos / features UI-only).

Ativação:

1. Node.js 20+ (já é prereq do plugin)
2. Primeira execução baixa Chromium (~150MB). Pode acelerar com `npx playwright install` antes
3. (opcional) Definir `PLAYWRIGHT_MCP_ALLOWED_HOSTS` para restringir navegação a domínios MS
4. Reabrir Claude Code

Tools disponíveis (prefixo `mcp__playwright__`): `browser_navigate`, `browser_snapshot` (accessibility tree, primary read tool), `browser_click`, `browser_type`, `browser_evaluate`, mais helpers de tab/cookie/network.

Fallback: Claude in Chrome MCP / computer-use MCP / screenshot reading conforme já documentado no `browser-ops-engineer`.

### 4. `@azure/mcp` (Microsoft, GA — Azure MCP) · **NEW v1.9.0**

Usado por: `azure-integration-engineer`, `azure-ai-engineer`, `azure-logic-apps-expert`, `pp-alm-engineer` (qualquer demanda Azure-side).

Ativação:

1. `az login` (uma vez por máquina) — mesma sessão do `ado`, autenticação compartilhada via Azure CLI
2. Node.js 20+ (já é prereq)
3. Reabrir Claude Code (primeira execução baixa o pacote `@azure/mcp` via npx — pode demorar ~10-30s)

Tools disponíveis (prefixo `mcp__azure__`): cobre 40+ serviços Azure — Functions, Logic Apps, Service Bus, Key Vault, APIM, AKS, App Service, Cosmos DB, Storage, Bicep deploy, RG management, Monitor, Cognitive Services, etc. Schema completo: [aka.ms/azure-mcp/tools](https://learn.microsoft.com/azure/developer/azure-mcp-server/get-started).

Fallback: `az` CLI cru com parsing de stdout (mais frágil).

> **Substitui muito uso de `az` CLI**: o `azure-integration-engineer` deve preferir `mcp__azure__*` quando disponível para listagens, leituras e operações idempotentes — só cair em `az` quando o MCP não cobre a operação específica.

---

## MCPs opcionais por demanda (não-bundled)

Servers que dependem de auth/setup tenant-específico, têm bug arquitetural conhecido, ou ainda estão em preview instável. Não bundlados pra evitar conflitos cross-projeto, mas o usuário pode adicionar manualmente em `~/.mcp.json` (global) ou `.mcp.json` per-projeto:

### Microsoft Fabric Core MCP & Microsoft Foundry MCP (remote HTTP — broken no Claude Code)

**Status atual** (mai/2026): impossível de usar com o Claude Code. Ambos endpoints (`https://api.fabric.microsoft.com/v1/mcp/core` e `https://mcp.ai.azure.com`) usam Microsoft Entra ID como auth server, e Claude Code só suporta MCPs remotos via **Dynamic Client Registration** (RFC 7591) — Entra ID não implementa DCR por decisão de produto.

Erro ao tentar conectar:
```
SDK auth failed: Incompatible auth server: does not support dynamic client registration
```

Tracking: [anthropics/claude-code#2527](https://github.com/anthropics/claude-code/issues/2527), [#26675](https://github.com/anthropics/claude-code/issues/26675), [#52638](https://github.com/anthropics/claude-code/issues/52638). Aguardar Anthropic adicionar suporte a static client_id ou Microsoft adicionar DCR a Entra.

**Cobertura alternativa hoje**:

- **Foundry**: o `azure` MCP (bundled) já expõe `mcp__azure__foundry`, `mcp__azure__foundryextensions`, `mcp__azure__cognitiveservices`, `mcp__azure__search`, `mcp__azure__kusto` — cobre boa parte do uso típico (models, deployments, knowledge bases, AI Search). Auth via `az login` (sem DCR).
- **Fabric**: cobertura via Azure MCP é menor pra Power BI/Lakehouse específicos. `fabric-engineer` continua com fallback REST direto (Bash + `Invoke-RestMethod -Headers $hdrs` com Entra token via `az account get-access-token --resource <fabric-rsrc>`).
- **Fabric Pro-Dev MCP local** (.NET 9, subprocess) pode ser viável quando estabilizar — não requer DCR. Issue/repo: [microsoft/mcp `servers/Fabric.Mcp.Server`](https://github.com/microsoft/mcp/tree/main/servers/Fabric.Mcp.Server).

### SharePoint MCP

Microsoft tem **dois** servers, ambos em estado provisório (mai/2026):
- "Microsoft SharePoint and OneDrive MCP server" — **DEPRECATED**, não usar
- "Work IQ SharePoint MCP" — **preview**, parte do Microsoft 365 Agents framework, requer setup específico

Quando estabilizar, adicionar em `~/.mcp.json`:

```json
{
  "mcpServers": {
    "sharepoint": {
      "type": "http",
      "url": "<URL oficial quando publicada>"
    }
  }
}
```

Por enquanto, o `sharepoint-engineer` continua usando `m365 cli` + REST direto.

### SQL MCP (Azure SQL / SQL Server)

Microsoft oficial via `data-api-builder` requer config server-side específica do projeto. Pacotes da comunidade (`@mcp-collection/mssql-mcp`, `mssql-mcp`) variam em qualidade.

Para projetos com Azure SQL onde isso vale a pena, adicionar em `.mcp.json` per-projeto:

```json
{
  "mcpServers": {
    "mssql": {
      "command": "npx",
      "args": ["-y", "mssql-mcp@latest"],
      "env": {
        "DB_SERVER": "your-server.database.windows.net",
        "DB_DATABASE": "your-database",
        "DB_USER": "your-username",
        "DB_PASSWORD": "your-password",
        "DB_ENCRYPT": "true"
      }
    }
  }
}
```

> **Caveat**: secrets em `.mcp.json` per-projeto vão pro git se commitado. Use Key Vault refs ou env vars via `${VAR}` (caveat #9427 se aplicar).

### Microsoft 365 Remote MCPs

Disponíveis (preview, todos remotos): `Microsoft Teams`, `Microsoft 365 Calendar`, `Microsoft 365 Mail`, `Microsoft 365 User`, `Microsoft 365 Copilot Chat`, `Microsoft Admin Center`, `Microsoft Word`, `OneDrive/SharePoint`. Todos requerem auth Entra ID per-tenant.

Não bundlados porque cada cliente tem tenant diferente e auth interativo gera atrito em sessões automáticas. Quando precisar de uma demanda específica (ex: criar canal Teams via agente), adiciona temporariamente em `.mcp.json` local. Catálogo: [microsoft/mcp](https://github.com/microsoft/mcp).

---

## Hooks bundled

Em `hooks/hooks.json` (registrados automaticamente ao instalar o plugin):

**PostToolUse (Edit|Write)** — lints/builds em arquivo gravado:
- `.cs` → `dotnet build` silenciado, últimas 8 linhas
- PCF `.ts/.tsx` → `npm run build`
- `Entities/`, `OptionSets/` → hint `pac modelbuilder build`
- Teams Toolkit `manifest`/`appPackage` → `teamsapp validate manifest`
- `.bicep` → `az bicep build --stdout`
- SPFx `src`/`config` → reminder `gulp bundle --ship`
- `(_LLM/)?decisions/ADR-*.md` → valida seções obrigatórias (Contexto/Decisão/Consequências/Alternativas)
- `.dax`/`.tmdl` → hint Tabular Editor BPA
- `.github/workflows/*.yml` → `actionlint`; `azure-pipelines.yml` → hint `az pipelines validate`

**PreToolUse**:
- `AskUserQuestion` → warning se intake state file não foi atualizado nos últimos 2min
- `Edit|Write` em `./backlog/*.json` → **BLOQUEADO** com `exit 1` (tracker é fonte única; ver work-tracker-engineer)
- `Edit|Write|MultiEdit` em arquivo de domínio (`.cs`, `.py`, `.bicep`, `.ps1`, `.fx.yaml`, `.tsx` PCF, FormXml, `.dax`, `.kql`, `.ipynb`, `.osts`, manifests Teams/M365, JSON Logic Apps/Power Automate, `solution.xml`, pipelines YAML, DLP, SPFx/PnP, Copilot Studio, etc.) → warning `[pp-delegation]` nomeando o specialist owner e pedindo para o orchestrator delegar via `Task` tool. Implementado em `hooks/delegation-warn.ps1` com matriz regex exaustiva.
- `Bash` com `pac solution import` apontando para PRD/PROD → warning explícito
- `Bash` com `az boards work-item|iteration|area` → warning (hard rule: só work-tracker-engineer toca o tracker)

**SessionStart**:
- learn-watcher cache > 1d → sugere `/pp-learn-refresh`
- propostas pendentes em `./_LLM/context/proposed-skill-updates/` → notifica
- `pac auth list` sem profile → orienta `pac auth create --environment <url>`
- **Delegation cheat-sheet** — printa one-liner com a matriz top-level de owners por domínio (Canvas → power-apps-engineer, PCF → pcf-engineer, etc.) para reforçar a disciplina no início de cada sessão.

**Stop**:
- Solution presente → `pac solution check` final, últimas 10 linhas
- Intake ativa → reminder `/pp-tracker-sync --final` para close-out no tracker
- Intake ativa sem `./_LLM/reports/<date>.md` → cria stub auto-preenchível

---

## Fluxo típico (exemplo)

### 1. Demanda nova com tracker existente

```
/pp-intake
```

Orquestrador:
- **Pré CONTEXT_LOAD** — detecta `./_LLM/context/acme.md`, carrega tenant + ambientes + DLP
- **P0 TRACKER_DISCOVERY** — "Já existe plano em ferramenta de gestão?" → "Sim, Azure DevOps". Tracker é **mandatory**.
- **P1 TRACKER_INSPECT** — pede org/project → inspeciona work items existentes (sumário inline; **nada** gravado em `./backlog/`)
- **P2-P7** — perguntas contextualizadas (pula o que já está no context)
- **P9 ARTIFACTS_GEN** — gera PRD (com licensing/cost) + architecture.md + ADRs; **provisiona** as tasks novas direto no tracker
- **P10 VALIDATION_GATE** — apresenta sumário, pergunta `Aprovar / Refinar / Cancelar`
- Após aprovar → executa; cada transição de task (pending/in_progress/done/blocked) é PATCHada **direto no card** do tracker
- Stop hook → `pac solution check` + lembra `/pp-tracker-sync --final` (close-out posta resumo no card pai)

> **Single source of truth**: backlog/tasks/issues/epics/stories vivem **só no tracker**. O plugin nunca cria `./backlog/<demanda>.json` ou `<demanda>-imported.json` paralelos.

### 2. Review de plugin C#

```
/pp-review src/Plugins/AccountValidator.cs
```

`dataverse-plugin-engineer` revisa: N+1 em loops, exception handling, ServiceProvider lifetime, registration steps.

### 3. Scaffold RAG completo

```
/pp-rag-init AssistenteContratos
```

Cria: índice AI Search (vector + integrated vectorization) + Azure Function orquestradora + cliente PCF/Canvas exemplo.

### 4. Inspecionar intake em curso

```
/pp-intake-status
```

Imprime fase atual, artefatos gerados, auditoria de invocações.

---

## Mecanismos de continuidade

Documentação local (versionável):
- **`./_LLM/context/<client>.md`** — tenant, ambientes, DLP, ADRs prévios, calibração de estimativas (lido na Phase Pré-intake)
- **`./_LLM/decisions/ADR-NNN-<slug>.md`** — Architecture Decision Records emitidos pelo `pp-architect`
- **`./plans/<demanda>.md`** — PRD da demanda
- **`./docs/architecture.md`** — diagrama mermaid + topologia
- **`./_LLM/intake/<demanda>.md`** — state file auditável da intake (12 fases, timestamps, respostas, auditoria de invocações, cache de IDs do tracker para resumability)
- **`./_LLM/reports/<YYYY-MM-DD>.md`** — status report + bloco Calibration (estimate vs actual)

Backlog (autoritativo):
- **No tracker** — Azure DevOps / Microsoft Planner / Jira / GitHub Projects. **Não há `./backlog/<demanda>.json`** — work items, status, comentários, handoffs e dependências vivem só lá.

---

## Out of Scope

Estas áreas **não são cobertas** (seriam plugins separados):

- Dynamics 365 F&O (X++)
- Business Central (AL)
- Defender / Sentinel / Purview / Intune
- Viva (Insights / Goals / Learning / Connections)
- Loop / Whiteboard / Stream / Forms
- Power Virtual Agents clássico (legado pré-2023)

---

## Idioma

Toda interação com o usuário em **português brasileiro (pt-BR)**. Código, identifiers, Power Fx keywords, Microsoft API names mantidos no formato canônico (English / camelCase). Citações de docs.microsoft.com são resumidas em pt-BR mas preservam product names e method signatures verbatim.

---

## Plataforma

Plugin **Windows-only** por design (hooks PowerShell). Caminhos com Google Drive shortcut têm latência — `obj/`, `bin/`, `node_modules/` devem ficar em `.gitignore` / fora do shortcut.

---

## Licença

MIT.
