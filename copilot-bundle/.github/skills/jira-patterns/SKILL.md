---
name: jira-patterns
description: Jira (Cloud + Server) — REST v3 + JQL, issue types, custom fields, workflow transitions, ADF (Atlassian Document Format), worklogs, sprints, components, fix versions, links.
---

> Derivado de `skills/jira-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Jira Patterns

## Auth

### API Token (Jira Cloud)

```
1. https://id.atlassian.com/manage-profile/security/api-tokens
2. Create API token
3. Use Basic auth: <email>:<token>
```

```bash
export JIRA_HOST=acme.atlassian.net
export JIRA_EMAIL=user@acme.com
export JIRA_TOKEN=<token>
```

### `jira-cli` (open-source)

```bash
brew install ankitpokhrel/jira-cli/jira-cli
jira init  # configure host + email + token
```

### REST direct

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" \
  -H "Accept: application/json" \
  "https://$JIRA_HOST/rest/api/3/myself"
```

## Common operations

### Search via JQL

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" \
  "https://$JIRA_HOST/rest/api/3/search?jql=project%3DACME+AND+status%21%3DDone&fields=summary,status,timeoriginalestimate"
```

```bash
jira issue list -q "project = ACME AND status != Done"
```

### Create issue

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" -X POST \
  -H "Content-Type: application/json" \
  "https://$JIRA_HOST/rest/api/3/issue" \
  -d '{
    "fields": {
      "project": {"key":"ACME"},
      "summary": "Modelar VisitReport",
      "description": {
        "type":"doc","version":1,
        "content":[{"type":"paragraph","content":[{"type":"text","text":"Schema completo com colunas..."}]}]
      },
      "issuetype": {"name":"Task"},
      "labels": ["bot-dataverse-plugin-engineer","demanda-visitas-obra"],
      "timetracking": {"originalEstimate":"8h"},
      "components": [{"name":"Backend"}],
      "fixVersions": [{"name":"v1.0"}]
    }
  }'
```

### Update issue (PUT)

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" -X PUT \
  -H "Content-Type: application/json" \
  "https://$JIRA_HOST/rest/api/3/issue/ACME-123" \
  -d '{
    "fields": {"timetracking": {"remainingEstimate":"4h"}},
    "update": {"comment":[{"add":{"body":{"type":"doc","version":1,"content":[{"type":"paragraph","content":[{"type":"text","text":"Iniciado handler OnSave"}]}]}}}]}
  }'
```

### Transition (workflow)

Status changes go via transitions endpoint, not field update.

```bash
# List available transitions
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" \
  "https://$JIRA_HOST/rest/api/3/issue/ACME-123/transitions"

# Apply transition (e.g., Start Progress = id 21)
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" -X POST \
  -H "Content-Type: application/json" \
  "https://$JIRA_HOST/rest/api/3/issue/ACME-123/transitions" \
  -d '{"transition":{"id":"21"}}'
```

### Add worklog (CompletedWork equivalent)

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" -X POST \
  -H "Content-Type: application/json" \
  "https://$JIRA_HOST/rest/api/3/issue/ACME-123/worklog" \
  -d '{
    "timeSpent":"3h",
    "comment":{"type":"doc","version":1,"content":[{"type":"paragraph","content":[{"type":"text","text":"Implementação handler OnSave"}]}]}
  }'
```

### Issue links (dependencies)

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" -X POST \
  -H "Content-Type: application/json" \
  "https://$JIRA_HOST/rest/api/3/issueLink" \
  -d '{
    "type":{"name":"Blocks"},
    "inwardIssue":{"key":"ACME-100"},
    "outwardIssue":{"key":"ACME-123"}
  }'
# ACME-123 blocks ACME-100
```

## Atlassian Document Format (ADF)

Descrições, comments, worklog usam ADF (não markdown nem HTML).

Estrutura básica:
```json
{
  "type": "doc",
  "version": 1,
  "content": [
    { "type": "heading", "attrs": {"level": 2}, "content": [{"type":"text","text":"Header"}] },
    { "type": "paragraph", "content": [{"type":"text","text":"Texto normal"}] },
    { "type": "bulletList", "content": [
      { "type": "listItem", "content": [{"type":"paragraph","content":[{"type":"text","text":"Item 1"}]}] }
    ] },
    { "type": "codeBlock", "attrs": {"language":"csharp"}, "content":[{"type":"text","text":"public class X{}"}] }
  ]
}
```

Markdown→ADF helpers: use bibliotecas (`prosemirror`-based) para converter.

## Custom fields

Cada Jira instance tem custom fields com IDs únicos (`customfield_10001`, etc.).

Discovery:
```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" "https://$JIRA_HOST/rest/api/3/field" | jq '.[] | {id, name}'
```

Common patterns:
- Story Points = `customfield_10016` (default)
- Epic Link = `customfield_10014`
- Sprint = `customfield_10020`

**Sempre confirme IDs no tenant antes de hardcode.**

## Field mapping (backlog ↔ Jira)

| Backlog | Jira |
|---------|------|
| `externalId` | `key` (ex: ACME-123) |
| `title` | `summary` |
| `description` | `description` (ADF) |
| `type` | `issuetype.name` (Task/Bug/Story/Epic) |
| `agent` | label `bot-<agent>` |
| `dependencies[]` | issue links (`Blocks` / `is blocked by`) |
| `estimateHours` | `timetracking.originalEstimate` (`"8h"`) |
| `actualHours` | worklog totals |
| `acceptanceCriteria[]` | custom field (varies) ou checklist plugin |
| `state` | workflow transition (não field direct) |
| `handoffNotes.summary` | comment (ADF) |

## Idempotency

Label pattern: `demanda-<slug>` + `task-<id>`. Search before create:

```bash
curl -u "$JIRA_EMAIL:$JIRA_TOKEN" \
  "https://$JIRA_HOST/rest/api/3/search?jql=labels%3D%22task-T01%22+AND+labels%3D%22demanda-visitas-obra%22"
```

## Anti-Patterns

- Tentar update `status` field (Jira recusa — use transition)
- Description em plain text/markdown (Jira espera ADF)
- Hardcoded `customfield_XXXXX` (varia por instance)
- Sync sem idempotency (cria duplicates)
- Webhooks sem signature verification (security)
- Timetracking ignorando `remainingEstimate` (planning falha)
