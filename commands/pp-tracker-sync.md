---
description: Push do backlog para tracker (PATCH idempotente). Flag --final dispara close-out completo.
argument-hint: "[--final] [demanda-slug]"
---

# /pp-tracker-sync

**Input**: $ARGUMENTS

Sincroniza estado local do backlog com tracker (Azure DevOps / Planner / Jira / GitHub Projects).

## Modos

### Sem flag — incremental

Para cada task em `./backlog/<slug>.json`:
- Se `state` mudou desde último sync → PATCH
- Se `actualHours` mudou → update completedWork/timeSpent
- Se `handoffNotes.summary` foi atualizado → add comment

### Com `--final` — close-out

Adicional ao incremental:
- Tasks `done` → fecha (state=Closed/Resolved)
- Tasks `in_progress` → comment com snapshot de progresso
- Tasks `blocked` → tag `blocked` + comment com razão
- Comment de sumário no card pai (epic/feature) com link para `./reports/<date>.md`

## Comportamento

1. Identifica demanda: argumento ou backlog mais recente em `./backlog/`
2. Lê `trackerConfig` do backlog
3. Se ausente: aborta com mensagem ("Backlog sem trackerConfig — defina ou rode /pp-intake P8")
4. Invoca: `Task(subagent="work-tracker-engineer", prompt="SYNC mode (--final?), backlog=./backlog/<slug>.json. Apply incremental sync; if --final: close-out completo.")`
5. Mostra resumo: N tasks atualizadas, K comentários postados

## Output

Atualiza state file `./intake/<slug>.md` na seção Auditoria com timestamp do sync.

Skills: `work-tracker-sync-flow`.
