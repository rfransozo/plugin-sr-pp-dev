---
description: "Lista cards atribuídos ao usuário no tracker (Azure DevOps / Planner / Jira / GitHub Projects) ou chamados abertos num helpdesk conectado (classe deskpro, ordenados por SLA e prioridade), deixa escolher um e delega via /pp-task. Útil para sessões \"qual a próxima coisa?\" sem ter ID em mãos."
agent: agent
argument-hint: "[--tool <azure-devops|jira|planner|github-projects|deskpro>] [--instance <slug>] [--state <active|todo|blocked|open|all>] [--top N]"
---

# /pp-pickup

**Input**: ${input:args}

Caso típico: você abre Claude Code de manhã sem saber qual task pegar. `/pp-pickup` busca o tracker com filtro "atribuído a mim, ainda não done", mostra a fila e te deixa escolher.

## Comportamento

### Step 1 — Detect tool + auth

Mesma detecção do `/pp-task`:
- Sem `--tool`: infere por env (`AZURE_DEVOPS_ORG` setado → `azure-devops`), `gh auth status` → `github-projects`, `JIRA_TOKEN` → `jira` — sempre no enum canônico, nunca no alias
- Com `--tool <X>`: força a ferramenta especificada
- `--tool deskpro`: exige uma instância. `--instance <slug>` força; sem ela, resolve pelo contexto do
  projeto (`tracker_instance` em `project.md` / `CONSTITUTION.md`); nada resolvido → `AskUserQuestion`
  listando as instâncias com `trackerConfig` gravado
- Múltiplos disponíveis: `AskUserQuestion` ("Qual tracker buscar?")

Auth check abort acionável se não autenticado.

### Step 2 — Identificar usuário

**Delegação preferred**: passe a tarefa de identificação para o `work-tracker-engineer` no prompt do MY_QUEUE (Step 3) — ele já tem estratégia MCP-first + CLI fallback por tool. Não tente identificar diretamente aqui.

Caso precise resolver identidade antes (ex: para mensagem de UX), as fontes por tool com fallback são:
- **ADO**: `mcp__ado__core_get_identity_ids` se MCP disponível; senão `az account show` (email do tenant logado).
- **GitHub**: GitHub MCP **NÃO é bundled** neste plugin (só host-injection). Fallback canônico: `gh api user --jq .login` (CLI). Se `mcp__github__get_me` estiver disponível por host-injection, use; senão CLI.
- **Jira**: env `JIRA_EMAIL` ou `jira-cli me`.
- **Planner**: `mgc me get`.
- **Helpdesk (`deskpro`)**: **não** improvise. A identidade sai de `trackerConfig.identity` (`jwt-sub` /
  `email` / `profiles-lookup`) — é o que torna o G3 executável. `identity` ausente ⇒ o agent recusa com
  `identity_unresolved`, e a saída é re-rodar `/pp-tracker-connect`, não adivinhar a coluna.

### Step 3 — Query "minha fila"

Invoca: `Task(subagent="work-tracker-engineer", prompt="MY_QUEUE mode (subset de STATUS): tool=<tool>. Resolve identidade do user (MCP-first + CLI fallback conforme tool: az account show / gh api user / JIRA_EMAIL / mgc me get). Filtre cards onde assignedTo=user AND state IN [<state-filter>]. Default state-filter: 'Active', 'To Do', 'Doing', 'Pending', 'Blocked' (excluir done/closed/resolved). Retorne lista (max <top> items) com (externalId, title, state, type, parent, areaPath, lastModified, isBlocked, blockedReason).")`

Em `deskpro` o prompt passa **`instance=<slug>` e `env=<env>`** em vez de identidade resolvida aqui — o
agent lê o `trackerConfig` e monta o filtro a partir de `identity`. O state-filter sai dos **literais do
`stateMap`** que não mapeiam para `done`, nunca de uma lista de nomes em inglês. Campos extras no
retorno: `priority`, `requester`, `slaDueAt`.

### Step 4 — Apresentar fila

Output em pt-BR ordenado por:
1. **Active/Doing** primeiro (você estava trabalhando nessas)
2. **Blocked** logo depois (surface pra resolver)
3. **To Do** ordenado por `lastModified` desc (recentemente discutidas primeiro)

Em `deskpro` a ordenação primária é **`slaDueAt` asc, depois `priority`**: num helpdesk quem manda é o
prazo, não a data da última edição. Chamado com SLA vencido aparece marcado no topo, antes de qualquer
agrupamento por estado.

**Aviso de read-only na própria fila, não depois da escolha.** Se `capabilities.updateStatus`/`comment`
são `false` (o caso de `deskpro` com `authorization.informed != true`), o cabeçalho da fila diz: "escrita
desabilitada nesta instância — posso executar a task, mas o handoff sai para você colar". O `/pp-task`
que recebe a escolha entra no mesmo modo (Step 5.5 de lá). Descobrir isso só ao final da execução seria
a mesma armadilha que o P0 evita no Intake.

Format:
```markdown
## Sua fila no <tool>

🟡 **Active** (3)
1. AB#1234 — "Validar AccountValidator com FakeXrmEasy" [plugin-cs] · last edit 2h ago
2. AB#1242 — "PCF CreditWidget render fix" [pcf] · last edit 1d ago
3. AB#1238 — "Canvas form submit handler" [canvas] · last edit 3d ago

🔴 **Blocked** (1)
4. AB#1245 — "Deploy DLP policy" [solution] · BLOCKED: aguardando aprovação tenant admin · 2d ago

⚪ **To Do** (5)
5. AB#1250 — "Logic App ETL nightly" [logic-app] · created 1d ago
6. AB#1251 — "Power BI report Vendas" [power-bi] · created 1d ago
...

[Outros]
```

### Step 5 — Seleção

`AskUserQuestion`: "Qual card pegar? (1-N) Ou outro tipo de ação:"
- 1-5: escolhe o card e segue para Step 6
- "Outros": prompt secundário com lista expandida (todos os blocked + todos os to-do, sem cap)
- "Resolver bloqueios": filtra só os bloqueados, lista ações sugeridas
- "Cancelar": sai sem ação

### Step 6 — Delegate to /pp-task

Após escolha, invoca o fluxo do `/pp-task <externalId>` (Step 4 onwards do `/pp-task`):
- Contexto cliente
- Determinar engineer
- Transition + execute
- Test gate
- Sync close-out

`/pp-pickup` é syntactic sugar — não duplica lógica, só facilita a escolha.

## Flags

- `--tool <azure-devops|jira|planner|github-projects>` — força a ferramenta. Útil em multi-tracker setups. Enum canônico em `pp-knowledge-curation-patterns`; os aliases `ado`, `github`/`gh` e `msplanner` são aceitos aqui e normalizados antes de qualquer decisão.
- `--state <active|todo|blocked|open|all>` — filtro de state. **Default `open`** = `Active` + `To Do` + `Doing` + `Pending` + `Blocked` (excluindo done/closed/resolved). `active` = só Active/Doing. `todo` = só To Do/Pending. `blocked` = só blocked (útil para resolver bloqueios em batch). `all` inclui done recentes para retrospectiva.
- `--top N` — limita quantos cards mostrar (default 10). Use `--top 30` se sua fila é grande.

## Examples

```
/pp-pickup
# → lista 10 cards Active/To Do atribuídos a mim, AskUserQuestion

/pp-pickup --tool ado --top 20
# → lista 20 cards do ADO, força tool específica

/pp-pickup --state all
# → inclui blocked + recently done na lista (útil pra retrospectiva)

/pp-pickup --state active --top 3
# → super-focused: só os 3 Active mais recentes
```

## Quando NÃO usar

- Você já sabe o ID → `/pp-task <id>` direto
- Quer continuar demanda específica → `/pp-resume-demand <slug>` (lista filtrada por demanda, não por user)
- Demanda nova → `/pp-intake`

## Hard rules

1. **Tracker é fonte única** — não cacheia fila localmente
2. **work-tracker-engineer é o único que toca o tracker** — `/pp-pickup` delega via Task subagent
3. **Filter strict por user** — não mostra fila de outras pessoas (privacy/governance)
4. **Após pickup, mesmo Test Gate** — `/pp-task` mantém o gate

## Output

- Lista exibida ao usuário (markdown)
- Após seleção: redirect para `/pp-task <id>` com TodoWrite + execução

Skills: `work-tracker-sync-flow`. Reference: `/pp-task`, `pp-orchestrator` Execution Loop.
