---
name: adaptive-cards-patterns
description: Adaptive Cards v1.5/v1.6 — schema, templating com data binding, ações (Action.Execute, Action.Submit, Action.OpenUrl), integração com Teams / Copilot Studio / Power Automate, refresh automático, Universal Actions, fallback strategies.
---

> Derivado de `skills/adaptive-cards-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Adaptive Cards Patterns

Adaptive Cards — formato JSON declarativo para UI cross-host (Teams, Outlook, Power Automate, Copilot Studio, Webex). Cobre v1.5 (estável) + v1.6 features (preview).

## When to Activate

- Notificações acionáveis em Teams / Outlook
- Approvals workflow no Power Automate
- Cards interativos em agentes Copilot Studio
- Cards refresháveis com dados near-real-time
- Decisão entre Adaptive Card vs Custom UI

## Schema fundamentals

Estrutura mínima:

```json
{
  "type": "AdaptiveCard",
  "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
  "version": "1.5",
  "body": [
    { "type": "TextBlock", "text": "Aprovação pendente", "size": "Large", "weight": "Bolder" },
    { "type": "TextBlock", "text": "Pedido #${order.id} — R$ ${order.total}", "wrap": true }
  ],
  "actions": [
    { "type": "Action.Execute", "verb": "approve", "title": "Aprovar", "style": "positive" },
    { "type": "Action.Execute", "verb": "reject", "title": "Rejeitar", "style": "destructive" }
  ]
}
```

`version` declara o **mínimo** suportado pelo card. Hosts mais antigos veem fallback. Sempre declare `1.5` ou `1.6` se usar features novas.

## Templating — data binding

Use `AdaptiveCardTemplate` (npm `adaptivecards-templating`) ou Power Automate template binding nativo:

```json
{
  "type": "AdaptiveCard",
  "version": "1.5",
  "body": [
    { "type": "TextBlock", "text": "Olá ${name}!" },
    {
      "type": "Container",
      "$data": "${items}",
      "items": [
        { "type": "TextBlock", "text": "${title} — R$ ${price}" }
      ]
    }
  ]
}
```

Bindings:
- `${field}` — valor direto
- `${$root.field}` — root data (escapa scope)
- `$when: ${condition}` — render condicional
- `$data: ${array}` — repeat
- Funções: `formatDateTime`, `formatNumber`, `if(cond, a, b)`

## Actions — qual usar

| Action type | Quando |
|-------------|--------|
| **Action.Execute** | Universal Action — recomendado v1.5+; suporta refresh, server-side processing |
| **Action.Submit** | Legacy v1.0-1.4; use só se host não suporta Execute |
| **Action.OpenUrl** | Abrir URL externa (link de portal, doc) |
| **Action.ShowCard** | Mostrar sub-card inline (form expandido) |
| **Action.ToggleVisibility** | Toggle elements sem round-trip |

### Action.Execute (Universal Action)

```json
{
  "type": "Action.Execute",
  "verb": "approve",
  "title": "Aprovar",
  "data": { "orderId": "${order.id}", "approver": "${user.email}" }
}
```

`verb` é a chave do server-side handler. `data` é payload custom merged com `Action.data` no execute.

Server-side (Bot Framework / Power Automate / Copilot Studio):
1. Recebe `Activity.Type = invoke`, `Activity.Name = adaptiveCard/action`
2. Lê `Activity.Value.action.verb` e `Activity.Value.action.data`
3. Processa, retorna **novo card** (refresh) ou message

### Refresh automático

```json
{
  "type": "AdaptiveCard",
  "version": "1.5",
  "refresh": {
    "action": {
      "type": "Action.Execute",
      "verb": "refresh-card",
      "data": { "id": "${card.id}" }
    },
    "userIds": ["${user1.aadId}", "${user2.aadId}"]
  },
  "body": [...]
}
```

`refresh` dispara automaticamente quando o card é aberto pelos `userIds` listados (até 60 IDs). Server retorna card novo. Use para:
- Approvals que mudam state (aprovado/rejeitado/expirado)
- Status updates (deploy progress, ticket status)

## Integração por host

### Teams

| Modo | Como |
|------|------|
| **Bot message** | Bot Framework SDK envia card como `Attachment`; suporta Action.Execute |
| **Activity feed** | Graph API `POST /chats/{id}/messages` com card no body |
| **Power Automate** | Action "Post adaptive card to a chat or channel" |
| **Outgoing webhook (incoming webhook)** | Não suporta Action.Execute (só Action.OpenUrl) |
| **Task module** | Card como modal full-page; útil para forms longos |

### Outlook

Cards em email **ainda exigem Actionable Messages**. Pré-requisitos:
- Tenant whitelist do sender domain (admin: Actionable Email Provider)
- Card embeddable via `<script type="application/ld+json">`
- Auth via Bearer token
- Limitado a Action.Http (não Execute) — old API

Para uso interno, **Teams é melhor** (suporte completo).

### Copilot Studio

Cards retornados por agente após tool call:

```yaml
# Topic node
- kind: SendActivity
  activity:
    type: message
    attachments:
      - contentType: application/vnd.microsoft.card.adaptive
        content: |
          {
            "type": "AdaptiveCard",
            "version": "1.5",
            ...
          }
```

`Action.Execute` em card retornado pelo agente roteia de volta para o agente (continua a conversa).

### Power Automate

Action "Post a card" envia card; flow recebe `outputs.SubmitActionId` quando user clica.

```json
{
  "type": "AdaptiveCard",
  "actions": [
    { "type": "Action.Submit", "title": "Aprovar", "data": { "id": "approve" } }
  ]
}
```

Em Power Automate **Action.Execute não funciona** — use Action.Submit. Resultado disponível em "Outputs" da action.

## v1.6 features (preview na hora desta skill)

- `Carousel` element — sliding cards
- Improved `Input.Date` / `Input.Time` rendering
- Theme tokens (`backgroundColor`, `borderColor`)
- Better RTL support

Verifique support no host antes de usar — version requirements de v1.6 podem causar fallback em Teams classic ou Outlook.

## Fallback strategy

Hosts antigos (Teams 2023, Outlook clássico) podem não suportar features novas. Use `fallback`:

```json
{
  "type": "Action.Execute",
  "title": "Aprovar",
  "verb": "approve",
  "fallback": {
    "type": "Action.Submit",
    "title": "Aprovar",
    "data": { "verb": "approve" }
  }
}
```

Element-level fallback:

```json
{
  "type": "Carousel",
  "fallback": {
    "type": "Container",
    "items": [...]
  }
}
```

## Performance & limits

| Limite | Valor |
|--------|-------|
| Max card size (JSON) | 28KB serializado |
| Max nested depth | 8 níveis |
| Max actions visíveis | 6 (extras vão pra "..." menu) |
| `refresh.userIds` | até 60 |
| `Action.Execute` timeout | 10s server response |
| Image size em card | <250KB (mais: lazy load) |

## Validação antes de send

```javascript
import * as AC from "adaptivecards";

const card = new AC.AdaptiveCard();
card.parse(cardJson);
const validationEvents = card.validateProperties();
if (validationEvents.failures.length > 0) {
    console.error(validationEvents.failures);
}
```

CI: rode validador como step de pipeline para qualquer card commitado.

## Anti-Patterns

- Card v1.5 features sem declarar `version: "1.5"` (host renderiza placeholder)
- Action.Submit em Teams quando Action.Execute funcionaria (perde refresh, server-side)
- Refresh com `userIds` vazio (usuário nunca vê update automático)
- Card 50KB+ (timeout no host; quebra render)
- Lógica de negócio dentro do card (`$when` aninhado 5 níveis) — leve para server e refresh
- Action.OpenUrl para link interno onde Action.Execute serviria (perde context)
- Esquecer `fallback` em Action.Execute (clientes antigos quebram silenciosamente)
- Card com 12+ actions (poluição visual; refactor em ShowCard ou Task module)
