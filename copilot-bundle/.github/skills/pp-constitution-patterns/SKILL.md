---
name: pp-constitution-patterns
description: Constitution model (alinhado com github/spec-kit) — artefato versionável ./CONSTITUTION.md no working dir consolidando princípios + Hard Rules específicas do projeto; injetado pelo pp-orchestrator no prompt do executor antes de cada Task (Execution Loop Step 2.5) para mitigar instruction decay; distinto do CLAUDE.md (meta do plugin) e da hierarquia me/consultancy/client/project.
---

> Derivado de `skills/pp-constitution-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PP Constitution Patterns

A **constitution** é um artefato **versionado no working dir do projeto** (`./CONSTITUTION.md`) que consolida os princípios + Hard Rules específicas daquela demanda/projeto. Existe pra dar **contrato explícito** ao executor — em sessões longas, context inheritance decai, e o specialist "esquece" regras críticas (tracker é fonte única, identity duality, 1ª pessoa nos comments, etc.). Conceito absorvido do [github/spec-kit](https://github.com/github/spec-kit) sem importar o workflow.

## Onde a constitution se encaixa (e onde NÃO)

| Arquivo | Escopo | Quem mantém |
|---------|--------|-------------|
| `CLAUDE.md` (raiz do plugin) | **Meta do plugin** — convenções de quem desenvolve o plugin em si | Mantenedor do plugin |
| `~/.claude/plugin-sr-pp-dev/contexts/me.md` | Você, cross-consultoria — calibração pessoal | Você |
| `…/contexts/<consultoria>/consultancy.md` | Standards da consultoria | Líder técnico |
| `…/contexts/<consultoria>/clients/<cliente>.md` | Cliente — tenant, DLP, identity duality | Operador no cliente |
| `./_LLM/intake/<slug>.md` | State da demanda corrente — fases, IDs, auditoria | `pp-orchestrator` |
| **`./CONSTITUTION.md`** | **Projeto/demanda** — princípios + Hard Rules consolidadas | **Time do projeto (ADR-level)** |

**Precedência em runtime**: `me.md` → `consultancy.md` → `client.md` → `CONSTITUTION.md` (mais específico ganha). A constitution **não duplica** o cliente — apenas **adiciona/override** o que é específico daquele projeto.

## Schema canônico

Markdown puro (sem YAML frontmatter — é doc humano para o time). 5 seções fixas, sweet spot **30-40 linhas**:

```markdown
# Constitution — <Project Name>

> Consolida princípios + Hard Rules deste projeto. Atualizações exigem aprovação
> do time (trate como ADR-level change). Injetada pelo pp-orchestrator no prompt
> de cada executor (Execution Loop).

## Principles
- Idioma: pt-BR (comunicação) / English (código, identifiers, API names)
- Plataforma: Power Platform + Azure + M365 (Microsoft-first)
- Compliance: <LGPD | GDPR | HIPAA | …>

## Hard Rules
1. Tracker (`azure-devops` | `jira` | `planner` | `github-projects`) é fonte única do backlog — sem ./backlog/*.json.
2. Comentários no tracker em 1ª pessoa do operador.
3. <Regra específica deste projeto — ex: "Toda integração SAP via SP `acme-sap-sp`">.
4. <…>

## Identity Duality
- Tracker user: <UPN do operador>
- Tenant user (executa actions): <UPN | Service Principal | Application User>
- `same_as_tracker`: <true | false>
- Quando citar delegação cross-identity: <regra específica do projeto>

## ADR links
- ADR-001 — <título>
- ADR-002 — <título>

## Last updated: <ISO 8601>
```

## When to create

- **Projetos novos**: `pp-orchestrator` em P9 ARTIFACTS_GEN, após P10 = Aprovar (junto com `architecture.md` + ADRs).
- **Projetos pré-existentes** (`/pp-onboard`): rode `/pp-constitution-init` quando o intake retroativo terminar.
- **Demandas pequenas** (`/pp-task <id>`): opcional — só vale criar se a demanda fugir do default do `client.md`.

## Constitution-as-gate (injection pattern)

Aplica em **todo ponto que delega a um executor** — Execution Loop **Step 2.5** (`pp-orchestrator`), `/pp-task` Step 6, `/pp-resume-demand` Step 6 e `/pp-fanout-features` (prompts de worktree). Em qualquer um deles, antes de invocar o executor via `Task`:

1. `Test-Path ./CONSTITUTION.md` — se ausente, skip silencioso (zero overhead; é opt-in).
2. Lê o arquivo. Extrai as seções `## Hard Rules` (**top 8 itens — numerados ou bullets, conforme o schema do projeto**) + `## Identity Duality`.
3. Prepend ao prompt do executor:

   ```
   **Constitution rules (must respect):**
   [Hard Rules: top 8 bullets]
   [Identity Duality: 3-4 linhas]

   ---

   <prompt original do executor>
   ```

4. Loga na Auditoria do state file: `<ISO 8601> · constitution injected · target=<agent> · rules_count=<N>`.

Sem CONSTITUTION.md no projeto, o comportamento é **idêntico ao anterior** — zero regressão.

## Mapping com github/spec-kit

| spec-kit | Plugin |
|----------|--------|
| `.specify/memory/constitution.md` | `./CONSTITUTION.md` (raiz, versionado) |
| `/speckit.implement` carrega constitution | Execution Loop Step 2.5 injeta antes do `Task(executor)` |
| Slash commands `/specify` → `/plan` → `/tasks` → `/implement` | Intake Protocol P0..P10 + Execution Loop (não absorvidos — conflito com Hard Rule #1) |
| YAML frontmatter livre nas specs | Schema validado em `pp-validate` check 9 (`spec_id`, `task_type`, `status` enum) |
| Tasks em `tasks.md` local | **Tracker** (Hard Rule #7) — não absorvido |

## Anti-patterns

- **Duplicar Hard Rules do `CLAUDE.md`** — `CLAUDE.md` é meta do plugin; constitution é do **projeto**. Referencie, não copie.
- **Duplicar regras do `client.md`** — herda automaticamente. Só override em `CONSTITUTION.md` quando o projeto desvia do default.
- **Inflar pra 50+ linhas** — vira ruído; sweet spot 30-40, com top 8 hard rules + identity duality essencial.
- **Editar sem aprovação do time** — trate como ADR-level. Versionar via PR, com revisão.
- **Esperar que substitua spec / ADR / state file** — não substitui; é o contrato de **governance**, não de implementação.

## Referência

- Command scaffold: `/pp-constitution-init` (gera template, pré-preenche de `./_LLM/intake/<slug>.md` se existir).
- Owner do injection: `pp-orchestrator` (Execution Loop Step 2.5).
- Irmão conceitual: `pp-spec-authoring` (specs de implementação por task).
- Refs externas: [github/spec-kit](https://github.com/github/spec-kit) (constitution-driven SDD).
