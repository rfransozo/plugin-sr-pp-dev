# pp-gate — enforcement CI do repo do plugin

`pp-gate` move os checks **machine-checkable** do `/pp-validate` pra **required status checks** no CI do próprio repositório do plugin. Objetivo: pegar no PR o que historicamente virava "merge → Copilot review → fix-PR de follow-up".

## Como rodar

```bash
node tools/pp-gate/validate.cjs            # exit 1 se houver CRITICAL/HIGH
node tools/pp-gate/validate.cjs --strict   # exit 1 em qualquer finding (usado no CI)
node tools/pp-gate/validate.cjs --json      # output estruturado
```

O workflow `.github/workflows/pp-gate.yml` roda:
1. **`validate`** — `node tools/pp-gate/validate.cjs --strict` (checks pure-Node).
2. **`lint-scripts`** — `shellcheck` (.sh/.bash) + `Invoke-ScriptAnalyzer` (.ps1).

## Checks (subset machine-checkable do `/pp-validate`)

| Check | Severidade | Fonte |
|-------|-----------|-------|
| JSON parseable (plugin.json, package.json, marketplace.json, .mcp.json, hooks.json) | CRITICAL | check 5 |
| `backlog/*.json` proibido (tracker é fonte única) | CRITICAL | check 7 |
| refs `subagent="X"` apontam pra agent existente | CRITICAL | check 3 |
| refs `mcp__<server>__` usam server bundled/documentado | HIGH | check 4 |
| PS1 tem UTF-8 BOM | HIGH | check 2 |
| counts (agents/skills/commands) coerentes | MEDIUM | check 8 |
| frontmatter `name` casa com pasta/arquivo | LOW | check 10 |
| spec frontmatter sanity (se `_LLM/specs/` presente) | MEDIUM | check 9 |
| shellcheck (.sh/.bash) | CRITICAL | check 1 |
| PSScriptAnalyzer (.ps1) — `Warning,Error`, exceto `PSAvoidUsingWriteHost`¹ | HIGH | check 2 |

¹ `PSAvoidUsingWriteHost` excluído: os scripts do plugin (dev-install/uninstall, hooks) são CLI/console — `Write-Host -ForegroundColor` é a saída idiomática; trocar degradaria a UX. Demais regras Warning+Error valem (ex.: `PSAvoidUsingEmptyCatchBlock`).

`--strict` (CI) falha em qualquer finding; sem flag, só CRITICAL/HIGH bloqueiam.

## O que NÃO roda aqui (por design)

- **`spec_coverage`** (verdict do `pp-test-engineer`) — precisa de test results + toolchain do projeto, e as specs vivem em `_LLM/specs/` (gitignored; hard rule proíbe `docs/specs/`). Permanece o **gate inline do harness Claude Code** (ver `CLAUDE.md` § Test Gate Conventions). Isso é coerente com o dual-harness: o que porta pro CI são os checks estáticos de arquivo commitado; o gate que precisa do motor vivo fica no Claude Code.
- **dual-harness sync** — coberto por `.github/workflows/dual-harness-check.yml` (separado).

## Manutenção

O `validate.cjs` é a **impl** machine-checkable; `commands/pp-validate.md` é a **spec** (prosa) dos checks + os que exigem julgamento LLM (refs de skill/command fuzzy, enums de fluxo). Ao adicionar um check novo em um, reflita no outro. Allowlist de MCP servers e a lista META (arquivos com refs de exemplo) vivem no topo do `validate.cjs`.

## Branch protection

Pra o gate ser **unbypassable**, marque `pp-gate / validate` (e opcionalmente `pp-gate / lint-scripts`) como **required status checks** em Settings → Branches → branch protection de `main`. Sem isso, o check roda mas não bloqueia o merge.
