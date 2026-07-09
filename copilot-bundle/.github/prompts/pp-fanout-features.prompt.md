---
description: Parallel feature delivery via git worktrees + Task subagents. Recebe lista de features, cria 1 worktree+branch por feature, spawna agent específico em cada um trabalhando em isolamento, abre PRs draft em paralelo. Coordinator (este command) reconcilia conflitos e sequencia merges. Use para entregar 3-8 features independentes numa única run supervisionada.
agent: agent
argument-hint: <feature1> | <feature2> | <feature3> [...] [--max-parallel N] [--dry-run] [--no-pr]
---

# /pp-fanout-features

**Input**: ${input:args}

Comprime dias de delivery sequencial em uma única run paralela. Cada feature roda num **git worktree** isolado para evitar conflito; cada worktree tem um Task subagent dedicado fazendo a entrega; um coordinator (você, o orchestrator) reconcilia ao final.

**Quando usar**:
- 3-8 features razoavelmente independentes (ex: "add Dataverse MCP", "add solution-checker hook", "expand canvas-app skill", "add accessibility-reviewer agent")
- Tasks paralelizáveis em código (não dependem umas das outras)
- Você (usuário) quer supervisionar uma única conversa em vez de iniciar 5 sessões

**Quando NÃO usar**:
- Features com ordering/dependency forte (ex: "criar agent X" + "/pp-X que invoca o agent X" — segunda depende da primeira)
- Features que tocam os mesmos arquivos (conflitos garantidos)
- Tasks que requerem `AskUserQuestion` constante (paralelo prejudica isso)

## Flags

- `--max-parallel N` — limita worktrees concorrentes (default: 5). Útil em máquinas com pouca RAM.
- `--dry-run` — **só imprime o plano** (slug + branch + worktree path + subagent escolhido por feature). **Não cria worktrees, não cria branches, não spawna agents, não abre PR.** Use para validar o plano antes de executar.
- `--no-pr` — executa o fanout completo (cria worktrees, spawna agents, commita), **mas não abre PRs**. Deixa só os branches locais. Use quando você quer revisar os commits manualmente antes de push/PR.

## Comportamento

### Step 1 — Parse features

Argumento é lista pipe-separated:

```
/pp-fanout-features add Dataverse MCP | add solution-checker hook | expand canvas-app skill
```

Para cada feature, derive:
- **slug** kebab-case (ex: `add-dataverse-mcp`)
- **agent target** (heurística: feature contém "agent X" → mexe em `agents/`; "command Y" → `commands/`; "skill Z" → `skills/`; etc.)

### Step 2 — Setup worktrees

```bash
mkdir -p ../worktrees

for feature in <list>; do
  slug=<derived>
  git worktree add "../worktrees/$slug" -b "claude/fanout-$slug" main
done
```

Cada worktree é um clone físico apontando para a mesma `.git`, mas com working tree e branch separados. Edits num worktree não afetam outros.

Validação prévia: confirma que `../worktrees/` é writable e não há clash com worktrees existentes (`git worktree list`).

### Step 3 — Spawn Task subagents in parallel

Em **uma única mensagem** com múltiplas chamadas `Task`:

```
Task(
  subagent="<chosen-engineer>",
  prompt="Você está num git worktree em ../worktrees/<slug-1>. Branch: claude/fanout-<slug-1> base main.
  Feature: <description>.
  Tarefas:
  1. cd ../worktrees/<slug-1> e implemente a feature
  2. Atualize metadata (README, plugin.json, package.json conforme apropriado)
  3. Rode /pp-validate localmente; corrija findings críticos
  4. Commit com mensagem clara
  5. Retorne sumário: arquivos tocados, decisões-chave, possíveis conflitos com outras features (cite paths)
  Você NÃO abre PR (coordinator faz isso)."
)
Task(subagent="<chosen-engineer-2>", prompt="... feature 2 ...")
Task(subagent="<chosen-engineer-3>", prompt="... feature 3 ...")
```

**Constitution injection (opt-in)** — antes de spawnar os fanout agents, `Test-Path ./CONSTITUTION.md`. Se existir, prepend a cada prompt de fanout um bloco `**Constitution rules (must respect):**` com `## Hard Rules` (top 8) + `## Identity Duality`, separado por `---`. Mesmo mecanismo do Execution Loop Step 2.5 (ver `pp-constitution-patterns`). Skip silencioso se ausente.

**Subagent selection** (passo 1 do fanout, antes de spawnar): para cada feature derive o engineer apropriado pela mesma matriz do `/pp-review`:

| Feature pattern | Subagent |
|-----------------|----------|
| Mexe em `agents/*.md`, `commands/*.md`, `skills/*/SKILL.md`, plugin metadata | qualquer engineer apropriado ao domínio (ex: `dataverse-plugin-engineer` se feature toca dataverse-* skill); cair em `pp-architect` se for cross-cutting |
| Power Platform específico (Canvas, MDA, plugin C#, PCF, Power Automate) | engineer correspondente da delegation matrix do `pp-orchestrator` |
| ALM / pipeline / solution | `pp-alm-engineer` |
| MCP integration / tracker | `work-tracker-engineer` |

Não use o subagent inexistente `general-purpose` (pré-edit deste fix tinha esse bug). Use sempre nomes que casem com `agents/<name>.md`. Se nenhum engineer fitar, prefira `pp-architect` (cross-cutting) em vez de inventar.

Cada Task subagent é **independente**. Não falam entre si. Coordinator (você) reconcilia depois.

`--max-parallel N`: invoca em batches sequenciais se há mais features que limite.

### Step 4 — Aguarde completions

Wait até todos os subagents retornarem. Cada um devolve um sumário:
- Arquivos tocados
- Decisões-chave
- Possíveis conflitos (path com risco de overlap)

### Step 5 — Conflict reconciliation

Para cada par de features, compare arquivos tocados. Se houver overlap em arquivos críticos (`README.md`, `package.json`, `.claude-plugin/plugin.json`, `hooks/hooks.json`):

1. Identificar quais sub-features tocaram cada linha
2. Decidir merge order:
   - Estrutural primeiro (novos arquivos)
   - Metadata depois (counts/descriptions atualizados)
3. Para cada worktree afetado: rebase contra a versão consolidada (manualmente ou via Task subagent dedicado).

### Step 6 — Run /pp-validate em cada worktree

Para cada worktree:

```bash
cd ../worktrees/<slug> && claude-code -p "/pp-validate --strict --json" > validate-<slug>.json
```

Se algum reportar CRITICAL: pause e pergunte ao usuário (`AskUserQuestion`) se aborta a feature ou retry com Task.

### Step 7 — Open draft PRs (skip se `--no-pr`)

Para cada feature aprovada, push branch + abrir PR draft:

```bash
cd ../worktrees/<slug>
git push -u origin claude/fanout-<slug>
```

Use o MCP do GitHub (se disponível, ver pré-req em `commands/pp-review-pr.md`) ou `gh pr create` direto.

PRs são **draft** e linkados como dependentes (mention reciprocal):

```markdown
# Body do PR
Part of fanout: /pp-fanout-features.
- Sibling PRs: #X, #Y, #Z

This PR is independent and can be merged in any order, but consider merging
metadata-touching PRs after structural ones.
```

### Step 8 — Cleanup

```bash
git worktree remove ../worktrees/<slug> --force
# Branch local fica preservado (push já foi); worktree pode ser removido seguro.
```

Worktrees ocupam disco — limpar libera GBs.

## Output esperado ao usuário

```markdown
# /pp-fanout-features — N features

## Plano

| # | Feature | Slug | Branch | Worktree |
|---|---------|------|--------|----------|
| 1 | add Dataverse MCP | add-dataverse-mcp | claude/fanout-add-dataverse-mcp | ../worktrees/add-dataverse-mcp |
| 2 | add solution-checker hook | add-solution-checker-hook | ... | ... |
| ... |

## Execução

⏳ Spawning 4 Task subagents in parallel...

✅ Feature 1: 6 arquivos tocados, 0 conflicts.
✅ Feature 2: 3 arquivos tocados, 0 conflicts.
⚠️ Feature 3: tocou README.md (conflito potencial com Feature 1).
✅ Feature 4: 2 arquivos tocados, 0 conflicts.

## Conflict reconciliation

Resolvendo overlap em README.md (Feature 1 e Feature 3 ambas atualizaram a tabela de Commands)...
✅ Rebase de Feature 3 contra HEAD do worktree de Feature 1.

## Validation

| Feature | /pp-validate verdict |
|---------|----------------------|
| 1 | ✅ Clean |
| 2 | ⚠️ 1 warning (counts) |
| 3 | ✅ Clean (após rebase) |
| 4 | ✅ Clean |

## PRs abertos

- #11 (draft) — feat: add Dataverse MCP — claude/fanout-add-dataverse-mcp
- #12 (draft) — feat: add solution-checker hook — ...
- #13 (draft) — feat: expand canvas-app skill — ...
- #14 (draft) — feat: add accessibility-reviewer agent — ...

## Próximos passos

1. Revise cada PR (use /pp-review-pr para automatic)
2. Decida merge order (sugestão: 1 → 4 → 2 → 3 baseado em deps de metadata)
3. Cleanup worktrees: `git worktree prune` (já feito)
```

## Hard rules

1. **Nunca paralelize features que claramente conflitam** — se 2 features mexem no mesmo agent.md, rode sequencial em vez de fanout. Detecte upfront via análise de descrição.
2. **Sempre cap em `--max-parallel`** mesmo sem flag (default 5). Evita estourar contexto/RAM.
3. **`AskUserQuestion` antes de cada PR open** se houver findings ⚠️ pendentes.
4. **Não merge automático** — coordinator só abre drafts. User decide order de merge.

## Limites e caveats

- Funciona bem com **3-8 features**. >10 = considerar quebrar em runs separadas.
- Subagents não veem o trabalho uns dos outros — descrições de feature precisam ser **auto-suficientes** (não pode ser "expand on what feature 2 is doing").
- **Disco**: cada worktree é um checkout completo (~50MB+ pra este plugin). 8 worktrees = ~400MB+ temporários.
- **Não usa** worktrees em **paths com Google Drive shortcut** (latência conhecida).

## Reference

- `pp-pr-preflight` agent — pre-flight review por feature antes do PR
- `commands/pp-validate.md` — validação shell-only por worktree
- Git worktree docs: https://git-scm.com/docs/git-worktree
- `pp-orchestrator` é o invocador alternativo se a fanout for parte de uma demanda formal (P9 ARTIFACTS_GEN com múltiplos task.type independentes pode usar este pattern).
