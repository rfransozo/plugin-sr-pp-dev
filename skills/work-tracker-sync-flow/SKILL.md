---
name: work-tracker-sync-flow
description: Padrão completo para usar Azure DevOps / Planner / Jira / GitHub Projects como única fonte de verdade do backlog. Cobre inspect, provision, sync incremental, close-out, idempotência, mapeamento de campos. Sem arquivos paralelos.
origin: Plugin Sr PP Dev
---

# Work Tracker Sync Flow

Padrão para tratar o tracker (Azure DevOps, Microsoft Planner, Jira, GitHub Projects) como **única fonte de verdade** de backlog/tasks/issues/epics/stories. **Não há backlog local em arquivo**. TodoWrite é só sumário em-sessão; o tracker é o estado persistente.

## Hard rule

**Nunca crie `./backlog/<slug>.json` ou `./backlog/<slug>-imported.json`.** Tasks vivem só no tracker. Cache de IDs em memória/state file (`./intake/<slug>.md`) é OK para resumability — não é backlog paralelo.

## When to Activate

- P1 TRACKER_INSPECT (consultar plano existente)
- P8 TRACKER_PROVISIONING (definir tracker para uma demanda nova)
- P9.4 PROVISION (criar cards no tracker a partir das tasks desenhadas em P9.3)
- Sync incremental (a cada transição de task no TodoWrite ↔ card no tracker)
- Close-out (`/pp-tracker-sync --final` no fim da sessão)

## Core Principles

### 1. MCP-first, REST fallback

Sempre tente MCP server da ferramenta primeiro (auth gerenciado, schema tipado). Se não disponível, caia para REST/CLI.

**Good:**
```
Try: MCP azure-devops-mcp
On error: fall back to az devops + curl + AZDO_PAT env var
```

### 2. Idempotência absoluta

Toda operação de write é idempotente. Antes de PATCH:
1. GET o card atual
2. Compute diff entre estado local e tracker
3. PATCH só campos que mudaram

**Good:**
```python
current = get_card(external_id)
if current.state != desired_state:
    patch_card(external_id, state=desired_state)
```

**Bad:**
```python
patch_card(external_id, state=desired_state)  # sempre dispara write
```

### 3. Sync híbrido (incremental + close-out)

| Quando | O que sincroniza |
|--------|------------------|
| Tarefa transiciona pending→in_progress | state + comment "iniciado" |
| Tarefa transiciona in_progress→done | state + completedWork + handoff summary (como **comentário** no card) |
| Tarefa transiciona →blocked | tag/label `blocked` + comment com razão |
| Stop hook (`--final`) | Todos campos finais + comment de sumário no card pai |

### 4. handoffNotes vivem como comentários no card

Não em JSON paralelo. Quando um executor termina, o orchestrator pega o resumo retornado e pede ao `work-tracker-engineer` para postar como comentário discussion no card. Estrutura recomendada:

```markdown
## Handoff — <agent> · <ISO 8601>

**Resumo**: <2-3 linhas>
**Artefatos**: src/Plugins/AccountValidator.cs, tests/AccountValidatorTests.cs
**Decisões**: usei Service Provider singleton, sem retry interno (deixei pro caller)
**Perguntas em aberto**: connection reference do SP precisa de aprovação DLP
```

Próximo executor que pegar uma task dependente lê o comentário do card pai/predecessor para entender o contexto — não consulta arquivo local.

## Field mapping per tool

(o "Local concept" abaixo é mental/em-contexto — **não persiste em arquivo**)

### Azure DevOps

| Local concept | Azure DevOps field |
|---------------|--------------------|
| local id (T0N) | tag `task:T0N` (idempotency) |
| externalId | `System.Id` |
| title | `System.Title` |
| description | `System.Description` (HTML) |
| type | Work Item Type (Task/Bug/User Story/Feature/Epic) |
| agent | Tag: `bot:<agent>` |
| dependencies | Predecessor links via `System.LinkTypes.Dependency-Reverse` |
| estimateHours | `Microsoft.VSTS.Scheduling.OriginalEstimate` |
| actualHours | `Microsoft.VSTS.Scheduling.CompletedWork` |
| acceptanceCriteria | `Microsoft.VSTS.Common.AcceptanceCriteria` (HTML list) |
| state=pending | `System.State=To Do` |
| state=in_progress | `System.State=Active` (or `Doing`) |
| state=done | `System.State=Resolved` (leaf) or `Closed` |
| state=blocked | `System.State=Active` + tag `blocked` |
| handoff summary | Discussion comment |

### Microsoft Planner

| Local concept | Planner field |
|---------------|---------------|
| externalId | `id` |
| title | `title` |
| description | `details/description` |
| state=in_progress | `percentComplete=50` |
| state=done | `percentComplete=100` |
| acceptanceCriteria | `details/checklist` (each criterion = checklist item) |
| dependencies | n/a (Planner não suporta nativamente; use label "depends-on:Tnn") |

### Jira

| Local concept | Jira field |
|---------------|-----------|
| externalId | `key` |
| title | `summary` |
| description | `description` (ADF) |
| type | `issuetype.name` |
| agent | `labels` (`bot-<agent>`) |
| estimateHours | `timeoriginalestimate` (em segundos) |
| actualHours | worklog (`/issue/{key}/worklog`) |
| acceptanceCriteria | custom field (configurável) ou checklist |
| state | workflow transition (POST `/issue/{key}/transitions`) |
| dependencies | issue links (`blocks` / `is blocked by`) |
| handoff summary | comment |

### GitHub Projects v2

| Local concept | Projects v2 field |
|---------------|-------------------|
| externalId | item id (graph node id) |
| title | issue/PR title |
| description | issue body |
| state | custom field (Status: Todo/In Progress/Done) |
| estimateHours | custom field (number) |
| dependencies | sub-issues / linked issues |
| handoff summary | issue comment |

## Idempotency keys

Para evitar duplicação:

- **Azure DevOps**: tag `demanda:<slug>` + `task:<id>` permite buscar antes de criar
- **Jira**: label `demanda-<slug>` + label `task-<id>`
- **Planner**: nome da task com sufixo `[<id>]`
- **GitHub Projects**: custom field "Local Task ID" preenchido com `<id>`

Antes de provision: query por idempotency key. Se existe, atualiza em vez de criar.

## Auth setup checklist

| Tool | Pré-requisito | Var ambiente |
|------|---------------|--------------|
| Azure DevOps | PAT criado em ADO Settings → User Settings → PAT (escopo: Work Items R/W) | `AZDO_PAT`, `AZDO_ORG` |
| Jira | API token em https://id.atlassian.com/manage-profile/security/api-tokens | `JIRA_TOKEN`, `JIRA_EMAIL`, `JIRA_HOST` |
| Microsoft Planner | `mgc auth login --scopes "Tasks.ReadWrite Group.Read.All"` | (token via mgc) |
| GitHub Projects | `gh auth login` com escopos `project, repo` | (gerenciado pelo gh) |

## Close-out comment template

```markdown
## Sessão encerrada — <date>

**Demanda**: <slug>
**Tasks concluídas**: K/N (links: T01, T03, T05)
**Em andamento**: T07 (50% — falta integrar PCF)
**Bloqueios**: T08 (aguardando aprovação DLP)

**Próxima sessão**: continua T07 + começa T09.

📄 Status report completo: ./reports/<date>.md
```

## Error handling

| Erro | Ação |
|------|------|
| 401 Unauthorized | Falha auth → marca `[!]` no state file, surface error com remediation, **não retry silencioso** |
| 429 Too Many Requests | Exponential backoff (1s, 2s, 4s, 8s, max 60s) com jitter |
| 404 Not Found (durante sync) | Card foi deletado externamente → marca task local como órfã, pergunta usuário |
| 5xx | Retry 3× com backoff |

## Anti-Patterns

- **Criar `./backlog/<slug>.json` ou `<slug>-imported.json`** — backlog paralelo é proibido, fonte de verdade é só o tracker
- Sync sem checar diff (escrita desnecessária)
- Provision sem idempotency key (cria duplicatas)
- Auth silenciosamente falhando + retry forever
- Comment posting em loop sem rate limit
- Mapping incompleto (perde fields como AreaPath/IterationPath)
- Update de card sem registrar invocação na Auditoria do state file
- Persistir `handoffNotes` em arquivo em vez de comentário no card
