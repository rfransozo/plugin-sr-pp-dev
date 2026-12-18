# Plugin Sr Power Platform Dev

> Transforma o **Claude Code** num desenvolvedor **sênior de Microsoft Power Platform**: conduz demandas ponta-a-ponta — intake estruturado → arquitetura → delegação a specialists → test gate — com saída em **pt-BR**.

**MIT** · **Windows-only** (hooks PowerShell / junctions) · roda no **Claude Code**

---

## O que é

- **22 agentes** especializados coordenados pelo `pp-orchestrator` (Canvas/MDA/Code Apps, Dataverse plugins, PCF, Power Automate, Power BI, Fabric, Azure, M365, Power Pages, ALM, security, QA…).
- **77 skills** de conhecimento de domínio (context-injected) + **31 commands** (slash-commands).
- **Intake orquestrado** — toda demanda começa em `/pp-intake`: entrevista de 12 fases → plano + backlog no seu tracker (Azure DevOps / Planner / Jira / GitHub Projects) + arquitetura + ADRs, com **quality gate** antes de executar.
- **Guardrails** — spec-driven + test gate automático em tasks code-heavy, Delegation Discipline (cada domínio tem um owner), hooks de lint/build, security review.

> Arquitetura, disciplinas e file-ownership completos: **[`CLAUDE.md`](CLAUDE.md)**. Cada agente/skill/command é auto-documentado em `agents/`, `skills/`, `commands/`.

---

## Instalação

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

<details>
<summary>Instalou o bundle VS Code Copilot antes da v1.19.0?</summary>

O harness Copilot foi aposentado na v1.19.0 — o plugin roda só no Claude Code. O que o antigo `install --repo` copiou para o seu repo (`.github/agents/`, `.github/prompts/`, `.github/skills/`, `.github/copilot-instructions.md`, `.vscode/mcp.json`, `AGENTS.md`) fica congelado: não atualiza mais.

Atenção ao **`AGENTS.md`**: o Claude Code ≥ v2.1.277 lê esse arquivo como project instructions quando o projeto não tem `CLAUDE.md`, então a cópia velha continua chegando à sessão. Se o header disser `Gerado por tools/build-copilot`, é a nossa — remova.
</details>

---

## Como começar

```
/pp-intake
```

O `pp-orchestrator` conduz a entrevista de 12 fases, provisiona o backlog no tracker, gera arquitetura + ADRs, e só executa após o `Aprovar` no gate P10 — delegando cada task ao specialist certo.

Outros entry points: `/pp-task <id>` (card único), `/pp-resume-demand <slug>` (continuar demanda aprovada), `/pp-pickup` (sua fila), `/pp-onboard <scope>` (projeto pré-existente). Review: `/pp-review-pr`, `/pp-validate`, `/pp-pr-preflight`. Lista completa em `commands/`.

---

## Pré-requisitos

**Essenciais**: `pac cli` (Power Platform CLI), `.NET SDK 8+`, `Node.js 22.18+` (24 LTS recomendado — exigência do MCP `copilot-studio`).

**Por funcionalidade**: `az cli` + `func cli` (Azure), `gh cli` (GitHub Projects), `m365 cli` (SharePoint/PnP), `gulp` (SPFx), `jira-cli` (opcional — há fallback REST).

**Env vars** (conforme uso): `AZURE_DEVOPS_ORG` (nome curto da org — usado pelo MCP `ado`), `DATAVERSE_URL` (`https://<org>.crm.dynamics.com` — usado pelo MCP `dataverse`), `AZDO_PAT`, `JIRA_TOKEN` + `JIRA_EMAIL`, `GH_TOKEN` (via `gh auth login`).

---

## MCP servers (7 bundled em `.mcp.json`)

| Server | Usado por | Setup |
|--------|-----------|-------|
| `ado` (`@azure-devops/mcp`) | work-tracker-engineer | `az login` + `AZURE_DEVOPS_ORG=<org>`, reabrir Claude Code |
| `microsoft-learn` (HTTP) | learn-watcher + research | Nenhum — endpoint público |
| `playwright` (`@playwright/mcp`) | browser-ops-engineer | `npx playwright install` (~150MB Chromium) na 1ª vez |
| `azure` (`@azure/mcp`) | agentes Azure-side | `az login` (auth compartilhada com `ado`) |
| `copilot-studio` (`@microsoft/copilot-studio-mcp`) | copilot-engineer | Sign-in no browser com a conta de trabalho + escolha do ambiente na primeira chamada. Node 22.18+ |
| `fabric` (`@microsoft/fabric-mcp`) | fabric-engineer | Docs de API funcionam sem login; operações em workspace/OneLake usam o `az login` |
| `dataverse` (`@microsoft/dataverse`) | dataverse-plugin-engineer, power-apps-engineer (leitura) | `DATAVERSE_URL=<url do ambiente>` + consentimento do admin do tenant + cliente *Dataverse CLI* liberado no PPAC — passo a passo em `skills/dataverse-patterns` → "Dataverse MCP" |

Verificar: `/mcp` deve listar os servers como *connected*. Variável não definida (`AZURE_DEVOPS_ORG`, `DATAVERSE_URL`) gera aviso só no servidor que a usa — os outros sobem normalmente. O bug de expansão de `${AZURE_DEVOPS_ORG}` em `.mcp.json` de plugin ([#9427](https://github.com/anthropics/claude-code/issues/9427)) foi fechado como concluído em dez/2025. Se você copiou o `ado` para um `.mcp.json` local por causa dele, confira em `/mcp` que `plugin:plugin-sr-pp-dev:ado` aparece como *connected* e então remova a cópia: os agents usam o servidor do plugin, pelo nome escopado `mcp__plugin_plugin-sr-pp-dev_ado__*`.

**MCPs opcionais por demanda** (não-bundled — auth tenant-específico): os **MCPs remotos** Fabric Core / Foundry (bloqueados no Claude Code por Entra sem DCR — [#2527](https://github.com/anthropics/claude-code/issues/2527); o Fabric tem o servidor local bundled e o Foundry, cobertura parcial via `@azure/mcp`), SharePoint, SQL, M365 remotos, Figma Dev Mode. Detalhes e workarounds no `CLAUDE.md` e nas skills correspondentes.

---

## Out of scope

Áreas não cobertas (seriam plugins separados): Dynamics 365 F&O (X++), Business Central (AL), Defender/Sentinel/Purview/Intune, Viva, Loop/Whiteboard/Stream/Forms, Power Virtual Agents clássico (legado pré-2023).

---

## Idioma & Plataforma

Interação com o usuário em **pt-BR**; código, identifiers, Power Fx keywords e nomes de API Microsoft no formato canônico (English/camelCase). **Windows-only** por design (hooks PowerShell, junctions, `pac CLI`).

## Licença

MIT.
