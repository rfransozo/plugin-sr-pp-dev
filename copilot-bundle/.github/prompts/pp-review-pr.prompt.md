---
description: Review end-to-end de uma PR remota (GitHub ou Azure DevOps). Lê o diff via MCP, despacha engineers + pp-security-reviewer em paralelo, e posta o consolidado como review comments de volta no PR.
agent: agent
argument-hint: "<pr-url | #N | N> [--no-security] [--inline]"
---

# /pp-review-pr

**Input**: ${input:args}

Review estruturado de uma Pull Request remota com posting de volta.

## Pré-requisitos (MCP)

| Plataforma alvo | MCP necessário | Status no plugin |
|-----------------|----------------|------------------|
| **Azure DevOps** | `@azure-devops/mcp` (Microsoft) | ✅ **Bundled** em `.mcp.json` (raiz do plugin). Setup: `az login` + `AZURE_DEVOPS_ORG=<org>`. Ver README. |
| **GitHub** | GitHub MCP server (Anthropic ou GitHub oficial) | ⚠ **NÃO bundled** — depende de host-injection ou setup do usuário. Opções: (a) Claude Code com integração GitHub habilitada injeta `mcp__github__*` automaticamente; (b) usuário adiciona `@modelcontextprotocol/server-github` no `~/.mcp.json` ou `.mcp.json` do projeto, com `GITHUB_PERSONAL_ACCESS_TOKEN` no env. |

Se o ambiente não tiver os tools `mcp__github__*` (GitHub) ou `mcp__ado__*` (ADO), o comando aborta com erro acionável apontando o setup correto. Não há fallback via `gh` CLI / `curl` no flow primário (o MCP entrega schema tipado para postar review comments com `path:line` — `gh` CLI não cobre `pull_request_review_write` com array de inline comments do mesmo jeito).

## Detecção da plataforma

Por argumento:

| Pattern | Plataforma | MCP usado |
|---------|------------|-----------|
| `https://github.com/<owner>/<repo>/pull/<num>` | GitHub | `mcp__github__pull_request_read` + `pull_request_review_write` |
| `https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/<num>` | Azure DevOps | `mcp__ado__repo_get_pull_request_by_id` + `repo_get_pull_request_changes` + `repo_create_pull_request_thread` |
| `https://<org>.visualstudio.com/...` | Azure DevOps (legacy URL) | idem |
| `#<num>` ou `<num>` (apenas dígitos) | Inferida do `origin` | Detecta GitHub/ADO via `git remote get-url origin` |

Inferência: `git remote get-url origin` → match `github.com` ou `dev.azure.com`/`visualstudio.com` → resolve owner/repo (ou org/project/repo) automaticamente. Aceita tanto `#42` quanto `42` (após o `--` se houver risco de ambiguidade com flags, mas `#` claramente identifica). Se houver múltiplos remotes, pergunta via `AskUserQuestion`.

## Flags

- `--no-security` — pula o `pp-security-reviewer` (use só quando review já foi feito separadamente ou em PRs trivial-only)
- `--inline` — posta cada finding como **inline review comment** ancorado em `path:line` em vez de um único summary comment. GitHub: usa pending review + `add_comment_to_pending_review`. ADO: cria threads com `threadContext` apontando file/line.

## Comportamento

### Step 1 — Fetch PR

**GitHub:**
```
mcp__github__pull_request_read({ method: "get", owner, repo, pullNumber })
mcp__github__pull_request_read({ method: "get_files", owner, repo, pullNumber })
mcp__github__pull_request_read({ method: "get_diff", owner, repo, pullNumber })
```

**ADO:**
```
mcp__ado__repo_get_pull_request_by_id({ pullRequestId })
mcp__ado__repo_get_pull_request_changes({ pullRequestId, repositoryId })
```

Extraia: lista de arquivos modificados (path + status A/M/D), diff hunks, target branch, author, title.

### Step 2 — Triage por arquivo

Para cada arquivo modificado, aplique o triage do `/pp-review` (mesma matriz path → engineer). Agrupe arquivos por engineer para evitar duplicação de invocação.

### Step 3 — Despacho em paralelo

Em **uma única mensagem** com múltiplas chamadas `Task`:

- Para cada engineer com arquivos relevantes: `Task(subagent="<engineer>", prompt="Review os seguintes paths desta PR <pr-url>: <list>. Foque em CRITICAL/HIGH. Retorne findings JSON com severity/path/line/issue/remediation.")`
- Sempre (a menos que `--no-security`): `Task(subagent="pp-security-reviewer", prompt="Review security do diff da PR <pr-url>. Diff hunks: <inline>. Retorne findings JSON conforme schema.")`

Aguarde returns.

### Step 4 — Consolidação

Agregue findings:

```markdown
# Review consolidado — PR #<num> "<title>"

**Branch**: <head> → <base>
**Autor**: <author>
**Arquivos modificados**: <count> (<adds> adições, <removes> remoções)
**Engineers acionados**: <list>

## Sumário

| Severity | Count |
|----------|-------|
| 🔴 CRITICAL | N |
| 🟠 HIGH | N |
| 🟡 MEDIUM | N |
| 🟢 LOW | N |

## Findings

### 🔴 CRITICAL — `path/file.cs:42` (categoria · engineer)
**Issue**: <description>
**Remediation**: <action>

```code
<snippet ofender>
```

### 🟠 HIGH — `path/file.ts:17` (categoria · engineer)
...

## Skills consultadas

- `dataverse-patterns` (PreImage check)
- `pp-governance-dlp-patterns`
- `power-pages-security-patterns`
- ...

## Próximos passos sugeridos

- [ ] Address CRITICAL antes de merge
- [ ] Justificar HIGH em PR description ou criar ADR
- [ ] Run `/pp-test` se a suite ainda não rodou nesta branch
```

### Step 5 — Post de volta no PR

**Modo summary (default)**: posta o markdown consolidado como single comment no PR.

- GitHub: `mcp__github__add_issue_comment({ owner, repo, issue_number: pullNumber, body: <markdown> })`
- ADO: `mcp__ado__repo_create_pull_request_thread({ pullRequestId, repositoryId, comments: [{ content: <markdown> }] })`

**Modo `--inline`**: para cada finding com `path:line`:

- **GitHub**: `mcp__github__pull_request_review_write` (single review com array de comments, cada um com `path` + `line` + `body`)
- **ADO**: `mcp__ado__repo_create_pull_request_thread` por finding com `threadContext.filePath` + `threadContext.rightFileStart` apontando para a linha

Após postar:
- `Vote` na PR (opcional, configurável):
  - **GitHub**: review state = `REQUEST_CHANGES` se há CRITICAL; `COMMENT` se só MEDIUM/LOW; `APPROVE` se zero issues
  - **ADO**: `mcp__ado__repo_vote_pull_request` com vote=-10 (CRITICAL), 0 (comment), 10 (approve)

### Step 6 — Local artifact

Grave summary local em `./_LLM/reports/pr-reviews/<YYYY-MM-DD>-pr-<num>.md` para auditoria. Esse arquivo é doc, não substitui o tracker (não viola hard rule do orchestrator — não é backlog).

## Hard rules

1. **Sempre confirme com o usuário antes de postar** se a PR alvo tem ≥10 reviewers ou se está em repo PRD-grade. Use `AskUserQuestion`.
2. **Nunca** dispare `--inline` em PR com >50 findings — overload de comments. Caia para summary mode + warning.
3. **Não vote `APPROVE` automaticamente** se `pp-security-reviewer` não rodou (sem `--no-security`).
4. **Nunca poste credenciais** mesmo se o snippet do finding contém o secret — masque.

## Output

- Comentário(s) postado(s) na PR
- `./_LLM/reports/pr-reviews/<YYYY-MM-DD>-pr-<num>.md` local
- Resumo em pt-BR ao usuário com link clicável para a PR + counts por severity

## Examples

```
/pp-review-pr https://github.com/acme/contoso-portal/pull/42
# → fetch, triage, summary comment, vote=COMMENT (sem CRITICAL)

/pp-review-pr https://github.com/acme/contoso-portal/pull/42 --inline
# → 12 inline review comments + review state REQUEST_CHANGES (3 CRITICAL achados)

/pp-review-pr #42 --no-security
# → infere repo de `git remote get-url origin`; sem security reviewer

/pp-review-pr 42
# → idêntico a #42 (ambos formatos aceitos quando o argumento é só dígitos / dígitos com prefixo #)

/pp-review-pr https://dev.azure.com/contoso/PowerPlatform/_git/portal/pullrequest/123 --inline
# → ADO PR via mcp__ado__repo_get_pull_request_changes; threads inline
```

Skills referenciadas: `pp-tdd`, `dataverse-patterns`, `power-pages-security-patterns`, `pp-governance-dlp-patterns`, `secrets-management-patterns`, e as skills específicas que cada engineer puxar.
