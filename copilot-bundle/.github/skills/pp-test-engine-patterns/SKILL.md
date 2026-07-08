---
name: pp-test-engine-patterns
description: Power Apps Test Engine — YAML test plans (Canvas + MDA), CI integration via pac test, locator strategies, screenshots, asserções.
---

> Derivado de `skills/pp-test-engine-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Apps Test Engine

## What

Tool oficial Microsoft para automated testing de Canvas Apps (e Model-Driven em preview). Substitui Test Studio (legado).

## When to Use

- Smoke tests pre/post deploy
- Regression tests em flows críticos
- CI/CD integration

## Test plan structure

```yaml
testSuite:
  testSuiteName: Visit App Tests
  testSuiteDescription: Smoke + regression tests
  persona: User1
  appLogicalName: NewSolution_VisitApp_xxxxx       # logical name no Dataverse
  testCases:
    - testCaseName: User can create new visit
      testCaseDescription: Login + create + verify in Dataverse
      testSteps: |
        // Initial state
        Assert(CountRows(Filter(Visits, status = "Draft")) = 0, "Should start with no draft visits");

        // Action
        Select(btnNewVisit);
        SetProperty(txtSiteName.Text, "Obra Centro");
        SetProperty(txtNotes.Text, "Visita inicial");
        Select(btnSave);

        // Verify
        Assert(CountRows(Filter(Visits, status = "Draft")) = 1, "Should have 1 draft after save");

testSettings:
  recordVideo: true
  headless: true
  locale: pt-BR
  browserConfigurations:
    - browser: Chromium
      device: Desktop
    - browser: Chromium
      device: iPhone 13

environmentVariables:
  users:
    - personaName: User1
      emailKey: User1Email
      passwordKey: User1Password
```

`config.json`:
```json
{
  "tenantId": "<tenant>",
  "environmentId": "<env-uat>",
  "user1Email": "${{secrets.TEST_USER1_EMAIL}}",
  "user1Password": "${{secrets.TEST_USER1_PASSWORD}}"
}
```

## Locators

| Pattern | Use |
|---------|-----|
| `Select(controlName)` | Direct control reference |
| `Select(galleryName, rowIndex, controlName)` | Gallery item |
| `SetProperty(control.Property, value)` | Set value |
| `Wait(control, "Property", "value", timeout)` | Wait for state |
| `Assert(expression, message)` | Power Fx assertion |

## Run tests

```bash
# Local (one-time)
pac test run \
  --test-plan-file ./tests/visit-app.test.yaml \
  --environment-id <env-uat-id> \
  --tenant <tenant-id>

# Output: trx + screenshots + video em ./TestOutput/
```

## CI integration

### GitHub Actions

```yaml
- name: Run PP Tests
  uses: microsoft/powerplatform-actions/test-power-fx@v1
  with:
    environment-url: ${{ secrets.UAT_URL }}
    test-plan-file: tests/visit-app.test.yaml
    user-email: ${{ secrets.TEST_USER_EMAIL }}
    user-password: ${{ secrets.TEST_USER_PASSWORD }}

- name: Upload test artifacts
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: pp-test-results
    path: |
      TestOutput/
      TestOutput/**/*.trx
      TestOutput/**/screenshots/
```

### Azure DevOps

```yaml
- task: PowerPlatformToolInstaller@2
- task: PowerPlatformRunTestSuite@2
  inputs:
    authenticationType: 'PowerPlatformSPN'
    PowerPlatformSPN: 'acme-uat-sp'
    Environment: '$(UAT_URL)'
    TestPlanFile: 'tests/visit-app.test.yaml'
- task: PublishTestResults@2
  condition: always()
  inputs:
    testResultsFormat: 'VSTest'
    testResultsFiles: 'TestOutput/**/*.trx'
```

## Best practices

- **Persona-based**: defina users diferentes (`User1`, `Admin`, `Guest`) para cobrir RBAC
- **Headless on CI** + recordVideo only on failure (custo storage)
- **Multi-locale**: rode mesmo test plan com `locale: pt-BR` e `locale: en-US`
- **Sem hardcoded data IDs**: use `Filter` + `LookUp` em assertions
- **Cleanup**: tests deletem dados criados via Power Automate post-test

## Anti-Patterns

- Test plan testando Dataverse direto (sem UI) — use plugin tests
- Hardcoded credentials em config.json
- Tests sem cleanup (poluem env)
- Asserts ambíguos (`Assert(true, "ok")`)
- Tests rodando em PRD em vez de UAT
- Sem version control em test plans

## Invocação pelo pp-test-engineer

Esta skill é usada pelo `pp-test-engineer` quando o `task.type ∈ {canvas, mda, custom-page}`. O test-engineer:

1. Lê o app que o `power-apps-engineer` produziu
2. Verifica se existe `./tests/<app>.test.yaml` cobrindo: smoke, navegação, validação, permission scenario
3. Se faltar, gera o test plan seguindo os patterns desta skill
4. Roda `pac test run --test-plan-file ./tests/<app>.test.yaml`
5. Parse `./tests/output/test-results.xml` (JUnit format)
6. Retorna verdict ao `pp-orchestrator` que decide se marca a task `done`

Para casos onde Test Engine não cobre (ex: cenário cross-app, OAuth manual), o test-engineer pode usar Playwright MCP (`mcp__playwright__*`) como fallback E2E.
