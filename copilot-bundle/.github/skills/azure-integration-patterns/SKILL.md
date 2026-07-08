---
name: azure-integration-patterns
description: Azure Functions (HTTP/SB triggers, isolated worker .NET 8), Event Hubs (partitioning, consumer groups, capture), KV references, Managed Identity, App Insights telemetry, APIM policies, IaC com Bicep e Terraform, recipes Azure Developer CLI (azd).
---

> Derivado de `skills/azure-integration-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev · delta: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — Event Hubs section + AZD recipes + Terraform comparison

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

## Event Hubs

Para streaming de telemetria/eventos (vs Service Bus que é messaging discreto com semântica de transação).

### Conceitos

| Conceito | Descrição |
|----------|-----------|
| **Namespace** | Container de Event Hubs (~ "server") |
| **Event Hub** | Pipeline/topic (paralelo a Kafka topic) |
| **Partition** | Sub-divisão pra escala horizontal (1-32, definida na criação; **não mutável**) |
| **Consumer group** | View independente do stream — cada consumer mantém offset próprio |
| **Throughput Unit** (TU) | Capacidade reservada — 1 TU = 1 MB/s in, 2 MB/s out |
| **Capture** | Auto-archive de eventos pra Blob Storage / Data Lake — útil pra analytics offline |

### Choose Service Bus vs Event Hubs

| Cenário | Recomendação |
|---------|--------------|
| Order processing, transações, retry/dead-letter | **Service Bus** (queue ou topic) |
| Telemetry stream alto-volume (IoT, app logs, click stream) | **Event Hubs** |
| Workflows com session/FIFO por entidade | **Service Bus** (sessions) |
| Replay de eventos histórico via consumer offset | **Event Hubs** (retention configurável até 7 dias standard, ilimitado em Dedicated) |

### Function trigger handler — Event Hub

```csharp
[Function("ProcessTelemetry")]
public async Task Run(
    [EventHubTrigger("telemetry", Connection = "EventHubConnection",
        ConsumerGroup = "$Default")] EventData[] events,  // batch de eventos
    FunctionContext ctx)
{
    var log = ctx.GetLogger<ProcessTelemetry>();
    foreach (var ev in events)
    {
        var payload = ev.EventBody.ToObjectFromJson<TelemetryEvent>();
        await _telemetryStore.IngestAsync(payload);
    }
    // Auto-checkpoint quando o método retorna sem exceção
}
```

> **Pattern**: sempre receber em **batch** (`EventData[]`) pra eficiência. Configurar `host.json` com `maxBatchSize` e `prefetchCount`.

### Bicep snippet — Event Hub namespace + hub

```bicep
resource ehNs 'Microsoft.EventHub/namespaces@2024-01-01' = {
  name: 'evhns-acme-${env}'
  location: location
  sku: { name: 'Standard', tier: 'Standard', capacity: 1 }  // 1 TU
  properties: { isAutoInflateEnabled: true, maximumThroughputUnits: 10 }
}

resource eh 'Microsoft.EventHub/namespaces/eventhubs@2024-01-01' = {
  parent: ehNs
  name: 'telemetry'
  properties: {
    partitionCount: 4              // ⚠️ imutável após create
    messageRetentionInDays: 3
    captureDescription: {           // Capture pra Blob (analytics offline)
      enabled: true
      destination: {
        name: 'EventHubArchive.AzureBlockBlob'
        properties: {
          storageAccountResourceId: storage.id
          blobContainer: 'eh-capture'
          archiveNameFormat: '{Namespace}/{EventHub}/{PartitionId}/{Year}/{Month}/{Day}/{Hour}/{Minute}/{Second}'
        }
      }
      intervalInSeconds: 300
      sizeLimitInBytes: 314572800
    }
  }
}
```

### Auth via Managed Identity (preferred sobre SAS)

```bash
# Grant role: Azure Event Hubs Data Receiver (consume) ou Data Sender (produce)
az role assignment create \
  --assignee-object-id <function-mi-principal-id> \
  --assignee-principal-type ServicePrincipal \
  --role "Azure Event Hubs Data Receiver" \
  --scope <event-hub-resource-id>
```

App Setting (sem connection string SAS):
```
EventHubConnection__fullyQualifiedNamespace=evhns-acme-prd.servicebus.windows.net
```

Functions SDK auto-detecta auth via MI quando `__fullyQualifiedNamespace` está presente.

### Common pitfalls

Event Hubs **não tem semântica de message lock** (isso é Service Bus). Pitfalls reais:

| Pitfall | Mitigação |
|---------|-----------|
| `OwnershipLostException` em `EventProcessorClient` (partition reassignment durante rebalancing) | Implementar `ProcessErrorAsync` handler; checkpoint frequente; aceitar at-least-once delivery — reprocessar idempotente |
| Falha no checkpoint store (Blob Storage indisponível ou throttled) | App Insights alerta em `partitionContext.UpdateCheckpoint` failures; usar Storage Account com geo-redundância |
| Rebalancing freq. entre consumers (consumer churn) | Estabilizar consumer pool (não recycle pods K8s frequentemente); aumentar `PartitionOwnershipExpirationInterval` |
| Throttling por TU/partição excedida | Habilitar Auto-Inflate até `maximumThroughputUnits`; ou migrar pra Premium / Dedicated tier |
| Slow consumer → backlog crescendo em partition | Escalar consumer instances (1 por partition é teto) ou throughput units; verificar consumer lag em métricas |
| Checkpoint frequente demais (custo Storage) | Default já é OK; só ajuste em loads > 10k events/sec (checkpoint a cada batch vs a cada N events) |
| Partition count escolhido errado | Estimar de antemão (regra: peak throughput / 1 MB/s); migração requer create-new + repointer consumers |

## Azure Developer CLI (azd) — recipes pra deploy

`azd` é a forma oficial Microsoft pra scaffold + deploy de apps em Azure. Substitui orquestração manual `az ... && func deploy ...`.

### Workflow básico

```bash
# 1. Init projeto a partir de template (ex: Function HTTP + Bicep)
azd init -t Azure-Samples/azd-starter-bicep

# OU init num projeto existente
azd init

# 2. Login + select sub
azd auth login
azd env new prd                   # cria env "prd"
azd env set AZURE_LOCATION eastus2

# 3. Provision (executa Bicep)
azd provision

# 4. Deploy (build + push)
azd deploy

# OU tudo de uma vez
azd up

# Cleanup
azd down --purge
```

### `azure.yaml` (template canônico)

```yaml
name: acme-credit-validator
metadata:
  template: azd-starter-bicep@1.0.0
services:
  api:
    project: ./src/Api
    language: csharp
    host: function
  web:
    project: ./src/Web
    language: js
    host: appservice
infra:
  provider: bicep
  path: infra
  module: main
```

> **Estrutura recomendada**: `./infra/` contém Bicep modules; `./src/<service>/` contém código de cada service listado em `services:`.

### Quando usar `azd` vs CLI raw

| Cenário | Recomendação |
|---------|--------------|
| Demo / POC / pequeno projeto multi-service | **`azd`** — economiza tempo, infra + code em 1 comando |
| Pipeline CI/CD existente com `az` + `func` manual | Manter atual; `azd` adiciona overhead de migration |
| Projeto com infra customizada (não cabe no template `azd`) | CLI raw + Bicep direto |
| Onboarding novo dev | `azd` — 1 comando vs 10 |

### Anti-patterns `azd`

- **`azd init -t <template>` num workspace existente** com código próprio — sobrescreve estrutura. Use `azd init` sem template.
- **Não commit `.azd/`** — gitignore (é cache local + env state com secrets).

## Terraform (alternativa a Bicep)

Quando o cliente já tem stack Terraform-first (multi-cloud, equipe DevOps treinada em HCL), use Terraform em vez de Bicep. Funcionalidade equivalente pros resources Azure mais comuns.

### Provider config

```hcl
terraform {
  required_version = ">= 1.5"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" }
    azuread = { source = "hashicorp/azuread", version = "~> 3.0" }
  }
  backend "azurerm" {
    resource_group_name  = "rg-tfstate"
    storage_account_name = "tfstateacme"
    container_name       = "tfstate"
    key                  = "credit-validator.terraform.tfstate"
  }
}

provider "azurerm" {
  features {}
}
```

### Resource equivalente ao Bicep acima (Function App + KV)

```hcl
resource "azurerm_resource_group" "main" {
  name     = "rg-acme-${var.env}"
  location = var.location
}

resource "azurerm_key_vault" "main" {
  name                       = "kv-acme-${var.env}-${random_id.suffix.hex}"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  enable_rbac_authorization  = true
}

resource "azurerm_linux_function_app" "main" {
  name                = "func-acme-${var.env}-${random_id.suffix.hex}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  service_plan_id     = azurerm_service_plan.main.id
  storage_account_name = azurerm_storage_account.main.name
  storage_uses_managed_identity = true

  identity { type = "SystemAssigned" }

  app_settings = {
    ACME_API_KEY = "@Microsoft.KeyVault(SecretUri=${azurerm_key_vault.main.vault_uri}secrets/AcmeApiKey/)"
  }
}

resource "azurerm_role_assignment" "kv" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_linux_function_app.main.identity[0].principal_id
}
```

### Bicep vs Terraform — quando escolher

| Aspecto | Bicep | Terraform |
|---------|-------|-----------|
| Multi-cloud | Azure only | Sim (AWS, GCP, on-prem) |
| Aprendizado pra time .NET/Azure | Curva curta | Curva média (HCL + state) |
| State management | Managed pelo Azure | Backend explícito (Storage Account com lock blob) |
| Diff plan | `az deployment ... --what-if` | `terraform plan` (mais maduro) |
| Module ecosystem | Azure Verified Modules (oficiais) + Bicep Registry | Terraform Registry (vasto) |
| Default no plugin | **Bicep** (preferido pra projetos Azure-only) | Terraform se cliente já usa em produção |

> **Regra**: nunca misture Bicep + Terraform no mesmo deployment (drift inevitável). Escolha um por projeto.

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
