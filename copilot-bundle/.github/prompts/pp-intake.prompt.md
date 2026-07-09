---
description: Inicia entrevista estruturada de demanda Power Platform (12 fases auditáveis). Aceita --resume <demanda> para retomar intake interrompida.
agent: agent
argument-hint: "[--resume <demanda-slug> | blank for new intake]"
---

# /pp-intake

**Input**: ${input:args}

Invoque o agente `pp-orchestrator` para conduzir o intake estruturado.

## Comportamento

- **Sem argumento**: nova demanda
  - Pergunta primeiro: "Como vamos chamar essa demanda? (slug-curto-em-kebab-case)"
  - Inicia Phase Pré CONTEXT_LOAD → P0 → ... → P10 VALIDATION_GATE
  - Cria `./_LLM/intake/<slug>.md` (state file auditável)

- **`--resume <slug>`**: retoma intake interrompida
  - Lê `./_LLM/intake/<slug>.md`
  - Identifica primeira fase `[ ]` pendente
  - Continua dali

## Hard rules (enforced no prompt do orquestrador)

1. Atualiza `./_LLM/intake/<slug>.md` ANTES de cada `AskUserQuestion`
2. Atualiza IMEDIATAMENTE após cada resposta
3. Registra toda invocação `Task(subagent)` na seção Auditoria com timestamp
4. NÃO invoca executores antes de P10 GATE = Aprovar
5. Toda comunicação com usuário em pt-BR
6. **Tracker é a única fonte de verdade do backlog** — nunca cria `./backlog/<slug>.json` nem `<slug>-imported.json`

## Output esperado ao final

Apenas documentação local — backlog vive **só no tracker**:

- `./_LLM/intake/<slug>.md` — state file da intake (inclui cache de IDs de cards do tracker em subseções referência)
- `./_LLM/intake/<slug>-complete.md` — sumário (após P10 aprovado)
- `./plans/<slug>.md` — PRD
- `./docs/architecture.md` — diagrama mermaid
- `./_LLM/decisions/ADR-NNN-*.md` — ADRs (gerados pelo pp-architect)

E no tracker (Azure DevOps / Planner / Jira / GitHub Projects):
- N cards provisionados (ou referenciados, se P1 INSPECT já encontrou) com idempotency tags `demanda:<slug>` + `task:T0N`

Skill de referência: `pp-delivery-flow`.
