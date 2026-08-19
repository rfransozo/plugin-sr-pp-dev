---
description: Triage de review por extensão — delega ao engineer especialista correto.
agent: agent
argument-hint: <file-path | blank for git diff>
---

# /pp-review

**Input**: ${input:args}

Triage de review baseado em path/extension do arquivo.

## Triage rules

| Pattern do path | Engineer |
|-----------------|----------|
| `*.cs` server-side plugin | `dataverse-plugin-engineer` |
| `*.tsx` em `pcf-project` ou `pcfproj` parent | `pcf-engineer` |
| `*.tsx`/`*.ts` em `spfx-*` / `SharePointFramework` / `*.sppkg` parent | `sharepoint-engineer` |
| SP list formatting JSON, hub site templates, PnP templates XML | `sharepoint-engineer` |
| `*.tsx` em `teams-app/` ou contém `@microsoft/teams-js` | `m365-integration-engineer` |
| `*.pa.yaml`, `*.fx.yaml` (legado), `*.msapp` extraído | `power-apps-engineer` |
| `FormXml`, `RibbonXml`, `SiteMap.xml`, business-rule JSON, web resource JS | `power-apps-engineer` |
| `*.json` de Workflows folder (cloud flow) | `power-automate-engineer` |
| `*.dax`, `*.tmdl`, `*.bim` extracted | `powerbi-dax-engineer` |
| `*.ipynb` em Lakehouse, `.kql` files, Fabric pipelines JSON | `fabric-engineer` |
| `function.json`, `host.json`, `*.bicep`, isolated worker .NET | `azure-integration-engineer` |
| Prompt flow `flow.dag.yaml`, `*.prompty`, `*.jinja2` em AI project | `azure-ai-engineer` |
| Copilot Studio topic YAML, declarative agent manifest | `copilot-engineer` |
| Solution `Other/Solution.xml`, pipeline YAML | `pp-alm-engineer` |
| **Sem argumento**: `git diff` para detectar arquivos modificados | triage cada um |

## Comportamento

1. Detect file pattern
2. Invoque o engineer correto via `Task(subagent="<engineer>", prompt="Review file <path>...")`
3. Apresente resultado consolidado em pt-BR

Se múltiplos arquivos com diferentes engineers: invoque em paralelo (single message, multiple Task calls).
