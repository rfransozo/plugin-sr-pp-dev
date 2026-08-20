---
description: Continua execução de demanda já APROVADA (P10 GATE OK em sessão anterior). Lê ./_LLM/intake/<slug>.md, identifica próximas tasks pendentes no tracker e retoma o Execution Loop. Distinto de `/pp-intake --resume <slug>` que é para intake INTERROMPIDA (P0-P10 incompletos).
agent: agent
argument-hint: "[<demanda-slug>] [--max-tasks N]"
---

# /pp-resume-demand

**Input**: ${input:args}

Caso típico: terminou o expediente com 5/12 tasks `done` em uma demanda. No dia seguinte, abre Claude Code e quer continuar — não rodar intake de novo, não escolher tasks manualmente, só seguir o Execution Loop do `pp-orchestrator` de onde parou.

## /pp-resume-demand vs /pp-intake --resume

| Comando | Quando |
|---------|--------|
| **`/pp-intake --resume <slug>`** | Intake **interrompida** — algumas das 12 fases (P0-P10) ainda têm `[ ]` pendente. Retoma da primeira fase incompleta. |
| **`/pp-resume-demand <slug>`** | Intake **aprovada** (P10 GATE = Aprovar foi atingido) — quer continuar a execução das tasks. |

Se você confunde os dois, o command detecta automaticamente: se P10 está `[ ]` ou ausente, sugere `/pp-intake --resume`; senão, segue.

## Comportamento

### Step 1 — Localizar demanda

- Com `<slug>`: lê `./_LLM/intake/<slug>.md` direto
- Sem args: `Glob ./_LLM/intake/*.md` exclui `*-complete.md` → mais recente por `LastWriteTime`. Se múltiplas com idade similar, `AskUserQuestion` ("Qual demanda continuar? acme-visitas-obra · acme-rfp-portal")

### Step 2 — Validate state

Lê o state file e checa P10 VALIDATION_GATE. Aceita as duas formas equivalentes:

- ✅ P10 = `Aprovar` (criada via `/pp-intake` com gate explícito) → segue
- ✅ P10 = `Aprovar (imported-pre-approved)` (criada via `/pp-onboard` em projeto pré-existente) → segue
- ⚠️ P10 = `Refinar` → `AskUserQuestion`: "Demanda foi marcada Refinar. Reabrir intake?" → redirect para `/pp-intake --resume`
- ❌ P10 = `Cancelado` / inexistente / `[ ]` → mensagem clara + sugestão de `/pp-intake --resume` ou `/pp-onboard <scope>` se a demanda já existe no tracker

O validator é tolerante: a string `Aprovar` em qualquer posição do P10 marker (com ou sem sufixo entre parênteses) é aceita como aprovado.

Lê também:
- `./_LLM/intake/<slug>.md` seção `### P9 cards provisionados` — mapa T0N → externalId
- `./_LLM/intake/<slug>.md` seção `Auditoria` — última invocação de executor / sync

### Step 3 — Pull current state from tracker

**Antes do invoke**, leia `./_LLM/intake/<slug>.md` procurando seção `### Onboard scope` (presente apenas em demandas criadas via `/pp-onboard`):

- **Se existe**: use `Tipo + Valor` como filter (epic / areaPath / tag / query). Demandas onboarded podem não ter cards com tag `demanda:<slug>` (onboarding não modifica cards existentes para evitar intrusão).
- **Se não existe** (demanda criada via `/pp-intake`): usa default filter `tag:demanda:<slug>`.

Invoke:

```
Task(subagent="work-tracker-engineer", prompt="STATUS mode: tool=<tool>, query=<filter-resolvido>. Retorne contagem por estado + lista de tasks com (externalId, title, state, lastModified, type, dependencies). Para ADO, dependencies = Predecessor links via System.LinkTypes.Dependency-Reverse; para Jira, issue links blocks/is-blocked-by; para GH Projects, sub-issue/linked refs. Em deskpro, passe TAMBEM instance=<slug> e env=<env> (o trackerConfig mora no consultancy.md da consultoria).")
```

Onde `<filter-resolvido>` é:
- `tag 'demanda:<slug>'` (default `/pp-intake`-criadas)
- `parent epic <id>` (se onboard scope.Tipo = epic)
- `areaPath '<value>'` (se onboard scope.Tipo = areaPath)
- `tag '<value>'` (se onboard scope.Tipo = tag, usa o tag literal sem prefixo)
- `query <id-ou-jql>` (se onboard scope.Tipo = query)

> Importante: `dependencies` precisam vir no return do STATUS para o TopologicalSort do Step 4 funcionar. Se a tool retornar links via segunda chamada (caso de Planner que não tem nativo), o `work-tracker-engineer` faz INSPECT por item com depth=1 para popular dependencies antes de retornar.

Tracker é fonte única — não confiar no cache de IDs do state file para `state` (cache só serve para mapping T0N → externalId).

### Step 4 — Identificar próximas tasks pendentes

Filtra do return:
- `state ∈ {To Do, Pending, Active, Doing, Blocked}` → candidatos
- Excluir `done` / `Resolved` / `Closed`
- Reordena por: (a) blocked → primeiro pra surface ao usuário; (b) `Active` em curso → segunda prioridade (talvez você parou no meio); (c) `To Do` → próximas no pipeline

Aplica TopologicalSort respeitando `dependencies` declaradas (Predecessor links no ADO; `blocks`/`is blocked by` no Jira). Tasks com dep não-resolvida ficam por último.

### Step 5 — Build TodoWrite

```
- [✓] T01 dataverse schema (done)
- [✓] T02 plugin AccountValidator (done)
- [⚠] T03 PCF CreditWidget (BLOCKED — aguardando aprovação DLP)
- [⏳] T04 canvas form (in_progress, parou em "review acceptance criteria")
- [○] T05 power-automate flow (To Do)
- [○] T06 power-bi report (To Do, depende T05)
- ...
```

`AskUserQuestion`: "Continuar de onde parou (T04)? Ou pegar próxima To Do (T05)? Ou resolver bloqueios primeiro (T03)?"

### Step 6 — Executar via Execution Loop

A partir da escolha do usuário, segue o Execution Loop do `pp-orchestrator` (mesmo fluxo do `/pp-intake` pós-P10):

1. `work-tracker-engineer` SYNC: state → in_progress, comment "Retomado em <ts>"
2. **Constitution injection** (Execution Loop Step 2.5): se `./CONSTITUTION.md` existe, prepend ao prompt do executor o bloco `**Constitution rules (must respect):**` com `## Hard Rules` (top 8) + `## Identity Duality`, separado por `---` (skip silencioso se ausente; mesmo formato de `/pp-task` e `pp-constitution-patterns`)
3. Invoke executor com handoff anterior + acceptance criteria + contexto
4. Test gate (`pp-test-engineer`)
5. Mark done + sync card

Loop por `--max-tasks N` (default: 3 — evita rodar 20 tasks numa session sem checkpoint do usuário).

### Step 7 — Status report incremental

Ao final da session (Stop hook + `/pp-tracker-sync --final`), `./_LLM/reports/<YYYY-MM-DD>.md` lista:
- Tasks completadas hoje
- Tasks pendentes restantes
- Bloqueios novos / resolvidos
- Calibration (estimate vs actual) por task

## Flags

- `--max-tasks N` — limita quantas tasks executar nesta sessão (default 3). Use 1 para focar em uma só com pause natural; 5+ pra dia produtivo.

## Examples

```
/pp-resume-demand acme-visitas-obra
# → carrega state, fetch tracker, lista pendentes, AskUserQuestion
#   pra escolher próxima task, executa até max-tasks=3

/pp-resume-demand
# → infere demanda mais recente em ./_LLM/intake/

/pp-resume-demand acme-rfp-portal --max-tasks 5
# → mais agressivo, vai até 5 tasks na mesma session
```

## Hard rules

1. **NÃO re-rodar intake** — pressupõe P10 contém `Aprovar` (de `/pp-intake` ou `/pp-onboard`). Se não, redireciona.
2. **Tracker é fonte única** — não confiar em state file para `state` das tasks.
3. **Respeita `dependencies`** — não invoca task com dep pendente.
4. **Test gate continua mandatory** (mesmo do orchestrator).

## Output

- TodoWrite atualizado com tasks da session atual
- Cards no tracker atualizados (state, completedWork, comments)
- `./_LLM/reports/<YYYY-MM-DD>.md` consolidado pelo Stop hook

Skills: `pp-delivery-flow`, `work-tracker-sync-flow`. Reference: `pp-orchestrator` Execution Loop + Status Reporting + Calibration.
