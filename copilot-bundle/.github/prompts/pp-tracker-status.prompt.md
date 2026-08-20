---
description: Pull de status atualizado do tracker → reconcilia com state file local + reports; mostra divergências e propaga snapshot pros artefatos pertinentes.
agent: agent
argument-hint: "[demanda-slug]"
---

# /pp-tracker-status

**Input**: ${input:args}

Puxa estado atual dos cards do tracker, compara com o **state file local** (`./_LLM/intake/<slug>.md`) e propaga o snapshot pros artefatos pertinentes (state file + reports). Útil para detectar mudanças feitas externamente (PM moveu card, dev marcou done sem usar Claude Code) e manter a sessão sincronizada com a realidade do tracker.

## Comportamento

1. Identifica demanda (slug do `${input:args}` ou intake ativa em `./_LLM/intake/`)
2. Resolve o `trackerConfig` da instância (declarado no `consultancy.md`, apontado por `tracker_instance` no `project.md`/state file — schema em `pp-knowledge-curation-patterns`) e lê `tasks[].externalId` do `./_LLM/intake/<slug>.md`
3. Invoca: `Task(subagent="work-tracker-engineer", prompt="STATUS mode: fetch latest state of cards <externalIds> from <tool>. Para cada card retornar (externalId, state, assignedTo, lastModified, comments_count, blockers, parent, tags). Compare com state file local (./_LLM/intake/<slug>.md, seção P9). Return divergence report. Em deskpro, passe TAMBEM instance=<slug> e env=<env> (o trackerConfig mora no consultancy.md da consultoria).")`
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

6. `AskUserQuestion`: "Aplicar mudanças do tracker no state file local (`./_LLM/intake/<slug>.md`)?" (Sim / Não / Selecionar individual)

7. **Logar Auditoria** (SEMPRE, independente da resposta da etapa 6):

   - `./_LLM/intake/<slug>.md` → `### Auditoria`: append linha:
     `<ts> · /pp-tracker-status · pulled N cards · <decisão>` onde `<decisão>` é uma de:
     - `0 divergências (sem mudanças no tracker)` — quando tudo já estava alinhado
     - `M divergências aplicadas · resumo "<top 3>"` — quando usuário confirmou Sim
     - `M divergências rejeitadas (state file preservado)` — quando usuário respondeu Não
     - `M divergências (X aplicadas, Y rejeitadas)` — quando usuário selecionou individuais

8. **Aplicar snapshot** (APENAS SE etapa 6 foi confirmada — total ou parcial; skip se rejeitado ou se não houve divergências):

   - **`./_LLM/intake/<slug>.md`**:
     - **`### P9 cards provisionados`** — atualizar coluna `state` de cada T0N com o estado retornado pelo tracker; adicionar/marcar coluna `assignedTo` e `lastModified` se a tabela tiver
     - **`### P9 referência`** (cache de IDs) — preservar; novos cards descobertos no tracker (não-mapeados) entram aqui com aviso "novo desde último sync"
     - **`### Onboard scope`** (se demanda foi onboarded) — atualizar/adicionar linha `Last refreshed: <ISO 8601>`

   - **`./_LLM/reports/<YYYY-MM-DD>.md`** (se existe stub do dia gerado pelo Stop hook, ou se usuário confirmar criação):
     - Reescrever seção `## Em andamento` com cards `Active` retornados (in-place — substitui conteúdo, não acumula)
     - Reescrever seção `## Bloqueios` com cards `Blocked` ou `Active` com tag/marker de blocker
     - Adicionar/atualizar nota de rodapé: `_Última atualização via /pp-tracker-status em <ts>._`

   - **`./_LLM/context/project.md`** (apenas se houver mudança estrutural — ex: epic pai mudou de estado, scope acrescentou/removeu epic): adiciona uma linha em `## Histórico`. Skip se sem impacto estrutural.

9. Resumo final ao usuário:

   ```
   Snapshot do tracker aplicado:
   - ./_LLM/intake/<slug>.md: P9 atualizado (N cards), Auditoria logada
   - ./_LLM/reports/<YYYY-MM-DD>.md: Em andamento + Bloqueios atualizados
   - <X> divergências aplicadas, <Y> rejeitadas, <Z> sem mudança
   ```

## Hard rules

- Read-only no tracker — este command **nunca** posta de volta. Pra propagar mudanças local→tracker, use `/pp-tracker-sync`.
- `./_LLM/intake/<slug>.md` é editado **diretamente pelo orchestrator** (whitelist do `delegation-warn` hook). Não delega ao work-tracker-engineer pra escrita do state file.
- `./_LLM/reports/<YYYY-MM-DD>.md` idem — fora da matriz de delegação, escrita inline pelo orchestrator.
- **Auditoria cresce 1 linha por execução** (mesmo com `0 divergências` ou rejeição), funcionando como log auditável de quando o sync foi tentado e qual foi a decisão. P9 e reports são **reescritos in-place** — não acumulam entradas duplicadas.

## Output

- Tabela de divergências exibida ao usuário
- `./_LLM/intake/<slug>.md` com `### P9` + `### Auditoria` atualizados
- `./_LLM/reports/<YYYY-MM-DD>.md` com seções `Em andamento` + `Bloqueios` refrescadas (se aplicável)
- Resumo final em pt-BR

Skills: `work-tracker-sync-flow`, `pp-delivery-flow`.
