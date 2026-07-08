---
name: github-projects-patterns
description: GitHub Projects v2 — GraphQL API, items/fields/views, draft items, sub-issues, custom fields (Status/Priority/Iteration), gh CLI auth.
---

> Derivado de `skills/github-projects-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# GitHub Projects v2 Patterns

## What

Projects v2 é a versão moderna (2022+) — GraphQL-based, custom fields, multiple views (Board/Table/Roadmap). NÃO confundir com Projects classic (legacy).

## Auth

```bash
# Via gh CLI (recommended)
gh auth login --scopes "project,repo,read:org"
# Verify
gh auth status
gh api user
```

Para CI: `GH_TOKEN` env var (PAT com scopes `project, repo`).

## Project structure

| Concept | Description |
|---------|-------------|
| Organization Project | Single project per organization, items can be issues/PRs/draft |
| User Project | Personal |
| Item | Issue, PR, ou draft item |
| Field | Built-in (Status, Title, Assignees, Labels, Milestone, Linked PRs) ou custom |
| View | Board, Table, Roadmap, Iteration |

## Common operations (GraphQL)

### List projects of an org

```bash
gh api graphql -f query='
  query($org: String!) {
    organization(login: $org) {
      projectsV2(first: 20) {
        nodes { id number title shortDescription }
      }
    }
  }
' -f org=acme
```

### Get project items

```bash
gh api graphql -f query='
  query($org: String!, $number: Int!) {
    organization(login: $org) {
      projectV2(number: $number) {
        id
        items(first: 100) {
          nodes {
            id
            content {
              ... on Issue { number title state body }
              ... on PullRequest { number title state }
              ... on DraftIssue { id title body }
            }
            fieldValues(first: 20) {
              nodes {
                ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2Field { name } } }
                ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2Field { name } } }
                ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } }
              }
            }
          }
        }
      }
    }
  }
' -f org=acme -F number=42
```

### Create draft item

```bash
gh project item-create 42 --owner acme --title "Modelar VisitReport" --body "Schema completo..."
```

### Add issue/PR to project

```bash
# Issue
gh issue edit <issue-number> --repo acme/repo --add-project "Power Platform Backlog"
# PR
gh pr edit <pr-number> --repo acme/repo --add-project "Power Platform Backlog"
```

### Update field value

Get field IDs first:
```bash
gh api graphql -f query='
  query($org: String!, $number: Int!) {
    organization(login: $org) {
      projectV2(number: $number) {
        fields(first: 30) {
          nodes {
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name options { id name } }
          }
        }
      }
    }
  }
' -f org=acme -F number=42
```

Update single-select (e.g., Status field):
```bash
gh api graphql -f query='
  mutation {
    updateProjectV2ItemFieldValue(input: {
      projectId: "PVT_kwDOABC...",
      itemId: "PVTI_lADOABC...",
      fieldId: "PVTSSF_lADOABC...",
      value: { singleSelectOptionId: "abc123" }
    }) {
      projectV2Item { id }
    }
  }
'
```

Update text/number field:
```bash
gh api graphql -f query='
  mutation {
    updateProjectV2ItemFieldValue(input: {
      projectId: "PVT_...",
      itemId: "PVTI_...",
      fieldId: "PVTF_...",
      value: { number: 8.0 }
    }) {
      projectV2Item { id }
    }
  }
'
```

### Sub-issues (preview, GA in 2025)

Use Issue Forms ou tasklists em issue body:

```markdown
## Sub-tasks

- [ ] #123 Modelar schema
- [ ] #124 Plugin de validação
- [ ] #125 Test cases
```

GitHub renders como tasklist com progress.

## Field mapping (backlog ↔ Projects v2)

| Backlog | Projects v2 |
|---------|-------------|
| `externalId` | item id (graph node id) |
| `title` | issue/PR title ou draft title |
| `description` | issue/PR body ou draft body |
| `state` | custom field "Status" (Todo / In Progress / Done) |
| `agent` | label (no repo associado) ou custom field "Assignee Bot" |
| `estimateHours` | custom field "Estimate (h)" (Number) |
| `dependencies[]` | linked issues (em body) ou tasklist |
| `acceptanceCriteria[]` | tasklist no body |

## Custom fields setup

Em Project → Settings → "+ New field":
- Type: Single-select / Number / Text / Date / Iteration
- Name: descriptive
- Options (for select): add each

Recomendado para PP delivery:
- **Status** (single-select): Todo / In Progress / Blocked / Done
- **Priority** (single-select): Low / Medium / High / Critical
- **Estimate (h)** (number)
- **Iteration** (iteration field — sprints)
- **Bot Agent** (text ou single-select)
- **Local Task ID** (text — for idempotency)

## Idempotency

Custom field "Local Task ID" preenchido com `<demand-slug>:<task.id>`. Query before create:

```bash
gh api graphql -f query='
  query($org: String!, $number: Int!, $localId: String!) {
    organization(login: $org) {
      projectV2(number: $number) {
        items(first: 100) {
          nodes {
            id
            fieldValues(first: 20) {
              nodes {
                ... on ProjectV2ItemFieldTextValue {
                  text
                  field { ... on ProjectV2Field { name } }
                }
              }
            }
          }
        }
      }
    }
  }
' -f org=acme -F number=42 -f localId="visitas-obra:T01"
# Filter client-side
```

## Anti-Patterns

- Usar Projects classic em código novo (deprecated)
- REST v3 endpoints para Projects (não suportam v2 — use GraphQL)
- Ignorar rate limits GraphQL (5000 points/h)
- Field names duplicated (case-sensitive)
- Sub-tasks via separate issues sem tasklist linking
- Sem custom field "Local Task ID" (cria duplicates)
