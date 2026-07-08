---
name: powerbi-dax-patterns
description: Power BI DAX + Power Query M + semantic model + RLS/OLS — measures, time intelligence, context transition, star schema, query folding.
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

## Anti-Patterns

- `FILTER( Table, ... )` em vez de filtro de coluna direto: `CALCULATE([m], Table[Col] = "X")` é mais rápido
- Calculated columns onde measures bastam: bloat
- Bidirectional relationships everywhere: ambiguity
- Auto date/time enabled in production: hidden tables que bagunçam o model
- DAX measure sem nome de display ou category folder
