---
description: Scaffold de ./CONSTITUTION.md no working dir (princípios + Hard Rules do projeto). Idempotente; pré-preenche a partir de ./_LLM/intake/<slug>.md se existir. Alinhado com github/spec-kit.
agent: agent
---

# /pp-constitution-init

Cria o artefato **`./CONSTITUTION.md`** na raiz do working dir — consolida princípios + Hard Rules específicas do projeto. Esse arquivo será **injetado pelo `pp-orchestrator` no prompt do executor** (Execution Loop Step 2.5) pra mitigar instruction decay em sessões longas.

## Comportamento

1. **Detect existing**: `Test-Path ./CONSTITUTION.md`. Se existir, `AskUserQuestion` confirmando sobrescrita (default: `Cancelar`). Se cancelar, mostra o caminho e sai sem mudanças.
2. **Detect intake**: `Glob ./_LLM/intake/*.md` (exclui `*-complete.md`) → escolha o **mais recente por `LastWriteTime`**. Em empate (idade similar entre múltiplas demandas), `AskUserQuestion` ("Qual demanda usar pra pré-preencher? acme-visitas-obra · acme-rfp-portal"). Se nenhum state file existir, gere template puro com placeholders. Lido o file escolhido, pré-preencha:
   - Project name (do `## Demanda` ou título)
   - Tracker tool (do `## P0` / `## P8`)
   - Identity duality (do `## Pré · Contexto carregado` — se houver `same_as_tracker` declarado em `client.md`)
   - ADR links (do `## P9.1` / `./_LLM/decisions/ADR-*.md`)
3. **Gera o template** (5 seções canônicas) com placeholders concretos:

```markdown
# Constitution — <Project Name>

> Consolida princípios + Hard Rules deste projeto. Atualizações exigem aprovação
> do time (trate como ADR-level change). Injetada pelo pp-orchestrator no prompt
> de cada executor (Execution Loop Step 2.5).

## Principles
- Idioma: pt-BR (comunicação) / English (código, identifiers, API names)
- Plataforma: Power Platform + Azure + M365 (Microsoft-first)
- Compliance: <LGPD | GDPR | HIPAA | …>

## Hard Rules
1. Tracker (`azure-devops` | `jira` | `planner` | `github-projects`) é fonte única do backlog — sem ./backlog/*.json.
2. Comentários no tracker em 1ª pessoa do operador.
3. <Regra específica deste projeto>
4. <…>

## Identity Duality
- Tracker user: <UPN>
- Tenant user: <UPN | Service Principal | Application User>
- same_as_tracker: <true | false>
- Citar delegação cross-identity quando: <regra específica>

## ADR links
- ADR-001 — <título>
- ADR-002 — <título>

## Last updated: <ISO 8601>
```

4. Mostra ao usuário:
   - Path criado (`./CONSTITUTION.md`)
   - Bullets pré-preenchidos vs placeholders restantes (com `<…>`)
   - Sugestão: "Revise os placeholders e versione via PR (trate como ADR-level)."
   - Reference: skill `pp-constitution-patterns` para schema completo.

## Notas

- **Idempotente** — rodar duas vezes não corrompe (confirma antes de sobrescrever).
- **Versionar `./CONSTITUTION.md`** — diferente dos artefatos em `./_LLM/` (gitignored), a constitution **deve** ser commitada (governance compartilhada).
- **Não duplica `client.md`** — só inclua override do que diverge do cliente. Hierarquia de precedência: `me.md → consultancy.md → client.md → CONSTITUTION.md`.
- **Conceito absorvido** do [github/spec-kit](https://github.com/github/spec-kit) sem importar o workflow (`/specify`/`/plan`/`/tasks`/`/implement` brigariam com nosso Intake Protocol).
