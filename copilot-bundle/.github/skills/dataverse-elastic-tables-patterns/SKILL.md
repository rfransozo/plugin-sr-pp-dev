---
name: dataverse-elastic-tables-patterns
description: Elastic Tables (NoSQL) no Dataverse — quando usar vs standard tables, partitionId pattern, TTL, upsert sem ETag, limitações de relacionamentos e queries FetchXML/OData. Para cenários de alto volume (IoT, logs, audit trail).
---

> Derivado de `skills/dataverse-elastic-tables-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Dataverse Elastic Tables Patterns

Elastic Tables são tabelas Cosmos DB-backed dentro do Dataverse. Otimizadas para alto throughput de write e read por chave; **não substituem standard tables** — coexistem.

## When to Activate

- Volume esperado >1M rows/mês com pouca query complexa
- IoT telemetry, audit logs, click tracking, transient data com TTL
- Cenários onde standard table teria custo de capacity proibitivo
- Decisão entre standard vs elastic numa nova feature

## Quando usar Elastic vs Standard

| Caso | Use |
|------|-----|
| Master data (accounts, contacts, products) | Standard |
| Transações com workflow / approval | Standard |
| IoT telemetry, sensor readings | Elastic |
| Audit log, change feed | Elastic |
| Click tracking, page views | Elastic |
| Session data, transient cache | Elastic (com TTL) |
| Relatórios com $filter complexo, joins via $expand | Standard |
| Lookups simples por ID/partition | Elastic |

## Core Principles

### 1. Partition key é OBRIGATÓRIO

Toda elastic table precisa de **partition key** (atributo `partitionid` ou custom). Determina como Cosmos distribui rows.

| Strategy | Quando |
|----------|--------|
| `partitionid` = customer/tenant ID | Multi-tenant; queries por cliente são frequentes |
| `partitionid` = device ID | IoT scenarios |
| `partitionid` = date bucket (YYYY-MM) | Time-series com retention por mês |
| `partitionid` = userid | Per-user activity log |

**Anti-pattern**: partition key com cardinalidade baixa (ex: `country` com 5 valores) → hot partitions → 429.

### 2. TTL nativo

Elastic Tables suportam **Time-To-Live** automático. Coluna `ttlinseconds` (int): rows expiram após N segundos da última modificação.

```csharp
var log = new Entity("acme_telemetrylog");
log["partitionid"] = deviceId;
log["acme_payload"] = json;
log["ttlinseconds"] = 60 * 60 * 24 * 30;  // 30 dias
service.Create(log);
```

Use para audit logs / IoT telemetry com retention requirement. Substitui job de cleanup periódico.

### 3. Upsert sem ETag

Elastic suporta **upsert nativo** (PATCH com `If-None-Match: *` ou via SDK):

```csharp
var record = new Entity("acme_session", "partitionid,acme_sessionkey", partitionId, sessionKey);
record["acme_payload"] = newPayload;
service.Update(record);  // upsert: cria se não existe
```

Standard tables exigem read-then-write para idempotência; elastic faz num round-trip.

### 4. Query patterns

| Operação | Performance |
|----------|-------------|
| Get by ID + partition | <10ms (partition routed) |
| Get by ID sem partition | Cross-partition fan-out (custoso) |
| `$filter=createdon gt X` no partition | OK |
| `$filter` cross-partition + `$orderby` | Lento; pode dar 429 |
| `$expand` para related table standard | **Não suportado** |
| Joins via FetchXML link-entity | **Não suportado** |

```csharp
// BOM — query por partition + secondary key
var query = new QueryExpression("acme_telemetry") {
    ColumnSet = new ColumnSet("acme_value", "createdon"),
    Criteria = {
        Conditions = {
            new ConditionExpression("partitionid", ConditionOperator.Equal, deviceId),
            new ConditionExpression("createdon", ConditionOperator.GreaterEqual, since)
        }
    },
    TopCount = 1000
};

// RUIM — sem partition filter
var query = new QueryExpression("acme_telemetry") {
    Criteria = { Conditions = { new ConditionExpression("acme_value", ConditionOperator.GreaterThan, 100) } }
};
// ↑ varre TODAS as partitions; 429 garantido em alta carga
```

### 5. Limitações vs standard tables

| Feature | Elastic | Standard |
|---------|---------|----------|
| Plugins (Pre/Post) | ✅ Suportados (alguns stages) | ✅ |
| Cloud Flows trigger (When row added/modified) | ✅ Limitado (sem filter complexo) | ✅ Full |
| Relacionamentos N:N (manyToMany) | ❌ Não suportado | ✅ |
| Lookup field para outra elastic | ✅ | ✅ |
| Lookup field para standard | ✅ | ✅ |
| `$expand` em queries | ❌ | ✅ |
| Power BI direct query | ✅ Limitado (use export para Lakehouse para análise) | ✅ |
| Auditing nativo | ❌ | ✅ |
| Field Level Security | ❌ | ✅ |
| Sharing/teams | Limitado | ✅ |
| Activities (notes, tasks) | ❌ | ✅ |

## Setup

```bash
# Via pac CLI (preview na hora desta skill — verificar atual)
# Por ora, criar via Maker portal:
# Solutions → New → Table → "Set advanced options" → Type: Elastic
```

Manifesto da tabela:
- Primary key: `<table>id` (auto)
- Partition column: definir explicitamente (`partitionid` ou custom)
- TTL: opcional, `ttlinseconds` int
- Indexed columns: declarar quais atributos terão index secundário (extra)

## Migration patterns

### Standard → Elastic

Não há migration in-place. Estratégia:

1. Criar elastic table espelho
2. Background job copia historical (FetchXML pages → Create no elastic)
3. Atualizar plugin/flow para escrever em ambos durante transition
4. Cutover: writers param de escrever em standard; readers migram para elastic
5. Deletar standard

### Volume estimation

Capacity Cosmos é separado do storage Dataverse. Calcule:
- RU/s necessários: write 5 RU + read 1 RU baseline; multiplicar por throughput
- Storage: ~1KB por row típico (sem blob/file)

## Anti-Patterns

- Elastic para master data (accounts, contacts) — query patterns não fitam
- Partition key com cardinalidade <100 (hot partitions)
- Cross-partition queries em high-throughput workload
- Esperar `$expand` ou link-entity como em standard
- Plugin sync stage 40 em elastic com I/O externo (latência custosa)
- TTL como substituto de soft-delete com workflow (use standard se precisa de approval)
- Power BI relatório transacional direto contra elastic (use Fabric Mirroring)
