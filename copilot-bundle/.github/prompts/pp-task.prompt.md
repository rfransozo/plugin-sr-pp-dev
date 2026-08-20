---
description: Avança UMA task/issue específica do tracker (Azure DevOps / Planner / Jira / GitHub Projects) ou UM chamado de helpdesk conectado (classe deskpro) sem rodar intake completo. Lê o card pelo ID, contextualiza com ./_LLM/context/<client>.md, delega ao engineer correto, passa pelo test gate e sincroniza de volta.
agent: agent
argument-hint: <externalId> [--instance <slug>] [--no-test-gate]
---

# /pp-task

**Input**: ${input:args}

Fluxo do dia-a-dia: "o gerente jogou a issue AB#1234 pra mim, vamos lá". Pula `pp-intake` (P0-P10) — pressupõe que a task já foi planejada/aprovada por estar no tracker.

## Quando usar (vs alternativas)

| Caso | Use |
|------|-----|
| Card único do tracker, "vamos executar essa" | **`/pp-task <id>`** |
| Demanda nova ponta-a-ponta | `/pp-intake` |
| Continuar demanda já aprovada (P10 OK), próximas tasks pendentes | `/pp-resume-demand <slug>` |
| Quero ver minha fila e escolher um card | `/pp-pickup` |

## Comportamento

### Step 1 — Parse do ID

Aceita:
- ADO: URL completa `https://dev.azure.com/<org>/<project>/_workitems/edit/1234` (preferred, sem ambiguidade), `AB#1234` (org/project resolvidos via `AZURE_DEVOPS_ORG` + `git remote get-url origin` se for repo ADO), ou só `1234` (org/project obrigatórios via URL completa OU detecção do remote — caso ambíguo, AskUserQuestion para confirmar org/project)
- Jira: `ACME-123`, URL `https://acme.atlassian.net/browse/ACME-123`
- GitHub: `acme/repo#42`, URL `https://github.com/acme/repo/issues/42`
- Planner: task GUID ou URL
- Helpdesk (`deskpro`): `DP#<número>` ou `DP#<uuid8>`, ou a URL da app. `--instance <slug>` força a
  instância; sem ela, resolve pelo contexto do projeto (`tracker_instance`), e só então pergunta.
  O prefixo `DP#` existe justamente para não colidir com `AB#` no parse

Detecção da ferramenta segue a mesma lógica do `/pp-review-pr` (URL pattern + fallback para `git remote get-url origin` ou env). Para ADO especificamente, **não** assumir env var `AZURE_DEVOPS_PROJECT` (não é convenção do repo) — se org+project não são deriváveis, AskUserQuestion.

### Step 2 — Auth check

Confirma que o MCP/CLI da ferramenta detectada está acessível:
- ADO: `mcp__ado__*` disponível (set `AZURE_DEVOPS_ORG` + `az login`); fallback `az devops`
- Jira: `JIRA_TOKEN` + `JIRA_EMAIL` env
- GitHub: `mcp__github__*` host-injected ou `gh auth status`
- Planner: `mgc auth login` ativo

Aborta com instrução acionável se não autenticado.

### Step 3 — Fetch card

Invoca: `Task(subagent="work-tracker-engineer", prompt="INSPECT mode (single item): tool=<tool>, externalId=<id>. Em deskpro, passe TAMBÉM instance=<slug> e env=<env> — sem eles o agent não localiza o consultancy.md nem carrega o trackerConfig. Retorne JSON com title, description, type, state, parent, assignedTo, areaPath, tags, acceptanceCriteria, dependencies. Inclua handoff comments anteriores se houver (últimos 3).")`

Resultado entra no contexto da sessão (NÃO grava em `./backlog/*.json` — hard rule do plugin).

### Step 4 — Contexto cliente

Detecta `./_LLM/context/<client>.md`:
- Por tag no card (`client:acme`)
- Por areaPath/project (mapeamento heurístico)
- Senão: `Glob ./_LLM/context/*.md` + `AskUserQuestion` se >1

Lê tenant URL, ambientes, DLP, ADRs prévios, calibração — para o executor ter contexto. Distinto de `/pp-intake` que questiona o usuário; aqui só lê o que existe.

### Step 5 — Determinar `task.type` + engineer

Heurística (ordem de prioridade):
1. **Tag explícita** no card (ex: `bot:dataverse-plugin-engineer` → vai pra dataverse-plugin-engineer)
2. **Card type** + `title`/`description` keywords:
   - "PCF" + `*.tsx` no description → `pcf` → pcf-engineer
   - "plugin" + "C#" + Dataverse → `plugin-cs` → dataverse-plugin-engineer
   - "Canvas" + Power Fx → `canvas` → power-apps-engineer
   - "flow" + "Dataverse trigger" → `automate-flow` → power-automate-engineer
   - (etc — match com Delegation Matrix do orchestrator)
3. **Fallback**: `AskUserQuestion` ao usuário se a heurística retorna ambíguo ou nenhum match

Se `pp-orchestrator` está rodando (sessão de demanda em andamento), reutilizar a sua delegation logic em vez de duplicar.

### Step 5.5 — Checar `capabilities` (trackers read-only)

Antes de qualquer transição, leia `trackerConfig.capabilities` da instância. Com `updateStatus` **ou**
`comment` em `false` — o caso de `deskpro` enquanto `authorization.informed != true` (G11) — o comando
entra em **modo read-only**:

| Etapa | Tracker com escrita | Tracker read-only |
|---|---|---|
| Step 6.1 transição de status | SYNC `state=Active` | **pulada** |
| Step 6.2–6.4 execução | igual | **igual** — contexto, constitution, gatekeeper, executor |
| Step 7 test gate | igual | **igual** |
| Step 8 close-out | SYNC + comments | **pulada**; em vez disso, imprime o que teria sido postado |

Avise **antes de executar**, não depois: "Esta instância é read-only (escrita desabilitada pelo G11) —
vou executar a task e te entregar o handoff pronto para colar; não vou mexer no chamado."

O que **não** muda: a task é executada de verdade, o test gate roda de verdade, e o verdict vale. O que
some é só a escrita de volta no tracker.

### Step 6 — Transition + Execute

1. `work-tracker-engineer` SYNC mode: card `state=Active/In Progress`, comment "Iniciado por <agent>".
   **Read-only** (Step 5.5): pule este item inteiro
2. **Constitution injection (opt-in)** — `Test-Path ./CONSTITUTION.md`. Se existir, prepend ao prompt do executor um bloco `**Constitution rules (must respect):**` com `## Hard Rules` (top 8 itens) + `## Identity Duality`, separado do resto por `---`. Skip silencioso se ausente. Mesmo mecanismo do `pp-orchestrator` Execution Loop Step 2.5 — ver skill `pp-constitution-patterns`.
3. Invoke executor com prompt incluindo:
   - `task.externalId`, `task.type`, `task.title`, `task.description`, `task.acceptanceCriteria`
   - Contexto cliente (resumo)
   - Handoff comments anteriores se houver
   - **Gatekeeper directive** (se `task.type` é code-heavy — mesma lista do Step 7): "antes de gerar código, liste premissas críticas, sinalize incertezas, PARE e reporte no return se uma premissa bloqueante for incerta, e considere erro/edge antes do happy path" (ver `pp-delivery-flow` → Gatekeeper)
4. Wait for executor return (handoff notes structured)

### Step 7 — Test Gate (opt-out via `--no-test-gate`)

Mesmo gate do `pp-orchestrator` Execution Loop:

- Para `task.type ∈ {plugin-cs, cwa, custom-api, pcf, canvas, mda, custom-page, automate-flow, desktop-flow, azure-func, logic-app, code-app, virtual-table, agent-flow, power-pages}` (source-of-truth: `pp-orchestrator` Execution Loop Step 5): invoca `pp-test-engineer` (test-after default)
- Verdict `pass` → mark done; `warning` → AskUserQuestion; `fail`/`blocked` → não mark done, post comment de bloqueio

Use `--no-test-gate` quando:
- Task é hotfix urgente com test impossível (raro)
- Task é doc-only / config change com low risk
- Test infra está quebrada e você está debugando o test gate em si

Sempre logue justificativa se usar `--no-test-gate`.

### Step 8 — Sync close-out

`work-tracker-engineer` SYNC mode:
- Card `state=Resolved/Done`, `completedWork=<actualHours>`
- Post handoff comment do executor (Markdown estruturado: Resumo, Artefatos, Decisões, Perguntas em aberto)
- Post test report como comment separado (se gate rodou)

**Modo read-only** (Step 5.5): nada é postado. Em vez disso, imprima na sessão, em bloco de código
pronto para colar, o **handoff no formato canônico** do `work-tracker-sync-flow` (≤7 linhas, 1ª pessoa)
e o test report. Termine dizendo o estado sugerido do chamado e **por que** não foi aplicado —
`authorization.informed: false`, decisão de política, não falha técnica. Não invente que sincronizou.

## Flags

- `--no-test-gate` — pula `pp-test-engineer`. Use só com justificativa documentada no card.

## Examples

```
/pp-task AB#1234
# → fetch card 1234 do ADO, detecta task.type=plugin-cs, delega
#   para dataverse-plugin-engineer, test gate, sync close-out

/pp-task ACME-456
# → fetch issue Jira, detecta task.type=pcf, delega para pcf-engineer

/pp-task https://github.com/acme/portal/issues/42
# → fetch issue GitHub, detecta task.type=spfx, delega para
#   sharepoint-engineer

/pp-task 1234 --no-test-gate
# → após justificativa via AskUserQuestion, executa sem invocar
#   pp-test-engineer (NÃO RECOMENDADO — só para doc/config)
```

## Hard rules (herdadas do orchestrator)

1. **Tracker é a única fonte de verdade** — nunca grave o card em `./backlog/*.json` (hook PreToolUse do plugin já bloqueia)
2. **work-tracker-engineer é o único agent que toca o tracker** — delegação para ele para INSPECT/SYNC
3. **Test gate é mandatory por default** — `--no-test-gate` requer justificativa
4. **Comunicação com usuário em pt-BR**

## Output

- TodoWrite com 1 item (a task) que evolui pending → in_progress → done/blocked
- Card no tracker atualizado (state, completedWork, comments)
- Logs em `./_LLM/reports/<YYYY-MM-DD>.md` (Stop hook consolida no final da sessão)

Skills: `pp-delivery-flow`, `work-tracker-sync-flow`, `pp-tdd`. Reference: `pp-orchestrator` Execution Loop section + Delegation Matrix.
