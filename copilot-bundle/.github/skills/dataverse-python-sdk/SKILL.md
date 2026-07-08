---
name: dataverse-python-sdk
description: Dataverse Python SDK — instalação + 4 modos de autenticação (Interactive / Client Secret / Certificate / Azure CLI), Singleton client pattern, CRUD com bulk-create/update/delete, error hierarchy + retry com exponential backoff, IntEnum para option sets, OData filtering avançado ($expand, formatted values), metadata operations (create_table, get_table_info), paging para large result sets, performance (column selection, server-side filter, batch). Para Azure Functions Python, scripts ETL, automation Python-first.
---

> Derivado de `skills/dataverse-python-sdk/SKILL.md` (harness Claude Code). origin: awesome-copilot (MIT, github/awesome-copilot)

# Dataverse Python SDK Patterns

> **Origem**: portado/condensado de [github/awesome-copilot — dataverse-python-best-practices](https://github.com/github/awesome-copilot/blob/main/instructions/dataverse-python-best-practices.instructions.md) + [dataverse-python-advanced-features](https://github.com/github/awesome-copilot/blob/main/instructions/dataverse-python-advanced-features.instructions.md) (MIT). 1424 linhas combinadas → ~350 linhas focadas em padrões essenciais. Code samples preservados.

## When to Activate

- Build/review de Azure Function Python tocando Dataverse
- Scripts ETL / data sync em Python (não Power Automate)
- Automation Python-first (CI scripts, batch jobs, data migration)
- Decisão Python SDK vs C# SDK vs OData direto vs Web API
- Pandas integration para análise / migration

## Setup

### Instalação

**Production**:
```bash
pip install power-platform-dataverse
# ou: pip install "power-platform-dataverse[all]"  # com extras
```

**Development** (com tests):
```bash
pip install "power-platform-dataverse[dev]"
```

Python ≥ 3.9 obrigatório (3.11+ recomendado).

### Verify

```python
from PowerPlatform.Dataverse.client import DataverseClient
print("OK")
```

## Authentication — 4 modos

| Modo | When |
|------|------|
| **Interactive Browser** | Local dev, single-user, primeira execução |
| **Client Secret** | Server-side prod, Azure automation, scheduled jobs |
| **Certificate** | High-security, certificate pinning |
| **Azure CLI** | Local com `az login`, ADO pipelines com Service Connection |

### Interactive Browser

```python
from azure.identity import InteractiveBrowserCredential
from PowerPlatform.Dataverse.client import DataverseClient

credential = InteractiveBrowserCredential()
client = DataverseClient("https://yourorg.crm.dynamics.com", credential)
```

### Client Secret (production)

```python
from azure.identity import ClientSecretCredential

credential = ClientSecretCredential(
    tenant_id="your-tenant-id",
    client_id="your-client-id",
    client_secret="your-client-secret"  # Read from KV ou env, NÃO hardcoded
)
client = DataverseClient("https://yourorg.crm.dynamics.com", credential)
```

> **Hard rule**: client secret de Key Vault via Managed Identity (em Azure Function/Container) ou env vars padrão `azure.identity` (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` — esse trio também é detectado automaticamente por `DefaultAzureCredential` para fallback). Nunca em código. Skill `secrets-management-patterns`.

### Certificate

```python
from azure.identity import ClientCertificateCredential

credential = ClientCertificateCredential(
    tenant_id="your-tenant-id",
    client_id="your-client-id",
    certificate_path="path/to/certificate.pem"
)
```

### Azure CLI

```python
from azure.identity import AzureCliCredential

credential = AzureCliCredential()
client = DataverseClient("https://yourorg.crm.dynamics.com", credential)
```

Pré-requisito: `az login` ativo. Em ADO pipeline, use Service Connection com Service Principal.

## Singleton Client Pattern

Crie **um** `DataverseClient` e reuse — evita re-auth em cada call.

```python
# ❌ ANTI-PATTERN — cria client a cada call
def fetch_account(account_id):
    credential = InteractiveBrowserCredential()
    client = DataverseClient("https://yourorg.crm.dynamics.com", credential)
    return client.get("account", account_id)
```

### ✅ Padrão recomendado: module-level singleton (mais simples e correto)

```python
# dataverse_client.py
import os
from typing import Optional
from azure.identity import ClientSecretCredential
from PowerPlatform.Dataverse.client import DataverseClient

# Optional[X] em vez de "X | None" para compat Python 3.9
_client: Optional[DataverseClient] = None

def get_client() -> DataverseClient:
    """Retorna a instância singleton do DataverseClient (lazy init)."""
    global _client
    if _client is None:
        # Env vars seguem o padrão do azure.identity (AZURE_TENANT_ID/AZURE_CLIENT_ID/AZURE_CLIENT_SECRET)
        # Usados também por DefaultAzureCredential para fallback automático
        credential = ClientSecretCredential(
            tenant_id=os.environ["AZURE_TENANT_ID"],
            client_id=os.environ["AZURE_CLIENT_ID"],
            client_secret=os.environ["AZURE_CLIENT_SECRET"]
        )
        _client = DataverseClient(
            "https://yourorg.crm.dynamics.com",
            credential
        )
    return _client

# Usage
from dataverse_client import get_client
client = get_client()
account = client.get("account", account_id)
```

### Alternativa: classe wrapper expondo `client`

Se você prefere encapsular em classe (ex: para mocking em tests, ou wrapper com helpers):

```python
class DataverseService:
    """Wrapper singleton em volta do DataverseClient."""
    _instance: "DataverseService | None" = None

    def __new__(cls) -> "DataverseService":
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._init()
        return cls._instance

    def _init(self) -> None:
        credential = ClientSecretCredential(
            tenant_id=os.environ["AZURE_TENANT_ID"],
            client_id=os.environ["AZURE_CLIENT_ID"],
            client_secret=os.environ["AZURE_CLIENT_SECRET"]
        )
        self.client = DataverseClient(
            "https://yourorg.crm.dynamics.com",
            credential
        )

# Usage — `service` é DataverseService, `service.client` é DataverseClient
service = DataverseService()
account = service.client.get("account", account_id)
```

> **Não retorne `DataverseClient` de `__new__`** — `service = DataverseService()` quebra contrato (tipo retornado não casa com classe). Sempre exponha o client em atributo (`self.client`) ou use factory function (preferred).

Em Azure Function: instancie no module-level (não dentro de `main()`) — reuso entre cold starts da mesma instance.

## Configuration

```python
from PowerPlatform.Dataverse.core.config import DataverseConfig

config = DataverseConfig(
    language_code=1033,  # 1033=en-US, 1046=pt-BR
)
client = DataverseClient(url, credential, config)
```

## CRUD Operations

### Create — single + bulk

```python
# Single
created_ids = client.create("account", {
    "name": "Contoso Ltd",
    "telephone1": "555-0100",
    "creditlimit": 100000.00
})
record_id = created_ids[0]

# Bulk — auto-otimizado para CreateMultiple
records = [{"name": f"Company {i}"} for i in range(100)]
created_ids = client.create("account", records)  # 1 chamada otimizada, não 100
```

### Read — single, query, SQL

```python
# By ID
account = client.get("account", "guid-here")

# Query com filter + select + orderby + paginação automática
for page in client.get(
    "account",
    filter="creditlimit gt 50000",
    select=["name", "creditlimit", "telephone1"],
    orderby="name",
    top=100
):
    for account in page:
        print(f"{account['name']}: ${account['creditlimit']}")
```

**Importante**: filter usa **lowercase** logical names (`creditlimit`, não `CreditLimit`).

```python
# SQL query (read-only, complex joins/analytics)
results = client.query_sql("""
    SELECT TOP 10 name, creditlimit
    FROM account
    WHERE creditlimit > 50000
    ORDER BY name
""")
for row in results:
    print(f"{row['name']}: ${row['creditlimit']}")
```

> SQL queries podem ser desabilitadas pelo admin do org. Sem fallback automático — capture exception.

### Update — single, broadcast, paired

```python
# Single
client.update("account", "guid", {"creditlimit": 150000.00})

# Broadcast (mesmo update em N records)
client.update("account", ["id1", "id2", "id3"], {
    "industrycode": 1,
    "accountmanagerid": "manager-guid"
})

# Paired (update diferente per record) — N calls separadas
updates = {"id1": {"creditlimit": 100000}, "id2": {"creditlimit": 200000}}
for record_id, data in updates.items():
    client.update("account", record_id, data)
```

### Delete

```python
# Single
client.delete("account", "guid")

# Bulk (auto-otimizado para BulkDelete em large lists)
record_ids = ["id1", "id2", "id3"]
client.delete("account", record_ids, use_bulk_delete=True)
```

## Error Handling

### Hierarchy

```python
from PowerPlatform.Dataverse.core.errors import (
    DataverseError,    # Base
    ValidationError,   # Validation failures (campo obrigatório, type mismatch)
    MetadataError,     # Table/column operations
    HttpError,         # HTTP-level (429, 500, etc.)
    SQLParseError      # SQL query syntax
)

try:
    client.create("account", {"name": None})
except ValidationError as e:
    print(f"Validation: {e}")
except DataverseError as e:
    print(f"SDK error: {e}")
```

### Retry com exponential backoff

```python
import time
from PowerPlatform.Dataverse.core.errors import HttpError

def create_with_retry(table, data, max_retries=3):
    for attempt in range(max_retries):
        try:
            return client.create(table, data)
        except HttpError as e:
            if attempt == max_retries - 1:
                raise
            backoff = 2 ** attempt  # 1s, 2s, 4s
            print(f"Retry {attempt + 1} em {backoff}s...")
            time.sleep(backoff)
```

### 429 (Rate Limit)

```python
try:
    accounts = client.get("account", top=5000)
except HttpError as e:
    if "429" in str(e):
        time.sleep(60)  # Cooldown longo
        accounts = client.get("account", top=5000)
    else:
        raise
```

> Para volume alto sustentado, prefira **CreateMultiple/UpdateMultiple** que tem rate limits maiores que single ops.

## Option Sets / Picklists com IntEnum

```python
from enum import IntEnum

class Priority(IntEnum):
    LOW = 1
    MEDIUM = 2
    HIGH = 3
    CRITICAL = 4

# Criar table com option set column
columns = {
    "new_Title": "string",
    "new_Quantity": "int",
    "new_Amount": "decimal",
    "new_Completed": "bool",
    "new_Priority": Priority,  # SDK detecta IntEnum → cria optionset
    "new_CreatedDate": "datetime"
}

table_info = client.create_table(
    "new_Tasks",
    primary_column_schema_name="new_Name",
    columns=columns
)

# Usar IntEnum em writes (type-safe)
client.create("new_tasks", {
    "new_Name": "Critical bug",
    "new_Priority": Priority.CRITICAL  # IntEnum → int automaticamente
})

# Filter usando IntEnum
for page in client.get("new_tasks", filter=f"new_Priority eq {Priority.HIGH}"):
    for task in page:
        print(task["new_Name"])
```

### Formatted values (display string vs raw value)

```python
# Default: raw value (1, 2, 3, 4)
account = client.get("account", "guid")
print(account["statuscode"])  # 1

# Com formatted values (display string + raw)
account = client.get("account", "guid", include_formatted_values=True)
print(account["statuscode"])                           # 1
print(account["statuscode@OData.Community.Display.V1.FormattedValue"])  # "Active"
```

## Advanced OData Filtering

```python
# AND / OR / NOT
filter = "creditlimit gt 50000 and (industrycode eq 1 or industrycode eq 2)"

# Date functions — Dataverse OData exige timestamp ISO 8601 completo (não só date)
from datetime import datetime, timezone
since = datetime.now(timezone.utc).isoformat(timespec="seconds")  # 2026-04-30T12:00:00+00:00
filter = f"createdon ge {since}"

# Preferred: usar funções Microsoft.Dynamics.CRM.* (built-in do Dataverse OData)
# em vez de manipular ISO timestamps manualmente:
filter = "Microsoft.Dynamics.CRM.LastXDays(PropertyName='createdon',PropertyValue=7)"
filter = "Microsoft.Dynamics.CRM.Today(PropertyName='createdon')"
filter = "Microsoft.Dynamics.CRM.OnOrAfter(PropertyName='createdon',PropertyValue='2026-04-30T00:00:00Z')"

# String functions
filter = "startswith(name, 'Contoso') or contains(name, 'Ltd')"

# Lookup field — endsuffix _value
filter = "_primarycontactid_value eq 'contact-guid'"

# Múltiplos valores — Dataverse OData NÃO suporta `in` operator com confiabilidade.
# Use `or` clauses (verboso mas sempre funciona):
filter = "industrycode eq 1 or industrycode eq 2 or industrycode eq 3"

# Para listas grandes (>10 valores), construa programaticamente:
codes = [1, 2, 3, 4, 5, 7, 8]
filter = " or ".join(f"industrycode eq {c}" for c in codes)
# → "industrycode eq 1 or industrycode eq 2 or industrycode eq 3 or ..."
```

### Expand (related records)

```python
for page in client.get(
    "account",
    select=["name"],
    expand=["primarycontactid($select=fullname,emailaddress1)"],
    top=20
):
    for account in page:
        contact = account.get("primarycontactid")
        if contact:
            print(f"{account['name']} → {contact.get('fullname')}")
```

## Metadata Operations

```python
# Get table info
info = client.get_table_info("account")
print(info["table_schema_name"], info["entity_set_name"], info["primary_id_attribute"])

# List all tables
tables = client.list_tables(custom_only=True)  # filtro opcional
for t in tables:
    print(t["logical_name"])

# Add column dynamically
client.add_column("new_tasks", "new_Notes", "string")
client.add_column("new_tasks", "new_Score", "decimal")
```

## Pandas Integration

```python
import pandas as pd

# Materialize query → DataFrame
records = []
for page in client.get(
    "account",
    select=["name", "creditlimit", "industrycode"],
    filter="statecode eq 0",
    page_size=500
):
    records.extend(page)

df = pd.DataFrame(records)
df["creditlimit"] = pd.to_numeric(df["creditlimit"], errors="coerce")
print(df.describe())

# Análise / aggregation antes de re-upload
high_value = df[df["creditlimit"] > 100000]
print(f"{len(high_value)} accounts > 100K")

# Bulk upload de DataFrame back to DV
records_to_create = high_value[["name", "creditlimit"]].to_dict(orient="records")
created_ids = client.create("new_acmeshortlist", records_to_create)
```

## Performance Tips

| Tip | Impact |
|-----|--------|
| **Sempre `select=` colunas explícitas** | -50-90% payload |
| **Filter no servidor**, não em Python list comprehension | -90%+ network + CPU |
| **`page_size` apropriado** (500-5000) | Balance roundtrips vs memory |
| **Bulk create/update/delete** > N single calls | -90% latência |
| **Singleton client** | Re-auth tem custo (~500ms-1s per session) |
| **`include_formatted_values=False`** se não precisa | Annotations dobram payload |
| **CreateMultiple/UpdateMultiple** > single ops em produção | Rate limits maiores |
| **SQL queries** para complex joins/analytics | Reduces client-side loops |

## Anti-Patterns

- Hardcoded `client_secret` no script (use env var ou Key Vault)
- Cliente novo a cada call (singleton sempre)
- `select=*` ou sem select (puxa todas as colunas)
- Filter em Python loop em vez de OData server-side
- `top=100000` num único call (paginação automática + page_size)
- `time.sleep(N)` em vez de retry com exponential backoff
- Capturar `Exception` genérico em vez de `DataverseError`/`HttpError`
- `IntEnum` definido inline em vez de em módulo compartilhado (drift entre callers)
- Misturar create + update + delete em loop com retries individuais (use bulk + 1 retry policy)

## Reference (deste plugin)

- `dataverse-patterns` skill — patterns gerais Dataverse (PreImage/PostImage, plugin steps)
- `dataverse-odata-webapi-patterns` skill — Web API direto via REST (não Python SDK)
- `dataverse-elastic-tables-patterns` skill — Cosmos-backed para high-volume
- `dataverse-auth-patterns` skill — Application User, Service Principal setup
- `secrets-management-patterns` skill — Key Vault, MI hierarchy
- `azure-integration-patterns` skill — Azure Function Python como host típico
- `pp-tdd` skill — testing patterns (pytest, mocking DataverseClient)
