---
description: Refresh global do learn-cache + análise de mudanças desde última check + propostas de skill update pendentes.
agent: agent
---

# /pp-learn-refresh

Invoca `learn-watcher` em modo REFRESH (Mode 2) — scan completo dos tópicos críticos do plugin.

## Quando usar

- SessionStart hook avisou "cache idade >1d"
- Após semana sem refresh
- Antes de iniciar demanda complexa em domínio que muda rápido (Copilot Studio, AI Builder, Microsoft Foundry)
- Quando há propostas de skill update pendentes para revisar

## Comportamento

1. Invoca: `Task(subagent="learn-watcher", prompt="Mode 2 REFRESH. Scan all critical topics from plugin (pac CLI, Copilot Studio, Power Fx, Dataverse, PCF, AI Builder, Microsoft Foundry, Bicep, etc.). For each: WebFetch latest Learn overview + changelog, compare com cache, generate report.")`
2. learn-watcher faz:
   - Lista de tópicos críticos (de skills metadata)
   - Para cada tópico: WebFetch + diff vs cache
   - Generate report em pt-BR:
     - ✅ Sem mudanças (X tópicos)
     - ⚠ Mudanças menores (Y — list)
     - 🔴 Mudanças críticas (Z — list)
   - Para mudanças críticas: gera proposed-skill-updates
   - Atualiza `~/.claude/plugin-data/sr-pp-dev/learn-cache-index.md`
3. Lista propostas pendentes em `./_LLM/context/proposed-skill-updates/`
4. Para cada proposta, pergunta `AskUserQuestion`: Apply / Discard / Manual / Skip-decide-later
5. Aprovações → invoca learn-watcher para Edit do skill no plugin install dir + log em history

## Output

```markdown
# Refresh Report — 2026-04-26

## Tópicos verificados: 18

✅ Sem mudanças (12):
- powerfx, canvas-apps, model-driven, ribbon, form-scripting, dataverse, pcf, sharepoint, graph-api, teams-integration, azure-integration, fabric

⚠ Mudanças menores (4):
- power-automate (1 novo connector premium)
- copilot-studio (UI rename: "topics" continua mas seção movida)
- jira (REST v3 deprecation warning)
- powerbi-dax (3 novas DAX functions)

🔴 Mudanças críticas (2):
- pac CLI: flag rename --environment → --env-id (proposta gerada)
- Azure OpenAI: novo modelo gpt-4o-2024-11-20 (proposta para microsoft-foundry-patterns + pp-licensing-cost-patterns)

## Propostas de skill update: 2 pendentes
- ./_LLM/context/proposed-skill-updates/copilot-studio-patterns-2026-04-26.md
- ./_LLM/context/proposed-skill-updates/microsoft-foundry-patterns-2026-04-26.md

Revise + aprove cada proposta? (y/n)
```

Skills: `microsoft-learn-research-patterns`, `pp-knowledge-curation-patterns`.
