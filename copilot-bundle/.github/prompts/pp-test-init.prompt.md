---
description: Scaffold de E2E com Playwright para app Power Platform — playwright.config.ts com projects e reporter JUnit, auth.setup.ts com storage state dual-domain, spec de smoke e workflow de CI (GitHub Actions ou Azure DevOps).
agent: agent
argument-hint: "[app-name]"
---

# /pp-test-init

**Input**: ${input:args}

Scaffolda a suite E2E de um app Power Platform usando Playwright + o Page Object Model dos [Power Platform Playwright samples](https://learn.microsoft.com/en-us/power-platform/developer/playwright-samples/overview).

> Substitui o scaffold de Power Apps Test Engine, **deprecado em abr/2026** (repo removido em 01/nov/2026). Projeto com `tests/*.test.yaml` legado: a tabela de migração está em `playwright-e2e-patterns`.

## Perguntas

1. Nome do app (Canvas display name, ou logical name da MDA)
2. Tipo: `canvas` | `model-driven` | `custom-page` | `power-pages` | `code-app`
3. Engine de CI: GitHub Actions ou Azure DevOps Pipeline
4. Personas a cobrir (default: uma — `user`; RBAC real costuma pedir `user` + `admin`)

## Cria

- `playwright.config.ts` — `projects` com `setup` + `chromium` (+ um por persona/locale extra), `storageState`, `video: 'retain-on-failure'`, `trace: 'on-first-retry'` e **`reporter` incluindo `['junit', { outputFile: 'test-results/junit.xml' }]`**
- `tests/e2e/auth.setup.ts` — login e gravação do storage state (cobre os dois domínios: Power Apps e Dynamics/CRM)
- `tests/e2e/<app-name>.spec.ts` — smoke: app abre, navegação principal, submit happy path, validação de campo obrigatório, cenário de permissão
- `.gitignore` — `test-results/`, `playwright-report/`, **`playwright/.auth/`**
- `.github/workflows/pp-e2e.yml` **ou** `.azure/pp-e2e-pipeline.yml`

Se `package.json` não existir, também inicializa e adiciona `@playwright/test` como devDependency.

## Secrets a configurar

Adicionados ao README do projeto, nunca ao repo:

| Secret | Uso |
|---|---|
| `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` | persona do `auth.setup.ts` |
| `UAT_URL` | ambiente-alvo (**nunca PRD**) |
| `PP_APP_ID` | app a lançar via `AppProvider` |
| `PP_TENANT_ID` / `PP_CLIENT_SECRET` | só se o CI precisar de auth de serviço para preparar dado |

## Como rodar local

```bash
npx playwright install --with-deps   # primeira vez
npx playwright test                  # suite completa
npx playwright test --ui             # debug interativo
npx playwright show-report
```

## Notas

- **O storage state expira em 24h.** Suite falhando inteira no project `setup` é sessão vencida, não regressão — rode o setup de novo. Para o test gate isso é `verdict: blocked`, não `fail`.
- O reporter JUnit não é opcional: é o contrato com o `pp-test-engineer` (que faz parse de `test-results/junit.xml`) e com o `stop-checks.ps1`.
- Contra tenant real, considere `workers: 1` para não bater em rate limit.

Skill de referência: `playwright-e2e-patterns`, `pp-tdd`.
