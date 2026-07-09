---
description: Imprime estado atual da intake em curso — fase, artefatos gerados, auditoria de invocações.
agent: agent
argument-hint: "[demanda-slug | blank for most recent]"
---

# /pp-intake-status

**Input**: ${input:args}

Imprime o state file da intake em curso para auditoria.

## Comportamento

1. Se argumento dado: `Read ./_LLM/intake/<slug>.md`
2. Se sem argumento: `Glob ./_LLM/intake/*.md` → ordene por modified date desc → pegue o mais recente
3. Imprima:
   - Fase atual (estado `[ ]` em curso)
   - Próxima ação esperada
   - Tabela de fases com timestamps
   - Artefatos gerados (✅) vs pendentes (⏸)
   - Auditoria de invocações (últimas 10)
   - Tracker config persistido
4. Se houver fase com `[!]` (falha): destacar com explicação

## Output em pt-BR

Não invoca o orquestrador — apenas leitura + display.
