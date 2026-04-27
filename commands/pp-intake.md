---
description: Inicia entrevista estruturada de demanda Power Platform (12 fases auditáveis). Aceita --resume <demanda> para retomar intake interrompida.
argument-hint: [--resume <demanda-slug> | blank for new intake]
---

# /pp-intake

**Input**: $ARGUMENTS

Invoque o agente `pp-orchestrator` para conduzir o intake estruturado.

## Comportamento

- **Sem argumento**: nova demanda
  - Pergunta primeiro: "Como vamos chamar essa demanda? (slug-curto-em-kebab-case)"
  - Inicia Phase Pré CONTEXT_LOAD → P0 → ... → P10 VALIDATION_GATE
  - Cria `./intake/<slug>.md` (state file auditável)

- **`--resume <slug>`**: retoma intake interrompida
  - Lê `./intake/<slug>.md`
  - Identifica primeira fase `[ ]` pendente
  - Continua dali

## Hard rules (enforced no prompt do orquestrador)

1. Atualiza `./intake/<slug>.md` ANTES de cada `AskUserQuestion`
2. Atualiza IMEDIATAMENTE após cada resposta
3. Registra toda invocação `Task(subagent)` na seção Auditoria com timestamp
4. NÃO invoca executores antes de P10 GATE = Aprovar
5. Toda comunicação com usuário em pt-BR

## Output esperado ao final

- `./intake/<slug>.md` — state file completo
- `./intake/<slug>-complete.md` — sumário (após P10 aprovado)
- `./plans/<slug>.md` — PRD
- `./backlog/<slug>.json` — backlog estruturado com handoffNotes
- `./docs/architecture.md` — diagrama mermaid
- `./decisions/ADR-NNN-*.md` — ADRs (gerados pelo pp-architect)
- `./backlog/<slug>-imported.json` — se P1 TRACKER_IMPORT rodou

Skill de referência: `pp-delivery-flow`.
