---
name: dataverse-patterns
description: Dataverse — modelagem de tabelas e relacionamentos, plugins e o pipeline de execução, Pre/PostImage (Entity Images) para delta, Custom API, webhooks, alternate keys para upsert idempotente, batch operations, queries (FetchXML/OData) e security model. Inclui Dataverse → Fabric (analytics zero-copy).
---

> Derivado de `skills/dataverse-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Dataverse Patterns

## Plugin Execution Pipeline

| Stage | Mode | Use case |
|-------|------|----------|
| 10 PreValidation | Sync | Validation outside transaction (e.g., reject create before locks) |
| 20 PreOperation | Sync | Modify Target before save; require PreImage for old values |
| 40 PostOperation | Sync | React after save in transaction (rollback on throw) |
| 40 PostOperation | Async | Fire-and-forget (notifications, downstream sync) |

Sync timeout: 2 min. Async timeout: 30 min (system jobs queue).

## Service Resolution

```csharp
public void Execute(IServiceProvider sp)
{
    var tracing = (ITracingService)sp.GetService(typeof(ITracingService));
    var ctx = (IPluginExecutionContext)sp.GetService(typeof(IPluginExecutionContext));
    var factory = (IOrganizationServiceFactory)sp.GetService(typeof(IOrganizationServiceFactory));

    // ctx.UserId = impersonation user; ctx.InitiatingUserId = real caller
    var service = factory.CreateOrganizationService(ctx.UserId);
}
```

**Never** cache `IOrganizationService` in static field. Each `Execute` gets a fresh service.

## Tracing

```csharp
tracing.Trace($"Start {nameof(Execute)} CorrelationId={ctx.CorrelationId}");
tracing.Trace($"Target id={target.Id}, name={target.GetAttributeValue<string>("name")}");
```

Aparece em: Plugin Trace Logs entity (when "Tracing on plugin" enabled in env settings) + Application Insights via Azure provider.

## Queries

### QueryExpression (preferred for testability)

```csharp
var query = new QueryExpression("contact")
{
    ColumnSet = new ColumnSet("fullname", "emailaddress1"),
    Criteria = new FilterExpression(LogicalOperator.And)
    {
        Conditions =
        {
            new ConditionExpression("statecode", ConditionOperator.Equal, 0),
            new ConditionExpression("_parentcustomerid_value", ConditionOperator.Equal, accountId)
        }
    },
    LinkEntities =
    {
        new LinkEntity("contact", "account", "parentcustomerid", "accountid", JoinOperator.Inner)
        {
            Columns = new ColumnSet("name"),
            EntityAlias = "acc"
        }
    },
    TopCount = 100
};

var result = service.RetrieveMultiple(query);
```

### FetchXML (for complex aggregates / Advanced Find compatibility)

```csharp
var fetch = @"
<fetch>
  <entity name='contact'>
    <attribute name='emailaddress1' />
    <link-entity name='account' from='accountid' to='parentcustomerid' alias='acc'>
      <attribute name='name' />
    </link-entity>
  </entity>
</fetch>";
var result = service.RetrieveMultiple(new FetchExpression(fetch));
```

## Batch operations

```csharp
var multipleRequest = new ExecuteMultipleRequest
{
    Settings = new ExecuteMultipleSettings { ContinueOnError = false, ReturnResponses = true },
    Requests = new OrganizationRequestCollection()
};

foreach (var contact in contactsToUpdate)
{
    multipleRequest.Requests.Add(new UpdateRequest { Target = contact });
}

var response = (ExecuteMultipleResponse)service.Execute(multipleRequest);
```

Limit: 1000 requests per batch.

## Custom API

Define metadata: solution → New → Custom API. Ou via atributos na plugin assembly.

> **Target framework**: plugin e custom workflow activity do Dataverse **obrigatoriamente** targetam **.NET Framework** — nunca .NET Core/6/8. Hoje a versão suportada é **4.6.2** (suporte encerra em **12/jan/2027**); suporte a **4.8** está previsto para **Q4/2026**. Assembly até 16 MB; dependências entram via **plugin package** (NuGet), não como arquivos soltos.
>
> Não confunda com o `Microsoft.PowerPlatform.Dataverse.Client` usado **fora** do sandbox (console, Azure Function, script) — ali .NET 8 é o correto.

Implement plugin matching the unique name:

```csharp
public class CalculateScoreApi : IPlugin
{
    public void Execute(IServiceProvider sp)
    {
        var ctx = (IPluginExecutionContext)sp.GetService(typeof(IPluginExecutionContext));
        var customerId = (Guid)ctx.InputParameters["CustomerId"];
        // ... compute ...
        ctx.OutputParameters["Score"] = 87;
        ctx.OutputParameters["Tier"] = "Gold";
    }
}
```

Call from Power Fx: `Acme.CalculateScore({CustomerId: ...})`.
Call from Web API: `POST /api/data/v9.2/acme_CalculateScore` with body.

## Security model

| Concept | Use |
|---------|-----|
| Security Role | Privilege grants per entity (Read, Write, Append, AppendTo, etc.) |
| Field Security Profile | Per-field secure access (sensitivity) |
| Hierarchy Security | Manager hierarchy or position-based access |
| Team Ownership | Records owned by team; team members get access |
| Sharing | Per-record explicit grant |

Plugins **bypass FLS by default** (run as system unless explicit user context). Validate manually if business rule depends on user permission.

## Pre/Post Entity Images

Plugins steps em `Update` recebem em `Target` **só os campos que mudaram**. Para acessar valores antigos (delta detection) ou estado pós-save, registre **Entity Images** na Plugin Registration Tool.

| Image | Disponível em | Conteúdo |
|-------|---------------|----------|
| **PreImage** | Stage 20 (PreValidation), 30 (PreOperation), 40 (PostOperation) | Valores **antes** do save (snapshot do DB). Sempre usar para delta. |
| **PostImage** | Stage 40 (PostOperation) apenas | Valores **após** save. Para auditoria, sync para sistema externo. |

### Registro

Plugin Registration Tool → Step → Add Image:
- **Image Name**: `preImage` ou `postImage` (convention)
- **Image Type**: PreImage / PostImage
- **Attributes**: lista explícita (ex: `name,statecode,creditlimit`) — **não** marque "All Attributes" (overhead + cache pollution)

### Consumo no plugin (C#)

```csharp
public void Execute(IServiceProvider serviceProvider) {
    var ctx = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
    var target = (Entity)ctx.InputParameters["Target"];

    // PreImage — delta detection
    if (ctx.PreEntityImages.Contains("preImage")) {
        var pre = ctx.PreEntityImages["preImage"];

        // Valor antigo (sempre presente se attribute foi registrado)
        var oldName = pre.GetAttributeValue<string>("name");
        var oldCreditLimit = pre.GetAttributeValue<Money>("creditlimit");

        // Valor novo — pode estar em target (mudou) ou pre (não mudou)
        var newName = target.Contains("name")
            ? target.GetAttributeValue<string>("name")
            : oldName;

        if (oldName != newName) {
            // Delta detected — log audit
            tracingService.Trace($"Name mudou: {oldName} → {newName}");
        }
    }

    // PostImage — estado final (pós-save)
    if (ctx.PostEntityImages.Contains("postImage")) {
        var post = ctx.PostEntityImages["postImage"];
        var finalState = post.GetAttributeValue<OptionSetValue>("statecode");
        // ... sync para external system com estado consolidado
    }
}
```

### Armadilhas comuns

1. **Nullable check antes de GetAttributeValue<T>** — atributos não preenchidos retornam `default(T)`. Para `Money` é `null`, para `int` é `0`. Use `Contains("attr")` quando ambiguidade importa:
   ```csharp
   if (pre.Contains("creditlimit")) {
       var oldLimit = pre.GetAttributeValue<Money>("creditlimit");  // pode ser null
   }
   ```

2. **Update filtrado** — se o plugin step tem `FilteringAttributes = "name,statecode"`, o plugin só dispara quando `name` ou `statecode` mudam. Mas `Target` ainda contém **todos** os campos modificados na request (incluindo outros). Não confie em `Target.Contains` para saber o filtro — use `ctx.InputParameters` + tracing.

3. **PostImage em sync plugins (Stage 40 sync)** lê o estado **dentro** da transação ainda — se outro plugin posterior modificar, você não vê. Para integração externa pós-commit, use `MessageProcessingStep` async ou Service Bus webhook.

4. **Image vs Target ambiguity** — `Target` em `Create` contém todos os campos do insert. `Target` em `Update` contém **só os modificados**. PreImage em `Create` **não existe** (não há "antes"); PreImage só faz sentido em Update/Delete.

| Mensagem | Target tem | PreImage faz sentido? |
|----------|------------|------------------------|
| Create | Todos os campos do insert | ❌ Não (não há "antes") |
| Update | Só campos modificados | ✅ Sim — para valores antigos |
| Delete | Só `Id` (LogicalName + Id) | ✅ Sim — única forma de ver dados deletados |

## Dataverse → Fabric (analytics zero-copy)

Para analytics/BI sobre dados Dataverse, use **Link to Fabric** (zero-copy, near-real-time) em vez de exportar/copiar:

- Sem ETL: dados aparecem no OneLake via shortcut gerenciado; consuma por Direct Lake / SQL / notebooks.
- **Manage Tables**: selecione só as tabelas necessárias (granularidade).
- **Azure Synapse Link for Dataverse = legacy** — mantenha só se já existe; projetos novos vão de Link to Fabric.
- Detalhes em `fabric-patterns` (seção "Link to Fabric"); migração em `pp-migration-patterns`.

## Anti-Patterns

- N+1 query (loop with `service.Retrieve` inside)
- `RetrieveMultiple` without `ColumnSet` (pulls all fields)
- Plugin throwing `Exception` instead of `InvalidPluginExecutionException`
- Plugin step on `Update` without `FilteringAttributes` (fires on every field change)
- Static state in plugin
- Connection string in source code
