---
description: Delega tarefa UI-only para browser-ops-engineer (web ou desktop). Para tenants restritivos (CLI bloqueado) ou features exclusivas de UI.
agent: agent
argument-hint: <descrição da tarefa em pt-BR>
---

# /pp-browser-do

**Input**: ${input:args}

Delega para `browser-ops-engineer` uma tarefa que requer interação UI (browser ou desktop app).

## Quando usar

- CLI bloqueado pelo tenant
- Feature UI-exclusive (DLP creation, Copilot Studio agent visual, sensitivity labels Purview)
- Você explicitamente prefere navegador
- Ferramenta desktop sem CLI (XrmToolBox, Plugin Registration Tool, Ribbon Workbench)

## Comportamento

1. Recebe descrição em texto livre (ex: "criar DLP policy Acme-Standard com Business=Dataverse,SP,Outlook")
2. Pergunta confirmação inicial: "Tarefa via browser/desktop. Continuar?"
3. Invoca: `Task(subagent="browser-ops-engineer", prompt="<task>")`
4. browser-ops-engineer:
   - Verifica CLI alternative primeiro
   - Cria diretório `./browser-ops-logs/<task-id>/`
   - Executa step-by-step com logs + screenshots
   - **AskUserQuestion** para clicks sensíveis (login, OAuth, delete, prod)
5. Retorna resumo + link para logs

## Anti-patterns enforced (não execução)

- ❌ Pagamentos / billing
- ❌ Delete em batch
- ❌ Login automático com credentials
- ❌ Aprovação sem revisão humana

## Output

Resumo em pt-BR:
- ✅/❌ status
- Path do log: `./browser-ops-logs/<task-id>/`
- Screenshots count
- Próximas ações sugeridas (e.g., "atualize ./_LLM/context/<client>-changes.md")

Skill: `browser-automation-patterns`.
