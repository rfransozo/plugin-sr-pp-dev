---
name: power-automate-patterns
description: Power Automate Cloud + Desktop flows — error handling, child flows, environment variables, connection references, scopes, retry policies.
---

> Derivado de `skills/power-automate-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Automate Patterns

## Cloud Flows — Error Handling

### Configure run after

Toda action que pode falhar deve ter explicit error path. `Configure run after` em outra action a marca para rodar após:
- `is successful`
- `has failed`
- `is skipped`
- `has timed out`

Padrão **Try / Catch / Finally**:
```
Scope: Try
   ├── action 1
   ├── action 2
   └── action 3

Scope: Catch (run after Try: has failed | has timed out)
   ├── Compose error context
   ├── Send notification
   └── Update Dataverse error log

Scope: Finally (run after Catch: is successful | is skipped)
   ├── Cleanup
   └── Update flow run summary
```

### Terminate

Use `Terminate` action no Catch para marcar flow como `Failed` explicitamente — caso contrário fica `Succeeded` com status interno errado.

## Connection References + Environment Variables

Connections devem ser **Connection References** (não inline) para portabilidade:

1. Solution → New → Connection Reference
2. Flow usa CR em vez de connection direta
3. Em new env, popula CR com nova connection

Environment variables para URLs/IDs:
- Type: Text, Number, JSON, etc.
- Default Value (DEV) + Current Value (per env)
- Acessa em flow: `parameters('envvar_acmeapi_url')`

## Child Flows

Use child flow quando lógica é reutilizada em ≥2 flows.

- Trigger: "When a HTTP request is received" (manually triggered) — não fica em "From a flow"; **sempre** "Manually trigger a flow"
- Wait: ✓ se quer resultado de volta
- Authentication: solution-aware

## Retry policies

Em ações HTTP / external connector:

```json
"retryPolicy": {
  "type": "exponential",
  "count": 4,
  "interval": "PT5S",
  "maximumInterval": "PT1M",
  "minimumInterval": "PT5S"
}
```

## Triggers — performance

| Trigger | Filtro recomendado |
|---------|-------------------|
| When a row is added/modified (Dataverse) | Filter rows + Select columns |
| When a file is created (SharePoint) | Folder específica |
| Recurrence | Não <5min em produção |
| HTTP request | API key + secret validation |

## Concurrency Control

### Apply to Each — paralelismo controlado

Default é sequencial. `Settings → Concurrency Control → On → Degree of Parallelism (1-50)` ativa execução paralela.

| Caso | Recomendação |
|------|--------------|
| Iterações independentes (ex: enviar email para N pessoas) | Paralelo (10-20) |
| Iterações com dependência (ex: counter incremental, aggregator) | Sequencial (1) — paralelo causa race condition |
| Chamadas HTTP a sistema sem rate limit alto | Paralelo limitado (5-10) |
| Chamadas a SP/Dataverse | Cuidado com throttling — começar com 5 |

**Anti-pattern**: `Apply to Each` paralelo escrevendo numa variável `string` cumulativa → o valor final é não-determinístico. Use `compose` ou Dataverse upsert idempotente.

### Trigger throttling

| Plano | Limite por flow por 24h |
|-------|-------------------------|
| Per User | 6.000 ações |
| Per User w/ RPA | 15.000 ações |
| Per Process | 100.000 ações |
| Process Plan + Premium add-on | 250.000 ações |

Triggers `When a row is added/modified` em tabelas de alto volume (logs, IoT) **estouram limite rápido**. Mitigation:
- `Filter rows` no trigger (não trigger; depois filtro)
- Batch processing (recurrence + paginated query) em vez de event-driven
- Dataverse search index para change feed

### Singleton flow (mutex pattern)

Quando precisa garantir que uma única instância roda por vez (ex: integração que escreve em sistema sem idempotency):

```
Trigger
└── Get item (Dataverse table "FlowMutex" where flowName=@flow + status=running)
    └── Condition: existe?
        ├── Yes → Terminate (cancelled, "another instance running")
        └── No
            ├── Insert FlowMutex(flowName, status=running, startedAt=utcNow)
            ├── Try
            │   └── ... lógica principal ...
            └── Finally
                └── Patch FlowMutex set status=done
```

Use Dataverse table com **alternate key** em `flowName` + ETag para garantir idempotência do insert. Sem isso, race condition entre dois inicios concorrentes.

### DLP impact

Cross-tier connector mixing (Business + Non-Business no mesmo flow) é **bloqueado pelo DLP do tenant** — flow não inicia, run history mostra "Connector classification policy violation". Antes de promover flow para PRD:

1. `pac admin list-dlp-policies` para listar políticas aplicáveis
2. Para cada connector usado, valide se está classificado coerentemente em todas as policies aplicadas ao environment alvo
3. Se houver mixing necessário, peça ao admin tenant pra mover connector ou criar policy exception

## Desktop flows

- UI elements em selectors com fallback (`$ctrl[type='button'][name~='Submit']`)
- `Take screenshot on error` em loops
- Variable scope: explicit; evite re-uso global em sub-flows
- Use Session Recording só para PoC; código limpo em produção

## Anti-Patterns

- Sem `Configure run after` em paths de falha (cascade silenciosa)
- Hardcoded environment URLs (use env var)
- Hardcoded user emails / GUIDs (use CR ou env var)
- Apply to each + Apply to each + Get items (O(N²))
- Connection direta (não Connection Reference)
- Compose abusado como comentário (use Scope com nome descritivo)
- HTTP action com chave embutida no URL (use Authorization header + KV)
