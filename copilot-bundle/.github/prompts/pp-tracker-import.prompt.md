---
description: Inspeciona plano existente em Azure DevOps / Planner / Jira / GitHub Projects e traz o sumário para o contexto da sessão (NÃO escreve arquivo local).
agent: agent
argument-hint: <tool-url-or-query>
---

# /pp-tracker-import

**Input**: ${input:args}

Inspeciona work items de um tracker existente e injeta o sumário no contexto da sessão. **Não cria arquivo `./backlog/*.json`** — o tracker é a única fonte de verdade.

## Comportamento

1. Identifica tool a partir da URL ou pergunta:
   - `dev.azure.com/...` → Azure DevOps (precisa WIQL ou query/board)
   - `*.atlassian.net/...` → Jira (precisa JQL)
   - `tasks.office.com/...` ou Graph plan ID → Planner
   - `github.com/orgs/.../projects/N` → GitHub Projects v2
2. Pergunta o **nome da demanda** (slug) para registrar referência no state file (se intake estiver em curso)
3. Valida auth (env vars presentes? CLIs autenticados?)
4. Invoca: `Task(subagent="work-tracker-engineer", prompt="INSPECT mode: tool=<tool>, source=<url-or-query>. Liste work items (id, title, type, state, parent). NÃO escreva arquivo. Retorne JSON inline.")`
5. Mostra resumo ao usuário: N items, distribuição por estado, link para o tracker
6. Se houver `./_LLM/intake/<slug>.md` aberto, registra na seção `### Cache de cards (somente leitura)` os pares `externalId | título | state` — apenas para resumability/referência, **nunca** como backlog autoritativo

## Output

Resumo em pt-BR com contagens + tabela compacta de IDs/títulos. Nenhum arquivo `./backlog/*.json` é criado.

Skills: `work-tracker-sync-flow`, `azure-devops-patterns`, `jira-patterns`, `microsoft-planner-patterns`, `github-projects-patterns`.
