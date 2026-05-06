---
description: Pull de status atualizado do tracker → reconcilia com state file local + reports; mostra divergências e propaga snapshot pros artefatos pertinentes.
argument-hint: [demanda-slug]
---

# /pp-tracker-status

**Input**: $ARGUMENTS

Puxa estado atual dos cards do tracker, compara com backlog local e **atualiza os state files pertinentes** com o snapshot mais recente. Útil para detectar mudanças feitas externamente (PM moveu card, dev marcou done sem usar Claude Code) e manter a sessão sincronizada com a realidade do tracker.

## Comportamento

1. Identifica demanda (slug do `$ARGUMENTS` ou intake ativa em `./intake/`)
2. Lê `trackerConfig` + `tasks[].externalId` do `./intake/<slug>.md`
3. Invoca: `Task(subagent="work-tracker-engineer", prompt="STATUS mode: fetch latest state of cards <externalIds> from <tool>. Para cada card retornar (externalId, state, assignedTo, lastModified, comments_count, blockers, parent, tags). Compare com backlog local. Return divergence report.")`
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

6. `AskUserQuestion`: "Aplicar mudanças do tracker no backlog local?" (Sim / Não / Selecionar individual)

7. **Atualizar state files pertinentes** (após confirmação da etapa 6):

   - **`./intake/<slug>.md`** (sempre — é o state file canônico da demanda):
     - **`### P9 cards provisionados`** — atualizar coluna `state` de cada T0N com o estado retornado pelo tracker; adicionar/marcar coluna `assignedTo` e `lastModified` se a tabela tiver
     - **`### P9 referência`** (cache de IDs) — preservar; novos cards descobertos no tracker (não-mapeados) entram aqui com aviso "novo desde último sync"
     - **`### Onboard scope`** (se demanda foi onboarded) — atualizar/adicionar linha `Last refreshed: <ISO 8601>`
     - **`### Auditoria`** — append linha: `<ts> · /pp-tracker-status · pulled N cards · M divergências aplicadas (ou rejeitadas) · resumo: "<top 3 mudanças>"`

   - **`./reports/<YYYY-MM-DD>.md`** (se existe stub do dia gerado pelo Stop hook, ou se usuário confirmar criação):
     - Atualizar seção `## Em andamento` com cards `Active` retornados
     - Atualizar seção `## Bloqueios` com cards `Blocked` ou `Active` com tag/marker de blocker
     - Adicionar nota de rodapé: `_Última atualização via /pp-tracker-status em <ts>._`

   - **`./context/project.md`** (apenas se houver mudança estrutural — ex: epic pai mudou de estado, scope acrescentou/removeu epic): adiciona uma linha em `## Histórico`. Skip se sem impacto estrutural.

8. Resumo final ao usuário:

   ```
   Snapshot do tracker aplicado:
   - ./intake/<slug>.md: P9 atualizado (N cards), Auditoria logada
   - ./reports/<YYYY-MM-DD>.md: Em andamento + Bloqueios atualizados
   - <X> divergências aplicadas, <Y> rejeitadas, <Z> ignoradas
   ```

## Hard rules

- Read-only no tracker — este command **nunca** posta de volta. Pra propagar mudanças local→tracker, use `/pp-tracker-sync`.
- `./intake/<slug>.md` é editado **diretamente pelo orchestrator** (whitelist do `delegation-warn` hook). Não delega ao work-tracker-engineer pra escrita do intake.
- `./reports/<date>.md` idem — fora da matriz de delegação, escrita inline pelo orchestrator.
- Idempotente: rodar 2× seguidas sem mudanças no tracker resulta em apenas 1 nova linha de Auditoria (com `0 divergências`).

## Output

- Tabela de divergências exibida ao usuário
- `./intake/<slug>.md` com `### P9` + `### Auditoria` atualizados
- `./reports/<YYYY-MM-DD>.md` com seções `Em andamento` + `Bloqueios` refrescadas (se aplicável)
- Resumo final em pt-BR

Skills: `work-tracker-sync-flow`, `pp-delivery-flow`.
