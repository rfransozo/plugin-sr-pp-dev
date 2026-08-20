---
name: work-tracker-sync-flow
description: Padrão completo para usar Azure DevOps / Planner / Jira / GitHub Projects como única fonte de verdade do backlog. Cobre inspect, provision, sync incremental, close-out, idempotência, mapeamento de campos. Sem arquivos paralelos.
---

> Derivado de `skills/work-tracker-sync-flow/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Work Tracker Sync Flow

Padrão para tratar o tracker (Azure DevOps, Microsoft Planner, Jira, GitHub Projects) como **única fonte de verdade** de backlog/tasks/issues/epics/stories. **Não há backlog local em arquivo**. TodoWrite é só sumário em-sessão; o tracker é o estado persistente.

## Hard rule

**Nunca crie `./backlog/<slug>.json` ou `./backlog/<slug>-imported.json`.** Tasks vivem só no tracker. Cache de IDs em memória/state file (`./_LLM/intake/<slug>.md`) é OK para resumability — não é backlog paralelo.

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

Não em JSON paralelo. Quando um executor termina, o orchestrator pega o resumo retornado e pede ao `work-tracker-engineer` para postar como comentário discussion no card.

### 5. Comments em PRIMEIRA PESSOA do usuário (sempre)

**Hard rule**: o plugin trabalha **no lugar do usuário** — todo comment posted no tracker é em primeira pessoa do usuário, como se ele mesmo estivesse comentando. **Nunca cite agentes do plugin pelo nome** (`pp-test-engineer`, `dataverse-plugin-engineer`, etc.) e **nunca use terceira pessoa neutra** ("o executor", "o agent fez").

| ❌ Errado (terceira pessoa / cita agente) | ✅ Correto (primeira pessoa do usuário) |
|------|-----|
| "O agent dataverse-plugin-engineer implementou AccountValidator" | "Implementei o AccountValidator" |
| "Executor produziu canvas form com validação delegada" | "Adicionei o canvas form de cadastro de visita com validação delegada" |
| "pp-test-engineer rodou 23 testes; verdict=pass; coverage=87%" | "Rodei 23 testes — todos passaram (coverage 87%)" |
| "O agent resolveu o bloqueio via aprovação" | "Resolvi o bloqueio: pedi signoff do admin do tenant na DLP, ele aprovou às 14:30" |
| "AskUserQuestion confirmou abordagem com retry exponencial" | "Confirmei com o usuário a abordagem com retry exponencial" |

Tom: profissional, direto, **primeira pessoa do usuário e conciso (alvo: ≤7 linhas por comment)**. Cite **decisões técnicas** inline ("fiz X **porque** Y") e **artefatos** (paths/links concretos). Como se você fosse o dev sênior reportando pro PM — não escrevendo post mortem.

### Verbosidade canônica

Comments no tracker são **enxutos**: 1 linha de resumo + ~2-3 bullets essenciais (artefatos + pendência). **Seções vazias não aparecem** (sem "Decisões: —" ou "Próximos passos: —" — omita a seção inteira). Quando o detalhe técnico for relevante mas longo, ele vai pra `./_LLM/reports/<date>.md`, spec (`./_LLM/specs/SPEC-*.md`) ou PR description — **não pro card**. Alvo: ≤7 linhas por comment.

**Única exceção: o plan comment** (`### Plan comment`, abaixo). Ele existe porque o tracker não deixa
criar cards, então a decomposição inteira mora num comentário só — e uma checklist truncada em 7 linhas
esconderia metade do plano de quem abriu o chamado. Teto próprio: **~12 linhas / 8 itens**. Precisa
estar escrito aqui, senão parece violação da regra.

### Handoff comment

```markdown
## Handoff — <ISO 8601>

Implementei o AccountValidator com Service Provider singleton (reuso de contexto).
- Artefatos: `src/Plugins/AccountValidator.cs`; `tests/AccountValidatorTests.cs` (5 tests, coverage 87%)
- Pendência: connection reference do SP aguarda aprovação DLP — pedi review pro admin
```

Note como o handoff:
- Não menciona o nome do agente que executou (`dataverse-plugin-engineer`)
- Usa "Implementei", "Usei", "Pedi review" (1ª pessoa)
- Cita decisão técnica **inline** no resumo (não em seção própria)
- Pendência só aparece se houver (omita o bullet inteiro se não houver bloqueio)
- Próximos passos: só inclua se for ação imediata pro reader (omita se óbvio pelo grafo de dependências)

### Test report em comment separado

Quando `pp-test-engineer` (test gate) produz report, o orchestrator pede pro `work-tracker-engineer` postar **comment separado** (não junto com o handoff acima):

```markdown
## Test report — <ISO 8601>

Rodei o test gate — verdict: **pass** (23 testes; coverage 87% no AccountValidator).
- ⚠️ Coverage em `CreditLogic.cs` ficou em 71% (aceito; helper low-risk, refactor em T08)
```

Só liste bullets de ressalva se houver `warning`/`fail`. Verdict `pass` limpo é **1 linha só**. Detalhe (test names, patterns aplicados, trx path) fica no report interno e no run de pipeline — não no card.

### Status update intermediário

Para tasks que demoram >1 sessão, post de status na transição parcial:

```markdown
## Status update — <ISO 8601>

Em curso: tests para PreImage delta (2/5 cenários cobertos). Próximo: null creditLimit.
```

1-2 linhas. Sem checklist emoji.

### Blocker note

Quando travado, documente explicitamente — as 3 seções abaixo são úteis pra desbloqueio rápido, mas com bullets de **1 linha cada**:

```markdown
## Bloqueio — <ISO 8601>

Travei em <task>: <causa em 1 linha>.

- Tentei: <abordagem 1> → falhou com <erro>; <abordagem 2> → não cobre <X>
- Preciso: <ação X do user/admin> ou mudança de approach (ver ADR-NNN)
- Impacto: bloqueia T0M, T0K (downstream)
```

Próximo executor que pegar uma task dependente lê o comentário do card pai/predecessor para entender o contexto — não consulta arquivo local.

### Plan comment (só em tracker com `capabilities.create: false`)

Substitui os cards `T01..T0N` quando a ferramenta não deixa criá-los — o caso do helpdesk, onde o
operador recebe chamados e não os cria. **Um** comentário por (chamado × demanda), atualizado por PATCH
a cada transição, com `v` incrementando. Nunca um segundo comentário: dois planos no mesmo chamado é bug
de idempotência, não histórico.

```markdown
## Plano de atendimento — <data>

Vou atacar esse chamado em 4 passos:
- [x] T01 · Reproduzir o erro no DEV
- [~] T02 · Corrigir a validação de crédito no plugin
- [ ] T03 · Testes automatizados do cenário
- [ ] T04 · Deploy em UAT + validação com o solicitante

Atualizo aqui conforme avanço.
<!-- pp:plan demanda=<slug> v=3 -->
```

`[ ]` pendente · `[~]` em andamento · `[x]` concluído · `[!]` bloqueado.

Primeira pessoa, como todos os outros (o solicitante lê isto). Mais de 8 itens: agrupe — o chamado não é
o lugar do WBS completo, que vive na spec.

## Field mapping per tool

(o "Local concept" abaixo é mental/em-contexto — **não persiste em arquivo**)

### Enum de estado normalizado

O plugin raciocina sobre **quatro** estados, independente da ferramenta:

```
pending | in_progress | blocked | done
```

É o vocabulário que o Execution Loop usa para decidir transição, e o que o `work-tracker-engineer` devolve em `normalizedState` (INSPECT) e `byNormalizedState` (STATUS). O estado **literal** da ferramenta (`Active`, `Doing`, `In Review`, `Aguardando`…) é preservado à parte em `state` / `byState` e serve só para exibição.

As tabelas abaixo são o mapa `normalizedState → campo da ferramenta` (escrita). Na leitura o mapa é invertido; **literal sem correspondência é erro** (`unmapped_states`), nunca default silencioso para `pending`.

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
| normalizedState=pending | `System.State=To Do` |
| normalizedState=in_progress | `System.State=Active` (or `Doing`) |
| normalizedState=done | `System.State=Resolved` (leaf) or `Closed` |
| normalizedState=blocked | `System.State=Active` + tag `blocked` |
| handoff summary | Discussion comment |

### Microsoft Planner

| Local concept | Planner field |
|---------------|---------------|
| externalId | `id` |
| title | `title` |
| description | `details/description` |
| normalizedState=pending | `percentComplete=0` |
| normalizedState=in_progress | `percentComplete=50` (leitura: `1..99`) |
| normalizedState=done | `percentComplete=100` |
| normalizedState=blocked | sem equivalente nativo — label `blocked` + `percentComplete` inalterado |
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
| normalizedState | escrita: workflow transition (POST `/issue/{key}/transitions`). Leitura: `fields.status.statusCategory.key` → `new`=pending, `indeterminate`=in_progress, `done`=done. `blocked` não tem categoria própria — detecte por label/flag do projeto |
| dependencies | issue links (`blocks` / `is blocked by`) |
| handoff summary | comment |

### GitHub Projects v2

| Local concept | Projects v2 field |
|---------------|-------------------|
| externalId | item id (graph node id) |
| title | issue/PR title |
| description | issue body |
| normalizedState | custom field Status: `Todo`=pending, `In Progress`=in_progress, `Done`=done. Coluna customizada fora desses três → `unmapped_states` |
| estimateHours | custom field (number) |
| dependencies | sub-issues / linked issues |
| handoff summary | issue comment |

## Idempotency keys

Para evitar duplicação:

- **Azure DevOps**: tag `demanda:<slug>` + `task:<id>` permite buscar antes de criar
- **Jira**: label `demanda-<slug>` + label `task-<id>`
- **Planner**: nome da task com sufixo `[<id>]`
- **GitHub Projects**: custom field "Local Task ID" preenchido com `<id>`
- **Helpdesk (`deskpro`)**: **marcador no corpo do comentário** — `<!-- pp:<slug>/T0N kind=<tipo> -->`, ou rodapé `— pp:<slug>/T0N` quando `commentBodyFormat: text`. É a única superfície de escrita garantida: helpdesk pode não ter tag nem custom field. Busca-se o marcador antes de escrever e faz-se **PATCH**, nunca um segundo comentário

Antes de provision: query por idempotency key. Se existe, atualiza em vez de criar.

## Auth setup checklist

| Tool | Pré-requisito | Var ambiente |
|------|---------------|--------------|
| Azure DevOps | PAT criado em ADO Settings → User Settings → PAT (escopo: Work Items R/W) | `AZDO_PAT`, `AZDO_ORG` |
| Jira | API token em https://id.atlassian.com/manage-profile/security/api-tokens | `JIRA_TOKEN`, `JIRA_EMAIL`, `JIRA_HOST` |
| Microsoft Planner | `mgc auth login --scopes "Tasks.ReadWrite Group.Read.All"` | (token via mgc) |
| GitHub Projects | `gh auth login` com escopos `project, repo` | (gerenciado pelo gh) |
| Helpdesk (`deskpro`) | `/pp-tracker-connect <slug>` já rodado + credencial no store DPAPI (`scripts/pp-helpdesk-auth.ps1 -Mode setup -Ref <credentialRef>`) | (nenhuma — endpoint e chave pública vêm do `trackerConfig`) |

## Close-out comment template (postado no card pai/epic via `/pp-tracker-sync --final`)

Sempre **primeira pessoa do usuário** e enxuto (mesma regra ≤7 linhas):

```markdown
## Sessão encerrada — <date> · demanda <slug>

Concluí 3/5: T01 (tabela visit + FLS), T03 (AccountValidator, 87% coverage), T05 (canvas form).
- Em andamento: T07 50% — falta integrar o PCF widget
- Bloqueado: T08 aguarda aprovação DLP do admin (pedi às 14h)

Detalhe completo: `./_LLM/reports/<date>.md`.
```

Listas só com itens reais — se nada em andamento ou bloqueado, **omita o bullet**. Comment é seu (do usuário) reportando trabalho do dia. Não é "a session ended with K/N tasks done by the agent".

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
