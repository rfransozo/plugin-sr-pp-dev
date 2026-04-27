---
description: Pull de status atualizado do tracker → reconcilia com TodoWrite local; mostra divergências.
argument-hint: [demanda-slug]
---

# /pp-tracker-status

**Input**: $ARGUMENTS

Puxa estado atual dos cards do tracker e compara com backlog local. Útil para detectar mudanças feitas externamente (PM moveu card, dev marcou done sem usar Claude Code).

## Comportamento

1. Identifica demanda
2. Lê `trackerConfig` + `tasks[].externalId`
3. Invoca: `Task(subagent="work-tracker-engineer", prompt="STATUS mode: fetch latest state of cards <externalIds> from <tool>. Compare with backlog local. Return divergence report.")`
4. Tracker engineer faz PULL + diff
5. Apresenta tabela:

```markdown
| Task | Local state | Tracker state | Δ |
|------|-------------|---------------|---|
| T01 | done | Closed | ✓ alinhado |
| T05 | in_progress | Active | ✓ alinhado |
| T07 | pending | Active | ⚠ tracker started — atualize local |
| T08 | in_progress | Closed | 🔴 tracker fechou — verifique se realmente done |
```

6. Pergunta: "Aplicar mudanças do tracker no backlog local?" (Sim / Não / Selecionar individual)

## Output

Backlog local atualizado (se confirmado) + entrada na Auditoria do state file.

Skills: `work-tracker-sync-flow`.
