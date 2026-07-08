---
name: appinsights-instrumentation-patterns
description: Application Insights instrumentation via OpenTelemetry (.NET, Node, Python) — auto-instrument vs manual, custom events/metrics/dependencies/exceptions, sampling strategies, Workspace-based Application Insights + Log Analytics. Cobre patterns pra Functions, Logic Apps, App Service.
---

> Derivado de `skills/appinsights-instrumentation-patterns/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Application Insights Instrumentation Patterns

## Quando usar

- "Quero adicionar telemetry à minha Function/App Service/Container App"
- "Quais custom events/metrics devo emitir nesse plugin/agent?"
- Pipeline observability: distributed trace cobrindo Function → Service Bus → Logic App
- "Como reduzir custo de App Insights sem perder erros críticos?" (sampling)
- Integração com Foundry agent: log `customEvents` correlacionados com `traceId` do trace MCP do Foundry
- Migração de classic Application Insights SDK para OpenTelemetry distro

## Setup base — Workspace-based AI

**Best practice**: use **Workspace-based Application Insights** (não classic). Telemetry vai pra Log Analytics workspace, permitindo:

- Queries KQL unificadas com VM/AKS logs no mesmo workspace
- Reservation pricing compartilhado
- 90 dias de retention default (configurável)

Bicep snippet:

```bicep
resource workspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-acme-prod'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 90
  }
}

resource ai 'Microsoft.Insights/components@2020-02-02' = {
  name: 'ai-acme-prod'
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: workspace.id  // KEY: workspace-based
    IngestionMode: 'LogAnalytics'
  }
}
```

## Auto-instrument vs manual

| Cenário | Recomendação |
|---------|--------------|
| ASP.NET Core em App Service (Windows ou Linux) | **AUTO** via App Service site extension — zero código |
| ASP.NET Core em Container App / AKS | OpenTelemetry distro Azure Monitor (manual) |
| Node.js em App Service | Auto via `APPLICATIONINSIGHTS_CONNECTION_STRING` env var |
| Node.js em Container App / Function isolated | OpenTelemetry distro Azure Monitor (manual) |
| Python (Flask/FastAPI/Django) | OpenTelemetry distro Azure Monitor sempre manual |
| Azure Function (isolated .NET 8) | Auto via host.json + APPLICATIONINSIGHTS_CONNECTION_STRING |
| Azure Function (Python/Node) | Auto + opcionalmente OpenTelemetry distro para custom |

## OpenTelemetry distro (recomendado)

### .NET

```csharp
// Program.cs (isolated worker Function ou ASP.NET Core)
builder.Services.AddOpenTelemetry()
    .UseAzureMonitor(options =>
    {
        options.ConnectionString = builder.Configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"];
    })
    .WithMetrics(metrics => metrics.AddMeter("MyApp.Metrics"))
    .WithTracing(tracing => tracing.AddSource("MyApp.Tracing"));
```

Package: `Azure.Monitor.OpenTelemetry.AspNetCore` (ASP.NET Core) ou `Azure.Monitor.OpenTelemetry.Exporter` (mais low-level).

### Node.js

```typescript
// instrumentation.ts (entry-point antes do app)
import { useAzureMonitor } from '@azure/monitor-opentelemetry';

useAzureMonitor({
  azureMonitorExporterOptions: {
    connectionString: process.env.APPLICATIONINSIGHTS_CONNECTION_STRING,
  },
});
```

### Python

```python
# main.py (antes de criar app FastAPI/Flask)
from azure.monitor.opentelemetry import configure_azure_monitor

configure_azure_monitor(
    connection_string=os.environ["APPLICATIONINSIGHTS_CONNECTION_STRING"],
)
```

## Custom telemetry

### Custom event (analytics)

```csharp
using System.Diagnostics;
var activity = Activity.Current; // OpenTelemetry span context
activity?.AddEvent(new ActivityEvent("UserSignup", tags: new ActivityTagsCollection {
    { "plan", "premium" },
    { "tenant_id", tenantId }
}));
```

KQL query:
```kql
customEvents
| where name == "UserSignup"
| summarize count() by tostring(customDimensions.plan), bin(timestamp, 1d)
```

### Custom metric (counter/gauge/histogram)

```csharp
using System.Diagnostics.Metrics;
var meter = new Meter("MyApp.Metrics", "1.0.0");
var requestCounter = meter.CreateCounter<long>("app.requests.total", "requests");
requestCounter.Add(1, new KeyValuePair<string, object?>("endpoint", "/api/orders"));
```

KQL query:
```kql
customMetrics
| where name == "app.requests.total"
| summarize sum(value) by tostring(customDimensions.endpoint), bin(timestamp, 5m)
```

### Custom dependency

Para chamadas a Dataverse, Power Automate trigger, ou outro serviço não-instrumentado automaticamente:

```csharp
using var activity = Activity.Current?.Source.StartActivity("Dataverse.Query", ActivityKind.Client);
activity?.SetTag("entity", "account");
activity?.SetTag("query.count", count);
// ... chamada ...
activity?.SetStatus(success ? ActivityStatusCode.Ok : ActivityStatusCode.Error);
```

### Exception

```csharp
try { /* ... */ }
catch (Exception ex)
{
    Activity.Current?.RecordException(ex);
    throw;
}
```

Aparece automaticamente em `exceptions` table.

## Sampling

Default = 100% (caro). Estratégias:

| Sampling | Quando |
|----------|--------|
| **Fixed-rate (10%)** | Apps com volume alto, telemetry uniforme |
| **Adaptive** | Padrão recomendado pelo SDK clássico — ajusta entre 5-100% |
| **Ingestion sampling (server-side)** | Em Application Insights component (post-ingestion) |
| **OpenTelemetry parent-based** | Distribute trace correto entre serviços |

> **Regra**: nunca samplear exceptions ou eventos críticos. Use **trace-based sampling** (OpenTelemetry) que mantém root span + tudo abaixo, ou explicit `--include exceptions`.

## Common KQL queries

```kql
// Erros das últimas 24h por exception type
exceptions
| where timestamp > ago(24h)
| summarize count() by type
| order by count_ desc

// Latência P95 por operation
requests
| where timestamp > ago(1h)
| summarize p95 = percentile(duration, 95) by name
| order by p95 desc

// Failed dependencies (ex: Service Bus, Dataverse)
dependencies
| where timestamp > ago(24h) and success == false
| summarize count() by target, name, resultCode
```

## Custo vs benefício

- **Default 100% sampling + ALL telemetry** → caro em apps de alto throughput
- **Workspace-based + Reservation tier** → desconto significativo em volumes ≥ 100GB/dia
- **Long-term archive** → telemetria > 30 dias pode ir pra Storage Account (Diagnostic Settings export) por $0.02/GB
- **Live Metrics Stream** → free; use em dev/troubleshoot ao invés de logs verbosos

## Integração com `azure-diagnostics-patterns`

Quando troubleshoot um issue:
1. Identifique workspace (Function App → Settings → Application Insights → workspace name)
2. Rode KQL acima
3. Cross-reference com Activity Log (control plane events) e Resource Health
4. Veja `azure-diagnostics-patterns` pra fluxo end-to-end

## Refs

- [Azure Monitor OpenTelemetry distro](https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-overview)
- [Application Insights data model](https://learn.microsoft.com/azure/azure-monitor/app/data-model-complete)
- [Sampling configuration](https://learn.microsoft.com/azure/azure-monitor/app/sampling-classic-api)
- Skill correlata: `azure-diagnostics-patterns` (troubleshoot via KQL)
- Skill correlata: `azure-integration-patterns` (Function instrumentation)
- Port adaptado de [microsoft/azure-skills/skills/appinsights-instrumentation](https://github.com/microsoft/azure-skills/tree/main/skills/appinsights-instrumentation) (MIT)
