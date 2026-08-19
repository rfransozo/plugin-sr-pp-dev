---
name: pp-tdd
description: TDD em Power Platform — FakeXrmEasy para Dataverse plugins/CWAs/Custom APIs, Jest para PCF, Playwright para E2E de Canvas/MDA, RED/GREEN/REFACTOR com cobertura mínima 80%.
---

> Derivado de `skills/pp-tdd/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Platform TDD

## When to Use

- Antes de escrever qualquer plugin C# / PCF control
- Refactor de plugin/PCF (red-green-refactor)
- Bug fix (escrever teste que reproduz, depois fix)

## How It Works (RED → GREEN → REFACTOR)

### 1. RED: escrever teste que falha

```csharp
[Fact]
public void Should_Apply_Default_Country_When_Missing()
{
    // Arrange
    var ctx = new XrmFakedContext();
    var target = new Entity("account") { ["name"] = "Acme" };
    var executionContext = ctx.GetDefaultPluginContext();
    executionContext.InputParameters = new ParameterCollection { { "Target", target } };

    // Act
    ctx.ExecutePluginWith<AccountPreCreate>(executionContext);

    // Assert
    Assert.Equal("Brasil", target["acme_country"]);
}
```

```bash
dotnet test --filter "FullyQualifiedName~Should_Apply_Default_Country"
# RED: test fails (no implementation)
```

### 2. GREEN: implementação mínima

```csharp
public class AccountPreCreate : IPlugin
{
    public void Execute(IServiceProvider sp)
    {
        var ctx = (IPluginExecutionContext)sp.GetService(typeof(IPluginExecutionContext));
        var target = (Entity)ctx.InputParameters["Target"];
        if (!target.Contains("acme_country"))
            target["acme_country"] = "Brasil";
    }
}
```

```bash
dotnet test --filter "FullyQualifiedName~Should_Apply_Default_Country"
# GREEN: test passes
```

### 3. REFACTOR: melhorar sem quebrar

Adicione tracing, error handling:

```csharp
public void Execute(IServiceProvider sp)
{
    var tracing = (ITracingService)sp.GetService(typeof(ITracingService));
    var ctx = (IPluginExecutionContext)sp.GetService(typeof(IPluginExecutionContext));

    tracing.Trace($"AccountPreCreate.Execute correlationId={ctx.CorrelationId}");

    try
    {
        if (!(ctx.InputParameters["Target"] is Entity target) || target.LogicalName != "account")
            return;

        ApplyDefaults(target, tracing);
    }
    catch (Exception ex)
    {
        tracing.Trace($"Error: {ex}");
        throw new InvalidPluginExecutionException("Erro ao aplicar defaults", ex);
    }
}
```

Tests still GREEN.

## FakeXrmEasy

```xml
<!-- Projeto de teste: targeta o MESMO framework do código sob teste.
     Plugin/CWA rodam no sandbox do Dataverse, que suporta 4.6.2 a 4.8 —
     projeto novo deve usar net48. FakeXrmEasy.v9 é o flavor que casa
     com Microsoft.CrmSdk.CoreAssemblies. -->
<TargetFramework>net48</TargetFramework>

<PackageReference Include="FakeXrmEasy.v9" Version="3.4.0" />
<PackageReference Include="xunit" Version="2.6.0" />
```

### Fixtures

```csharp
public class PluginTestBase
{
    protected XrmFakedContext Context { get; }

    public PluginTestBase()
    {
        Context = new XrmFakedContext();
        Context.Initialize(SeedData());
    }

    private List<Entity> SeedData() => new()
    {
        new Entity("contact", Guid.NewGuid()) { ["fullname"] = "John Doe" }
    };
}
```

### Test Custom API

```csharp
[Fact]
public void CalculateScoreApi_Should_Return_Gold_For_High_Value()
{
    var customerId = Guid.NewGuid();
    Context.Initialize(new[] {
        new Entity("contact", customerId) { ["acme_total_purchases"] = new Money(150000m) }
    });

    var executionContext = Context.GetDefaultPluginContext();
    executionContext.InputParameters = new ParameterCollection { { "CustomerId", customerId } };

    Context.ExecutePluginWith<CalculateScoreApi>(executionContext);

    Assert.Equal("Gold", executionContext.OutputParameters["Tier"]);
}
```

## PCF Tests com Jest

```bash
# package.json
"devDependencies": {
  "jest": "^29.7.0",
  "@types/jest": "^29.5.0",
  "ts-jest": "^29.1.0",
  "@testing-library/react": "^14.0.0"
}
```

```typescript
import { render, fireEvent } from "@testing-library/react";
import * as React from "react";
import MyComponent from "../components/MyComponent";

test("calls onChange when input typed", () => {
    const onChange = jest.fn();
    const { getByRole } = render(<MyComponent value="" onChange={onChange} />);
    fireEvent.change(getByRole("textbox"), { target: { value: "Hello" } });
    expect(onChange).toHaveBeenCalledWith("Hello");
});
```

## E2E com Playwright (Canvas / MDA / Custom Page)

O Power Apps Test Engine foi **deprecado em abr/2026** (repo removido em 01/nov/2026). E2E de app agora é Playwright direto, com o Page Object Model dos Power Platform Playwright samples.

Aqui fica só o ciclo; config, storage state, CI e a tabela de migração vivem em `playwright-e2e-patterns`.

```ts
// tests/e2e/visit-app.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Visit App', () => {
  test('RED: submit sem obra deve bloquear', async ({ page }) => {
    await page.goto(process.env.PP_APP_URL!);
    await page.getByRole('button', { name: /nova visita/i }).click();
    await page.getByRole('button', { name: /salvar/i }).click();
    await expect(page.getByText('Obra é obrigatória')).toBeVisible();
  });
});
```

```bash
npx playwright test --project=chromium
```

**RED/GREEN em E2E é mais caro que em unit** — cada iteração sobe browser e autentica. Use E2E para o caminho crítico e as regras que só existem na UI; validação de domínio desce para FakeXrmEasy, que roda em milissegundos.

## Coverage

Mínimo 80%:
```bash
dotnet test /p:CollectCoverage=true /p:Threshold=80 /p:ThresholdType=line /p:CoverletOutputFormat=opencover
```

```bash
# PCF
npx jest --coverage --coverageThreshold='{"global":{"branches":80,"functions":80,"lines":80,"statements":80}}'
```

E2E não entra no cálculo de coverage de linha — o que ele produz é o `test-results/junit.xml` que o `pp-test-engineer` agrega no verdict:

```ts
// playwright.config.ts
reporter: [['list'], ['junit', { outputFile: 'test-results/junit.xml' }]],
```

## Anti-Patterns

- Escrever teste depois (após production code)
- Test que sempre passa (`Assert.True(true)`)
- Mock everything (testes não validam real behavior)
- Sem teste para edge cases (null, empty, large input)
- Teste em produção env (use FakeXrmEasy local)
- Coverage 100% mas sem assertions significativas

## Test gate via pp-test-engineer

Esta skill é referência primária do `pp-test-engineer`, que é invocado **automaticamente** pelo `pp-orchestrator` após cada executor (dataverse-plugin-engineer, pcf-engineer, etc.). O `pp-test-engineer` é a fonte da verdade que decide se a task pode ser marcada `done`:

- Lê os artefatos produzidos pelo executor (paths/classes do handoff)
- Verifica se existem tests cobrindo happy + edge + exception paths
- Gera tests faltantes seguindo os patterns desta skill
- Roda `dotnet test` / `npx jest` / `npx playwright test` end-to-end
- Reporta verdict ao orchestrator — os **4** valores canônicos: `pass` / `warning` / `fail` / `blocked` (`blocked` = a suite não pôde concluir; é distinto de `fail`, que atesta falha funcional)
- Posta sumário do test report como comentário no card do tracker via `mcp__ado__wit_add_work_item_comment`

Fluxo: executor → orchestrator → **pp-test-engineer (gate)** → orchestrator → mark done + sync tracker. Sem aprovação do gate, a task **não é marcada done**.
