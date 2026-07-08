---
name: teams-integration-patterns
description: Microsoft Teams Toolkit — manifest, message extensions, bots, embedded Power Apps, Adaptive Cards, SSO.
---

> Derivado de `skills/teams-integration-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Teams Integration Patterns

## App types

| Tipo | Use |
|------|-----|
| **Tab** (personal/channel) | Conteúdo embedded com SSO opcional |
| **Bot** | Conversa NLP + cards |
| **Message Extension** (search-based) | Buscar e inserir conteúdo (quick search) |
| **Message Extension** (action-based) | Abrir form, processar, postar |
| **Embedded Power App** | Canvas dentro de Teams |
| **Connector** | Webhooks postam em canal |

## Manifest essentials

```json
{
  "$schema": "https://developer.microsoft.com/en-us/json-schemas/teams/v1.19/MicrosoftTeams.schema.json",
  "manifestVersion": "1.19",
  "version": "1.0.0",
  "id": "${{TEAMS_APP_ID}}",
  "developer": { "name": "Acme", "websiteUrl": "https://acme.com", "privacyUrl": "https://acme.com/privacy", "termsOfUseUrl": "https://acme.com/terms" },
  "icons": { "color": "color.png", "outline": "outline.png" },
  "name": { "short": "Acme Tasks", "full": "Acme Tasks for Teams" },
  "description": { "short": "Manage tasks", "full": "..." },
  "accentColor": "#0078D4",
  "validDomains": ["${{TAB_DOMAIN}}"],
  "webApplicationInfo": {
    "id": "${{AAD_APP_CLIENT_ID}}",
    "resource": "api://${{TAB_DOMAIN}}/${{AAD_APP_CLIENT_ID}}"
  }
}
```

`manifestVersion`: 1.17+ recomendado. Verifique features novas (declarative agents = 1.19+).

## SSO em Tab

```typescript
// In tab page
import { app, authentication } from '@microsoft/teams-js';

await app.initialize();
const token = await authentication.getAuthToken({ silent: true });
// Token tem audience = api://<TAB_DOMAIN>/<CLIENT_ID>
// Backend valida + faz on-behalf-of flow para chamar Graph
```

`webApplicationInfo` no manifest é mandatory para SSO funcionar.

## Message Extension — search-based

```json
"composeExtensions": [
  {
    "botId": "${{BOT_ID}}",
    "commands": [
      {
        "id": "searchTasks",
        "type": "query",
        "title": "Buscar Tasks",
        "description": "Pesquisa tasks da Acme",
        "parameters": [
          { "name": "query", "title": "Termo", "description": "Texto de busca", "inputType": "text" }
        ]
      }
    ]
  }
]
```

Bot framework handler responde com `messagingExtensionResult` contendo `attachments` (Adaptive Cards).

## Embedded Power App

Teams Toolkit pode publicar Power App como Teams app. Settings:
- Tab type: configurable
- ContentUrl: `https://apps.powerapps.com/play/<appid>?source=teamstab`
- ScopeRequirements: tenant

## CLI workflow

```bash
# Scaffold
npm install -g @microsoft/teamsapp-cli
teamsapp new

# Validate
teamsapp validate manifest

# Provision (Azure resources)
teamsapp provision --env dev

# Deploy code
teamsapp deploy --env dev

# Package for upload
teamsapp package
```

## Anti-Patterns

- Hardcoded tenant ID em manifest (use `${{}}` placeholders + env)
- Tab sem `webApplicationInfo` mas tentando SSO (silently fails)
- Manifest version desalinhado com features usadas
- Bot sem `validDomains` enquanto carrega scripts externos
- Connector usado para 2-way (use bot/message extension)
- Permissions excessivas em manifest (não declarem `RSC` sem necessidade)
