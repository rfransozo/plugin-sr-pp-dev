---
name: dataverse-patterns
description: Dataverse server-side — plugin pipeline, IOrganizationService, ITracingService, queries, Custom APIs, security model.
origin: Plugin Sr PP Dev
---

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

Define metadata: solution → New → Custom API. Or via plugin assembly with attributes (.NET 6 SDK).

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

## Anti-Patterns

- N+1 query (loop with `service.Retrieve` inside)
- `RetrieveMultiple` without `ColumnSet` (pulls all fields)
- Plugin throwing `Exception` instead of `InvalidPluginExecutionException`
- Plugin step on `Update` without `FilteringAttributes` (fires on every field change)
- Static state in plugin
- Connection string in source code
