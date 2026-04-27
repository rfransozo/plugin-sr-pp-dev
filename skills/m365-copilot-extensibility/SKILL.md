---
name: m365-copilot-extensibility
description: M365 Copilot extensibility — declarative agents, API plugins (OpenAPI), Graph Connectors customizados, publicação de Copilot Studio agents no M365 Copilot.
origin: Plugin Sr PP Dev
---

# M365 Copilot Extensibility

## Three extensibility surfaces

| Surface | Quando usar |
|---------|-------------|
| **Declarative Agent** | Customizar comportamento + scope + knowledge do M365 Copilot para um caso de uso |
| **API Plugin** | Adicionar capacidade de chamar API externa |
| **Graph Connector** | Indexar dados externos no Microsoft Search → disponíveis para Copilot |

## Declarative Agent

Manifest + instruction file. Empacotado como Teams app (.zip).

```json
{
  "$schema": "https://aka.ms/json-schemas/copilot-extensions/v1.0/declarative-agent.schema.json",
  "version": "v1.0",
  "name": "Assistente Jurídico Acme",
  "description": "Auxilia o time jurídico em pesquisa e análise de contratos.",
  "instructions": "$[file('instruction.txt')]",
  "conversation_starters": [
    { "title": "Resumir contrato", "text": "Resuma os pontos críticos do contrato anexado" }
  ],
  "capabilities": [
    {
      "name": "OneDriveAndSharePoint",
      "items_by_url": [{ "url": "https://acme.sharepoint.com/sites/legal/Shared Documents" }]
    },
    {
      "name": "WebSearch"
    }
  ]
}
```

`instructions` em `instruction.txt` em pt-BR, persona específica, escopo claro.

### Capabilities disponíveis

- `OneDriveAndSharePoint` — escopo a sites/folders específicos
- `WebSearch` — busca na web (se autorizado pelo tenant)
- `GraphConnectors` — restrito a connectors específicos
- `CopilotInteractions` — conversa com outros agents

## API Plugin

OpenAPI 3.x + plugin manifest.

```yaml
openapi: 3.0.0
info: { title: Acme Projects API, version: "1.0" }
servers: [{ url: https://api.acme.com }]
paths:
  /projects/{id}:
    get:
      operationId: getProject
      summary: Retorna detalhes de um projeto pelo ID
      parameters:
        - { name: id, in: path, required: true, schema: { type: string } }
      responses:
        '200':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Project' }
      security:
        - oauth2: [Project.Read]
```

`apiPlugin.json`:
```json
{
  "schema_version": "v2.1",
  "namespace": "acmeProjects",
  "name_for_human": "Acme Projects",
  "description_for_human": "Consulta projetos da Acme",
  "description_for_model": "Use para buscar dados de projetos quando o usuário pedir status, prazos, ou stakeholders de um projeto Acme.",
  "functions": [
    { "name": "getProject", "description": "Retorna detalhes de um projeto pelo ID" }
  ],
  "runtimes": [
    { "type": "OpenApi", "spec": { "url": "openapi.yaml" }, "auth": { "type": "OAuthPluginVault", "reference_id": "..." } }
  ]
}
```

Empacotar com declarative agent ou standalone como Teams app.

## Graph Connector

Indexa fonte custom no Microsoft Search (acessível pelo M365 Copilot).

Workflow:
1. Define schema (campos, types, properties searchable/queryable/refinable)
2. Implementa crawl logic (full + incremental)
3. Push to Graph: `POST /external/connections/{id}/items`
4. Configurar layout (vertical de busca)

```bash
mgc external connections create --connection-template '{"id":"acmeProjects","name":"Projetos Acme","description":"..."}'
mgc external connections schema update --connection-id acmeProjects --in-file schema.json
# Push items via REST or SDK
```

## Publicar Copilot Studio agent no M365 Copilot

Em Copilot Studio:
- Settings → Channels → Microsoft 365 Copilot
- Generate manifest
- Tenant admin aprova em Microsoft 365 admin center → Integrated apps

## Anti-Patterns

- `description_for_model` vago ("Use this plugin") — LLM nunca decide invocar
- API plugin sem `operationId` ou response schema (Copilot não chama)
- Declarative agent com instruções > 8000 tokens (silently truncated)
- Graph Connector schema sem `searchable` flags (data invisível em busca)
- Capabilities over-permissive (WebSearch quando agente é fechado a SP)
- Não validar manifest antes de publicar (`teamsapp validate`)
