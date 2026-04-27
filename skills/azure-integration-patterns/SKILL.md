---
name: azure-integration-patterns
description: Azure Functions (HTTP/SB triggers, isolated worker .NET 8), KV references, Managed Identity, App Insights telemetry, APIM policies, Bicep IaC.
origin: Plugin Sr PP Dev
---

# Azure Integration Patterns

## Functions — isolated worker .NET 8

`Program.cs`:
```csharp
var host = new HostBuilder()
    .ConfigureFunctionsWebApplication()
    .ConfigureServices((ctx, services) =>
    {
        services.AddApplicationInsightsTelemetryWorkerService();
        services.AddHttpClient("acme", c =>
        {
            c.BaseAddress = new Uri(Environment.GetEnvironmentVariable("ACME_API_URL")!);
        });
        services.AddSingleton<IOrderService, OrderService>();
    })
    .Build();

host.Run();
```

`host.json`:
```json
{
  "version": "2.0",
  "logging": {
    "applicationInsights": {
      "samplingSettings": { "isEnabled": true, "excludedTypes": "Request" }
    }
  },
  "extensions": {
    "serviceBus": {
      "messageHandlerOptions": { "maxConcurrentCalls": 16 },
      "prefetchCount": 100
    }
  }
}
```

## Managed Identity + Key Vault references

App Settings:
```
ACME_API_KEY=@Microsoft.KeyVault(SecretUri=https://kv-acme-prd.vault.azure.net/secrets/AcmeApiKey/)
```

Function App identity:
```bash
az functionapp identity assign --name func-acme-prd --resource-group rg-acme
# Grant role
az role assignment create --assignee <principalId> --role "Key Vault Secrets User" --scope <kv-resource-id>
```

## Service Bus

### Trigger handler com poison message protection

```csharp
[Function("ProcessOrder")]
public async Task Run(
    [ServiceBusTrigger("orders", "fulfillment", Connection = "ServiceBusConnection")]
    string message,
    FunctionContext ctx)
{
    var log = ctx.GetLogger<ProcessOrder>();
    try
    {
        var order = JsonSerializer.Deserialize<Order>(message);
        await _orderService.FulfillAsync(order);
    }
    catch (JsonException ex)
    {
        log.LogError(ex, "Malformed message; dead-lettering");
        // Throw → SB will dead-letter after maxDeliveryCount
        throw;
    }
    catch (Exception ex) when (IsTransient(ex))
    {
        log.LogWarning(ex, "Transient; retry");
        throw;
    }
}
```

### Sessions (FIFO per session)

`SessionId` no message + queue/subscription configurada com `requiresSession: true`.

```csharp
[Function("ProcessOrderSession")]
public async Task Run(
    [ServiceBusTrigger("orders", IsSessionsEnabled = true)] ServiceBusReceivedMessage msg)
{
    var sessionId = msg.SessionId;  // garantia de processamento sequencial por sessionId
}
```

## API Management

Common policies:

```xml
<policies>
  <inbound>
    <base />
    <rate-limit calls="100" renewal-period="60" />
    <validate-jwt header-name="Authorization" failed-validation-httpcode="401">
      <openid-config url="https://login.microsoftonline.com/{tenant}/.well-known/openid-configuration" />
      <required-claims>
        <claim name="aud"><value>api://acme-api</value></claim>
      </required-claims>
    </validate-jwt>
    <set-header name="X-Forwarded-Sub" exists-action="override">
      <value>@(context.Request.Headers["Authorization"][0].Split(' ')[1])</value>
    </set-header>
  </inbound>
  <outbound>
    <base />
    <set-header name="X-Powered-By" exists-action="delete" />
  </outbound>
  <on-error>
    <base />
    <set-status code="500" reason="Internal Error" />
    <set-body>@{
        return new JObject(new JProperty("error", "request_failed")).ToString();
    }</set-body>
  </on-error>
</policies>
```

## Bicep — Function App + KV + MI

```bicep
@description('Environment: dev|uat|prd')
param env string
param location string = resourceGroup().location

var unique = uniqueString(resourceGroup().id, env)

resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-acme-${env}-${unique}'
  location: location
  properties: {
    enableRbacAuthorization: true
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
  }
}

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'plan-acme-${env}'
  location: location
  sku: { name: 'Y1', tier: 'Dynamic' }
}

resource func 'Microsoft.Web/sites@2023-12-01' = {
  name: 'func-acme-${env}-${unique}'
  location: location
  kind: 'functionapp'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    siteConfig: {
      appSettings: [
        {
          name: 'ACME_API_KEY'
          value: '@Microsoft.KeyVault(SecretUri=${kv.properties.vaultUri}secrets/AcmeApiKey/)'
        }
      ]
    }
  }
}

// Grant MI: Key Vault Secrets User
resource kvRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: kv
  name: guid(kv.id, func.id)
  properties: {
    principalId: func.identity.principalId
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalType: 'ServicePrincipal'
  }
}
```

## App Insights

Custom telemetry com role name (multi-service dashboards):

```csharp
public class TelemetryInitializer : ITelemetryInitializer
{
    public void Initialize(ITelemetry telemetry)
    {
        telemetry.Context.Cloud.RoleName = "OrderProcessor";
    }
}
// In Program.cs
services.AddSingleton<ITelemetryInitializer, TelemetryInitializer>();
```

## Anti-Patterns

- Connection string em `local.settings.json` commit-ado
- HTTP trigger `authLevel: anonymous` em produção
- Sem MI + KV references (secrets em App Settings em texto claro)
- Logic App Consumption para fluxos com state complexo (use Standard)
- Sem dead-letter handling (loop infinito de retry)
- Bicep com nomes hardcoded (collision cross-env)
- App Insights sem `RoleName` (impossível separar serviços)
