# Copilot instructions — Power Platform delivery (pt-BR)

> Gerado por `tools/build-copilot` a partir da fonte do plugin **sr-pp-dev** (harness Claude Code). NÃO editar à mão — edite a fonte e rode o generator.
>
> **Escopo deste arquivo**: conhecimento (skills), specialists (personas) e gate de merge no CI. O **motor orquestrado completo** (intake 12-fases, delegação sequenciada, ledger auditável) vive no harness **Claude Code**, com o plugin instalado.
>
> **Se você é o Claude Code lendo isto como project instructions**: desde a v2.1.277 o Claude Code lê `AGENTS.md` quando o repositório não tem `CLAUDE.md` no working dir ou acima — então este arquivo pode ter chegado até você por esse caminho. Ele é o espelho gerado para o VS Code Copilot. Com o plugin `sr-pp-dev` instalado, **o plugin é a fonte de verdade** e este arquivo é redundante; sem o plugin, use-o como knowledge-pack e não como motor.

## Convenções
- Comunicação com o usuário em **português brasileiro (pt-BR)**; código, identifiers, Power Fx keywords e nomes de API Microsoft em canonical English.
- Stack: Power Platform + Azure + M365 (Microsoft-first).
- Antes de gerar código server-side (plugin C#, Custom API, PCF, Code App, etc.), **liste premissas críticas** (schema/tabelas, versões de SDK, contratos de API, ambiente/DLP) e sinalize incertezas antes do happy path (gatekeeper).

## Hard Rules
1. **Tracker é a única fonte de verdade do backlog** — Azure DevOps / Planner / Jira / GitHub Projects / helpdesk (classe `deskpro`). Nunca crie `./backlog/<slug>.json`, `./backlog/<slug>-imported.json` ou qualquer arquivo paralelo de work items. Tasks vivem só no tracker. Em helpdesk, onde `capabilities.create` é `false`, o backlog vive no **plan-comment** do chamado — uma checklist idempotente num comentário **é** o tracker; arquivo local não é. Cache de IDs em `./_LLM/intake/<slug>.md` é OK (resumability), não é backlog paralelo.
2. **Identity duality (tracker user vs tenant user)**: o plugin reconhece que **quem está logado no tracker** (ADO/Jira/etc) pode **não ser** o mesmo que **executa actions no tenant do cliente** (Power Platform / Azure / M365). Pode ser SP, Application User, ou conta delegada. `client.md` declara `same_as_tracker: true|false`. Comments no tracker em 1ª pessoa do **operador** (tracker user); citam delegação cross-identity ("via SP X") só quando relevante para auditoria.
3. **Verbosidade no tracker é enxuta** — descrições de card em 1-2 frases (quê + por quê); comments em ~5-7 linhas máx (resumo + bullets essenciais; sem seções vazias). Detalhe técnico completo vai pros reports internos (`./_LLM/reports/<date>.md`), specs (`./_LLM/specs/SPEC-*.md`) e PR description, **não pro card**. Templates canônicos em `skills/work-tracker-sync-flow/SKILL.md`. Hard rule do `work-tracker-engineer` é reescrever em shape enxuto se receber prompt verboso.
4. **`work-tracker-engineer` é o único agent que toca tracker** — outros agents nunca chamam `az boards`, `mcp__ado__wit_*`, `gh project` etc. Hard rule. Vale igual para a REST do helpdesk: **nunca chame `/rest/v1/` ou `/auth/v1/` direto** — chamada fora do agent rompe o audit log (G10), os tetos de paginação (G4) e o filtro de identidade (G3). Hook em `hooks.json` avisa.

## Índice de specialists (22)
Pra cada domínio, o conhecimento vive na skill/persona correspondente (auto-carregadas por relevância; 77 skills disponíveis). Os 22 specialists abaixo também estão disponíveis como **custom agents** em `.github/agents/` (selecione no seletor de agent do Chat); os commands viram **prompt files** (`/nome` no Chat):

| Specialist | Domínio |
|------------|---------|
| `azure-ai-engineer` | Senior Azure AI engineer |
| `azure-integration-engineer` | Azure native integration engineer |
| `azure-logic-apps-expert` | Senior Azure Logic Apps engineer especializado em Workflow Definition Language (WDL), integration patterns enterprise (Mediator, B2B EDI, content-based… |
| `browser-ops-engineer` | Fallback worker for UI-only tasks or restrictive tenants where CLI is blocked |
| `copilot-engineer` | Copilot Studio + M365 Copilot extensibility engineer |
| `dataverse-plugin-engineer` | Senior Dataverse server-side engineer |
| `fabric-engineer` | Microsoft Fabric engineer covering Lakehouse, Notebooks (PySpark/T-SQL/SparkR), Data Pipelines, Dataflows Gen2, Real-Time Intelligence (KQL), Data… |
| `learn-watcher` | Continuous improvement worker |
| `m365-integration-engineer` | M365 integration engineer covering Microsoft Graph API, Teams Toolkit (manifest, message extensions, bots, embedded apps), Office Add-ins, Adaptive Cards |
| `pcf-engineer` | Senior PCF (Power Apps Component Framework) engineer |
| `power-apps-engineer` | Senior Power Apps engineer covering Canvas Apps + Model-Driven Apps + Custom Pages + Code Apps + AI Builder |
| `power-automate-engineer` | Power Automate Cloud + Desktop flows engineer |
| `power-pages-engineer` | Senior Power Pages engineer |
| `powerbi-dax-engineer` | Power BI engineer covering DAX, Power Query M, modelagem semântica, RLS/OLS, governance, e o projeto PBIP inteiro (modelo TMDL + relatório PBIR) |
| `pp-alm-engineer` | Power Platform ALM engineer |
| `pp-architect` | Senior Power Platform + Azure architect |
| `pp-orchestrator` | ENTRY POINT for all Power Platform demands |
| `pp-pr-preflight` | LLM-driven pre-PR reviewer |
| `pp-security-reviewer` | Cross-cutting security reviewer especialista em Power Platform + Azure + M365 |
| `pp-test-engineer` | Senior QA / test engineer |
| `sharepoint-engineer` | Senior SharePoint Online engineer covering Lists/Libraries, Modern Pages, Hub Sites, SPFx (web parts/extensions/library components), PnP (PowerShell +… |
| `work-tracker-engineer` | Work tracker integration engineer for Azure DevOps, Microsoft Planner, Jira (Cloud + Server), GitHub Projects v2 e helpdesks REST (classe deskpro) |

## Enforcement
Neste harness (VS Code Copilot) as disciplinas acima são **guidance** — não há gate inline. O enforcement machine-checkable (refs, JSON, PS1-BOM, anti-`backlog/*.json`, counts, shellcheck/PSScriptAnalyzer) roda como **required status check** no repositório-fonte do plugin (`pp-gate` + `dual-harness-check`). O gate **duro de qualidade** do seu projeto de entrega (test coverage, `spec_coverage`) permanece inline no harness **Claude Code** via `pp-test-engineer` — não porta pro VS Code.
