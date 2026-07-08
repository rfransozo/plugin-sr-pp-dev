---
name: pp-monitoring-patterns
description: Monitoring & Observability — Canvas Monitor + Performance Profiler, MDA tracing logs, plugin trace via App Insights, PCF telemetry, KQL queries para observability.
---

> Derivado de `skills/pp-monitoring-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Platform Monitoring Patterns

## Surface coverage

| Surface | Tool primário |
|---------|---------------|
| Canvas App | Monitor + Performance Profiler |
| Model-Driven | Form/grid telemetry → App Insights |
| Plugin C# | ITracingService → Plugin Trace Log + App Insights |
| Custom API | ITracingService + App Insights |
| Cloud Flow | Run history + App Insights |
| PCF | App Insights via Telemetry Initializer |
| Azure Function | App Insights nativamente |
| End-to-end | App Insights workspace centralizado |

## Canvas Monitor (live)

Maker portal → app → Monitor (top-right).

Capture:
- Network calls (latency + size)
- Dataverse queries
- Errors em tempo real
- Performance bottleneck (slow rendering)

Use **Performance Profiler** (Insights tab) para sessions registered:
- Identifica controles caros
- App load breakdown
- Memory snapshots

## MDA tracing

Habilitar em form: Form properties → "Form Library" → reference TS bundle → Trace via App Insights connector.

```typescript
// Custom tracing
function trackFormLoad(formContext: Xrm.FormContext): void {
    if (window.appInsights) {
        window.appInsights.trackEvent({
            name: "FormLoad",
            properties: {
                formType: formContext.ui.getFormType().toString(),
                entity: formContext.data.entity.getEntityName(),
                recordId: formContext.data.entity.getId(),
            }
        });
    }
}
```

## Plugin tracing

Two destinations:

### Plugin Trace Log entity (built-in)

Habilitar em env settings: "Plug-in and custom workflow tracing" = "All" / "Exception".

```csharp
tracing.Trace($"Step={ctx.Stage}, Mode={ctx.Mode}, Target.Id={target?.Id}");
```

Visible em maker portal → Settings → Plug-in trace log.

⚠️ Storage cresce — retain policy via cleanup job.

### App Insights

Connect via PP env settings → Application Insights connection.

```csharp
// Plugin com App Insights via Microsoft.PowerPlatform.Dataverse.Client + custom dimensions
tracing.Trace("Custom telemetry: order processed in 245ms");
```

Custom dimensions auto-attached:
- `correlationId`
- `entityName`
- `messageName`
- `userId`

## PCF telemetry

```typescript
import { ApplicationInsights } from "@microsoft/applicationinsights-web";

const appInsights = new ApplicationInsights({
    config: {
        connectionString: context.parameters.appInsightsConnString.raw,
        disableTelemetry: false,
    }
});
appInsights.loadAppInsights();
appInsights.trackPageView({ name: "MyPCF.Init" });

// On user action
appInsights.trackEvent({ name: "MyPCF.ButtonClick", properties: { value: this.currentValue } });
```

## App Insights workspace centralizado

Single Log Analytics workspace para:
- Canvas/MDA telemetry
- Plugin tracing
- Cloud Flow runs (via diagnostic settings)
- Function logs
- AI Search query logs
- APIM logs

Allows cross-service KQL queries.

## KQL queries úteis

### Errors por entidade (plugin)

```kql
traces
| where customDimensions.serviceName == "PluginRuntime"
| where severityLevel >= 3
| extend entityName = tostring(customDimensions.entityName)
| summarize count() by entityName, message
| order by count_ desc
```

### Slow Canvas screens

```kql
pageViews
| where url contains "powerapps.com"
| extend appId = tostring(customDimensions.appId)
| extend screenName = tostring(customDimensions.screenName)
| summarize p95Duration = percentile(duration, 95) by appId, screenName
| order by p95Duration desc
```

### Function failures vs success rate

```kql
requests
| where cloud_RoleName == "func-acme-prd"
| summarize total = count(), failures = countif(success == false) by bin(timestamp, 5m), name
| extend errorRate = round(100.0 * failures / total, 2)
```

### Dataverse API throttling

```kql
exceptions
| where outerType == "ServiceUnavailableException" or message contains "429"
| summarize count() by bin(timestamp, 5m), operation_Name
```

## Alerts

Common alerts em Azure Monitor:
- Plugin error rate > X% in 15 min
- Function 5xx rate > X
- Canvas app cold load > 8s p95
- AI Search query latency > 2s p95
- Service Bus dead-letter queue depth > 10

## Anti-Patterns

- Plugin Trace Log "All" em prod sem retention (storage explode)
- App Insights sampling disabled em prod high-traffic (cost)
- Sem `cloud_RoleName` (não consegue filtrar por serviço)
- PII em telemetria (phone, email, CPF em customDimensions)
- Alerts sem severity (everything é "warning")
- Telemetry em loop dentro de Apply to each (1K events em 1 flow run)
