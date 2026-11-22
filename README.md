# Plugin Sr Power Platform Dev

> Transforma o **Claude Code** (e o **VS Code Copilot**) num desenvolvedor **sênior de Microsoft Power Platform**: conduz demandas ponta-a-ponta — intake estruturado → arquitetura → delegação a specialists → test gate — com saída em **pt-BR**.

**MIT** · **Windows-only** (hooks PowerShell / junctions) · roda em **Claude Code + VS Code Copilot**

---

## O que é

- **22 agentes** especializados coordenados pelo `pp-orchestrator` (Canvas/MDA/Code Apps, Dataverse plugins, PCF, Power Automate, Power BI, Fabric, Azure, M365, Power Pages, ALM, security, QA…).
- **77 skills** de conhecimento de domínio (context-injected) + **31 commands** (slash-commands).
- **Intake orquestrado** — toda demanda começa em `/pp-intake`: entrevista de 12 fases → plano + backlog no seu tracker (Azure DevOps / Planner / Jira / GitHub Projects) + arquitetura + ADRs, com **quality gate** antes de executar.
- **Dual-harness** — a mesma fonte roda no **Claude Code** (motor orquestrado completo) e no **VS Code Copilot** (knowledge-pack + CI gate, derivado). Ver [Dual-harness](#dual-harness).
- **Guardrails** — spec-driven + test gate automático em tasks code-heavy, Delegation Discipline (cada domínio tem um owner), hooks de lint/build, security review.

> Arquitetura, disciplinas e file-ownership completos: **[`CLAUDE.md`](CLAUDE.md)**. Cada agente/skill/command é auto-documentado em `agents/`, `skills/`, `commands/`.

---

## Instalação (Claude Code)

Repo público — instala **direto do GitHub, sem clonar**:

```
/plugin marketplace add rfransozo/plugin-sr-pp-dev
/plugin install plugin-sr-pp-dev@plugin-sr-pp-dev
```

**Atualizar**: reinstale do marketplace (`/plugin install plugin-sr-pp-dev@plugin-sr-pp-dev`) + `/reload-plugins`.

<details>
<summary>Modo dev / multi-máquina (git clone + junction — sync automático no `git pull`)</summary>

Windows-only. Clona em local fixo e deixa uma directory junction sincronizar o clone com o cache do Claude Code:

```powershell
mkdir C:\dev -ErrorAction SilentlyContinue
cd C:\dev
git clone https://github.com/rfransozo/plugin-sr-pp-dev.git
cd plugin-sr-pp-dev
.\dev-install.cmd            # cria a junction (PS com -ExecutionPolicy Bypass)
```

No Claude Code: `/plugin marketplace add C:\dev\plugin-sr-pp-dev` → `/plugin install plugin-sr-pp-dev@plugin-sr-pp-dev` → `/reload-plugins`.
Depois, atualizar = `git pull` + `/reload-plugins` (a junction reflete in-place). Reverter: `.\dev-uninstall.cmd`.

Alternativa global via npm: `npm install -g https://github.com/rfransozo/plugin-sr-pp-dev/archive/refs/heads/main.tar.gz` (expõe os bin shims `pp-dev-link` / `pp-dev-unlink`).
</details>

---

## Uso no VS Code Copilot

O bundle `copilot-bundle/` é **derivado da fonte** pelo generator (single-source; nunca editar à mão). Instale num repo alvo ou no perfil:

```bash
git clone https://github.com/rfransozo/plugin-sr-pp-dev.git && cd plugin-sr-pp-dev
node tools/build-copilot/index.cjs install --repo /caminho/do/repo   # per-repo (.github/** + .vscode/mcp.json + AGENTS.md)
# AGENTS.md existente e diferente é PRESERVADO (o Claude Code lê esse arquivo como project instructions desde a v2.1.277); use --force para sobrescrever
node tools/build-copilot/index.cjs install --profile                 # cross-repo (skills + agents no perfil VS Code)
```

No VS Code: skills auto-carregam, custom agents aparecem no seletor de agent do Chat, commands viram prompt files (`/pp-intake`, …), MCP conecta via `.vscode/mcp.json`. Detalhes: [`tools/build-copilot/README.md`](tools/build-copilot/README.md).

---

## Como começar

```
/pp-intake
```

O `pp-orchestrator` conduz a entrevista de 12 fases, provisiona o backlog no tracker, gera arquitetura + ADRs, e só executa após o `Aprovar` no gate P10 — delegando cada task ao specialist certo.

Outros entry points: `/pp-task <id>` (card único), `/pp-resume-demand <slug>` (continuar demanda aprovada), `/pp-pickup` (sua fila), `/pp-onboard <scope>` (projeto pré-existente). Review: `/pp-review-pr`, `/pp-validate`, `/pp-pr-preflight`. Lista completa em `commands/`.

---

## Dual-harness

| Harness | O que é | Fonte |
|---------|---------|-------|
| **Claude Code** (fonte de verdade) | Motor orquestrado completo — intake 12-fases + P10 gate + test gate + ledger `_LLM/` + Delegation Discipline. | `agents/`, `skills/`, `commands/`, `.mcp.json`, `CLAUDE.md` |
| **VS Code Copilot** (derivado) | Knowledge-pack + CI gate — 77 skills + 22 custom agents + 31 prompt-file commands + 4 MCP servers + instructions. | `copilot-bundle/` (gerado) |

> **Nota honesta**: no VS Code, o alvo é knowledge-pack + CI gate — **não** o motor orquestrado. As garantias duras (P10 gate inline, verdict bloqueando progressão, ledger `_LLM/`, `spec_coverage`) vivem **só no Claude Code**; o enforcement machine-checkable vai pro **CI** (`pp-gate` + `dual-harness-check`, required status checks). É **aditivo**.

`copilot-bundle/**` é regenerado com `node tools/build-copilot/index.cjs build` no mesmo PR de qualquer edição da fonte; o CI recusa bundle fora de sync.

---

## Pré-requisitos

**Essenciais**: `pac cli` (Power Platform CLI), `.NET SDK 8+`, `Node.js 20+`.

**Por funcionalidade**: `az cli` + `func cli` (Azure), `gh cli` (GitHub Projects), `m365 cli` (SharePoint/PnP), `gulp` (SPFx), `jira-cli` (opcional — há fallback REST).

**Env vars** (conforme uso): `AZURE_DEVOPS_ORG` (nome curto da org — usado pelo MCP `ado`), `AZDO_PAT`, `JIRA_TOKEN` + `JIRA_EMAIL`, `GH_TOKEN` (via `gh auth login`).

---

## MCP servers (4 bundled em `.mcp.json`)

| Server | Usado por | Setup |
|--------|-----------|-------|
| `ado` (`@azure-devops/mcp`) | work-tracker-engineer | `az login` + `AZURE_DEVOPS_ORG=<org>`, reabrir Claude Code |
| `microsoft-learn` (HTTP) | learn-watcher + research | Nenhum — endpoint público |
| `playwright` (`@playwright/mcp`) | browser-ops-engineer | `npx playwright install` (~150MB Chromium) na 1ª vez |
| `azure` (`@azure/mcp`) | agentes Azure-side | `az login` (auth compartilhada com `ado`) |

Verificar: `/mcp` deve listar os servers como *connected*. O bug de expansão de `${AZURE_DEVOPS_ORG}` em `.mcp.json` de plugin ([#9427](https://github.com/anthropics/claude-code/issues/9427)) foi fechado como concluído em dez/2025. Se você copiou o `ado` para um `.mcp.json` local por causa dele, confira em `/mcp` que `plugin:plugin-sr-pp-dev:ado` aparece como *connected* e então remova a cópia: os agents usam o servidor do plugin, pelo nome escopado `mcp__plugin_plugin-sr-pp-dev_ado__*`.

**MCPs opcionais por demanda** (não-bundled — auth tenant-específico): os **MCPs remotos** Fabric Core / Foundry (bloqueados no Claude Code por Entra sem DCR — [#2527](https://github.com/anthropics/claude-code/issues/2527); Foundry tem cobertura parcial via `@azure/mcp` bundled), SharePoint, SQL, M365 remotos, Figma Dev Mode. Detalhes e workarounds no `CLAUDE.md` e nas skills correspondentes.

---

## Out of scope

Áreas não cobertas (seriam plugins separados): Dynamics 365 F&O (X++), Business Central (AL), Defender/Sentinel/Purview/Intune, Viva, Loop/Whiteboard/Stream/Forms, Power Virtual Agents clássico (legado pré-2023).

---

## Idioma & Plataforma

Interação com o usuário em **pt-BR**; código, identifiers, Power Fx keywords e nomes de API Microsoft no formato canônico (English/camelCase). **Windows-only** por design (hooks PowerShell, junctions, `pac CLI`).

## Licença

MIT.
