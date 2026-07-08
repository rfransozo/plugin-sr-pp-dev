---
name: azure-devops-patterns
description: Azure DevOps work tracking — REST API + WIQL, work item types (Task/Bug/User Story/Feature/Epic), todos os campos, parent/predecessor links, Discussion comments, PAT/MCP auth.
---

> Derivado de `skills/azure-devops-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Azure DevOps Patterns

## Work item types (default Agile process)

| Type | Hierarchy parent |
|------|-------------------|
| Epic | (root) |
| Feature | Epic |
| User Story | Feature |
| Task | User Story |
| Bug | Feature ou User Story |

Hierarchy via link `System.LinkTypes.Hierarchy-Reverse` (parent) e `Hierarchy-Forward` (children).

## Common fields

| Field | API name |
|-------|----------|
| Title | `System.Title` |
| Description | `System.Description` |
| State | `System.State` (To Do / Doing / Done; ou Active / Closed; varia por process) |
| Activity | `Microsoft.VSTS.Common.Activity` (Development / Testing / Documentation / etc.) |
| Original Estimate (h) | `Microsoft.VSTS.Scheduling.OriginalEstimate` |
| Remaining Work (h) | `Microsoft.VSTS.Scheduling.RemainingWork` |
| Completed Work (h) | `Microsoft.VSTS.Scheduling.CompletedWork` |
| Story Points | `Microsoft.VSTS.Scheduling.StoryPoints` |
| Acceptance Criteria | `Microsoft.VSTS.Common.AcceptanceCriteria` (HTML) |
| Area Path | `System.AreaPath` |
| Iteration Path | `System.IterationPath` |
| Tags | `System.Tags` (semicolon-separated) |
| Assigned To | `System.AssignedTo` (UPN) |
| Discussion | comments (separate API) |

## Auth

### PAT (Personal Access Token)

```bash
# Em Azure DevOps: Settings → Personal access tokens → New
# Scope mínimo: Work Items (Read & Write)
export AZDO_PAT=<token>
export AZDO_ORG=https://dev.azure.com/acme
```

### Service Principal (recommended for CI)

```bash
az ad sp create-for-rbac --name "sp-acme-azdo"
# Add SP to ADO: Org Settings → Users → Add user (type: Service Principal)
# Grant project-level access
```

### `az devops` CLI

```bash
az devops configure --defaults organization=https://dev.azure.com/acme project=PowerPlatform
az devops login  # uses PAT
```

## WIQL queries

```bash
az boards query --wiql "
SELECT [System.Id], [System.Title], [System.State]
FROM WorkItems
WHERE [System.TeamProject] = @project
  AND [System.AssignedTo] = @me
  AND [System.State] <> 'Closed'
ORDER BY [System.ChangedDate] DESC
"
```

## REST API examples

### Create work item

```bash
curl -X POST -u ":$AZDO_PAT" \
  "$AZDO_ORG/PowerPlatform/_apis/wit/workitems/\$Task?api-version=7.1" \
  -H "Content-Type: application/json-patch+json" \
  -d '[
    {"op":"add","path":"/fields/System.Title","value":"Modelar VisitReport"},
    {"op":"add","path":"/fields/System.Description","value":"<p>Schema completo</p>"},
    {"op":"add","path":"/fields/Microsoft.VSTS.Scheduling.OriginalEstimate","value":8},
    {"op":"add","path":"/fields/Microsoft.VSTS.Common.Activity","value":"Development"},
    {"op":"add","path":"/fields/System.AreaPath","value":"PowerPlatform\\Visitas"},
    {"op":"add","path":"/fields/System.IterationPath","value":"PowerPlatform\\Sprint 12"},
    {"op":"add","path":"/fields/System.Tags","value":"bot:dataverse-plugin-engineer; demanda:visitas-obra"},
    {"op":"add","path":"/relations/-","value":{"rel":"System.LinkTypes.Hierarchy-Reverse","url":"'"$AZDO_ORG"'/PowerPlatform/_apis/wit/workItems/1200"}}
  ]'
```

### Update work item state + remaining

```bash
curl -X PATCH -u ":$AZDO_PAT" \
  "$AZDO_ORG/PowerPlatform/_apis/wit/workitems/1234?api-version=7.1" \
  -H "Content-Type: application/json-patch+json" \
  -d '[
    {"op":"replace","path":"/fields/System.State","value":"Active"},
    {"op":"replace","path":"/fields/Microsoft.VSTS.Scheduling.RemainingWork","value":4}
  ]'
```

### Add discussion comment

> **Aviso**: o endpoint `wit/workItems/{id}/comments` ainda **não tem versão GA**. Use `api-version=7.1-preview.3` (mais maduro) e tenha em mente que o schema pode mudar. Em produção, prefira usar o `mcp__ado__wit_add_work_item_comment` (do `@azure-devops/mcp` bundled), que abstrai a versão.

```bash
curl -X POST -u ":$AZDO_PAT" \
  "$AZDO_ORG/PowerPlatform/_apis/wit/workItems/1234/comments?api-version=7.1-preview.3" \
  -H "Content-Type: application/json" \
  -d '{"text":"<div>Iniciado handler OnSave; FormXml ajustado, falta plugin de validação.</div>"}'
```

### Query existing (idempotency)

```bash
curl -u ":$AZDO_PAT" \
  "$AZDO_ORG/PowerPlatform/_apis/wit/wiql?api-version=7.1" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "SELECT [System.Id] FROM WorkItems WHERE [System.Tags] CONTAINS WORDS \"task:T01; demanda:visitas-obra\""
  }'
```

## Idempotency strategy

Tag pattern: `task:T01; demanda:<slug>; bot:<agent>`. Antes de criar, query por essas tags. Se existe, update; senão create.

## $batch endpoint

Limit: 100 ops por batch.

```http
POST /_apis/wit/$batch?api-version=7.1
Content-Type: application/json
[
  { "method": "PATCH", "uri": "/_apis/wit/workitems/1234?api-version=7.1", "headers": {...}, "body": [...] },
  { "method": "PATCH", "uri": "/_apis/wit/workitems/1235?api-version=7.1", "headers": {...}, "body": [...] }
]
```

## Anti-Patterns

- PAT sem expiration (revogue + recrie a cada 90d)
- PAT com escopo "All scopes" (use mínimo)
- Sync sem idempotency tag (cria duplicates a cada run)
- Não usar `relations` para parent (cria órfãos)
- Discussion comment com PII em texto claro
- Ignorar 429 (sem backoff)
