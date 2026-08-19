---
name: playwright-e2e-patterns
description: E2E de Power Platform com Playwright — Page Object Model dos Power Platform Playwright samples (AppProvider, ModelDrivenAppPage, CanvasAppPage, GenUxPage, GridComponent, FormComponent), auth dual-domain por storage state, playwright.config.ts com projects e reporter JUnit, integração CI, e migração a partir do Power Apps Test Engine (deprecado abr/2026, repo removido 01/nov/2026).
---

> Derivado de `skills/playwright-e2e-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Playwright E2E Patterns

Stack de teste end-to-end para Canvas, Model-Driven, Custom Pages, Power Pages e Code Apps.

## Por que Playwright e não Test Engine

O **Power Apps Test Engine foi deprecado em abril/2026** e o repositório sai do ar em **01/nov/2026**. A justificativa oficial da Microsoft: uso próximo de zero, e a camada Power Fx criava limitações que não existem usando Playwright direto — o Test Engine sempre foi construído *em cima* do Playwright.

O substituto oficial são os [Power Platform Playwright samples](https://learn.microsoft.com/en-us/power-platform/developer/playwright-samples/overview): TypeScript, runner padrão do Playwright, acesso à API completa e ao ecossistema de tooling e CI.

**Não escreva `*.test.yaml` novo.** Projeto com test plan legado: ver §Migração.

## When to Use

- Smoke tests pre/post deploy
- Regression tests em flows críticos
- CI/CD integration

## O toolkit dos samples — o que é verificável

O repo [`microsoft/power-platform-playwright-samples`](https://github.com/microsoft/power-platform-playwright-samples) traz page objects prontos para Power Platform.

**Modelo de distribuição** (importa, e surpreende): **não é pacote npm publicado.** Clona-se o repo, roda `npm run build` e referencia local. Não existe `npm install` de um pacote com esse nome.

O que o README publica:

| Item | Valor |
|---|---|
| Entry point | `AppProvider` — lança qualquer tipo de app e expõe os page objects tipados |
| `AppType` | `Canvas` · `ModelDriven` · `Portal` · `PowerApps` |
| `AppLaunchMode` | `play` · `edit` · `preview` |
| Page objects | por tipo de app, mais componentes de grid e form |

**A assinatura exata do `AppProvider` não está no README** — confira no repo antes de escrever teste contra ele. Esta skill não transcreve a API para não ensinar algo que não dá para verificar aqui; os exemplos abaixo são **Playwright puro**, que funciona com ou sem o toolkit.

Se você adotar o toolkit: ele encapsula o DOM do AG Grid e a estrutura de forms, que são exatamente as partes que quebram quando a plataforma muda. Seletor artesanal para grid/form é dívida.

## Auth — dois storage states, não um

Power Platform autentica em **dois domínios** e eles **não compartilham sessão**: o do maker portal (Canvas, Gen UX) e o de Model-Driven / CRM. Um único storage state autentica um e deixa o outro fora — o sintoma é MDA falhando enquanto Canvas passa, ou o inverso.

O toolkit resolve com dois fluxos e dois arquivos:

```bash
npm run auth:headful        # maker portal  → .playwright-ms-auth/state-<email>.json
npm run auth:mda:headful    # MDA / CRM     → .playwright-ms-auth/state-mda-<email>.json
```

Os caminhos são resolvidos por `getStorageStatePath(email)` e o `playwright.config.ts` do repo os consome automaticamente.

Fazendo à mão (sem o toolkit), o princípio é o mesmo — **um setup e um state por domínio**, e cada `project` aponta para o state do domínio que ele exercita:

```ts
// playwright.config.ts (trecho)
projects: [
  { name: 'setup:maker', testMatch: /auth\.maker\.setup\.ts/ },
  { name: 'setup:mda',   testMatch: /auth\.mda\.setup\.ts/ },
  { name: 'canvas', use: { ...devices['Desktop Chrome'], storageState: '.auth/maker.json' }, dependencies: ['setup:maker'] },
  { name: 'mda',    use: { ...devices['Desktop Chrome'], storageState: '.auth/mda.json'   }, dependencies: ['setup:mda'] },
],
```

> **O storage state expira (~24h).** Sessão vencida faz a suite inteira falhar por auth, não por regressão. Isso é `verdict: blocked`, **nunca `fail`** — tratar como falha funcional joga o Execution Loop num ciclo de 5 iterações contra um problema de credencial. Ver §Invocação.

O diretório de auth **sempre** no `.gitignore` — é sessão viva.

## `playwright.config.ts`

O que o Test Engine expressava em `testSettings` vira config nativa:

| Test Engine | Playwright |
|---|---|
| `browserConfigurations` | `projects[]` com `devices[...]` |
| `recordVideo` | `use.video: 'retain-on-failure'` |
| `headless` | `use.headless` (default `true` em CI) |
| `locale: pt-BR` | `use.locale` — um project por locale quando importa |
| `environmentVariables.users` | `storageState` por project + `.env` |

**Reporter JUnit é obrigatório** — é o contrato com o parser do `pp-test-engineer` e com o `stop-checks.ps1`:

```ts
reporter: [['list'], ['html'], ['junit', { outputFile: 'test-results/junit.xml' }]],
```

## Rodar

```bash
npx playwright install --with-deps   # primeira vez / CI
npx playwright test                  # suite completa
npx playwright test --project=chromium tests/e2e/visit-app.spec.ts
npx playwright test --ui             # debug interativo
npx playwright show-report
```

## CI

### GitHub Actions

```yaml
- uses: actions/setup-node@v4
  with: { node-version: '20' }
- run: npm ci && npx playwright install --with-deps
- run: npx playwright test
  env:
    PP_APP_URL: ${{ secrets.UAT_URL }}
    TEST_USER_EMAIL: ${{ secrets.TEST_USER_EMAIL }}
    TEST_USER_PASSWORD: ${{ secrets.TEST_USER_PASSWORD }}
- uses: actions/upload-artifact@v4
  if: always()
  with: { name: playwright-report, path: playwright-report/, retention-days: 7 }
```

### Azure DevOps

`PublishTestResults@2` continua servindo — muda só o formato:

```yaml
- task: PublishTestResults@2
  condition: always()
  inputs:
    testResultsFormat: 'JUnit'          # era 'VSTest' com pac test
    testResultsFiles: 'test-results/junit.xml'
```

As tasks `PowerPlatformToolInstaller@2` + `PowerPlatformRunTestSuite@2` **saem** do pipeline de E2E (seguem valendo para solution import/export).

## Migração a partir do Test Engine

| Test Engine | Playwright |
|---|---|
| `testSuite` / `testSuiteName` | `test.describe('...')` |
| `testCases` / `testCaseName` | `test('...')` |
| `testSteps` (Power Fx) | corpo do `test`, em TypeScript |
| `onTestCaseStart` / `onTestCaseComplete` | `beforeEach` / `afterEach` |
| `Assert(expr, msg)` | `expect(...)` — com auto-wait embutido |
| `Select(control)` | `page.getByRole(...).click()` |
| `Select(gallery, row, control)` | `.nth(row)` no locator da galeria |
| `SetProperty(control.Prop, v)` | `.fill(v)` / `.check()` / `.selectOption(v)` |
| `Wait(control, prop, value, timeout)` | desnecessário — `expect()` espera sozinho |
| `pac test run --test-plan-file` | `npx playwright test` |
| `./tests/output/**/test-results.xml` | `test-results/junit.xml` |

Guia oficial de migração com o mapeamento completo: [migration-guide](https://learn.microsoft.com/en-us/power-platform/developer/playwright-samples/migration-guide).

## Best practices

- **Persona-based**: storage state por persona (`user`, `admin`, `guest`) para cobrir RBAC — um arquivo de auth por papel
- **Headless on CI** + `video: 'retain-on-failure'` (custo de storage)
- **Multi-locale**: um `project` por locale quando o comportamento muda (`pt-BR`, `en-US`)
- **Sem hardcoded data IDs**: asserte por role/label/texto visível, nunca por GUID de registro
- **Cleanup**: teste que cria dado limpa no `afterEach`, ou usa dado dedicado e idempotente
- **Trace on retry** (`trace: 'on-first-retry'`) — é o que torna falha de CI diagnosticável sem reproduzir local

## Anti-Patterns

- **Escrever `*.test.yaml` novo** — produto morto; o repo some em 01/nov/2026
- Teste E2E validando Dataverse direto, sem UI — isso é teste de plugin (`pp-tdd`)
- Credenciais hardcoded em config ou spec — use `.env` + secrets de CI
- Commitar `playwright/.auth/` — é sessão viva
- Tests sem cleanup (poluem o ambiente)
- Asserts ambíguos (`expect(true).toBeTruthy()`)
- Tests rodando em PRD em vez de UAT
- `waitForTimeout` fixo em vez de `expect()` com auto-wait — é a maior fonte de flakiness
- Seletor CSS/XPath artesanal onde o POM dos samples já resolve

## Invocação pelo `pp-test-engineer`

Usada quando `task.type ∈ {canvas, mda, custom-page, power-pages, code-app}`. O test-engineer:

1. Lê o app que o executor produziu
2. Verifica se existe spec E2E cobrindo smoke, navegação, validação e cenário de permissão
3. Se faltar, gera seguindo os patterns desta skill (POM dos samples, não seletor artesanal)
4. Roda `npx playwright test`
5. Faz parse de `test-results/junit.xml`
6. Retorna verdict ao `pp-orchestrator`

**Distinção de verdict que importa aqui**: falha de autenticação — storage state expirado, tenant exigindo MFA nova, conta bloqueada — é **`blocked`**, não `fail`. O sintoma é a suite inteira falhando no `setup`. `fail` significa que o código está errado; `blocked` significa que não deu para saber.
