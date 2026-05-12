---
spec_id: SPEC-NNN
task_id: T0N
task_external_id: <ID do card no tracker>
task_type: <plugin-cs | custom-api | cwa | pcf | azure-func | logic-app | automate-flow | desktop-flow | copilot-agent | declarative-agent | api-plugin | mcp-bridge | dataverse-schema>
status: draft
created: YYYY-MM-DD
demand_slug: <demand-slug-kebab-case>
---

## Inputs

- **<param name>** (<type>, mandatory|optional): <fonte / shape / validações>
- **Trigger**: <event / route / message / schedule>
- **User context**: <Application User / Service Principal / delegated user>

## Outputs

- **<saída>**: <tipo / shape / side effect>
- **Side effect em <Dataverse table | Azure resource | M365 service>**: <descrição>
- **Audit/log**: <trace / Application Insights / Log Analytics>

## Acceptance criteria

- **AC1** Quando <condição>, <comportamento esperado>
- **AC2** Quando <condição>, <comportamento esperado>
- **AC3** ...

## Edge cases

- **EC1** <input limite ou cenário não-óbvio> → <comportamento esperado>
- **EC2** ...

## Test scenarios (AC ↔ test mapping)

| Ref | Test name                              | Framework               | Notes              |
|-----|----------------------------------------|-------------------------|--------------------|
| AC1 | `Should_<X>_When_<Y>`                  | <xUnit/FakeXrm / Jest / Test Engine> | happy path  |
| AC2 | `Should_<X>_When_<Y>`                  |                         |                    |
| EC1 | `Should_<X>_When_<Y>`                  |                         | guard              |

## Non-goals

- **NÃO** <coisa que poderia ser confundida com escopo, mas não é>
- **NÃO** <fronteira explícita>

## Referências

- ADR-NNN: <título da decisão arquitetural aplicável>
- Skill `<skill-name>`: <pattern utilizado>
