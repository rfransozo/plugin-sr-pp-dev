---
name: browser-automation-patterns
description: Browser & desktop automation para Power Platform — quando usar browser-ops vs CLI, fluxo de fallback, escalation para confirmação humana, computer-use vs Claude in Chrome decision tree, anti-patterns.
---

> Derivado de `skills/browser-automation-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Browser Automation Patterns

## When to Activate

- Tenant restritivo bloqueia CLI (admin desabilitou pac admin operations)
- Feature exclusiva de UI (DLP creation, Copilot Studio agent visual config, sensitivity labels Purview)
- Usuário explicitamente pede "via navegador"
- Specialist registra `task.type = browser-ui-step` ou `cli-blocked-fallback` no backlog

## Core Principles

### 1. CLI-first sempre

Antes de invocar browser-ops, verifique:

```bash
# Tente CLI explicitamente
pac admin create-dlp-policy ...
# Se erro = "operation not allowed in this tenant" → fallback browser
# Se erro = command not found → CLI doesn't have feature → fallback browser
# Se sucesso → use CLI, NÃO chame browser-ops
```

Documentar a tentativa de CLI no `actions.md` do log.

### 2. Confirmation tree

| Action | Confirmation |
|--------|--------------|
| Read-only navegação (visualizar lista, dashboard) | NÃO precisa |
| Create resource (DLP policy, environment, app) em DEV/UAT | AskUserQuestion básica |
| Create resource em PRD | AskUserQuestion + recap dos params |
| Edit resource | AskUserQuestion + diff antes/depois |
| Delete | **AskUserQuestion dupla** + texto de confirmação ("digite DELETE") |
| Login interativo | **NUNCA automatizar credentials** — sempre pedir user |
| OAuth consent | AskUserQuestion mostrando scopes + dest app |
| Pagamento / billing | **NUNCA executar** — escalate to user 100% |

### 3. Tool selection

```
Web app (URL https://*) → Claude in Chrome MCP
   ↓ (se Chrome MCP não disponível ou Chrome não instalado)
   → escalate: "Plugin requer Claude in Chrome extension. Install?"

Desktop app (XrmToolBox, etc.) → computer-use MCP
   ↓ start with request_access listing apps
   ↓ tier-aware: avoid type/click on terminals/IDEs (use Bash for shell)
```

### 4. Tier awareness (computer-use)

| App tier | What blocks | Fallback |
|----------|-------------|----------|
| **read** (browsers) | All clicks/typing | Use Claude_in_Chrome |
| **click** (terminals, IDEs) | type, key press, right-click, drag | Use Bash for terminal commands |
| **full** (desktop apps like XrmToolBox) | nothing | Full automation OK |

Tier é determinado pelo Microsoft: `mcp__computer-use__list_granted_applications` mostra tier de cada app.

### 5. Logs obrigatórios

Em `./browser-ops-logs/<task-id>/`:
- `screenshots/step-NN.png` (a cada ação significativa)
- `actions.md` (cada step com timestamp + descrição em pt-BR + result)
- `dom-snapshots/` (HTML em pontos críticos para debug se UI mudar)

Logs são preservados — usuário pode auditar depois.

## Decision tree

```
Task chega via /pp-browser-do ou Task(browser-ops-engineer):
│
├─ É leitura simples (navegação, screenshot)?
│  └─ Sim → execute sem AskUserQuestion + log
│
├─ Modifica recursos?
│  ├─ DEV/UAT → AskUserQuestion básica + execute + log
│  ├─ PRD → AskUserQuestion com recap + execute + log
│  └─ Delete/billing/permissions → AskUserQuestion dupla
│
└─ Requer login?
   └─ Pause + instrua user "faça login manualmente; confirme após"
```

## Anti-Patterns

- ❌ Browser-ops para task que tem CLI equivalente (use CLI)
- ❌ Automatizar login (credentials sempre pelo usuário)
- ❌ Click em link sem verificar URL completa
- ❌ Delete em batch sem confirmação per-item
- ❌ Operar em prod sem AskUserQuestion explícita
- ❌ Skip log de screenshots (debug fica impossível)
- ❌ `mcp__computer-use__type` em terminal/IDE (tier "click" bloqueia)
- ❌ Reutilizar session de browser anterior sem confirmar (pode estar em conta errada)

## Common patterns

### Power Platform admin center — DLP creation

1. Navigate `https://admin.powerplatform.microsoft.com/policies/dlp`
2. Wait for login confirmation
3. Click "+ New policy"
4. Fill name, description
5. Categorize connectors (drag/drop entre Business / Non-Business / Blocked)
6. Add scope (environments)
7. **AskUserQuestion** com recap completo
8. Click "Save"
9. Screenshot da confirmação

### Copilot Studio — autonomous agent setup

1. Navigate `https://copilotstudio.microsoft.com`
2. New agent → autonomous (gen2)
3. Fill: name, description, instructions (load de file pt-BR)
4. Add knowledge sources (SP URL ou file upload)
5. Add tools (Power Automate flow ou custom connector)
6. Test no Test pane
7. **AskUserQuestion** antes de Publish
8. Publish to channels (Teams / Web / SharePoint)

### XrmToolBox — Ribbon Workbench (desktop)

1. `request_access` para XrmToolBox
2. `open_application` "XrmToolBox"
3. Wait load (screenshot)
4. Connection Manager → escolher env (pré-cadastrado)
5. Tool Library → Open "Ribbon Workbench"
6. Open Solution (file picker — preferred via path)
7. Edit ribbon (clicks visuais)
8. Publish (com AskUserQuestion)
9. Close XrmToolBox

## Pré-requisitos

- **Claude in Chrome extension** instalada — https://claude.ai/chrome
- **computer-use MCP** habilitado em Claude Code config
- Para apps desktop: o app precisa estar instalado no Windows do usuário
- Permissions pré-aprovadas para apps frequentes

## Output

Sempre retornar para caller (orchestrator ou user):
- ✅/❌ status final
- Link para `./browser-ops-logs/<task-id>/`
- Resumo em pt-BR do que foi feito
- Próximas ações sugeridas (e.g., "atualize ./_LLM/context/<client>-changes.md")
