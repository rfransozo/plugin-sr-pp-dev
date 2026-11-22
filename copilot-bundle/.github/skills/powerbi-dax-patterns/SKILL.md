---
name: powerbi-dax-patterns
description: Power BI DAX + Power Query M + semantic model + RLS/OLS — measures, time intelligence, context transition, star schema, query folding, projeto PBIP (modelo TMDL + relatório PBIR) e como dividir o trabalho com o plugin oficial powerbi-authoring da Microsoft (Modeling MCP, report CLI).
---

> Derivado de `skills/powerbi-dax-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power BI / DAX Patterns

## Star schema (regra #1)

Fact ↔ multiple Dimensions. Evite snowflakes.

| Bom | Ruim |
|-----|------|
| Sales (fact) ←→ Customer (dim) | Sales → Customer → Country (snowflake) |
| Date table marcada como Date | Sem Date table |
| One direction filter (1:N) | Bidirectional everywhere |

Mark date table: model view → table → "Mark as date table".

## DAX — context

Two contexts: **row** (during iteration) and **filter** (active filters).

`CALCULATE` modifies filter context. `SUMX` creates row context that **doesn't auto-promote** to filter unless you use `CALCULATE` inside.

**Trap (context transition):**
```dax
Customer Sales =
SUMX(
    Customer,
    [Total Sales]    -- [Total Sales] auto-CALCULATE → row promoted to filter
)
```
Slow + sometimes wrong. Prefer:
```dax
Customer Sales =
SUMX(
    VALUES( Customer[CustomerKey] ),
    CALCULATE( SUM( Sales[Amount] ) )
)
```

## Measure patterns

### Simple

```dax
Total Sales = SUM( Sales[Amount] )
```

### Filtered total

```dax
Active Sales =
CALCULATE(
    [Total Sales],
    Sales[Status] = "Active"
)
```

### Time intelligence

```dax
Sales YTD = CALCULATE( [Total Sales], DATESYTD( 'Date'[Date] ) )

Sales LY = CALCULATE( [Total Sales], SAMEPERIODLASTYEAR( 'Date'[Date] ) )

Sales YoY % = DIVIDE( [Total Sales] - [Sales LY], [Sales LY] )
```

### Variables for clarity + perf

```dax
High Value Customers =
VAR Threshold = 100000
VAR HighCust =
    FILTER(
        VALUES( Customer[CustomerKey] ),
        CALCULATE( SUM( Sales[Amount] ) ) > Threshold
    )
RETURN
    COUNTROWS( HighCust )
```

## Power Query M

### Query folding

Push transformations to source. View Native Query (right-click step) confirms folding.

| Folds (good) | Doesn't fold (bad) |
|--------------|---------------------|
| Filter rows on column | Filter via custom function |
| Select columns | Add Index column (most cases) |
| Group by, aggregate | Pivot non-foldable column |
| Merge tables (joins) | List.Generate |

### Privacy levels

| Level | Effect |
|-------|--------|
| Private | Cannot transfer to other sources |
| Organizational | Can mix with same-tenant data |
| Public | Free mixing |

`Formula.Firewall` errors → privacy mismatch. Verify all sources.

### Parameters

```m
let
    EnvUrl = #"EnvironmentUrl",     // parameter, not literal
    Source = OData.Feed( EnvUrl & "/api/data/v9.2/accounts" )
in
    Source
```

## RLS / OLS

### RLS (Row-Level Security)

Define roles in Power BI Desktop → Modeling → Manage roles:

```dax
[Region] = USERPRINCIPALNAME()
```

Users assigned to role only see rows matching the filter.

### OLS (Object-Level Security)

Hide columns/tables based on role. Configure via Tabular Editor (free alternative to direct API).

## Semantic model — Direct Lake (Fabric)

Conditions:
- Source = Lakehouse / Warehouse in Fabric
- Single mode (no mix Direct Lake + Import)
- Within row + size limits per SKU

If exceeded, falls back to DirectQuery — silently. Monitor via "Storage mode by table".

## Projeto PBIP — o formato de trabalho

Salvar como **Power BI Project** (`.pbip`, em *File → Save as*) transforma o `.pbix` binário em texto versionável:

| Camada | Pasta | Formato |
|---|---|---|
| Modelo semântico | `<nome>.SemanticModel/definition/` | **TMDL** — tabelas, colunas, measures, relacionamentos, RLS |
| Relatório | `<nome>.Report/definition/` | **PBIR** — `report.json`, `pages/<id>/page.json`, `visuals/<id>/visual.json` |
| Ponte | `<nome>.Report/definition.pbir` | aponta o relatório para o modelo |

É **uma vez por relatório** e é pré-requisito de tudo abaixo — inclusive do review via `git diff`. Os dois diretórios são do `powerbi-dax-engineer` (File Ownership Matrix do orchestrator e `hooks/delegation-warn.ps1`).

## Ecossistema oficial — plugin `powerbi-authoring`

A Microsoft publica, no marketplace `fabric-collection` do repo `microsoft/skills-for-fabric` (MIT), o plugin **`powerbi-authoring`**:

```
/plugin marketplace add microsoft/skills-for-fabric
/plugin install powerbi-authoring@fabric-collection
```

Ele traz duas skills — `powerbi-authoring/semantic-model-authoring` (modelo: criar, modificar, field parameters, otimizar DAX, BPA, exportar para PBIP, deploy e refresh no Fabric) e `powerbi-authoring/powerbi-report-cli` (relatório: planejar, editar PBIR, preview com screenshot, publicar, rebind) — e o servidor MCP **`powerbi-modeling-mcp`**, que edita o modelo **contra o engine**, não como texto. O lado de relatório pede duas CLIs globais (`@microsoft/powerbi-desktop-bridge-cli` e `@microsoft/powerbi-report-authoring-cli`).

**Pré-requisitos**: Windows (alinhado a este plugin), Node 22+, Power BI Desktop com o relatório **salvo como PBIP**, e acesso de ferramentas externas habilitado no Desktop.

### Divisão de trabalho

| Quem | O quê |
|---|---|
| `powerbi-authoring` (deles) | **Ferramenta**: o MCP `powerbi-modeling-mcp` que edita o modelo contra o engine; autoria de PBIR, preview e publicação no Fabric pela `powerbi-authoring/powerbi-report-cli` |
| `powerbi-dax-engineer` (nosso) | **Usa o MCP deles no modelo** e é dono do review: qualidade de DAX/M, star schema, RLS/OLS, LGPD; spec, gate, tracker e ADR |

Editar `.tmdl` à mão continua funcionando, mas o MCP valida contra o engine — erro de sintaxe ou referência quebrada aparece na hora, não no próximo refresh. Com o plugin oficial instalado, **prefira-o para escrever** e use este plugin para o que vem antes e depois da escrita.

As regras de segurança que a Microsoft recomenda para esse fluxo — commit antes de cada escrita, aprovar cada mudança — já são disciplina deste plugin (delegação com handoff, spec, gate).

### Como o nosso agent chama o MCP deles

Tool de servidor bundlado por plugin tem nome escopado: `mcp__plugin_<plugin>_<servidor>__<tool>`. É essa a forma que a doc do Claude Code manda usar no `tools:` de subagent — o nome curto não resolve. O `powerbi-dax-engineer` lista o servidor inteiro, `mcp__plugin_powerbi-authoring_powerbi-modeling-mcp__*`; o wildcard é deliberado, porque a Microsoft não fixa nomes de tool e as permissões do Claude Code continuam pedindo aprovação por chamada.

Sem o plugin instalado, essa entrada simplesmente não resolve e o agent sobe sem ela — volta a editar TMDL, como antes.

**Regra de coordenação, a mais importante**: com o MCP conectado, **o modelo vivo é a fonte de verdade e o TMDL em disco está desatualizado**. Leia e escreva só pelo MCP; no fim, serialize de volta para `<nome>.SemanticModel/definition`. Editar o `.tmdl` à mão enquanto o MCP segura o modelo gera dessincronia — e o próximo save de um dos dois apaga o trabalho do outro.

## Anti-Patterns

- `FILTER( Table, ... )` em vez de filtro de coluna direto: `CALCULATE([m], Table[Col] = "X")` é mais rápido
- Calculated columns onde measures bastam: bloat
- Bidirectional relationships everywhere: ambiguity
- Auto date/time enabled in production: hidden tables que bagunçam o model
- DAX measure sem nome de display ou category folder
- Versionar `.pbix` binário quando dá para salvar como PBIP: o review vira "confie em mim"
- Reimplementar autoria de PBIR à mão quando o `powerbi-authoring` está instalado
