---
description: Importa plano existente de Azure DevOps / Planner / Jira / GitHub Projects → ./backlog/<demanda>-imported.json.
argument-hint: <tool-url-or-query>
---

# /pp-tracker-import

**Input**: $ARGUMENTS

Importa work items de tracker existente para o backlog local.

## Comportamento

1. Identifica tool a partir da URL ou pergunta:
   - `dev.azure.com/...` → Azure DevOps (precisa WIQL ou query/board)
   - `*.atlassian.net/...` → Jira (precisa JQL)
   - `tasks.office.com/...` ou Graph plan ID → Planner
   - `github.com/orgs/.../projects/N` → GitHub Projects v2
2. Pergunta o **nome da demanda** (slug) para nome do arquivo
3. Valida auth (env vars presentes? CLIs autenticados?)
4. Invoca: `Task(subagent="work-tracker-engineer", prompt="IMPORT mode: tool=<tool>, source=<url-or-query>, output=./backlog/<demand>-imported.json. Normalizar todos os campos descritos em work-tracker-sync-flow.")`
5. Mostra resumo: N items importados, K erros, link para arquivo

## Output

`./backlog/<demand>-imported.json` no formato canônico (ver skill `work-tracker-sync-flow`).

Skills: `work-tracker-sync-flow`, `azure-devops-patterns`, `jira-patterns`, `microsoft-planner-patterns`, `github-projects-patterns`.
