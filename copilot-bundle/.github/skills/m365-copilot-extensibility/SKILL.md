---
name: m365-copilot-extensibility
description: M365 Copilot extensibility — declarative agents, API plugins (OpenAPI), Graph Connectors customizados, publicação de Copilot Studio agents no M365 Copilot, MCP-based agents (Model Context Protocol) com Agents Toolkit.
---

> Derivado de `skills/m365-copilot-extensibility/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev · delta: awesome-copilot (MIT, github/awesome-copilot) — seção "MCP-based agents" portada de mcp-m365-copilot.instructions.md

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

`ai-plugin.json`:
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

---

## MCP-based agents (Model Context Protocol)

> Conteúdo desta seção portado/condensado de [github/awesome-copilot — mcp-m365-copilot](https://github.com/github/awesome-copilot/blob/main/instructions/mcp-m365-copilot.instructions.md) (MIT). Adicionado pra cobrir agents que usam MCP para integração externa.

Quando construir declarative agents que dependem de sistemas externos via API, o caminho moderno é **MCP server** em vez de definir tools manualmente em OpenAPI:

| Aspecto | OpenAPI / API Plugin (clássico) | MCP-based |
|---------|--------------------------------|-----------|
| Schema discovery | Manual (escreva OpenAPI) | Automático (servidor MCP expõe) |
| Tool generation | Manual no `ai-plugin.json` | Auto-imported via Agents Toolkit |
| Updates da API | Edita OpenAPI + republica | Servidor MCP atualiza, agent re-discover |
| Auth | OAuth no plugin manifest | OAuth no MCP server config |
| Caso de uso | API legada / OpenAPI já existe | Novo serviço; servidor MCP controlado por você |

### Princípios

1. **Declarative over imperative** — defina behavior via config (`declarativeAgent.json`, `ai-plugin.json`, `mcp.json`), não código.
2. **MCP first para novas integrações** — deixe o servidor MCP fazer schema discovery + function generation.
3. **Importe só tools necessárias** — over-scoping infla token usage.
4. **Auth obrigatório**: OAuth 2.0 ou Entra SSO. Nunca anon em produção.
5. **Adaptive cards para responses ricas** — não retorne JSON cru.

### Project structure (Agents Toolkit)

```
project-root/
├── appPackage/
│   ├── manifest.json           # Teams app manifest
│   ├── declarativeAgent.json   # Agent config (instruções + capabilities)
│   ├── ai-plugin.json          # API plugin definition (functions, response semantics, cards)
│   ├── color.png / outline.png # Icons
├── .vscode/
│   └── mcp.json                # MCP server URL + auth ref
├── .env.local                  # OAuth credentials (NUNCA commit; .gitignore!)
└── teamsapp.yml                # Teams Toolkit config
```

### Authentication examples

**Importante**: nos exemplos abaixo, `client_id`/`client_secret` **nunca** vão literais no `ai-plugin.json` ou `mcp.json` versionados. O tipo `OAuthPluginVault` resolve credenciais por `reference_id` — o secret real fica em `.env.local` (gitignored) ou no plugin vault provisionado pelo Teams Toolkit. Os exemplos usam placeholders (`<from-env-local>`) para deixar isso explícito.

**OAuth 2.0 static registration** (ex: GitHub):
```json
{
  "type": "OAuthPluginVault",
  "reference_id": "GITHUB_OAUTH",
  "client_id": "<from-env-local: GITHUB_CLIENT_ID>",
  "client_secret": "<from-env-local: GITHUB_CLIENT_SECRET>",
  "authorization_url": "https://github.com/login/oauth/authorize",
  "token_url": "https://github.com/login/oauth/access_token",
  "scope": "repo read:user"
}
```

`.env.local` (NUNCA commit):
```
GITHUB_CLIENT_ID=<your-github-app-client-id>
GITHUB_CLIENT_SECRET=<your-github-app-client-secret>
```

**SSO via Microsoft Entra ID** (sem `client_secret` — `OAuthPluginVault` usa o flow SSO do tenant):
```json
{
  "type": "OAuthPluginVault",
  "reference_id": "SSO_ENTRA",
  "authorization_url": "https://login.microsoftonline.com/<tenant-id>/oauth2/v2.0/authorize",
  "token_url": "https://login.microsoftonline.com/<tenant-id>/oauth2/v2.0/token",
  "scope": "User.Read"
}
```

> No SSO Entra ID, `client_id` é resolvido pelo Teams Toolkit a partir do app registration provisionado (sem precisar de `client_secret` explícito; o flow consente via OBO).

### Multi-MCP server agent

Em `mcp.json`:
```json
{
  "mcpServers": {
    "github": { "url": "https://github-mcp.example.com" },
    "jira":   { "url": "https://jira-mcp.example.com" }
  }
}
```

### Response semantics — JSONPath

Em `ai-plugin.json`:
```json
{
  "data_path": "$.items[*]",
  "properties": {
    "title":    "$.name",
    "subtitle": "$.description",
    "url":      "$.html_url"
  }
}
```

Para template dinâmico baseado em campo:
```json
{
  "data_path": "$",
  "template_selector": "$.templateType",
  "properties": { "title": "$.title", "url": "$.url" }
}
```

Static templates (mesma estrutura sempre) > dynamic — performance + manutenção.

### Adaptive card patterns para Copilot responses

| Pattern | Snippet |
|---------|---------|
| Conditional text | `"text": "${if(status == 'active', '✅ Active', '❌ Inactive')}"` |
| Data binding | `"text": "${title}"` com `weight: bolder` |
| Number format | `"text": "Score: ${formatNumber(score, 0)}"` |
| Conditional render | `"$when": "${count(items) > 0}"` |

Design rules:
- **Single column layout** — vertical stack (Copilot UI é estreita)
- Widths `stretch` ou `auto`, **nunca pixel fixo**
- Test em Chat / Teams / Outlook (M365 Copilot renderiza em todos os 3)
- Min complexity — cards simples e scannable

Ver também: skill `adaptive-cards-patterns` para schema completo.

### Pre-deployment checklist

- [ ] Cada tool MCP testada individualmente
- [ ] Auth flow end-to-end OK
- [ ] Adaptive cards renderizam em Chat + Teams + Outlook
- [ ] Response semantics extraem dados esperados
- [ ] Error handling com mensagem clara ao usuário
- [ ] Conversation starters relevantes
- [ ] Agent instructions guiam comportamento
- [ ] Compliance + security review concluído

### Deployment options

| Path | Quando |
|------|--------|
| **Organization Deployment** | Agente interno; admin aprova em M365 admin center |
| **Agent Store** | Público; submissão via Partner Center; security review rigorosa |

### MCP-specific anti-patterns (além dos clássicos)

- Tool import sem teste individual (1 tool quebrada propaga em response)
- `client_secret` em `mcp.json` ou `ai-plugin.json` (sempre `.env.local` referenciada via `OAuthPluginVault`)
- HTTP non-HTTPS para servidor MCP (rejected pelo runtime)
- Token refresh logic não testado offline (auth quebra silently após 1h)
- Logs com user data sensível (LGPD/GDPR)
- MCP server externo sem privacy policy revisada

## Reference (deste plugin)

- `copilot-engineer` agent — caller principal desta skill
- `m365-integration-engineer` agent — Graph + Teams Toolkit + Adaptive Cards
- `adaptive-cards-patterns` skill — schema v1.5/1.6 detalhado
- `secrets-management-patterns` skill — Key Vault, OAuth, evitar credentials em config
- `lgpd-data-classification-patterns` skill — PII em responses do agent
- `declarative-agents-m365` skill — schema v1.5 do `declarativeAgent.json`, character limits, capability catalog
