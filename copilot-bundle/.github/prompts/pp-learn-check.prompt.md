---
description: Pesquisa pontual no Microsoft Learn sobre tópico específico (invoca learn-watcher).
agent: agent
argument-hint: <tópico em pt-BR ou en>
---

# /pp-learn-check

**Input**: ${input:args}

Invoca `learn-watcher` para pesquisar Microsoft Learn sobre um tópico e atualizar o cache.

## Quando usar

- Antes de implementar feature que pode ter mudado (ex: `/pp-learn-check "AI Builder credits 2026 pricing"`)
- Validar versão atual de uma API (ex: `/pp-learn-check "Bicep API version Microsoft.Web/sites"`)
- Investigar comando suspeito (ex: `/pp-learn-check "pac copilot list flags"`)
- Pre-flight de ADR significativo

## Comportamento

1. Recebe tópico em texto livre
2. Invoca: `Task(subagent="learn-watcher", prompt="Mode 1 ON-DEMAND. Topic: <argument>. WebSearch + WebFetch top results, summarize em pt-BR, append to ./_LLM/context/learn-cache.md, compare com cache anterior se existe, generate proposal if breaking change detected.")`
3. learn-watcher faz:
   - `WebSearch site:learn.microsoft.com <topic>`
   - `WebFetch` top 3-5 results
   - Resume em pt-BR + cita sources
   - Diff vs cache anterior
   - Append em `./_LLM/context/learn-cache.md` + entry global
   - Se mudança crítica: gera `./_LLM/context/proposed-skill-updates/<skill>-<date>.md`
4. Mostra resumo ao usuário em pt-BR

## Output

```markdown
# Resultado: <topic>

**Sources consultadas**: 3 pages Learn
**Versão atual**: <e.g., pac CLI 1.36.4>

## Resumo
<5-10 linhas>

## Mudanças desde última check
- ✅ <mudança 1>
- ⚠ <mudança 2 — gerou proposal>

## Skills afetadas
- copilot-studio-patterns

## Propostas geradas
- ./_LLM/context/proposed-skill-updates/copilot-studio-patterns-2026-04-26.md (revise via /pp-learn-refresh ou edição manual)
```

Skill: `microsoft-learn-research-patterns`.
