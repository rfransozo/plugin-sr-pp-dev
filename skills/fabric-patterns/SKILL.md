---
name: fabric-patterns
description: Microsoft Fabric — medallion architecture, Lakehouse vs Warehouse, OneLake shortcuts, Direct Lake, KQL, Data Activator, Pipelines vs Dataflows Gen2.
origin: Plugin Sr PP Dev
---

# Microsoft Fabric Patterns

## Medallion Architecture

| Layer | Purpose | Format |
|-------|---------|--------|
| **Bronze** | Raw landing, append-only, audit metadata | Delta Parquet |
| **Silver** | Cleansed, conformed, deduplicated | Delta Parquet |
| **Gold** | Business-ready, aggregations, semantic | Delta + semantic model |

Cada layer pode ser Lakehouse separado, ou tabelas no mesmo Lakehouse com naming convention (`bronze_orders`, `silver_orders`, `gold_orders_daily`).

## Lakehouse vs Warehouse

| Lakehouse | Warehouse |
|-----------|-----------|
| Files + Tables (Delta) | Pure SQL (T-SQL) |
| Spark + SQL endpoint | T-SQL only |
| Schema-on-read flexível | Schema-on-write rígido |
| Boa para data engineering | Boa para BI tradicional + cross-Lakehouse query |

Pode ter ambos no mesmo workspace. Cross-query via "OneLake shortcuts".

## OneLake Shortcuts

Atalho para data em outro Lakehouse, ADLS Gen2, S3, ou Dataverse — sem cópia.

```
Lakehouse → New shortcut → ADLS Gen2 / S3 / Dataverse / Internal
```

Útil para:
- Compartilhar dados entre workspaces
- Acessar Dataverse sem ETL
- Federar S3/ADLS

## Direct Lake

Modo de semantic model que lê diretamente de Delta Parquet (no copy). Performance ≈ Import sem refresh.

Limites (Fabric SKU dependente):
- F2: 0.5GB compressed model
- F64: 25GB
- Fallback automático para DirectQuery se exceder

**Não use Direct Lake** se: misturar Lakehouse + Warehouse, transformações complexas no semantic model, cross-database joins frequentes.

## Link to Fabric (from Dataverse)

**Link to Fabric** expõe dados do Dataverse no OneLake **zero-copy** (sem ETL), prontos pra Direct Lake / SQL / notebooks. Substitui o antigo Azure Synapse Link para a maioria dos cenários analíticos.

- **Zero-copy**: dados não são duplicados; o Fabric lê o storage do Dataverse via shortcut gerenciado.
- **Fast Fabric**: sincronização near-real-time (tipicamente < 15 min) — bom pra dashboards quase-ao-vivo.
- **Manage Tables**: escolha granular de quais tabelas Dataverse expor (evita expor o tenant inteiro).
- Habilitado no Power Apps maker portal → Analyze → Link to Microsoft Fabric.
- **Synapse Link = legacy** para analytics — prefira Link to Fabric em projetos novos (ver `pp-migration-patterns`).
- Consuma via Direct Lake (semantic model) pra BI sem refresh, ou notebooks/SQL endpoint pra exploração.

## Notebooks

PySpark default. Suporte a:
- `%%sql` (Spark SQL)
- `%%pyspark` (default)
- `%%scala`, `%%csharp`, `%%sparkr`

### Boilerplate ingest bronze

```python
from pyspark.sql.functions import current_timestamp, lit

# Source-controlled parameter
notebookutils.runtime.context  # informações do run

source = (
    spark.read.format("csv")
    .option("header", "true")
    .option("inferSchema", "true")
    .load("Files/landing/orders/*.csv")
)

bronze = (
    source
    .withColumn("_ingested_at", current_timestamp())
    .withColumn("_source_file", lit("orders.csv"))
)

bronze.write.format("delta").mode("append").saveAsTable("bronze_orders")
```

### Merge silver

```python
from delta.tables import DeltaTable

silver = DeltaTable.forName(spark, "silver_orders")
(
    silver.alias("s")
    .merge(bronze.alias("b"), "s.order_id = b.order_id")
    .whenMatchedUpdate(set={"status": "b.status", "updated_at": "b._ingested_at"})
    .whenNotMatchedInsertAll()
    .execute()
)
```

### Optimize / Vacuum

```python
spark.sql("OPTIMIZE bronze_orders ZORDER BY (region, order_date)")
spark.sql("VACUUM bronze_orders RETAIN 168 HOURS")  # min 168h (7 dias)
```

## Real-Time Intelligence (KQL)

Eventstream → KQL Database → KQL Queryset.

```kql
Orders
| where _ingested_at > ago(7d)
| summarize TotalRevenue = sum(amount), Count = count() by Region, bin(_ingested_at, 1d)
| render columnchart
```

## Data Activator

Trigger condicional em fluxos de dados. Use para alertas (e.g., "Se temperatura > 80, criar incidente em ServiceNow").

Configurar reflexes em Eventstream → Data Activator pane.

## Pipelines vs Dataflows Gen2

| Pipelines | Dataflows Gen2 |
|-----------|----------------|
| Orquestração (Copy + Notebook + Stored Proc) | Transformação Power Query M |
| Better for: ELT moves, conditional flows | Better for: declarative transformations |
| Mais barato em scale | Mais user-friendly |

## Fabric MCP — local vs remoto

| Servidor | Onde roda | Quando |
|---|---|---|
| **Fabric MCP (local)**, `@microsoft/fabric-mcp` | Máquina do dev, via `npx` | Desenvolvimento: docs offline de API/definição de item + operações em workspace, OneLake e Data Factory. **Bundled neste plugin** como servidor `fabric` |
| **Fabric Core MCP (remoto)** | Hospedado pela Microsoft | Gerenciar workspaces/itens sem instalar nada — exige cliente com Streamable HTTP + login Entra |
| Data Warehouse, Eventhouse, Activator, Fabric IQ, Power BI Authoring (remotos) | Hospedados | Cada um para seu workload; Fabric IQ é o que aparece na galeria MCP do Copilot Studio |

O local tem `--read-only` e `--namespace <toolset>` para reduzir a superfície. Ele **não gera audit log do Fabric** — quem opera precisa registrar o que fez.

## Anti-Patterns

- Sem partitioning em tabelas >100GB → query scan full
- Small files (milhares de Parquets <1MB) → roda OPTIMIZE
- Mistura Lakehouse + Warehouse no mesmo Direct Lake semantic model
- VACUUM <168h (Delta protocol; quebra time travel)
- Hardcoded workspace IDs em notebooks (parametrize via notebookutils)
- KQL `take` em vez de `top` (random vs ordenado)
