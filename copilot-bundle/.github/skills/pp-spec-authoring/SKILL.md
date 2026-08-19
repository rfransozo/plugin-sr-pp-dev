---
name: pp-spec-authoring
description: Spec-driven authoring para tasks code-heavy do plugin — pp-orchestrator gera SPEC-NNN-<task-slug>.md em ./_LLM/specs/ com schema YAML + AC↔test mapping; pp-test-engineer consome como ground truth do verdict. Opt-in por task.type (plugin-cs, custom-api, cwa, pcf, azure-func, logic-app, automate-flow, desktop-flow, copilot-agent, declarative-agent, api-plugin, mcp-bridge, dataverse-schema, code-app, virtual-table, agent-flow).
---

> Derivado de `skills/pp-spec-authoring/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Spec-driven authoring

## When to Use

- **Você é o `pp-orchestrator`** em P9 ARTIFACTS_GEN, e a task que está provisionando tem `task.type` na lista canônica de spec-required (ver `Threshold` abaixo).
- **Você é o `pp-test-engineer`** e precisa parsear uma spec existente para calcular `spec_coverage` no verdict.
- Você quer **modelar acceptance criteria como contrato executável** (não prosa narrativa), pra eliminar drift entre intent → impl → test.

## Hard rules

1. **Owner único é `pp-orchestrator`.** Specialists executores **lêem** specs mas **nunca editam**. Hook `delegation-warn.ps1` flagga edits por non-owner.
2. **Path canônico**: `./_LLM/specs/SPEC-NNN-<task-slug>.md`. Numeração sequencial global (não reset por demanda).
3. **YAML frontmatter obrigatório.** Parseable por hooks e `/pp-validate`.
4. **AC ↔ test mapping explícito.** Cada acceptance criterion declara test name proposto + framework. Sem mapping = spec inválida.
5. **Sem spec = sem feature.** Se task tem `task.type` ∈ spec-required e SPEC não existe quando executor é invocado, `pp-test-engineer` retorna `verdict: blocked`.

## Threshold (quais task.types geram spec)

### Geram spec automaticamente (code-heavy, side effects relevantes)

| task.type | Justificativa |
|-----------|---------------|
| `plugin-cs` | Plugin C# Dataverse — side effects no banco, exception handling crítico, image-based deltas |
| `custom-api` | Contract público no Dataverse — input/output parameters formais |
| `cwa` | Custom Workflow Activity — entrada via processo, output em arguments |
| `pcf` | Control TypeScript com props/events/render — comportamento observável |
| `azure-func` | HTTP/timer/queue trigger — contract de request/response |
| `logic-app` | WDL workflow — actions sequence, error handling, retry policies |
| `automate-flow` | Cloud flow — triggers + actions + concurrency + DLP impact |
| `desktop-flow` | RPA — edge cases não-óbvios (modal popup, timing, screen scrape) |
| `copilot-agent` | Autonomous agent — knowledge sources, topics, trigger phrases |
| `declarative-agent` | M365 declarative — instructions + capabilities + auth |
| `api-plugin` | OpenAPI plugin — operation contract + auth |
| `mcp-bridge` | MCP bridge — tool surface + auth |
| `dataverse-schema` | DDL — tables/columns/relationships com side effects ALM |
| `code-app` | Power Apps Code App — frontend TS/React com data binding e contract observável |
| `virtual-table` | Custom data provider C# — Retrieve/RetrieveMultiple/Create plugins com side effects |
| `agent-flow` | Copilot Studio agent flow — orquestração autônoma com actions e reasoning |

### Opt-in via `task.flags = ["spec"]` (low-code, edge-cases menores)

`canvas`, `powerfx`, `custom-page`, `model-driven`, `form`, `view`, `bpf`, `form-script`, `power-bi`, `dax`, `m-query`, `spfx`, `sp-page`, `list-formatting`, `ai-builder`, `power-pages`

Usuário marca a flag manualmente em P9 quando a task low-code tem complexidade incomum.

### Pulam sempre

`architecture-decision`, `alm`, `pipeline`, `pp-pipeline`, `solution`, `tracker-import`, `tracker-sync`, `tracker-provision`, `card-update`, `test-verification`, `qa-gate`, `coverage-audit`, `process-mining`

São tasks de configuração/orquestração sem contract testável — mesma lista que já pula test gate hoje.

## Schema canônico

```markdown
---
spec_id: SPEC-001
task_id: T04
task_external_id: AB#1234
task_type: plugin-cs
status: draft
created: 2026-05-12
demand_slug: acme-credit-validator
---

## Inputs

- **Target** (Entity, mandatory): `account` com `name` (string), `creditlimit` (decimal), `parentaccountid` (lookup, optional)
- **Trigger**: Pre-Create + Pre-Update do `account`
- **User context**: Application User `acme-deploy-sp`

## Outputs

- **Side effect**: `creditlimit` é validado e ajustado se inválido (< 0 → InvalidPluginExecutionException; > 1.000.000 → cap em 1.000.000 com WriteToTrace)
- **Audit**: `account.statecode` permanece inalterado
- **No return value** (plugin sync stage 20)

## Acceptance criteria

- **AC1** Quando `creditlimit < 0`, plugin lança `InvalidPluginExecutionException` com mensagem `"Credit limit cannot be negative"`
- **AC2** Quando `creditlimit > 1.000.000`, plugin ajusta para 1.000.000 e grava trace `"Credit limit capped to maximum"`
- **AC3** Quando `creditlimit` é null em update, plugin não altera o valor (mantém PreImage)
- **AC4** Quando user sem permissão escreve, plugin não bypassa FLS (Field-Level Security)

## Edge cases

- **EC1** `Target` ausente ou não é `account` → plugin não executa (early return silencioso)
- **EC2** `creditlimit` igual a `decimal.MinValue`/`MaxValue` → tratado como inválido com mensagem específica
- **EC3** Plugin re-trigger por update do próprio plugin → guard via `Depth` check

## Test scenarios (AC ↔ test mapping)

| Ref | Test name                                            | Framework        | Notes                          |
|-----|------------------------------------------------------|------------------|--------------------------------|
| AC1 | `Should_Throw_When_CreditLimit_Negative`             | xUnit/FakeXrm    | happy fail path                |
| AC2 | `Should_Cap_When_CreditLimit_Above_Million`          | xUnit/FakeXrm    | trace mock + assertion         |
| AC3 | `Should_Keep_PreImage_When_CreditLimit_Null_Update`  | xUnit/FakeXrm    | image setup + delta assertion  |
| AC4 | `Should_Respect_FLS_When_User_Has_No_Permission`     | xUnit/FakeXrm    | calling user setup             |
| EC1 | `Should_NoOp_When_Target_Not_Account`                | xUnit/FakeXrm    | early return                   |
| EC2 | `Should_Reject_When_CreditLimit_MinMax_Decimal`      | xUnit/FakeXrm    | boundary                       |
| EC3 | `Should_Not_Re_Trigger_When_Depth_Above_One`         | xUnit/FakeXrm    | infinite loop guard            |

## Non-goals

- **NÃO** valida `creditlimit` em entidades filhas (`contact.creditlimit`, `opportunity.estimatedvalue`) — escopo só `account`
- **NÃO** envia notificação por email/Teams quando ajusta — auditoria via trace é suficiente
- **NÃO** integra com sistema de crédito externo (Serasa/SPC) — fora de escopo desta task
- **NÃO** suporta multi-currency conversion — assume todos os valores na currency default

## Referências

- ADR-005: Plugin sync vs async stage choice
- Skill `dataverse-patterns` (FakeXrmEasy setup, PreImage/PostImage code patterns)
```

## Workflow de authoring (você como `pp-orchestrator` em P9)

### 1. Identifique tasks elegíveis

Durante P9.3 (Task design in-context), para cada task `T0N` no draft:
- Se `task.type` ∈ **lista automática** → mark `spec_required: true`
- Se `task.type` ∈ **opt-in** AND `task.flags` inclui `"spec"` → mark `spec_required: true`
- Else → mark `spec_required: false`

### 2. Determine próximo `spec_id`

```bash
ls _LLM/specs/SPEC-*.md 2>/dev/null | sed 's|.*/SPEC-||;s|-.*||' | sort -n | tail -1
# next = max + 1, padding NNN com 3 dígitos (zero-pad)
```

Primeira spec do projeto → SPEC-001. Numeração **global do projeto**, não por demanda (igual ADR).

### 3. Escreva a spec (uma por task elegível)

Slug do filename: `<task-slug-kebab>` derivado do task.title (slugify, lowercase, hyphens). Ex: task "Validar credit limit no plugin Account" → `validate-account-credit-limit`.

Path: `./_LLM/specs/SPEC-NNN-<task-slug>.md`.

Preencha o schema **completo**:

- **Inputs** — tipos formais, fontes (Dataverse table, request body, env var), validações
- **Outputs** — side effects observáveis, return value, logs/traces
- **Acceptance criteria** — ≥ 1 AC obrigatório, formato `**ACn** <condição → comportamento esperado>`
- **Edge cases** — ≥ 1 EC recomendado (vazio só se task é trivial)
- **Test scenarios** — tabela obrigatória, ≥ 1 row por AC. Framework casa com `task.type` (ver tabela abaixo)
- **Non-goals** — escopo explicitado pra evitar "tecnicamente correto mas viola assunção"
- **Referências** — ADRs aplicáveis, skills do specialist owner

### 4. Status inicial: `draft`

Spec gerada em P9 começa como `draft`. Transição:

- **`draft → approved`** em P10 VALIDATION_GATE quando usuário aprova a demanda (junto com PRD/ADRs)
- **`approved → implemented`** quando `pp-test-engineer` retorna `pass` na primeira vez para essa task
- **`approved → deprecated`** se task é cancelada/redirecionada (não delete o arquivo — preserva auditoria)

### 5. Cache de specs no state file

Em `./_LLM/intake/<slug>.md`, adicione seção:

```markdown
### P9 specs gerados

| Task | spec_id    | path                                        | status |
|------|------------|---------------------------------------------|--------|
| T03  | SPEC-001   | _LLM/specs/SPEC-001-validate-credit.md      | draft  |
| T04  | SPEC-002   | _LLM/specs/SPEC-002-export-report-func.md   | draft  |
```

Tasks com `spec_required: false` não aparecem na tabela.

### 6. Audit invocation

Log no state file `### Auditoria`:

```
- <ts> · skill `pp-spec-authoring` invocada para T03..T04 · gerou SPEC-001, SPEC-002
```

## Framework default por task.type (para o `Test scenarios` table)

| task.type             | Framework default                                      |
|-----------------------|--------------------------------------------------------|
| `plugin-cs`, `custom-api`, `cwa` | xUnit + FakeXrmEasy                          |
| `pcf`                 | Jest + React Testing Library                          |
| `azure-func`          | xUnit (Functions Worker SDK) + integration via `func start` |
| `logic-app`           | Test plan em `./tests/logicapps/<name>.test.md` (Microsoft não tem framework formal) |
| `automate-flow`       | Test plan em `./tests/flows/<name>.test.md` + Playwright quando há UI                      |
| `desktop-flow`        | Test plan em `./tests/desktop-flows/<name>.test.md` (manual reproducer) |
| `canvas`, `custom-page` | Playwright E2E (POM dos Power Platform samples)     |
| `model-driven`, `form` | Playwright E2E (POM dos Power Platform samples)      |
| `dataverse-schema`    | xUnit (verifica metadata via FakeXrmEasy after `pac modelbuilder build`) |
| `code-app`            | Vitest/Jest + React Testing Library (unit) + Playwright E2E             |
| `virtual-table`       | xUnit + FakeXrmEasy (custom data provider plugins)                      |
| `copilot-agent`, `declarative-agent`, `api-plugin`, `agent-flow` | Test plan documentado (Microsoft não tem framework) |
| `power-pages`           | Playwright E2E contra portal autenticado (smoke pós-`pac pages upload`) |
| `power-bi`, `dax`     | DAX Studio test queries + Tabular Editor BPA scripts  |
| `spfx`, `sp-page`     | Jest + SP unit test mocks                             |

Se `task.type` não está nesta tabela, use `task.type`-specific common sense ou consulte skill `pp-tdd`.

## Schema validation (referência para `/pp-validate`)

Frontmatter regras canônicas:

- `spec_id`: regex `^SPEC-\d{3}$`
- `task_id`: regex `^T\d{2}$`
- `task_external_id`: string não-vazia (ID do card no tracker)
- `task_type`: ∈ lista canônica de task.types do orchestrator — ver Delegation Matrix em `agents/pp-orchestrator.md` (source-of-truth)
- `status`: ∈ `{draft, approved, implemented, deprecated}`
- `created`: date `YYYY-MM-DD`
- `demand_slug`: kebab-case

Body regras:

- Seção `## Acceptance criteria` obrigatória com ≥ 1 `**ACn**` bullet
- Seção `## Test scenarios` obrigatória com tabela contendo header `| Ref | Test name | Framework | Notes |` (ordem flexível) e ≥ 1 row
- Toda `ACn` mencionada na seção `## Acceptance criteria` deve aparecer no `Ref` da `Test scenarios` table (ou ser flaggada como uncovered)

## Anti-patterns a evitar

1. **Prosa em vez de critério executável** — "Plugin deve validar credit limit corretamente" não é AC. AC tem condição (`Quando X`) + comportamento esperado (`então Y`).
2. **AC sem test scenario mapeado** — vira documento morto. Test gate retorna `fail` se algum AC não tem teste mapeado.
3. **Reusar `spec_id`** — numeração é append-only. Task cancelada → status `deprecated`, não delete + reuso.
4. **Spec editada por specialist executor** — owner é orchestrator. Hook `delegation-warn` flagga.
5. **Specs em pasta diferente** — sempre `./_LLM/specs/`. Não criar `./specs/` ou `./docs/specs/`.
6. **Generic `Test scenarios` com test name vazio** — test name proposto é crítico pro test gate validar correspondência.

## Exemplos completos

- `skills/pp-spec-authoring/examples/SPEC-001-plugin-cs-example.md` — plugin C# Dataverse
- `skills/pp-spec-authoring/examples/SPEC-002-azure-func-example.md` — Azure Function HTTP trigger

## Integração com test gate

Quando `pp-test-engineer` é invocado para uma task com SPEC existente:

1. Read `./_LLM/specs/SPEC-NNN-<task-slug>.md` matching `spec_id` declarado no input.
2. Parse YAML frontmatter (`spec_id`, `status`, `task_type`).
3. Parse seção `## Acceptance criteria` → lista de AC IDs (`AC1`, `AC2`, ...).
4. Parse seção `## Test scenarios` → mapa `AC → test_name`.
5. Após rodar suite, para cada AC:
   - Procure test name correspondente nos test results (`.trx` / `jest-results.json` / `test-results.xml`).
   - Marque como coberto se test name existe E passou.
   - Marque como `uncovered` se test name não existe nos results OU teste falhou.
6. Inclua `spec_coverage` no JSON return:

```json
{
  "spec_id": "SPEC-001",
  "spec_coverage": {
    "acceptance_criteria_total": 4,
    "acceptance_criteria_covered": 3,
    "uncovered": [{ "ac": "AC3", "reason": "no test mapped" }]
  }
}
```

7. Regra de verdict:
   - `pass` requer `spec_coverage.acceptance_criteria_covered == acceptance_criteria_total` (todos AC cobertos E passando) **E** thresholds de coverage padrão (≥ 80% por arquivo).
   - `fail` se algum AC tem teste mapeado mas falhou, OU se algum AC não tem teste mapeado (uncovered não-vazio).
   - `blocked` se spec referenciada (`spec_id` no input) mas arquivo não existe.
   - `warning` mantém critério atual (coverage 70-79%) — não afeta spec_coverage.

8. Após approve, transition `status: approved → implemented` no frontmatter da spec (orchestrator faz isso quando recebe verdict `pass` do test-engineer).

## Drift detection (PR futuro, não desta versão)

Em versões futuras, `work-tracker-engineer` SYNC mode compara `spec.AC` vs `card.acceptanceCriteria` no tracker e flagga divergência. Por enquanto, manter spec local como source of truth e sincronizar manualmente se card é editado no ADO.

## Referência

- `agents/pp-orchestrator.md` — fase P9 ARTIFACTS_GEN + File Ownership Matrix
- `agents/pp-test-engineer.md` — workflow de consumo de spec
- `commands/pp-validate.md` — check 9 (Spec frontmatter validation)
- `hooks/delegation-warn.ps1` — regex `^./_LLM/specs/SPEC-` → owner pp-orchestrator
- `CLAUDE.md` — seção "Spec-Driven Discipline"
