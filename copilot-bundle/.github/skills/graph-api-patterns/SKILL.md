---
name: graph-api-patterns
description: Microsoft Graph API — auth (delegated/app-only), scopes, throttling, batch, change notifications, $select/$filter/$expand.
---

> Derivado de `skills/graph-api-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Microsoft Graph API Patterns

## Auth: Delegated vs App-only

| | Delegated | App-only |
|---|-----------|----------|
| Identity | User + app | App somente |
| Consent | User + admin (per scope) | Admin somente |
| Audit | User + app | App |
| Use case | Ações em nome do usuário | Background jobs, full-tenant scan |
| Scope notation | `User.Read` | `User.Read.All` |

**Princípio: minimum scope.** `User.Read` ≠ `User.Read.All` ≠ `User.ReadWrite.All`.

## Scopes commonly needed

| Cenário | Scopes mínimos |
|---------|----------------|
| Listar usuários do tenant | `User.Read.All` (app) ou `User.ReadBasic.All` (delegated) |
| Ler email do usuário | `Mail.Read` (delegated) |
| Enviar email | `Mail.Send` (delegated) |
| Criar evento calendário | `Calendars.ReadWrite` (delegated) |
| Ler arquivos OneDrive | `Files.Read` (delegated) ou `Files.Read.All` (app) |
| Criar Team | `Team.Create` (delegated) |
| Listar drives SP | `Sites.Read.All` (app) |
| Postar Adaptive Card via bot | `ChannelMessage.Send` (delegated, com Teams Bot Framework) |

## Throttling

Graph retorna `429 Too Many Requests` com `Retry-After` header. Respeite-o.

```typescript
async function callWithRetry<T>(call: () => Promise<T>, maxAttempts = 5): Promise<T> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await call();
        } catch (err: any) {
            if (err.statusCode === 429 && attempt < maxAttempts) {
                const retryAfter = parseInt(err.responseHeaders?.["retry-after"] ?? "1", 10);
                await new Promise(r => setTimeout(r, retryAfter * 1000));
                continue;
            }
            throw err;
        }
    }
    throw new Error("Max attempts");
}
```

## Batch requests

Até 20 requests em uma única chamada `/v1.0/$batch`:

```json
{
  "requests": [
    { "id": "1", "method": "GET", "url": "/users/alice@acme.com" },
    { "id": "2", "method": "GET", "url": "/users/bob@acme.com" },
    { "id": "3", "method": "POST", "url": "/users/alice@acme.com/sendMail", "body": {...}, "headers": {"Content-Type":"application/json"} }
  ]
}
```

Resposta retorna `responses[]` com cada item identificado por `id`.

## Query optimization

| Param | Use |
|-------|-----|
| `$select` | Retornar só campos necessários |
| `$filter` | Server-side filter |
| `$expand` | Inclui related entity (limit profundidade) |
| `$top` | Página de resultados |
| `$skip` / `@odata.nextLink` | Paginação |
| `$orderby` | Ordem |
| `$count=true` | Total |
| `ConsistencyLevel: eventual` | Necessário para `$filter` em diretório com `endsWith`, etc. |

## Change Notifications (subscriptions)

Em vez de polling:

```http
POST /subscriptions
Content-Type: application/json

{
  "changeType": "created,updated",
  "notificationUrl": "https://acme-listener.azurewebsites.net/notifications",
  "resource": "/users/{userId}/messages",
  "expirationDateTime": "2026-04-26T22:23:45.9356913Z",
  "clientState": "<random-shared-secret>"
}
```

**Subscription expira** (max 4230 min para messages, varia por resource). Implementar timer para auto-renovar antes de expirar.

## SDK example (TypeScript)

```typescript
import { Client } from '@microsoft/microsoft-graph-client';

const client = Client.initWithMiddleware({ authProvider });

const messages = await client
    .api('/me/messages')
    .header('ConsistencyLevel', 'eventual')
    .select('subject,from,receivedDateTime')
    .filter("isRead eq false")
    .top(50)
    .get();
```

## Anti-Patterns

- `User.ReadWrite.All` quando `User.Read` resolve
- App-only para ações que deveriam ser do user (perde audit)
- Polling em vez de subscriptions
- Sem `$select` (retorna 50+ campos por usuário)
- Sem retry em 429 (ataque DDoS auto-imposto)
- Token em URL (use Authorization header)
- Mixing `Microsoft Graph SDK` versions
