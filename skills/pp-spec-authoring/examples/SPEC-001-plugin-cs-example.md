---
spec_id: SPEC-001
task_id: T03
task_external_id: AB#1234
task_type: plugin-cs
status: draft
created: 2026-05-12
demand_slug: acme-credit-validator
---

## Inputs

- **Target** (Entity, mandatory): `account` com `name` (string, max 160), `creditlimit` (decimal, optional), `parentaccountid` (lookup → `account`, optional)
- **PreImage** (Entity, mandatory em Update): mesmo schema do Target — usado para detectar delta de `creditlimit`
- **Trigger**: Pre-Operation stage (20), Sync, Create + Update do `account`
- **User context**: Calling user via `IPluginExecutionContext.UserId` — pode ser Application User `acme-deploy-sp` ou usuário delegado

## Outputs

- **Side effect**: `creditlimit` é validado e ajustado in-place:
  - `< 0` → `InvalidPluginExecutionException` com mensagem `"Credit limit cannot be negative"` (rolls back transaction)
  - `> 1.000.000` → cap em `1.000.000`, escreve trace `"Credit limit capped to maximum"` via `ITracingService`
  - `null` em Update → mantém valor da PreImage (no-op)
- **Audit**: `account.statecode` permanece inalterado; nenhum outro campo é modificado
- **Return**: void (plugin sync stage 20 não retorna valor)

## Acceptance criteria

- **AC1** Quando `creditlimit < 0` no Target (Create ou Update), plugin lança `InvalidPluginExecutionException` com mensagem exata `"Credit limit cannot be negative"`
- **AC2** Quando `creditlimit > 1.000.000`, plugin ajusta `Target["creditlimit"] = 1.000.000m` e grava trace `"Credit limit capped to maximum"`
- **AC3** Quando `creditlimit` é null no Update e PreImage tem valor válido, plugin não altera o Target (PreImage value preserved via Dataverse merge default)
- **AC4** Plugin respeita Field-Level Security: se calling user não tem permissão de escrita em `account.creditlimit`, Dataverse já bloqueia antes do plugin — plugin não tenta bypass via `IOrganizationService` impersonation
- **AC5** Quando `Target` não é entidade `account`, plugin retorna early sem tocar em nada (logical name guard)

## Edge cases

- **EC1** `Target` ausente do `InputParameters` → plugin retorna early silenciosamente (não exceção)
- **EC2** `creditlimit` igual a `decimal.MinValue` ou `decimal.MaxValue` → tratado como inválido com mensagem específica (`"Credit limit out of allowed range"`)
- **EC3** Plugin re-trigger por update de outro plugin → guard via `IPluginExecutionContext.Depth > 1` retorna early (evita loop infinito)
- **EC4** `creditlimit` exatamente igual a `0` → permitido (zero é valor válido, distinto de null e negativo)
- **EC5** `creditlimit` exatamente igual a `1.000.000` → permitido sem cap (boundary inclusiva)

## Test scenarios (AC ↔ test mapping)

| Ref | Test name                                                | Framework        | Notes                                  |
|-----|----------------------------------------------------------|------------------|----------------------------------------|
| AC1 | `Should_Throw_When_CreditLimit_Negative_OnCreate`        | xUnit/FakeXrm    | happy fail path, Create stage          |
| AC1 | `Should_Throw_When_CreditLimit_Negative_OnUpdate`        | xUnit/FakeXrm    | happy fail path, Update stage          |
| AC2 | `Should_Cap_When_CreditLimit_Above_Million`              | xUnit/FakeXrm    | trace mock + assertion of Target value |
| AC3 | `Should_Keep_PreImage_When_CreditLimit_Null_Update`      | xUnit/FakeXrm    | image setup + delta assertion          |
| AC4 | `Should_Not_Bypass_FLS_With_Service_Impersonation`       | xUnit/FakeXrm    | impersonation guard                    |
| AC5 | `Should_NoOp_When_Target_Not_Account`                    | xUnit/FakeXrm    | logical name guard                     |
| EC1 | `Should_NoOp_When_Target_Missing_From_InputParameters`   | xUnit/FakeXrm    | early return guard                     |
| EC2 | `Should_Reject_When_CreditLimit_Decimal_MinMax`          | xUnit/FakeXrm    | boundary inválida                      |
| EC3 | `Should_Not_ReTrigger_When_Depth_Above_One`              | xUnit/FakeXrm    | infinite loop guard                    |
| EC4 | `Should_Allow_When_CreditLimit_Zero`                     | xUnit/FakeXrm    | boundary válida                        |
| EC5 | `Should_Allow_When_CreditLimit_Equals_Million`           | xUnit/FakeXrm    | boundary válida (inclusiva)            |

## Non-goals

- **NÃO** valida `creditlimit` em entidades filhas (`contact.creditlimit`, `opportunity.estimatedvalue`) — escopo é só `account`. Se precisar, abre task separada.
- **NÃO** envia notificação (email/Teams/comment no card) quando ajusta. Auditoria via `ITracingService` é suficiente para troubleshooting.
- **NÃO** integra com sistema externo de crédito (Serasa, SPC, Boa Vista). Esta é uma regra de negócio local; integração externa fica para outra demanda.
- **NÃO** suporta multi-currency conversion. Assume que todos os valores estão na currency default do tenant; valores em USD/EUR não são convertidos antes de validar.
- **NÃO** persiste histórico de ajustes (audit table separada). Audit Dataverse OOB já registra a mudança no `creditlimit`.

## Referências

- ADR-005: Plugin sync stage (Pre-Operation 20) vs async stage choice — escolhido sync porque queremos rollback transacional em caso de inválido
- ADR-009: Application User `acme-deploy-sp` é o user padrão para deploy e plugin registration
- Skill `dataverse-patterns`: FakeXrmEasy setup, PreImage/PostImage code patterns, ExecutePluginWith helper
- Skill `pp-tdd`: RED → GREEN → REFACTOR para plugin C#
- Skill `dataverse-auth-patterns`: FLS e impersonation guidelines
