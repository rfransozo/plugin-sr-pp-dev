---
name: logic-apps-wdl-patterns
description: Workflow Definition Language (WDL) JSON patterns para Azure Logic Apps + Power Automate — schema, triggers, actions, retry policies, error handling com runAfter, expressions, parameters/variables, control flow + concurrency, content/message handling, security (Managed Identity, Key Vault), Logic Apps vs Power Automate, integration patterns (Mediator / Saga / Claim Check / Scatter-Gather).
---

> Derivado de `skills/logic-apps-wdl-patterns/SKILL.md` (harness Claude Code). origin: awesome-copilot (MIT, github/awesome-copilot)

# Logic Apps & Power Automate WDL Patterns

> **Origem**: portado/condensado de [github/awesome-copilot — azure-logic-apps-power-automate](https://github.com/github/awesome-copilot/blob/main/instructions/azure-logic-apps-power-automate.instructions.md) (MIT). Conteúdo técnico preservado; código de exemplo simplificado para focar nos padrões.

## When to Activate

- Build/review de Logic App ou Power Automate cloud flow com lógica complexa (multi-step, error handling, branching)
- Decisão Logic Apps vs Power Automate vs Azure Functions
- Migração de Power Automate para Logic Apps Standard (ou vice-versa)
- Configuração de retry / Managed Identity / Key Vault em workflows
- Aplicar integration pattern enterprise (Saga, Claim Check, etc.)

## WDL Structure

Workflow JSON segue este shape canônico:

```json
{
  "definition": {
    "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
    "actions": { },
    "contentVersion": "1.0.0.0",
    "outputs": { },
    "parameters": { },
    "staticResults": { },
    "triggers": { }
  },
  "parameters": { }
}
```

## Triggers

| Tipo | Quando |
|------|--------|
| Request (HTTP) | API-like sync workflow |
| Recurrence | Scheduled (nightly, hourly) — não <5min em PRD |
| Event-based (Service Bus, Event Grid, Dataverse trigger, etc.) | Reactive |
| Manual | Power Automate "Instant" via app/button |

Configurar sempre:
- **Timeout** explícito em triggers HTTP
- **Pagination** se source é high-volume
- **Auth** apropriada (preferir Entra ID OAuth, não API key in URL)

```json
"triggers": {
  "manual": {
    "type": "Request",
    "kind": "Http",
    "inputs": {
      "schema": {
        "type": "object",
        "properties": { "requestParameter": { "type": "string" } }
      }
    }
  }
}
```

## Error Handling

Padrão **Try / Catch / Finally** via `runAfter`:

```json
"actions": {
  "HTTP_Action": {
    "type": "Http",
    "inputs": { ... },
    "retryPolicy": {
      "type": "fixed",
      "count": 3,
      "interval": "PT20S",
      "minimumInterval": "PT5S",
      "maximumInterval": "PT1H"
    }
  },
  "Handle_Success": {
    "type": "Scope",
    "actions": { },
    "runAfter": { "HTTP_Action": ["Succeeded"] }
  },
  "Handle_Failure": {
    "type": "Scope",
    "actions": { ... },
    "runAfter": { "HTTP_Action": ["Failed", "TimedOut"] }
  }
}
```

`runAfter` aceita `["Succeeded", "Failed", "Skipped", "TimedOut"]` — combine pra modelar branches específicos.

**Retry policy types**:
- `none` — sem retry (default em alguns triggers)
- `fixed` — interval constante
- `exponential` — backoff exponencial; recomendado para HTTP em prod

## Expressions and Functions

Padrões comuns:

| Categoria | Functions |
|-----------|-----------|
| String | `concat()`, `replace()`, `substring()`, `toUpper()`, `toLower()` |
| Collection | `filter()`, `map()`, `select()`, `length()`, `first()`, `last()` |
| Conditional | `if()`, `and()`, `or()`, `equals()`, `not()`, `coalesce()` |
| Date/time | `formatDateTime()`, `addDays()`, `utcNow()`, `getPastTime()` |
| JSON | `json()`, `array()`, `createArray()`, `xml()` |

### Expressions em Power Automate Conditions (advanced mode)

| Expression | Uso |
|------------|-----|
| `@and(equals(a,b), equals(c,d))` | AND de 2 conditions |
| `@or(equals(item()?['Status'], 'completed'), equals(item()?['Status'], 'unnecessary'))` | OR |
| `@equals(item()?['Status'], 'blocked')` | igualdade |
| `@greater(item()?['Due'], item()?['Paid'])` | maior |
| `@less(item()?['dueDate'], addDays(utcNow(), 1))` | menor |
| `@empty(item()?['Status'])` | empty check |
| `@not(contains(item()?['Status'], 'Failed'))` | not |

**Nota**: em Power Automate, dentro de loops use `item()?['PropertyName']` (com `?` safe-navigation) para evitar erros se prop não existe.

## Parameters and Variables

**Importante distinção sintática**:

- **`parameters`**: declarado no **root** da `definition` (faz parte do canonical shape). Para valores per-environment (dev/uat/prd), substituídos via `parameters` do `parameters.json` em deploy.
- **`variables`**: **NÃO** existem no root da definition. São state temporário inicializado via ações `InitializeVariable` / `SetVariable` / `IncrementVariable` / `AppendToArrayVariable` dentro de `actions`.

### Parameters (root da definition)

```json
"parameters": {
  "apiEndpoint": {
    "type": "string",
    "defaultValue": "https://api.dev.example.com",
    "metadata": { "description": "API base URL — override por env" }
  }
}
```

Acesso: `@parameters('apiEndpoint')`.

### Variables (via actions InitializeVariable / SetVariable)

```json
"actions": {
  "Init_RequestId": {
    "type": "InitializeVariable",
    "inputs": {
      "variables": [
        { "name": "requestId", "type": "String", "value": "@{guid()}" }
      ]
    }
  },
  "Init_ProcessedItems": {
    "type": "InitializeVariable",
    "inputs": {
      "variables": [
        { "name": "processedItems", "type": "Array", "value": [] }
      ]
    },
    "runAfter": { "Init_RequestId": ["Succeeded"] }
  },
  "Append_Result": {
    "type": "AppendToArrayVariable",
    "inputs": {
      "name": "processedItems",
      "value": "@body('SomeAction')"
    }
  }
}
```

Acesso: `@variables('requestId')`, `@variables('processedItems')`.

> Bug clássico: copiar/colar `"variables": { ... }` no root da definition. **Não compila** — o validador ADO/Logic Apps rejeita o template.

## Control Flow + Concurrency

```json
"Process_Items": {
  "type": "Foreach",
  "foreach": "@body('Get_Items')",
  "actions": {
    "Process_Single_Item": { "type": "Scope", "actions": { } }
  },
  "runAfter": { "Get_Items": ["Succeeded"] },
  "runtimeConfiguration": {
    "concurrency": {
      "repetitions": 10
    }
  }
}
```

**Concurrency control** (via `runtimeConfiguration.concurrency.repetitions`, 1-50): paralelo é mais rápido mas:
- Loop com escrita em variável compartilhada → race condition
- Loop chamando API com rate limit → throttle / 429
- Use 1 (sequencial) quando há dependência entre iterações

Ver também: skill `power-automate-patterns` seção Concurrency Control para detalhes específicos de PA.

## Content and Message Handling

```json
"Parse_Response": {
  "type": "ParseJson",
  "inputs": {
    "content": "@body('HTTP_Request')",
    "schema": { "type": "object", "properties": { ... } }
  }
}
```

Sempre que receber payload externo, **`ParseJson` com schema explícito** — facilita debug + dá tipagem nas expressions subsequentes.

## Security

Dois cenários distintos — **não misturar** os dois mecanismos no mesmo HTTP action (MSI + header `Authorization` manual conflitam, MSI gera/insere o token automaticamente).

### Cenário 1 — Managed Identity (target Azure resource)

Para chamar Azure resources (Storage, Key Vault, Service Bus, Cosmos, App Configuration, Azure SQL com Entra auth, outras Functions/Logic Apps com Entra), use **MSI puro** — sem header manual:

```json
"Call_Azure_Resource": {
  "type": "Http",
  "inputs": {
    "method": "GET",
    "uri": "https://mystorage.blob.core.windows.net/container/blob.json",
    "authentication": {
      "type": "ManagedServiceIdentity",
      "audience": "https://storage.azure.com/"
    }
  }
}
```

`audience` (resource ID) é obrigatório para Azure resources não-Microsoft Graph. Exemplos:
- Storage: `https://storage.azure.com/`
- Key Vault: `https://vault.azure.net`
- Service Bus: `https://servicebus.azure.net/`
- Azure SQL: `https://database.windows.net/`
- Microsoft Graph: `https://graph.microsoft.com`

MSI gera o Bearer token automaticamente — **NÃO** adicione `headers.Authorization` manual.

### Cenário 2 — API key / secret de KV (target third-party)

Para chamar API third-party que requer key custom (não Entra ID), busque o secret no Key Vault e injete em **header próprio do serviço**:

```json
"Get_API_Key": {
  "type": "ApiConnection",
  "inputs": {
    "host": { "connection": { "name": "@parameters('$connections')['keyvault']['connectionId']" } },
    "method": "get",
    "path": "/secrets/@{encodeURIComponent('thirdPartyApiKey')}/value"
  }
},
"Call_ThirdParty_API": {
  "type": "Http",
  "inputs": {
    "method": "POST",
    "uri": "https://api.thirdparty.com/v1/process",
    "headers": {
      "Content-Type": "application/json",
      "X-API-Key": "@{body('Get_API_Key')?['value']}"
    },
    "body": "@variables('payload')"
  },
  "runAfter": { "Get_API_Key": ["Succeeded"] }
}
```

Note: aqui o connector `keyvault` em si usa MSI internamente para autenticar contra o KV; o header da chamada outbound (`X-API-Key`, `Authorization: Bearer ...` quando o service espera token custom) é setado manualmente. Não há `authentication: ManagedServiceIdentity` no `Call_ThirdParty_API` porque o destino não é Azure resource Entra-protected.

Hard rules:
- Nunca armazene secret/PAT em variável ou parameter literal — Key Vault Reference sempre
- `authentication: ManagedServiceIdentity` quando target é Azure resource (com `audience` apropriado); **sem header `Authorization` manual nesse caso**
- API key custom: header próprio do serviço (`X-API-Key`, `apikey`, etc.); **sem `authentication: ManagedServiceIdentity`** no mesmo action
- IP restrictions em HTTP triggers expostos
- RBAC mínimo nas connections (least-privilege)
- Apply data encryption em sensitive parameters

## Performance Optimization

- Limite **50 actions por workflow** — split em child workflows para complexidade maior (Designer fica lento, debug mais difícil acima disso)
- Batch operations (Service Bus batch, SQL bulk, Dataverse batch) em vez de N HTTP individuais
- Pagination em data sources que retornam grandes volumes
- Built-in operations > Shared connectors (latência menor; cobrança diferente em Standard)

## Logic Apps vs Power Automate

| Aspecto | Logic Apps | Power Automate |
|---------|-----------|----------------|
| Audiência | Dev/integração enterprise | Business users + makers |
| Pricing | Consumption (per-execution) ou Standard (per-plan) | Per User / Per Flow / Process plan |
| VNet integration | ✅ (Standard + ISE) | ❌ |
| ALM nativo | ARM/Bicep, deployment slots | Solution + connection refs |
| RPA | ❌ | ✅ Desktop Flows |
| M365 connectors | ✅ (mas não otimizado) | ✅ (primary use case) |
| Desktop dev | ✅ (Standard + VS Code extension) | Limitado (Power Automate Desktop) |
| Triggers Dataverse | Via connector | Native, mais profundo |

**Decisão**: M365/PP-centric → Power Automate. Azure-heavy / VNet / dev-led → Logic Apps. Mixed → ambos coexistem (use o connector apropriado por scenario).

### Logic App tiers

| Tier | Quando |
|------|--------|
| Consumption | Workloads variáveis; serverless; pay-per-exec |
| Standard | Predictable load; VNet; local dev (VS Code); App Service Plan |
| ISE (legacy) | Dedicado, isolado, throughput alto — Microsoft está migrando para Standard |

## Integration Patterns

| Padrão | Quando |
|--------|--------|
| **Mediator** | Logic App como camada de orquestração entre N sistemas |
| **Content-Based Routing** | Roteia message baseado no payload (Switch action ou Condition) |
| **Message Transformation** | JSON ↔ XML ↔ EDI (Integration Account) |
| **Scatter-Gather** | Distribui em paralelo + aggrega (Foreach + variável append + Compose final) |
| **Claim Check** | Payload grande → store em Blob → passa só a URL ao próximo step |
| **Saga** | Distributed transaction com compensating actions (cada step tem rollback associado) |
| **Choreography** | N flows reagindo a eventos sem orquestrador central (Event Grid + Service Bus) |
| **Async / Long-running** | Webhook pattern: trigger HTTP → 202 + callback URL → resposta async |
| **B2B (EDI)** | Integration Account + AS2/X12/EDIFACT — para troca com trading partners |

## ALM / DevOps

- ARM/Bicep para Logic Apps Standard (preferred); Solution + Connection References para Power Automate
- **Connection References** > connections inline (PA): permite swap por env sem editar flow
- **Environment variables** para URLs/IDs/secrets (PA Solution feature)
- **Source control**: Logic Apps Standard suporta `code-view` git-friendly; Consumption export ARM
- **Slot deployments** para zero-downtime em Standard (App Service Plan slots)
- Pipeline build: `az logic workflow update` ou `pac solution import`

Skill complementar: `pp-pipelines-patterns`, `azure-devops-pipelines-patterns`.

## Cost Optimization

| Tier | Ponto de atenção |
|------|------------------|
| Consumption | Cobra por **action execution** + connector calls. Loops com 10K iterations × 5 actions = 50K cobranças. Use batch quando possível. |
| Standard | App Service Plan custa fixo — escolha SKU coerente com throughput. Workflow Standard suporta N workflows no mesmo plan. |
| Power Automate Premium (por usuário) cobre o usuário; para flow que roda por system account existe SKU por flow — confirme nome e preço vigentes em `pp-licensing-cost-patterns` |
| Power Automate Process (licencia o processo) | Unattended RPA + usuários ilimitados |

## Anti-Patterns

- Hardcoded URLs em ações (use `parameters`)
- Connection inline (não Connection Reference) — não portátil entre envs
- Apply to Each + Apply to Each + Get items dentro (O(N²)) — use batch query
- HTTP action com API key em URL ou header literal — use Key Vault
- Sem `runAfter` em paths de falha (cascade silencioso → run aparece "Succeeded" mas não fez nada)
- Workflow com 100+ actions (deve ser child flows)
- Compose abusado como "comentário" em vez de `Scope` com nome descritivo
- `concurrency.repetitions = 50` quando há rate limit no destino → 429 storm
- Não validar schema de input (Parse JSON sem schema) — bugs cosméticos viram outage

## Reference (deste plugin)

- `power-automate-patterns` skill — específico para PA com Concurrency Control + DLP impact + singleton/mutex
- `azure-integration-patterns` skill — Functions / Service Bus / Event Grid em volta do Logic App
- `secrets-management-patterns` skill — Key Vault, Managed Identity hierarchy
- `pp-governance-dlp-patterns` skill — DLP impact em connectors
- `dataverse-patterns` skill — quando trigger é Dataverse row added/modified
- `pp-pipelines-patterns` skill — ALM para PA solution
- `pp-alm-verification` skill — pre-deploy checks (Solution Layering, env-specific vars)
