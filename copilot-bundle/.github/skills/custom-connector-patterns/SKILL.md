---
name: custom-connector-patterns
description: Custom Connectors em Power Platform — OpenAPI definition, policy templates, premium connectors, certified vs custom, certification process.
---

> Derivado de `skills/custom-connector-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Custom Connector Patterns

## When to Use

- API externa não tem connector built-in
- Connector built-in falta operações específicas
- Necessita compor múltiplos endpoints em uma operação

## Definition methods

| Método | Quando |
|--------|--------|
| Import OpenAPI (Swagger) | API tem spec OpenAPI 2.0/3.0 |
| Import Postman | Tem coleção Postman pronta |
| From blank | API simples / experimental |

## OpenAPI definition (preferred)

```yaml
openapi: 3.0.0
info:
  title: Acme Projects API
  version: "1.0.0"
servers:
  - url: https://api.acme.com
paths:
  /projects:
    get:
      operationId: listProjects
      summary: Lista projetos ativos
      x-ms-summary: Lista projetos
      x-ms-visibility: important
      parameters:
        - name: status
          in: query
          required: false
          schema: { type: string, enum: [active, archived] }
          x-ms-summary: Status
      responses:
        '200':
          description: Lista
          content:
            application/json:
              schema:
                type: array
                items: { $ref: '#/components/schemas/Project' }
components:
  schemas:
    Project:
      type: object
      properties:
        id: { type: string, x-ms-summary: ID }
        name: { type: string, x-ms-summary: Nome }
        status: { type: string, x-ms-summary: Status }
securityDefinitions:
  oauth2:
    type: oauth2
    flow: accessCode
    authorizationUrl: https://login.microsoftonline.com/common/oauth2/v2.0/authorize
    tokenUrl: https://login.microsoftonline.com/common/oauth2/v2.0/token
    scopes:
      "api://acme/Project.Read": Read projects
```

`x-ms-*` extensions importantes:
- `x-ms-summary` — texto do user-friendly label
- `x-ms-visibility` — `important` | `advanced` | `internal`
- `x-ms-dynamic-values` — populate dropdown via outra operation
- `x-ms-dynamic-schema` — schema dinâmico baseado em parâmetro

## Policy templates

Configuradas em "Policies" tab do connector. Comuns:

| Policy | Use |
|--------|-----|
| **Set HTTP header** | Adicionar API key header |
| **Convert array to object** | Wrap response array como object |
| **Route request** | Forwarding para endpoint diferente baseado em condição |
| **Transform body** | JSON Liquid template |

## Premium connectors

| Tier | Custo |
|------|-------|
| Standard | Incluído em todos os planos |
| Premium | Requer Power Apps Premium ou pay-as-you-go |
| Custom | Premium (sempre) |

Documentar para o cliente que custom connector implica licença premium para todos usuários do flow/app.

## OAuth 2.0 setup

1. App Registration em Entra ID:
   - Redirect URI: `https://global.consent.azure-apim.net/redirect`
   - Expose API → Add scope (e.g., `Project.Read`)
   - API Permissions: assign at consumer app (the Power Platform app)
2. Custom Connector → Security tab:
   - OAuth 2.0
   - Identity provider: Generic OAuth 2.0
   - Client ID + Client secret (do App Registration)
   - Authorization URL, Token URL
   - Scope: `api://acme/Project.Read`
3. Test connection no maker portal

## Certified custom connector

Para distribuir publicamente (Microsoft Connectors Marketplace):
1. Develop + test
2. Certification request: https://aka.ms/ConnectorCertification
3. Submit OpenAPI + scripts + test cases
4. Microsoft review (~6 semanas)

## Anti-Patterns

- API key em URL query string (use header)
- Sem `x-ms-summary` (UI mostra `operationId` técnico)
- Sem `x-ms-visibility: important` em operações primárias (escondem em "advanced")
- Hardcoded URLs (use environment variables)
- Connector premium sem informar cliente (surpresa de licença)
- Sem retry logic para 429/5xx
