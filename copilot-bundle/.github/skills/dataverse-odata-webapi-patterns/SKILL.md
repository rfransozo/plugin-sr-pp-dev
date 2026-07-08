---
name: dataverse-odata-webapi-patterns
description: "OData 4.0 Web API do Dataverse — $select / $filter / $expand / $count / $orderby, batch operations, ETag concurrency, Prefer headers, navegação de relacionamentos N:N, idempotency com Upsert. Para PCF dataset, Canvas, JS forms, Azure Functions."
---

> Derivado de `skills/dataverse-odata-webapi-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Dataverse OData Web API Patterns

A Web API do Dataverse (`/api/data/v9.2/`) é OData 4.0. Cobre query, mutation, batch e concurrency. Use diretamente em PCF dataset controls, Canvas Apps via "Patch with HTTP", Form Scripts, Azure Functions com Service Principal.

## When to Activate

- PCF dataset/field control que precisa query custom (não passar pelo dataset OOB)
- Canvas/MDA com query OData direto (não conector Dataverse)
- Form scripts moderno (substitui Xrm.WebApi para casos avançados)
- Integração externa (Azure Function, Logic App) com Dataverse
- Migração de FetchXML → OData

## Authentication

| Caller | Auth |
|--------|------|
| **Form scripts** | Implicit (user logado, cookie) |
| **PCF control** | `context.webAPI.retrieveMultipleRecords()` (preferred — abstrai auth) |
| **Canvas/MDA** | Use connector Dataverse (não call HTTP direto) |
| **External (Function/Logic App)** | **Service Principal + Application User** com role `System Customizer`+ |

```bash
# Acquire token (Service Principal flow)
curl -X POST "https://login.microsoftonline.com/$TENANT_ID/oauth2/v2.0/token" \
  -d "grant_type=client_credentials&client_id=$APP_ID&client_secret=$SECRET&scope=https://$ORG.crm.dynamics.com/.default"
```

## Query basics

### $select — sempre liste colunas

```
GET /api/data/v9.2/accounts?$select=name,accountnumber,creditlimit
```

**Anti-pattern**: omitir `$select` puxa **todos os fields** (centenas de bytes/row extras).

### $filter — operadores

| Operator | Exemplo |
|----------|---------|
| `eq`/`ne` | `name eq 'Acme'` |
| `gt`/`ge`/`lt`/`le` | `revenue gt 1000000` |
| `and`/`or`/`not` | `name eq 'Acme' and statecode eq 0` |
| `contains` | `contains(name, 'Acme')` |
| `startswith`/`endswith` | `startswith(name, 'A')` |
| `Microsoft.Dynamics.CRM.Today` | `createdon eq Microsoft.Dynamics.CRM.Today()` |
| `Microsoft.Dynamics.CRM.LastXDays(PropertyName='createdon', PropertyValue=7)` | últimos 7 dias |

```
GET /api/data/v9.2/accounts?$select=name&$filter=Microsoft.Dynamics.CRM.LastXDays(PropertyName='createdon',PropertyValue=30) and revenue gt 100000
```

### $expand — joins

```
# Account com Primary Contact (lookup) e Contacts (1:N)
GET /api/data/v9.2/accounts?$select=name&$expand=primarycontactid($select=fullname,emailaddress1),contact_customer_accounts($select=fullname;$top=10)
```

Limites:
- Max 10 navigation properties por request
- Nested `$expand` é OK mas custoso (multiplique cardinality)
- `contact_customer_accounts` é o **schema name** do relationship — não é nome da tabela

### $orderby + $top + paging

```
GET /api/data/v9.2/accounts?$select=name&$orderby=revenue desc&$top=20
```

Paging via `Prefer: odata.maxpagesize=100`:

```
GET /api/data/v9.2/accounts?$select=name
Prefer: odata.maxpagesize=100
```

Response inclui `@odata.nextLink` se há mais páginas:
```json
{
  "value": [...],
  "@odata.nextLink": "https://.../accounts?$skiptoken=..."
}
```

### $count

```
# Só count (sem rows)
GET /api/data/v9.2/accounts/$count?$filter=statecode eq 0

# Count + rows
GET /api/data/v9.2/accounts?$count=true&$select=name&$top=10
# Response inclui @odata.count
```

`$count` em entities >5K é **lento** e pode dar 429. Para dashboards, use Aggregate (custom query) ou pre-compute em Fabric.

## Mutations

### Create

```
POST /api/data/v9.2/accounts
Content-Type: application/json
Prefer: return=representation

{ "name": "Acme", "accountnumber": "A001" }
```

`Prefer: return=representation` retorna o record criado (com defaults aplicados); senão retorna 204 + `OData-EntityId` header com URI.

### Update (PATCH)

```
PATCH /api/data/v9.2/accounts(<guid>)
Content-Type: application/json
If-Match: *

{ "name": "Acme New" }
```

`If-Match: *` previne create acidental (sem prevent, PATCH pode criar). Para optimistic concurrency:

```
If-Match: W/"<etag-do-GET-anterior>"
```

Servidor retorna 412 Precondition Failed se ETag não bate (alguém editou no meio).

### Upsert

```
PATCH /api/data/v9.2/accounts(accountnumber='A001')
Content-Type: application/json

{ "name": "Acme", "creditlimit": 50000 }
```

Use **alternate key** (`accountnumber`) na URI. Cria se não existe, atualiza se existe. Idempotente. Substitui Get-then-Create-or-Update.

Pré-requisito: definir alternate key na entity (Power Apps maker portal → Table → Keys → New).

### Delete

```
DELETE /api/data/v9.2/accounts(<guid>)
If-Match: *
```

Retorna 204. Para soft-delete (deactivate):
```
PATCH /api/data/v9.2/accounts(<guid>)
{ "statecode": 1, "statuscode": 2 }
```

## Batch operations

Combine múltiplas requests em um único HTTP call:

```
POST /api/data/v9.2/$batch
Content-Type: multipart/mixed; boundary=batch_AAA

--batch_AAA
Content-Type: application/http

GET /api/data/v9.2/accounts?$select=name&$top=5 HTTP/1.1

--batch_AAA
Content-Type: multipart/mixed; boundary=changeset_BBB

--changeset_BBB
Content-Type: application/http
Content-ID: 1

POST /api/data/v9.2/accounts HTTP/1.1
Content-Type: application/json

{ "name": "Acme1" }

--changeset_BBB
Content-Type: application/http
Content-ID: 2

POST /api/data/v9.2/accounts HTTP/1.1
Content-Type: application/json

{ "name": "Acme2" }

--changeset_BBB--

--batch_AAA--
```

Regras:
- **GET** vai fora de changeset (read-only)
- **POST/PATCH/DELETE** dentro de changeset = transação atômica (tudo ou nada)
- Limit: 1000 operations por batch
- Use para bulk import sem N round-trips

## Relationships N:N (associate/disassociate)

```
# Associate
POST /api/data/v9.2/accounts(<account-guid>)/contact_customer_accounts/$ref
Content-Type: application/json

{ "@odata.id": "https://.../api/data/v9.2/contacts(<contact-guid>)" }

# Disassociate
DELETE /api/data/v9.2/accounts(<account-guid>)/contact_customer_accounts(<contact-guid>)/$ref
```

`/$ref` é a key — sem ele, você cria related record em vez de linkar existente.

## Prefer headers

| Header | Efeito |
|--------|--------|
| `return=representation` | POST/PATCH retorna record (em vez de 204) |
| `return=minimal` | Default; só retorna headers |
| `odata.include-annotations="*"` | Inclui FormattedValue, lookup names, OptionSet labels |
| `odata.include-annotations="OData.Community.Display.V1.FormattedValue"` | Só FormattedValue (display strings) |
| `odata.maxpagesize=N` | Page size |

```
GET /api/data/v9.2/accounts?$select=name,statuscode
Prefer: odata.include-annotations="*"
```

Response inclui `statuscode@OData.Community.Display.V1.FormattedValue: "Active"` — útil para evitar lookup de OptionSet labels client-side.

## ETag concurrency

```javascript
// 1. GET com ETag
const response = await fetch("/api/data/v9.2/accounts(<guid>)", {
    headers: { "OData-MaxVersion": "4.0", "OData-Version": "4.0" }
});
const etag = response.headers.get("ETag");
const account = await response.json();

// 2. User edita
account.name = "Acme New";

// 3. PATCH com If-Match
const update = await fetch("/api/data/v9.2/accounts(<guid>)", {
    method: "PATCH",
    headers: {
        "Content-Type": "application/json",
        "If-Match": etag
    },
    body: JSON.stringify({ name: "Acme New" })
});

if (update.status === 412) {
    // Concurrency conflict — fetch again, merge, retry
}
```

## Performance tips

| Tip | Impact |
|-----|--------|
| Always `$select` columns explicitly | -50-90% payload |
| Use `Prefer: odata.maxpagesize=N` para limitar | Evita timeout em queries amplas |
| Batch 100+ inserts em single $batch changeset | -90% latência total |
| Use Upsert com alternate key em vez de Get-then-Create | -50% chamadas |
| `Prefer: odata.include-annotations="*"` só se precisar | Annotations dobram payload |
| `$expand` aninhado profundo → split em queries separadas | Evita timeout/limits |
| Aggregate (sum, avg) em Power BI / Fabric, não Web API loop client-side | Server-side é 100x+ rápido |

## FetchXML vs OData

| Caso | Use |
|------|-----|
| Query simples | OData (mais legível, menos verbose) |
| Aggregate (count, sum, avg, group by) | FetchXML (`<aggregate>`) |
| Distinct | FetchXML (`distinct="true"`) |
| Self-join complexo | FetchXML link-entity |
| Outer join (LEFT JOIN) | FetchXML `link-type="outer"` |
| Sub-select com EXISTS | FetchXML `link-entity` + filter |

OData não suporta aggregate/distinct/outer join diretamente. Para esses casos, use FetchXML via `?fetchXml=<encoded>`.

## Anti-Patterns

- Sem `$select` (puxa tudo)
- N+1: loop client-side fazendo GET individual em vez de `$expand` ou batch
- PATCH sem `If-Match` (pode criar accidentally; sem optimistic concurrency)
- `$count` em entity grande sem cache
- Hardcoded GUIDs em URL — use alternate key + Upsert
- `Prefer: odata.include-annotations="*"` quando só precisa de raw values
- Batch com >1000 operations (rejeitado)
- Não tratar 412 (concurrency conflict) — sobrescreve silenciosamente
- Service Principal sem Application User criado no Dataverse (auth funciona mas queries falham 401)
