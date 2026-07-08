---
name: process-mining-patterns
description: Power Automate Process Mining — ingestion de event logs (Dataverse/CSV/connectors), process map e variant/root-cause analysis, KPIs de throughput e rework, distinção de Task Mining (desktop recorder), licenciamento por capacity, e ponte de insight para automação via cloud flow.
---

> Derivado de `skills/process-mining-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Process Mining Patterns

Power Automate **Process Mining** analisa **event logs** de processos reais pra descobrir como o processo de fato roda (vs como deveria), achar gargalos, variantes e retrabalho, e priorizar automação. É um módulo distinto do Power Automate (não é cloud flow nem desktop flow).

## Process Mining vs Task Mining

| | O que captura | Fonte |
|---|---------------|-------|
| **Process Mining** | Fluxo end-to-end entre sistemas | Event logs (Dataverse, CSV, connectors, SAP, etc.) |
| **Task Mining** | Ações do usuário na máquina (cliques, telas) | Desktop recorder |

## Input: event log

Mínimo de 3 colunas por evento:
- **Case ID** (identificador da instância do processo)
- **Activity** (nome da etapa)
- **Timestamp** (início/fim)

Fontes: tabela Dataverse, upload CSV, ou connector (ingestion direto). Atributos extras (recurso, custo, região) habilitam segmentação.

## Análises principais

- **Process map** — grafo das atividades com frequência e tempo médio entre etapas.
- **Variant analysis** — caminhos distintos que as instâncias seguem; happy path vs desvios.
- **Root-cause** — por que casos atrasam/retrabalham (filtros por atributo).
- **KPIs** — throughput, lead time, % dentro do SLA, % rework, gargalos por etapa.

## Insight → automação

O valor fecha o ciclo: a partir de um gargalo identificado, gere um **cloud flow** (ou agent) que automatiza/notifica a etapa. Cross-ref `power-automate-patterns`.

## Licenciamento

Process Mining consome **capacity** (add-on / parte de planos Power Automate Premium). Confirme capacity disponível antes de propor como entregável (cross-ref `pp-licensing-cost-patterns`).

## Anti-Patterns

- Event log sem Case ID estável (impossível reconstruir instâncias).
- Timestamps inconsistentes/timezone misturada (distorce lead time).
- Minerar sem hipótese — comece por um KPI/dor concreta (atraso, rework).
- Tratar como entregável sem confirmar capacity/licença.

## Referência

- Agent owner: `power-automate-engineer` (`task.type: process-mining`).
- Ponte para automação: `power-automate-patterns`. Licenciamento: `pp-licensing-cost-patterns`.
