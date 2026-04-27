---
name: pp-delivery-flow
description: Template e checklist para o fluxo de entrega de demandas Power Platform — intake, planejamento, execução, status reports.
origin: Plugin Sr PP Dev
---

# Power Platform Delivery Flow

Template usado pelo `pp-orchestrator` para conduzir intake estruturado, gerar artefatos, e operar o ciclo de execução. Garante consistência e auditabilidade entre demandas.

## When to Activate

- Início de uma nova demanda Power Platform via `/pp-intake`
- Retomada de intake interrompida (`/pp-intake --resume <demanda>`)
- Geração de status report (`/pp-status`)
- Encerramento de demanda — atualização do `./context/<client>.md`

## Core Principles

### 1. State file é fonte de verdade

Todo intake escreve `./intake/<demanda>.md` ANTES de cada `AskUserQuestion` e atualiza IMEDIATAMENTE após cada resposta.

**Good:**
```markdown
- [x] P2 OBJECTIVE · 2026-04-26T14:35:00Z · "Reduzir 70% retrabalho relatórios"
- [ ] P3 STAKEHOLDERS · ⏳ em curso
```

**Bad:**
```markdown
- [x] P0..P5 (atualizado em batch após terminar)
```

### 2. Auditoria de invocações

Toda chamada `Task(subagent)` é registrada na seção Auditoria do state file com timestamp + alvo + retorno resumido.

**Good:**
```markdown
| 14:33:45 | work-tracker-engineer | import azure-devops/ProjectsRefresh | 12 items, 0 erros |
| 14:42:18 | pp-architect | gerar ADRs + diagrama | 3 ADRs, custo estimado $1670/mês |
```

### 3. Quality gate em P10 é absoluto

Sem `Aprovar` explícito no AskUserQuestion P10, **nenhum** agente executor é invocado.

## Phase Cheat Sheet

| Fase | Pergunta-chave | Output |
|------|----------------|--------|
| Pré CONTEXT_LOAD | (auto + opcional confirmação cliente) | contexto carregado |
| P0 TRACKER_DISCOVERY | "Já existe plano em ferramenta de gestão?" | resposta |
| P1 TRACKER_IMPORT | (auth + URL) | `imported.json` |
| P2 OBJECTIVE | "Objetivo de negócio?" | resposta |
| P3 STAKEHOLDERS | "Sponsors / users / consumers?" | resposta |
| P4 INPUTS | "Sistemas/dados de entrada?" | resposta |
| P5 OUTPUTS | "Saídas/deliverables?" | resposta |
| P6 CONSTRAINTS | "Prazo, licenças, DLP, ambientes?" | resposta |
| P7 ACCEPTANCE | "Critérios de aceite mensuráveis?" | resposta |
| P8 TRACKER_PROVISIONING | "Em qual ferramenta provisionar?" | cards criados |
| P9 ARTIFACTS_GEN | (auto) | PRD + backlog + architecture + ADRs |
| P10 VALIDATION_GATE | "Aprovar / Refinar / Cancelar?" | gate liberado |

## Backlog Schema (P9 output)

```json
{
  "demand": "<slug>",
  "client": "<nome>",
  "trackerConfig": { "tool": "azure-devops|planner|jira|github-projects|none", "org": "...", "project": "...", "syncMode": "hybrid" },
  "tasks": [
    {
      "id": "T01",
      "title": "Modelar tabela X no Dataverse",
      "type": "dataverse-schema",
      "agent": "dataverse-plugin-engineer",
      "dependencies": [],
      "estimateHours": 8,
      "actualHours": null,
      "acceptanceCriteria": ["Coluna A com validação Y", "Plugin de validação cobre Z"],
      "externalId": "AB#1234",
      "handoffNotes": {
        "from": null,
        "to": "power-apps-engineer",
        "summary": "",
        "artifacts": [],
        "openQuestions": []
      }
    }
  ]
}
```

## Status Report Format (`./reports/<YYYY-MM-DD>.md`)

```markdown
# Status — <date>

## Demandas ativas
- <slug>: P10 aprovado, X/N tasks done, Y in progress, Z blocked

## Feito
- T01 (titulo): <handoffNotes.summary>

## Em andamento
- T05 (titulo): <progresso>

## Bloqueios
- T08 (titulo): <razão>

## Próximos passos
- ...

## Calibration (estimate vs actual)

| Task | Type | Estimate (h) | Actual (h) | Δ% |
|------|------|--------------|------------|-----|
| T01 | dataverse-schema | 8 | 11 | +37.5% |
```

## Context Persistence Rules

Ao concluir demanda (todas tasks done + usuário confirma):

1. `Read ./context/<client>.md`
2. Append/merge:
   - Novos ADRs (de `./decisions/`) → seção "ADRs ativos"
   - Calibração → recompute `./context/<client>-calibration.md` se N≥5 demandas
   - Aprendizados (gotchas, premium connectors usados, mudanças de DLP) → "Aprendizados estruturais"
3. **Nunca** re-escrever do zero — preservar histórico.

## Anti-Patterns

- Pular fases do intake "porque o usuário já disse"
- Esquecer de atualizar state file antes de uma pergunta
- Invocar executores antes do P10 GATE
- Acumular updates do state file pra o final
- Modificar `./context/<client>.md` em meio de demanda (só ao concluir)
