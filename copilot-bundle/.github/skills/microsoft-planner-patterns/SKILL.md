---
name: microsoft-planner-patterns
description: Microsoft Planner via Graph API — plans, buckets, tasks, assignees, percentComplete, checklist, attachments, comments, labels, MSAL device code auth.
---

> Derivado de `skills/microsoft-planner-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Microsoft Planner Patterns

## Hierarchy

```
Group (M365 group, owns the plan)
  └── Plan
       └── Bucket (column / status)
            └── Task
                 └── Checklist items
                 └── Attachments
                 └── Comments (separate API via group/conversation thread)
```

## Auth (Graph API)

### Delegated (typical)

```bash
mgc auth login --scopes "Tasks.ReadWrite Group.Read.All User.Read"
```

### App-only

Requer admin consent. Scope: `Tasks.ReadWrite.All` (application).

```python
from azure.identity import ClientSecretCredential
from msgraph import GraphServiceClient

cred = ClientSecretCredential(tenant, client_id, client_secret)
client = GraphServiceClient(credentials=cred, scopes=["https://graph.microsoft.com/.default"])
```

## Common operations

### List plans of a group

```bash
mgc groups planner plans list --group-id <groupId>
```

### Create plan

```bash
mgc planner plans create --body '{"owner":"<groupId>","title":"Visitas Obra"}'
```

### Create bucket

```bash
mgc planner buckets create --body '{
  "planId":"<planId>",
  "name":"Em andamento",
  "orderHint":" !"
}'
```

### Create task

```bash
mgc planner tasks create --body '{
  "planId":"<planId>",
  "bucketId":"<bucketId>",
  "title":"Modelar VisitReport",
  "assignments":{
    "<userId>":{
      "@odata.type":"#microsoft.graph.plannerAssignment",
      "orderHint":" !"
    }
  },
  "dueDateTime":"2026-05-01T00:00:00Z",
  "percentComplete":0,
  "priority":5
}'
```

### Update task (PATCH with If-Match)

Planner requires optimistic concurrency via `If-Match` header com etag:

```bash
# Get current
ETAG=$(mgc planner tasks get --planner-task-id <id> | jq -r '.["@odata.etag"]')

# Update
mgc planner tasks patch \
  --planner-task-id <id> \
  --if-match "$ETAG" \
  --body '{"percentComplete":50}'
```

### Add details (description, checklist)

Details é entidade separada com mesmo ID:

```bash
ETAG=$(mgc planner tasks details get --planner-task-id <id> | jq -r '.["@odata.etag"]')

mgc planner tasks details patch \
  --planner-task-id <id> \
  --if-match "$ETAG" \
  --body '{
    "description":"Schema completo com colunas...",
    "checklist":{
      "<guid1>":{
        "@odata.type":"#microsoft.graph.plannerChecklistItem",
        "title":"Coluna gps definida",
        "isChecked":false,
        "orderHint":" !"
      }
    }
  }'
```

## Field mapping (backlog ↔ Planner)

| Backlog | Planner |
|---------|---------|
| `externalId` | task `id` |
| `title` | `title` |
| `description` | `details.description` |
| `normalizedState=pending` | `percentComplete=0` |
| `normalizedState=in_progress` | `percentComplete=50` (leitura: `1..99`) |
| `normalizedState=done` | `percentComplete=100` |
| `normalizedState=blocked` | sem equivalente nativo — label `blocked` + `percentComplete` inalterado |
| `acceptanceCriteria[]` | `details.checklist[]` |
| `agent` | label (categoria 1-25; preset names per plan) |
| `dependencies[]` | n/a (Planner não suporta nativamente — use label "blocks:T05") |

## Limitations

- Sem dependencies nativas (use label como workaround)
- Limited fields (não há "estimate hours" oficial)
- Bucket = só status linear (não é Kanban swimlane)
- Sem custom fields (vs Project)
- Sem hierarchy (todos tasks no mesmo nível)

## When NOT to use Planner

Para PP delivery sério, prefira Azure DevOps ou Jira. Planner é bom para:
- Personal task list dentro de Group/Team
- Casual collaboration (não-engineering)
- Kanban simples sem audit forte

Use Planner em PP delivery quando cliente impõe (ex: já tem Microsoft 365 mas não ADO/Jira).

## Anti-Patterns

- PATCH sem `If-Match` etag (412 Precondition Failed)
- Esquecer details (descrição vai vazia)
- Auto-renovar token sem tratar expiração (401 silencioso)
- Bulk create sem batching (rate limit Graph)
- Tentar usar como tracker enterprise (use ADO/Jira)
