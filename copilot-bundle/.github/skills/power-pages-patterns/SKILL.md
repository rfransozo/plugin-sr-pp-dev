---
name: power-pages-patterns
description: Power Pages — Liquid templating, web roles, table permissions, Web Forms vs Multi-step forms, Code Editor.
---

> Derivado de `skills/power-pages-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Pages Patterns

## When to Use Power Pages

- Portal externo (clientes, parceiros, anônimos) com escrita em Dataverse
- Formulários públicos sem licença Power Apps por usuário
- Communities, knowledge base, self-service

## Liquid Templating

```liquid
{% assign accounts = entities.account | filter: 'statecode', 0 | order_by: 'name' | take: 10 %}

<ul>
{% for acc in accounts %}
  <li>{{ acc.name }} — {{ acc.revenue | currency: 'BRL' }}</li>
{% endfor %}
</ul>
```

Tags principais: `entities`, `user`, `request`, `page`, `now`, `forloop`.

## Web Roles + Table Permissions

**Sem Table Permissions corretas, NADA aparece na portal** (default = deny).

Configurar:
1. Portal Management → Web Roles (ex: "Authenticated Users", "Partners", "Anonymous")
2. Portal Management → Table Permissions
   - Name: "AccountsRead"
   - Table: account
   - Access type: Global / Contact / Account
   - Privileges: Read, Write, Create, Delete, Append, Append To
   - Web Roles: link ao role correto

Hierarchy:
- Global = qualquer registro
- Contact = só registros do contact logado
- Account = só registros do account do contact
- Self = só o próprio registro

## Forms

| Tipo | Use |
|------|-----|
| Basic Form | Single entity, single step |
| Multi-step Form | Wizard com múltiplas tabs |
| Web Form | Legacy (manter mas não criar novo) |
| Custom (Liquid + Web API) | Lógica complexa |

## Code Editor (GA desde 2024)

Modern editor para Liquid/HTML/CSS/JS. Suporte a:
- IntelliSense
- Multi-file edit
- Source control via Power Platform CLI

```bash
pac paportal download --path ./portal --webSiteId <guid>
# edit
pac paportal upload --path ./portal --modelVersion 2
```

## Authentication

| Provider | Use |
|----------|-----|
| Azure AD B2C | Cliente externo (recomendado) |
| Azure AD | Funcionários |
| Local (DV-managed) | PoCs |
| External (Google/FB) | Casos específicos |

Configure em Portal Management → Site Settings.

### External Identity Providers (SAML/OAuth)

Setup em **Portal Management → Site Settings**, com keys `Authentication/OpenIdConnect/<provider>/...` ou `Authentication/SAML/<provider>/...`. Após configurar:

1. `Authentication/Registration/LoginButtonAuthenticationType` = `OpenIdConnect` ou `Saml2`
2. Para B2C: `Authentication/OpenIdConnect/AzureADB2C/Authority` = `https://<tenant>.b2clogin.com/<tenant>.onmicrosoft.com/<policy>/v2.0/`
3. ClaimsMapping → mapear `email`, `firstname`, `lastname`, `objectId` para campos de Contact
4. **External User Sync**: configure rule para criar/atualizar Contact record na primeira login

```
# Site Settings — exemplo B2C
Authentication/OpenIdConnect/AzureADB2C/ClientId      = <app-id>
Authentication/OpenIdConnect/AzureADB2C/ClientSecret  = <secret>  # use Key Vault reference se possível
Authentication/OpenIdConnect/AzureADB2C/RedirectUri   = https://<site>.powerappsportals.com/signin-oidc
Authentication/OpenIdConnect/AzureADB2C/Authority     = https://<tenant>.b2clogin.com/...
Authentication/OpenIdConnect/AzureADB2C/Scope         = openid email profile
```

## Web API (Dataverse Web API direto do portal)

Permite chamar Dataverse de Liquid/JS no browser sem expor connector.

Pré-requisitos:
1. **Habilitar Web API** em Portal Management → Site Settings:
   ```
   Webapi/<entity>/enabled  = true
   Webapi/<entity>/fields   = name,statuscode,createdon  (lista explícita)
   ```
2. **Table Permissions** controlam o acesso (Read/Write/Create/Delete por web role)
3. **CORS**: Web API funciona via mesma origem do portal (sem CORS necessário)

JS no portal:
```javascript
// Read
fetch("/_api/contacts?$select=fullname,emailaddress1&$filter=statecode eq 0", {
    headers: { "Accept": "application/json" }
}).then(r => r.json()).then(data => console.log(data.value));

// Create (com __RequestVerificationToken)
const token = document.querySelector("[name=__RequestVerificationToken]").value;
fetch("/_api/contacts", {
    method: "POST",
    headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "__RequestVerificationToken": token
    },
    body: JSON.stringify({ firstname: "Ana", lastname: "Silva" })
});
```

## Web Templates + Content Snippets

| Item | Use |
|------|-----|
| **Web Template** | Layout reutilizável em Liquid (header, footer, custom widget) |
| **Content Snippet** | Texto/HTML reutilizável (mensagens, disclaimers, traduções pt-BR/en-US) |
| **Web File** | Asset estático (img, pdf, js, css) — versionado via solution |

Snippets respeitam idioma: `{{ snippets["welcome-message"] }}` puxa o snippet do idioma ativo automaticamente.

## CI/CD via `pac paportal`

```bash
# Download para versionar
pac paportal download --path ./portal --webSiteId <guid> --modelVersion 2

# Diff via git, edit local, depois upload
pac paportal upload --path ./portal --modelVersion 2

# Em pipeline (GitHub Actions)
- name: Authenticate
  uses: microsoft/powerplatform-actions/who-am-i@v1

- name: Upload portal
  uses: microsoft/powerplatform-actions/upload-paportal@v1
  with:
    path: ./portal
    deploymentProfile: prod
```

`deployment-profiles/<profile>/...` permite valores diferentes por env (URLs, keys, conexões) sem editar o source.

## Performance

| Item | Threshold |
|------|-----------|
| Liquid template cache | 5 min default — cuidado com queries dinâmicas que invalidam |
| Page weight | < 1MB total (incluindo CSS/JS); >2MB = lento em mobile |
| Concurrent users | Plan-dependent: Per User (limite por user); Per Login (capacity tier) |
| `entityview` Liquid tag | `take=20` máx por página; lazy load via Web API |

Habilite **CDN** (Site Settings: `Connection/Storage/CdnFileSize` = 100KB+) para web files grandes. Habilite **HTTP/2** (default em B2C-fronted) para multiplexação.

## Anti-Patterns

- Sem Table Permissions = página em branco (forgotten)
- Liquid query sem `take` = pulling milhares de registros
- Form usando JS para mascarar campos em vez de Table Permissions (pode ser bypass)
- Hardcoded usuário admin no Liquid
- Misturar Web Forms + Multi-step Forms para mesma jornada
