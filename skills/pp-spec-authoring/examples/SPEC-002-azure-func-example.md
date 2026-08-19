---
spec_id: SPEC-002
task_id: T04
task_external_id: AB#1235
task_type: azure-func
status: draft
created: 2026-05-12
demand_slug: acme-credit-validator
---

## Inputs

- **HTTP trigger**: `POST /api/credit/validate`
- **Request body** (JSON): `{ "accountId": "<guid>", "creditLimit": <decimal> }`
  - `accountId`: GUID válido, mandatory
  - `creditLimit`: decimal ≥ 0, mandatory
- **Auth**: Function key (`x-functions-key` header) — Easy Auth não habilitado, função consumida internamente por plugin Dataverse via `IOrganizationService.Execute` chaining HTTP request
- **Identity**: Managed Identity assigned ao Function App; usa `DefaultAzureCredential` para acessar Key Vault (`acme-kv-prd`) e ler `Dataverse:ConnectionString`

## Outputs

- **Response 200**: `{ "valid": true, "adjustedCreditLimit": <decimal>, "reason": "<string|null>" }`
- **Response 400**: `{ "error": "<message>" }` quando payload inválido (missing field, formato errado)
- **Response 401**: quando `x-functions-key` ausente ou inválido (Azure Functions auth nativo)
- **Response 500**: `{ "error": "Internal error", "correlationId": "<guid>" }` para qualquer exceção não-tratada; detalhe vai pro App Insights
- **Side effect em App Insights**: dependency call para Dataverse (`Microsoft.ApplicationInsights.DependencyTrackingTelemetryModule`); custom event `CreditValidated` com properties `accountId`, `originalLimit`, `adjustedLimit`

## Acceptance criteria

- **AC1** Quando request body é válido e `creditLimit >= 0 AND <= 1.000.000`, response 200 com `valid: true`, `adjustedCreditLimit == creditLimit`, `reason: null`
- **AC2** Quando `creditLimit > 1.000.000`, response 200 com `valid: true`, `adjustedCreditLimit: 1000000`, `reason: "Capped to maximum"`
- **AC3** Quando `creditLimit < 0`, response 400 com `error: "Credit limit cannot be negative"`
- **AC4** Quando `accountId` ausente ou não-GUID, response 400 com `error: "Invalid accountId"`
- **AC5** Quando header `x-functions-key` ausente, response 401 (handled by Azure Functions runtime, não pela function code)
- **AC6** Function loga custom event `CreditValidated` no App Insights com properties corretos em todos os cenários 200

## Edge cases

- **EC1** Request body vazio (`Content-Length: 0`) → response 400 com `error: "Request body required"`
- **EC2** Request body com JSON malformado → response 400 com `error: "Invalid JSON"`
- **EC3** `creditLimit` como string (ex: `"100"` em vez de `100`) → response 400 (strict deserialization)
- **EC4** `accountId` é GUID válido mas account não existe no Dataverse → response 200 com `valid: true` (function não consulta DB; só valida shape)
- **EC5** Cold start (Function App após idle) → primeira request pode levar 5-10s; subsequentes < 200ms (asserção em integration test)

## Test scenarios (AC ↔ test mapping)

| Ref | Test name                                                  | Framework                          | Notes                                  |
|-----|------------------------------------------------------------|------------------------------------|----------------------------------------|
| AC1 | `Should_Return_200_When_CreditLimit_Valid`                 | xUnit (Functions Worker SDK)       | unit; mock HttpRequestData             |
| AC2 | `Should_Cap_When_CreditLimit_Above_Million`                | xUnit (Functions Worker SDK)       | unit                                   |
| AC3 | `Should_Return_400_When_CreditLimit_Negative`              | xUnit (Functions Worker SDK)       | unit                                   |
| AC4 | `Should_Return_400_When_AccountId_Missing`                 | xUnit (Functions Worker SDK)       | unit                                   |
| AC4 | `Should_Return_400_When_AccountId_Not_Guid`                | xUnit (Functions Worker SDK)       | unit                                   |
| AC5 | `Should_Return_401_Without_FunctionKey`                    | integration (`func start` + curl)  | integration; testa runtime auth        |
| AC6 | `Should_Log_CustomEvent_On_Validation`                     | xUnit (Functions Worker SDK)       | mock ILogger; assert log entry         |
| EC1 | `Should_Return_400_When_Body_Empty`                        | xUnit (Functions Worker SDK)       | unit                                   |
| EC2 | `Should_Return_400_When_Body_Malformed_Json`               | xUnit (Functions Worker SDK)       | unit                                   |
| EC3 | `Should_Return_400_When_CreditLimit_String_Type`           | xUnit (Functions Worker SDK)       | strict deserialization                 |
| EC4 | `Should_Return_200_When_AccountId_Not_Found_In_Dataverse`  | xUnit (Functions Worker SDK)       | unit; function não consulta DB         |

## Non-goals

- **NÃO** consulta Dataverse para verificar se `accountId` existe. Function só valida shape do payload. Validação cross-entity fica no plugin C# (SPEC-001).
- **NÃO** implementa rate limiting / throttling. Confia no consumer (plugin) que chama em volume controlado. APIM seria layer separada.
- **NÃO** cache de resultados. Cada request faz validação fresh (idempotente e barato).
- **NÃO** retorna sugestões de credit limit alternativo. Só valida o input recebido.
- **NÃO** suporta batch (`POST /api/credit/validate-batch`). Single-account por request.

## Referências

- ADR-007: HTTP function vs queue-trigger choice — escolhido HTTP para baixa latência (consumido em plugin sync)
- ADR-012: Managed Identity + Key Vault para connection string Dataverse
- Skill `azure-integration-patterns`: HTTP function structure, error handling, App Insights integration
- Skill `secrets-management-patterns`: Key Vault refs via Managed Identity, `DefaultAzureCredential`
- Skill `playwright-e2e-patterns` (não diretamente — E2E de app Power Platform, não Functions; mencionado por contraste)
