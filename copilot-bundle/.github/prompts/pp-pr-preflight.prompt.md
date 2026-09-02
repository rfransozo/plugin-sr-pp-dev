---
description: Pre-flight LLM-driven review do diff atual antes de abrir PR. Roda /pp-validate primeiro (shell-only) e depois delega ao pp-pr-preflight agent (semantic review). Reporta findings priorizados que o Copilot reviewer provavelmente pegaria, deixando o usuário corrigir localmente em vez de virar fix-PR.
agent: agent
argument-hint: "[--base <branch>] [--no-validate] [--strict]"
---

# /pp-pr-preflight

**Input**: ${input:args}

Pre-flight review do diff atual contra a branch base (default `origin/main`). Foco: pegar **antes do PR** os bugs que historicamente o Copilot reviewer pega depois — quebrando o ciclo `merge → review → fix-PR`.

## Flags

- `--base <branch>` — **nome local** da branch base (ex: `main`, `develop`). Sem prefixo `origin/`. O comando monta `origin/<base>` internamente. Default: `main` (cai pra `master` se `main` não existe no remote).
- `--no-validate` — pula o `/pp-validate` shell-only (use só se já rodou recentemente)
- `--strict` — exit 1 se veredicto for HOLD; útil em CI ou pre-commit hook

## Comportamento

1. **Detect base branch**: usa `--base <name>` (nome local) ou auto-detecta via `git remote show origin | sed -n '/HEAD branch/s/.*: //p'`. **Nunca** receba `origin/X` no flag — o comando sempre prefixa `origin/` ao construir `origin/<base>`.
2. **Detect diff**: `git fetch origin <base>` + `git diff --name-status origin/<base>...HEAD`
3. **Step 1 — Shell-only validation** (skip se `--no-validate`):
   ```
   /pp-validate --json
   ```
   Captura findings estruturais (JSON malformado, refs órfãs, BOM em PS1, counts, backlog/*.json proibido).
4. **Step 2 — Semantic review (LLM)**:
   ```
   Task(subagent="pp-pr-preflight", prompt="Pre-flight review do diff origin/<base>...HEAD. Findings do /pp-validate: <json>. Foque em coerência semântica, fictional refs, schema vs uso, antipatterns do plugin, secrets.")
   ```
5. **Step 3 — Veredicto consolidado**:
   - **READY** ✅ — pode abrir PR (`gh pr create` ou `/pp-review-pr`)
   - **REVIEW** ⚠️ — abra com mention dos findings no body
   - **HOLD** 🛑 — fix antes (CRITICAL ou ≥5 HIGH detected)

   Em `--strict`, HOLD = exit 1.

6. **Marcador (só em `READY`)**: grave o SHA conferido para o hook saber que este commit passou —
   `git rev-parse HEAD > .git/pp-preflight-ok`. Só em `READY`: `REVIEW` e `HOLD` **não** gravam, senão
   o lembrete calaria justo quando há finding aberto. Não gravar em repo sem `.git` (falha silenciosa,
   não é erro do preflight).

7. **Output**: markdown estruturado (mesmo schema do `pp-pr-preflight` agent), com link clicável para os arquivos com findings.

## Quando rodar

Use **antes** de:
- `gh pr create` ou `az repos pr create`
- `/pp-review-pr` (mas tipicamente o /pp-review-pr é depois do PR já criado; este é antes)
- Mergeing direto via push (raro, mas possível)

### O lembrete, por harness

**Claude Code — ativo por padrão.** `hooks/hooks.json` é o arquivo de hooks do próprio plugin, então o
`PreToolUse` vale desde a instalação, em `mcp__github__create_pull_request` **e** em `Bash` (para
`gh pr create` / `az repos pr create`). Os dois caminhos de propósito: por muito tempo o aviso existia
só como sugestão neste arquivo, casando `gh pr create` — e sessões que abriam PR por MCP nunca o viam.

**Copilot (bundle) — não existe.** O generator copia o texto deste command para o prompt, mas
`hooks/hooks.json` **não faz parte do bundle instalado**: aquele harness não tem mecanismo de hook. Lá
o preflight é disciplina, não automação — e prometer o contrário seria vender o que o outro lado não
entrega.

**O aviso é atrelado ao commit.** Ao chegar em `READY`, este command grava `.git/pp-preflight-ok` com o
SHA de `HEAD`; o hook compara com o `HEAD` atual e cala quando bate. Um commit novo (ou um `--amend`)
muda o SHA e o lembrete volta sozinho — preflight vale para o que foi conferido, não para sempre.
`.git/` é a casa certa: fora do working tree, local por máquina, e some no re-clone.

**Opt-out**: definir `PP_PREFLIGHT_OK=1` **no ambiente, antes de abrir o Claude Code** — o processo do
hook herda o ambiente do processo pai. Setar de dentro da sessão não funciona (o `powershell` do hook é
processo filho e não escreve no pai), e é por isso que a versão anterior deste texto estava errada.

## Examples

```
/pp-pr-preflight
# → diff contra origin/main, validate + preflight, veredicto

/pp-pr-preflight --base develop
# → diff contra develop em vez de main

/pp-pr-preflight --no-validate
# → pula shell checks, só LLM semantic review (mais rápido se /pp-validate já rodou)

/pp-pr-preflight --strict
# → exit 1 se HOLD; pode usar em pre-commit hook ou CI step
```

## Saída esperada

```markdown
# /pp-pr-preflight — claude/feat-X → origin/main

**Arquivos revisados**: 7
**Veredicto**: ⚠️ REVIEW (3 HIGH detected)

## Step 1 — /pp-validate

✅ Clean — 0 findings estruturais

## Step 2 — Semantic review

| Severity | Count | Predicted Copilot catch |
|----------|-------|--------------------------|
| 🟠 HIGH | 3 | 3 |
| 🟡 MEDIUM | 2 | 1 |

## Findings

### 🟠 HIGH — agents/pp-test-engineer.md:69
**Categoria**: schema-enum-mismatch
verdict declared como pass|fail|blocked mas orchestrator decide com warning também
**Fix**: adicionar warning ao enum.

[mais 4 findings ...]

## Veredicto: REVIEW

PR pode ser aberto, mas corrija ou justifique os 3 HIGH no body do PR.
Estimativa de fix-PR cycle se ignorado: ~80% chance Copilot vai pegar pelo menos 2 destes.
```

## Reference

- `pp-pr-preflight` agent — implementação do semantic review
- `commands/pp-validate.md` — shell-only structural validation (Step 1)
- `commands/pp-review-pr.md` — review **após** PR ser criado (este é antes)
- `CLAUDE.md` — `## PR Review Standards` lista categorias cobertas
