---
name: power-apps-code-apps-patterns
description: Power Apps Code Apps (code-first TS/React via Vite, GA 2026) — power.config.json + @microsoft/power-apps SDK, pac code init/add-data-source/push, data binding a Dataverse e connectors, auth delegada, requisito Managed Environment, testing Vitest/Playwright, e quando escolher Code App vs Canvas vs MDA vs PCF.
origin: Plugin Sr PP Dev
---

# Power Apps Code Apps Patterns

App **code-first** (GA fev/2026): você traz seu próprio frontend (Vite + React + TS, ou outro framework), conecta ao Power Platform via SDK, e publica num endpoint HTTPS gerenciado pela Microsoft. Diferente de Canvas (low-code) e de PCF (componente *dentro* de um app).

## Quando usar (vs alternativas)

| Cenário | Escolha |
|---------|---------|
| UI complexa, libs npm, controle total de DOM/estado, time pro-dev | **Code App** |
| App low-code rápido, makers, delegação Dataverse nativa | Canvas |
| Modelo de dados + navegação data-driven, BPF, dashboards | Model-Driven |
| Componente reutilizável embutido em Canvas/MDA | PCF |
| Site público/externo, anônimo | Power Pages |

**Pré-requisitos**: **Managed Environment** (obrigatório) + licença Premium (per-user/per-app). Code Apps não rodam em env não-gerenciado.

## Arquitetura

- **`power.config.json`** — gerado por `pac code init`; liga o projeto local a um Code App registrado num environment (appId, environmentId, data sources).
- **SDK `@microsoft/power-apps`** (use `^1.0.3`; v1.0.0 deprecada) — client library pra contexto, connections e data sources tipados.
- **`PowerProvider`** — bootstrap do app no React tree (provider no topo). **Não chame `initialize()`** — foi removido na SDK v1.0.
- **Modelos tipados** — `pac code add-data-source` gera TS models pra tabelas Dataverse / connectors selecionados.

## Workflow CLI

```bash
# 1. Scaffold frontend (Vite React TS)
npm create vite@latest my-code-app -- --template react-ts
cd my-code-app && npm install

# 2. SDK
npm install @microsoft/power-apps@^1.0.3

# 3. Auth + registrar o app no environment (gera power.config.json)
pac auth create --environment <env-url>      # se ainda não autenticado
pac code init --displayName "My Code App"

# 4. Adicionar fontes de dados (gera models tipados)
pac code add-data-source --apiId <connector|dataverse-table>

# 5. Dev local (com contexto de plataforma) e deploy
pac code run          # local dev server com connections reais
npm run build && pac code push --solutionName MyCodeAppSolution
```

`pac code push` empacota o bundle estático e publica num endpoint HTTPS estável gerenciado pela Microsoft, adicionando o app à solution informada (ALM-aware).

## Data binding

- Dataverse e 1.500+ connectors via SDK; cada data source vira model tipado consumido em hooks/services.
- **Auth = identidade delegada do usuário** que abre o app + as connections do Power Platform. Sem secrets no client.
- DLP se aplica aos connectors usados — valide contra a policy do tenant (cross-ref `pp-governance-dlp-patterns`).

## ALM

- O Code App entra numa **solution** (`--solutionName`), versionável e promovível por PP Pipelines / ADO (cross-ref `pp-pipelines-patterns`).
- `power.config.json` é por-projeto; o appId difere por environment — não commitar bindings de PRD em código de DEV.

## Testing

- Unit: **Vitest** ou Jest + Testing Library (componentes/hooks).
- E2E: **Playwright** contra o dev server (`pac code run`) ou o endpoint publicado.
- SDK pode ser mockado nos unit tests (injete o client via provider).

## Anti-Patterns

- Rodar em environment **não-gerenciado** (Code Apps exigem Managed Environment).
- Chamar `initialize()` do SDK (removido na v1.0) ou fixar SDK em `1.0.0` (deprecada — use `^1.0.3`).
- Secrets/API keys no bundle client-side (use connections + SDK).
- Bundle sem tree-shaking/code-splitting (load lento; siga budget como em PCF).
- Commitar `power.config.json` com binding de PRD num branch de DEV.
- Ignorar DLP dos connectors — app publica mas quebra em runtime no tenant restritivo.

## Referência

- Agent owner: `power-apps-engineer`. Scaffold: command `/pp-codeapp-init`.
- Decisão de arquitetura (Code App vs Canvas vs MDA): `pp-architect`.
- Docs: [Code apps architecture (Microsoft Learn)](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/architecture).
