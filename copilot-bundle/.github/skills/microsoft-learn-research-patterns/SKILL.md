---
name: microsoft-learn-research-patterns
description: Pesquisa em documentação Microsoft para detectar mudança de produto — deprecations, GA de feature, renomeação de SKU, mudança de API version — via MCP microsoft-learn e WebFetch, com cache por demanda, comparação contra o conhecimento atual do plugin e proposta de atualização de skill quando a doc diverge.
---

> Derivado de `skills/microsoft-learn-research-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Microsoft Learn Research Patterns

## When to Activate

- `/pp-learn-check <topic>` — pesquisa pontual
- `/pp-learn-refresh` — refresh global
- Auto-trigger por error pattern
- Antes de ADR significativo (validar versões e decisões com Learn fresh)

## Core Principles

### 1. Source-of-truth = Microsoft Learn

Sempre prefira `learn.microsoft.com` ou `docs.microsoft.com` (legacy). Para diff vs training data, faça WebFetch — não confie em cache antigo do agent.

### 2. Search before fetch

Use WebSearch primeiro para encontrar paths certos:

```
WebSearch: "site:learn.microsoft.com pac copilot list"
→ retorna URLs candidatas

WebFetch top 3 → parse → consolidate
```

WebSearch acelera + reduz cost (não precisa fetch de 20 pages).

### 3. Cache aggressively

Cada query consolidada vai pra cache:
- Per-cliente: `./_LLM/context/learn-cache.md`
- Global: `~/.claude/plugin-data/sr-pp-dev/learn-cache-index.md`

Cache index contém:
- Topic
- Last fetched (date)
- Sources (URLs)
- Resumo
- Versão atual mencionada
- Skills do plugin afetadas

### 4. Detect changes via diff

Quando refresh roda:
1. Read cache anterior do tópico
2. Fetch latest
3. Compare textualmente
4. Marcar diffs significativos:
   - API version mudou (`@2023-12-01` → `@2024-04-01`)
   - Comando renomeado
   - Feature deprecated
   - Pricing change
   - Region availability

### 5. Tópicos críticos do plugin

Lista de tópicos que `/pp-learn-refresh` cobre por padrão:

| Tópico | Learn URL base |
|--------|----------------|
| pac CLI commands | learn.microsoft.com/power-platform/developer/cli/reference |
| Power Fx language | learn.microsoft.com/power-platform/power-fx |
| Dataverse plugin SDK | learn.microsoft.com/power-apps/developer/data-platform/plug-ins |
| PCF (Component Framework) | learn.microsoft.com/power-apps/developer/component-framework |
| Power Automate connectors | learn.microsoft.com/connectors |
| Copilot Studio | learn.microsoft.com/microsoft-copilot-studio |
| M365 Copilot extensibility | learn.microsoft.com/microsoft-365-copilot/extensibility |
| Microsoft Graph | learn.microsoft.com/graph |
| Azure Functions | learn.microsoft.com/azure/azure-functions |
| Azure OpenAI | learn.microsoft.com/azure/ai-services/openai |
| Azure AI Search | learn.microsoft.com/azure/search |
| Microsoft Foundry | learn.microsoft.com/azure/ai-foundry |
| Bicep | learn.microsoft.com/azure/azure-resource-manager/bicep |
| SPFx | learn.microsoft.com/sharepoint/dev/spfx |
| Microsoft Fabric | learn.microsoft.com/fabric |
| Power BI | learn.microsoft.com/power-bi |
| AI Builder | learn.microsoft.com/ai-builder |
| Power Platform Playwright samples | learn.microsoft.com/power-platform/developer/playwright-samples |

## Cache file format

`./_LLM/context/learn-cache.md` (per-cliente):

```markdown
# Learn Cache — Acme

**Última atualização**: 2026-04-26

---

## pac copilot CLI — fetched 2026-04-26

**Sources**:
- https://learn.microsoft.com/power-platform/developer/cli/reference/copilot
- https://learn.microsoft.com/power-platform/developer/cli/reference/copilot/list

**Resumo (pt-BR)**:
Comandos `pac copilot` para gerir agentes Copilot Studio via CLI. Suporta list, create, test, delete, export. Versão 1.36+ renomeou flag `--environment` → `--env-id` (breaking change).

**Versão atual mencionada**: pac CLI 1.36.4

**Mudanças desde última check (2026-03-15)**:
- Flag rename: `--environment` → `--env-id`
- Novo: `pac copilot test` para test runner
- Novo: `pac copilot create --use-tools` flag

**Skills do plugin afetadas**: copilot-studio-patterns, pp-tdd

**Recomendação**: gerar proposta de update para copilot-studio-patterns linha 47 + linha 89

---

## ai-builder pricing — fetched 2026-04-26
[...]
```

`~/.claude/plugin-data/sr-pp-dev/learn-cache-index.md` (global):

```markdown
# Learn Cache Index — MS Global (cross-tenant)

**Última atualização**: 2026-04-26

| Topic | Last fetched | Versão | Mudanças críticas |
|-------|--------------|--------|-------------------|
| pac CLI | 2026-04-26 | 1.36.4 | YES (flag rename --environment) |
| Copilot Studio | 2026-04-25 | n/a | NO |
| Azure OpenAI | 2026-04-20 | gpt-4o-2024-11-20 | YES (new model) |
| Bicep | 2026-04-18 | n/a | API @2024-04-01 generally available |
[...]
```

## WebFetch + WebSearch patterns

### Quick check (single topic)

```
1. WebSearch: "site:learn.microsoft.com <feature> changes 2026"
2. WebFetch top 1-2 URLs
3. Parse + extract:
   - Latest version mentioned
   - Recent changes section (look for "What's new" / "Updates" headers)
   - Breaking changes (look for "Breaking changes" / "Migration guide")
4. Append to cache
```

### Deep dive (skill-update-worthy)

```
1. WebSearch: "site:learn.microsoft.com <topic> reference"
2. WebFetch reference page
3. Find `## Changelog` ou `## What's new` section
4. Compare versions mentioned vs cache
5. If diff: WebSearch "site:learn.microsoft.com <specific change>"
6. WebFetch detail
7. Generate proposed-skill-update with diff
```

### Refresh scan

For each tópico crítico (lista acima):
1. WebFetch URL base
2. Look for `lastUpdated:` metadata in page (when present)
3. If lastUpdated > cache date: deep dive
4. Else: skip (no changes)

## Anti-Patterns

- ❌ Confiar em training data sem WebFetch (Learn muda constantemente)
- ❌ WebFetch sem WebSearch primeiro (lista de URLs candidatas)
- ❌ Skip de cache (fetcha mesma page repetidamente)
- ❌ Cache sem timestamp / sources
- ❌ Comparar texto exato (Microsoft reformata; use semantic diff)
- ❌ Fetch de domínio não-Microsoft sem flag explícita
- ❌ Trust auto-translate de Learn (pode introduzir erros — sempre cite original em English se ambíguo)
