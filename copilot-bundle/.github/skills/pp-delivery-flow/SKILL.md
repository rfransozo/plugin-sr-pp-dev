---
name: pp-delivery-flow
description: Fluxo de entrega de demandas Power Platform — as 12 fases do intake (P0 tracker discovery até P10 validation gate), state file como fonte de verdade, auditoria de invocações, o gatekeeper que exige premissas explícitas do executor antes de gerar código, o test gate antes de marcar done, handoff como comentário no card em 1ª pessoa, formato do status report e calibração estimate vs actual.
---

> Derivado de `skills/pp-delivery-flow/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Platform Delivery Flow

Template usado pelo `pp-orchestrator` para conduzir intake estruturado, gerar artefatos, e operar o ciclo de execução. Garante consistência e auditabilidade entre demandas.

## When to Activate

- Início de uma nova demanda Power Platform via `/pp-intake`
- Retomada de intake interrompida (`/pp-intake --resume <demanda>`)
- Geração de status report (`/pp-status`)
- Encerramento de demanda — atualização do `./_LLM/context/<client>.md`

## Core Principles

### 1. State file é fonte de verdade

Todo intake escreve `./_LLM/intake/<demanda>.md` ANTES de cada `AskUserQuestion` e atualiza IMEDIATAMENTE após cada resposta.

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
| 14:42:18 | pp-architect | gerar ADRs + diagrama | 3 ADRs, bloco de custo preenchido |
```

### 3. Quality gate em P10 é absoluto

Sem `Aprovar` explícito no AskUserQuestion P10, **nenhum** agente executor é invocado.

### 4. Tracker é a única fonte de verdade do backlog

Backlog/tasks/issues/epics/stories vivem **só no tracker** (`azure-devops` / `jira` / `planner` / `github-projects` — enum canônico em `pp-knowledge-curation-patterns`). O plugin **nunca** cria `./backlog/<slug>.json` ou `<slug>-imported.json`. State file mantém apenas cache de IDs (resumability), não conteúdo de work items.

## Phase Cheat Sheet

| Fase | Pergunta-chave | Output |
|------|----------------|--------|
| Pré CONTEXT_LOAD | (auto + opcional confirmação cliente) | contexto carregado |
| P0 TRACKER_DISCOVERY | "Já existe plano em ferramenta de gestão?" | resposta (tracker é mandatory) |
| P1 TRACKER_INSPECT | (auth + URL) | sumário inline + cache de IDs no state file |
| P2 OBJECTIVE | "Objetivo de negócio?" | resposta |
| P3 STAKEHOLDERS | "Sponsors / users / consumers?" | resposta |
| P4 INPUTS | "Sistemas/dados de entrada?" | resposta |
| P5 OUTPUTS | "Saídas/deliverables?" | resposta |
| P6 CONSTRAINTS | "Prazo, licenças, DLP, ambientes?" | resposta |
| P7 ACCEPTANCE | "Critérios de aceite mensuráveis?" | resposta |
| P8 TRACKER_PROVISIONING | "Em qual ferramenta provisionar?" | tracker selecionado |
| P9 ARTIFACTS_GEN | (auto) | PRD + architecture + ADRs + cards no tracker |
| P10 VALIDATION_GATE | "Aprovar / Refinar / Cancelar?" | gate liberado |

## Task design shape (em-contexto, NÃO arquivo)

Em P9.3 o orchestrator desenha a lista de tasks mentalmente para depois provisionar no tracker. Shape lógico (apenas para alinhamento; **não persiste em JSON local**):

```
T01 · "Modelar tabela X no Dataverse" · type=dataverse-schema · agent=dataverse-plugin-engineer
     · dependencies=[] · estimateHours=8 · acceptanceCriteria=[...]
T02 · ... · dependencies=[T01]
```

Em P9.4 cada item vira um card no tracker via `work-tracker-engineer` (PROVISION mode). O state file guarda só o mapa `T01 → AB#1234` para resumability.

## handoffNotes vivem como comentários no card (em primeira pessoa do usuário)

Quando um executor termina, o resumo retornado é postado como **discussion comment** no card pelo `work-tracker-engineer`. **Hard rule**: comments sempre em **primeira pessoa do usuário**, nunca cita nome de agentes do plugin nem usa terceira pessoa neutra.

- ✅ "Implementei o validator", "Usei singleton porque", "Pedi review pro admin" (1ª pessoa)
- ❌ "O agent dataverse-plugin-engineer implementou", "Executor produziu", "pp-test-engineer rodou"

Verbosidade e formato dos 5 templates canônicos (Handoff, Test report, Status update, Blocker, Close-out) vivem em `work-tracker-sync-flow` skill — consulte lá para a estrutura exata. Regra geral: **≤7 linhas por comment**, resumo + bullets essenciais; detalhe técnico completo vai pra `./_LLM/reports/<date>.md` e PR description, não pro card.

## Gatekeeper — premissas explícitas antes de código

O executor delegado é um subagent isolado: recebe só o prompt empacotado, não viu o refino que você fez com o orquestrador. Sem contrapeso, ele tende ao "otimismo tóxico" — gera o happy path e o test gate pega os furos *depois* (custa um ciclo). O **gatekeeper** move parte dessa checagem pra *antes*.

**Quando aplica**: `task.type` **code-heavy** (mesma lista do test gate — source-of-truth: `pp-orchestrator` Execution Loop Step 5). Tasks de config/doc pulam.

**O que o orquestrador injeta no prompt do executor** (junto do bloco de constitution):

> Antes de gerar código/artefato: (1) liste as **premissas críticas** que assume (schema/tabelas, versões de SDK, contratos de API, ambiente/DLP); (2) sinalize qualquer premissa **incerta**; (3) se uma premissa incerta for **bloqueante ou cara de reverter**, PARE e reporte no seu return em vez de adivinhar; (4) considere o caminho de **erro/edge antes** do happy path.

**Formato esperado no handoff do executor**: um bloco `**Premissas**` no início (assumidas + incertas). Se houver premissa incerta bloqueante, o executor **retorna sem gerar** e o orquestrador decide (surface ao usuário vs prosseguir).

**Por quê**: é o lado "autor" do pipeline autor-revisor — o gatekeeper (autor declara premissas antes) + `pp-test-engineer` (revisor valida depois) fecham o ciclo sem loop extra. Injetado no prompt de delegação (Execution Loop Step 2.6 / `/pp-task` Step 6), não nos agent files.

## Test gate antes de marcar done

Após cada executor terminar uma task de implementação (`task.type ∈ {plugin-cs, cwa, custom-api, pcf, canvas, mda, custom-page, automate-flow, desktop-flow, azure-func, logic-app, code-app, virtual-table, agent-flow, power-pages}` — source-of-truth: `pp-orchestrator` Execution Loop Step 5), o `pp-orchestrator` invoca **automaticamente** o `pp-test-engineer` antes de marcar a task `done`. O test-engineer:

1. Lê os artefatos produzidos (paths do handoff)
2. Identifica gaps de cobertura (happy / edge / exception / image-based delta)
3. Gera tests faltantes (FakeXrmEasy / Jest / Playwright E2E)
4. Roda a suite end-to-end (`dotnet test`, `npm test`, `npx playwright test`)
5. Retorna verdict estruturado:
   - `pass` → orchestrator marca `done`, sync tracker
   - `warning` (coverage 70-79%) → AskUserQuestion antes de seguir
   - `fail` ou `blocked` → task fica `blocked` no TodoWrite + comentário no card; orchestrator não invoca executor de novo até resolver

Tasks puramente de configuração (`alm`, `pipeline`, `solution`, `tracker-import`, `tracker-sync`, `architecture-decision`) **pulam** o gate.

O test report do `pp-test-engineer` é postado como comentário separado no card do tracker (não substitui o handoff comment do executor).

## Status Report Format (`./_LLM/reports/<YYYY-MM-DD>.md`)

Status report é **gerado a partir do tracker** (via `work-tracker-engineer` STATUS mode), não de backlog local:

```markdown
# Status — <date>

## Demandas ativas
- <slug>: P10 aprovado, X/N tasks done, Y in progress, Z blocked (fonte: tracker)

## Feito
- AB#1234 — "Modelar tabela X": <último handoff comment do card>

## Em andamento
- AB#1240 — "...": <comentário recente>

## Bloqueios
- AB#1245 — "...": <razão>

## Próximos passos
- ...

## Calibration (estimate vs actual)

| Card | Type | Estimate (h) | Actual (h) | Δ% |
|------|------|--------------|------------|-----|
| AB#1234 | dataverse-schema | 8 | 11 | +37.5% |
```

## Context Persistence Rules

Ao concluir demanda (todas tasks done + usuário confirma):

1. `Read ./_LLM/context/<client>.md`
2. Append/merge:
   - Novos ADRs (de `./_LLM/decisions/`) → seção "ADRs ativos"
   - Calibração → recompute `./_LLM/context/<client>-calibration.md` se N≥5 demandas
   - Aprendizados (gotchas, premium connectors usados, mudanças de DLP) → "Aprendizados estruturais"
3. **Nunca** re-escrever do zero — preservar histórico.

> **Compactação do contexto vivo** (distinto de persistir estado): em sessões longas do Execution Loop, mantenha um **working summary compacto** (1-2 linhas por task done) em vez de reter handoffs verbosos; a cada K tasks, consolide um checkpoint semântico no state file preservando constitution + ADRs + pendentes. Ver `pp-context-management-patterns`.

## Anti-Patterns

- Pular fases do intake "porque o usuário já disse"
- Esquecer de atualizar state file antes de uma pergunta
- Invocar executores antes do P10 GATE
- Acumular updates do state file pra o final
- Modificar `./_LLM/context/<client>.md` em meio de demanda (só ao concluir)
- **Criar `./backlog/<slug>.json` ou `<slug>-imported.json`** — backlog paralelo é proibido; tracker é a única fonte de verdade
- Persistir handoffNotes em arquivo local em vez de comentário no card
