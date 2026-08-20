# build-copilot — dual-harness generator

O plugin **sr-pp-dev** roda em dois harnesses:

1. **Claude Code** (motor orquestrado completo) — a fonte de verdade (`agents/`, `skills/`, `commands/`, `.mcp.json`, `CLAUDE.md`).
2. **VS Code Copilot** (knowledge-pack + CI gate) — **derivado** da fonte por este generator, em `copilot-bundle/`.

> **NÃO edite `copilot-bundle/**` à mão.** Edite a fonte e rode o generator. O CI recusa PRs onde o bundle está fora de sync (`check`).

## Comandos

```bash
node tools/build-copilot/index.cjs build     # (re)gera copilot-bundle/
node tools/build-copilot/index.cjs check     # exit 1 se copilot-bundle/ != fonte (usado no CI)
node tools/build-copilot/index.cjs install --repo <path>     # copia .github/** (skills/agents/prompts/instructions/issue-template) + .vscode/ + AGENTS.md pro repo alvo
node tools/build-copilot/index.cjs install --profile [dir]   # copia skills/ + agents/ pro perfil VS Code (cross-repo; default ~/.copilot/*)
```

## O que é gerado (`copilot-bundle/`)

| Artefato | Fonte | Nota |
|----------|-------|------|
| `.github/skills/<name>/SKILL.md` | `skills/*/SKILL.md` | frontmatter trimado pra `name`+`description`; `origin:` preservado no corpo (validador do VS Code flagga chaves extras — ver COPILOT-FACTS §1c) |
| `.vscode/mcp.json` | `.mcp.json` | root key `servers` (não `mcpServers`); `${AZURE_DEVOPS_ORG}` → `${env:...}`; http com `type` |
| `.github/agents/<name>.agent.md` | `agents/*.md` | `description` (required) + `name` + `tools` mapeadas (`mcp__srv__x`→`srv/x`, aliases `read/edit/execute/search/web/todo/agent`); `model` omitido (§3.3); corpo ≤30k — estourou, corta do **meio** na granularidade `### <ferramenta>` (receita duplicada nas skills), preservando regras e contrato; sem subseção droppável, cai no truncamento de cauda (`pp-orchestrator`). Check 15 do `pp-gate` reprova corte de cauda fora da allowlist |
| `.github/prompts/<name>.prompt.md` | `commands/*.md` | `agent: agent` (§4a); `$ARGUMENTS`→`${input:args}` (§4b); `description`+`argument-hint` da fonte |
| `.github/ISSUE_TEMPLATE/pp-intake.yml` | (template) | issue form que semeia intake via `@copilot` |
| `.github/copilot-instructions.md` + `AGENTS.md` | `CLAUDE.md` + agent frontmatters | convenções + Hard Rules + índice das 22 personas (sempre em sync) |

## Regime dual-harness

Toda edição futura em `agents/skills/commands/.mcp.json/CLAUDE.md` deve rodar `build` no mesmo PR. O `check` (no CI e no `/pp-validate`) garante mecanicamente que o bundle não fica pra trás. Contrato de saída detalhado + fatos verificados contra a doc oficial: **`COPILOT-FACTS.md`**.

## Escopo (completo — M1+M2+M3)

- **M1** — knowledge beachhead: skills + MCP + instructions.
- **M2** — enforcement CI (`pp-gate` no repo do plugin; ver `tools/pp-gate/`).
- **M3** — personas + commands: agents (`.github/agents/`) + prompt-file commands (`.github/prompts/`) + intake issue template.

**O que NÃO porta** (fica só no harness Claude Code): motor orquestrado (P10 gate inline, verdict branching, ledger `_LLM/`, `spec_coverage`). No Copilot os agents são personas/knowledge (sem Task-delegation determinística) e os prompts são guidance — honestamente um knowledge-pack, não o motor.
