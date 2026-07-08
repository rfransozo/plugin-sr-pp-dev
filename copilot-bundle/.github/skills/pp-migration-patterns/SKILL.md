---
name: pp-migration-patterns
description: Migração + integração de dados em Power Platform — Configuration Migration Tool, KingswaySoft SSIS, Data Loader, Spark/Fabric ↔ Dataverse, ETL patterns, mapping, idempotência.
---

> Derivado de `skills/pp-migration-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PP Migration Patterns

## Tools by use case

| Use case | Tool |
|----------|------|
| Reference data (small, structured) | Configuration Migration Tool |
| Bulk migration > 1M rows | KingswaySoft SSIS Toolkit ou ADF |
| One-time import (dev/test) | Data Loader (XrmToolBox) ou import wizard |
| Continuous Spark ↔ DV | Fabric + OneLake shortcut |
| Cross-environment metadata + dados | CMT + Solution import |

## Configuration Migration Tool

Microsoft tool para "configuration data" (reference tables: states, dropdowns, lookup options).

```bash
# Generate schema from source env
DataMigrationUtility.exe  # Windows GUI
# Connect → Create schema → choose entities → save acme-config-schema.xml

# Export data
DataMigrationUtility.exe  # Export with schema → acme-config-data.zip

# Import in target env
DataMigrationUtility.exe  # Import → acme-config-data.zip
```

Use case:
- Promote reference data DEV → UAT → PRD junto com solution
- Não para transactional data (volume + dependencies)

## KingswaySoft SSIS Toolkit

ETL professional para Dataverse + outros connectors. Pago ($).

Use para:
- Migração inicial (legacy CRM → Dataverse) com mappings complexos
- ETL recurrent de SQL → Dataverse
- Bulk operations 100K+ rows com transforms

Alternativa free: Azure Data Factory + Dataverse connector.

## Spark / Fabric ↔ Dataverse

### Fabric Lakehouse → Dataverse (write back)

Via Power Automate triggered por Fabric Pipeline:
```
Fabric Notebook → emite mensagem em Service Bus → Cloud Flow → Patch DV
```

Ou via custom Spark:
```python
import requests
from azure.identity import ClientSecretCredential

# OAuth token
cred = ClientSecretCredential(tenant, client_id, client_secret)
token = cred.get_token("https://acme.crm2.dynamics.com/.default").token

# Bulk insert via Web API
headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
for row in df.collect():
    requests.post(f"{DV_URL}/api/data/v9.2/contacts", headers=headers, json=row.asDict())
```

### Dataverse → Fabric (sync)

**Microsoft Dataverse Lakehouse Sync** (preview/GA): habilita link em workspace Fabric → tables aparecem como Delta no OneLake. Direct Lake semantic model sobre eles.

Não precisa ETL custom. Use isso sempre que possível.

### Dataverse → analytics: Link to Fabric (preferido) vs Azure Synapse Link (legacy)

**Preferido**: **Link to Fabric** — zero-copy pro OneLake, near-real-time (Fast Fabric < 15 min), Manage Tables pra granularidade, sem ETL. Ver `fabric-patterns` → "Link to Fabric".

**Legacy**: *Azure Synapse Link for Dataverse* (continuous export pra ADLS Gen2 em CDM/Delta). Mantenha apenas em pipelines existentes; **não escolha para projetos novos** — migre para Link to Fabric.

## ETL patterns

### Idempotency

Key approaches:
- **Upsert via alternate key**: define alternate key em Dataverse (e.g., `external_id`), use `PATCH /entities(altkey='X')`
- **Tracking table**: source row tem `last_synced_at` + hash; só sync se hash mudou
- **Idempotency key in payload**: header `MSCRM.SuppressDuplicateDetection: false`

### Mapping

Documente em `./docs/data-mapping.md`:
```markdown
| Source (legacy) | Target (Dataverse) | Transform |
|-----------------|--------------------|-----------|
| customer.name | account.name | trim |
| customer.email | account.emailaddress1 | lowercase |
| customer.phone | account.telephone1 | normalize +55 prefix |
| customer.country_code | account._countrylookup_value | lookup via acme_country WHERE code = X |
| (computed) | account.acme_external_id | source.id (alternate key) |
```

### Batching

Dataverse Web API: `$batch` endpoint (até 1000 ops por batch).

```http
POST /api/data/v9.2/$batch
Content-Type: multipart/mixed; boundary=batch_AAA
...
```

Throttle limits: 60K req/5min user-level. Use App User dedicated para migração.

### Error handling

Dead-letter pattern:
- Sucesso → log em `acme_migration_log` (status=success)
- Falha → log em `acme_migration_log` (status=failed, error=...)
- Re-run só os failed depois de fix

## Data validation post-migration

Smoke tests:
- Count rows source vs target (com tolerance)
- Sample 100 records → field-by-field compare
- Aggregations (sum revenue) match
- Lookups intactas (não há dangling refs)

## Anti-Patterns

- Data Loader em XrmToolBox para 100K+ rows (use KingswaySoft/ADF)
- ETL sem idempotency key (re-run cria duplicates)
- Sem dry-run em UAT antes de PRD
- Hardcoded user em "createdby" override (use system user dedicado)
- Bulk import sem disable plugins durante load (cascateia validações desnecessárias)
- Esquecer alternate key + relying em GUID source
- Sem audit log da migração
