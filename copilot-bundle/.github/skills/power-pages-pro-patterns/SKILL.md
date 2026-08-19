---
name: power-pages-pro-patterns
description: Power Pages pro-development 2026 — pac pages CLI workflow (download/upload com delta), source control + branching por env, ALM via solutions + PP Pipelines (pré-req Enhanced Data Model), multi-env promotion, SPA embedding (React/Angular/Vue, GA fev/2026), Server Logic (GA abr/2026), performance (server-side cache, Liquid+FetchXML vs Web API), testing E2E (Playwright), migration legacy → Enhanced/Bootstrap 5/Entra External ID.
---

> Derivado de `skills/power-pages-pro-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Pages Pro Patterns

Cobre o ciclo completo de Power Pages: authoring (Liquid, forms, Web API, templates) e delivery engineering (`pac pages`, ALM, SPA, Server Logic, performance). Autorização e hardening vivem em `power-pages-security-patterns`.

Análogo conceitual: `power-automate-patterns` (low-code authoring) ↔ `logic-apps-wdl-patterns` (pro Logic Apps).

## When to Use Power Pages

- Portal externo (clientes, parceiros, anônimos) com escrita em Dataverse
- Formulários públicos sem licença Power Apps por usuário
- Communities, knowledge base, self-service

## Liquid Templating

`entities.<table>` carrega **um** registro por ID — não é coleção filtrável. Para listar, use `fetchxml` (controle total) ou uma `entityview` e itere `entityview.records`:

```liquid
{% fetchxml accounts %}
<fetch top="10">
  <entity name="account">
    <attribute name="name" />
    <attribute name="revenue" />
    <filter><condition attribute="statecode" operator="eq" value="0" /></filter>
    <order attribute="name" />
  </entity>
</fetch>
{% endfetchxml %}

<ul>
{% for acc in accounts.results.entities %}
  <li>{{ acc.name }} — {{ acc.revenue }}</li>
{% endfor %}
</ul>
```

```liquid
{% assign conta = entities.account[meu_guid] %}   {# uso correto de entities: um registro por ID #}
```

Tags principais: `fetchxml`, `entityview`, `entities`, `user`, `request`, `page`, `now`, `forloop`.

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

Source control via `pac pages` — ver §`pac pages` CLI workflow abaixo, que é o comando canônico.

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

## `pac pages` CLI workflow (canônico)

```bash
# 1) Discover sites
pac pages list                            # lista websiteId + display name

# 2) Pull source (primeira vez ou refresh full)
pac pages download --webSiteId <id> --path ./PowerPages --overwrite

# 3) Editar local (Liquid templates, web pages JSON, site settings, etc.)

# 4) Push delta (CLI detecta arquivos modificados; upload incremental)
pac pages upload --path ./PowerPages

# 5) Diagnósticos
pac pages migrate-bootstrap --webSiteId <id>     # Bootstrap 3 → 5
pac pages list-languages --webSiteId <id>
```

**Nomes**: `pac pages` é o canônico (GA pac cli ≥ 1.32). `pac powerpages` é alias. `pac paportal` é **legado deprecado** — não use em projetos novos.

## Source control

```gitignore
# Não versionar binários gerados
**/PowerPages/**/manifest.yml.bak
**/PowerPages/**/.cache/
**/PowerPages/**/*.tmp

# Versionar tudo o resto:
# - web-templates/**/*.html (Liquid)
# - web-pages/**/*.json
# - page-templates/**/*.html
# - web-files/** (mas avaliar Git LFS para binários >1MB)
# - site-settings/**
# - portal.json
```

- **Branching por env**: `develop` ↔ DEV; `release/*` ↔ UAT; `main` ↔ PROD. CI/CD faz `pac pages upload` no env correspondente.
- **Commit small + atômico** — `pac pages upload` empurra delta; reviewable.

## ALM via solutions + PP Pipelines (pré-req Enhanced Data Model)

Pré-requisito: site deve estar em **Enhanced Data Model** (sites em Standard Data Model legados precisam migrar primeiro). Solutions + PP Pipelines **não funcionam** em Standard.

1. Site vira componente de uma **solution**: `pac solution add-reference --path . --type powerpages --component-id <siteId>`.
2. Export managed: `pac solution export --path AcmePortal.zip --managed --name AcmePortal`.
3. **PP Pipelines** (admin center) promove a solution entre stages (DEV → UAT → PROD) com aprovações.
4. Alternativa: ADO/GH Actions com `pac auth create` + `pac solution import` por env.

## Multi-env promotion

- `portal.json` tem `websiteRecordId` específico por env — **não commitar** binding de PROD num branch DEV.
- Pipeline injeta `websiteRecordId` correto por env via parameter file ou env variable.
- Site settings sensíveis (chaves de auth, endpoints externos) ficam em **Site Settings** com binding por env (não hardcoded em Liquid).

## SPA em Power Pages (GA fev/2026)

Empacote React/Angular/Vue como **web file** e hospede via custom web template.

```bash
# Build do SPA (Vite React TS, por exemplo)
cd ./spa && npm run build
# Output em ./spa/dist/acme-app.bundle.js

# Copia para web-files do portal
cp ./spa/dist/acme-app.bundle.js ../PowerPages/web-files/spa/
cp ./spa/dist/acme-app.css ../PowerPages/web-files/spa/

# Upload
pac pages upload --path ../PowerPages
```

```html
<!-- web-templates/spa-host.html -->
<link rel="stylesheet" href="/spa/acme-app.css">
<div id="acme-spa-root"
     data-portal-user="{{ user.id }}"
     data-portal-roles="{{ user.roles | join: ',' }}">
</div>
<script type="module" src="/spa/acme-app.bundle.js"></script>
```

Sempre injete **portal context** (user id, roles, anti-CSRF token) via `data-*` no host div; SPA lê e usa em chamadas Web API com `credentials: 'same-origin'`.

## Server Logic (GA abr/2026)

Server-side JavaScript dentro do portal — alternativa a Azure Function para lógica curta.

**Quando usar Server Logic vs Azure Function:**

| Cenário | Use |
|---------|-----|
| Transformação simples + chamada Dataverse curta | **Server Logic** |
| Lógica complexa, testes unitários, observabilidade rica | Azure Function |
| Integração com sistema externo (SAP/Silk/etc.) | Azure Function |
| Latência crítica, sem cold start | Server Logic |
| Reuso entre múltiplos consumers (não só portal) | Azure Function |

## Performance

| Item | Threshold |
|------|-----------|
| Liquid template cache | 5 min default — cuidado com queries dinâmicas que invalidam |
| Page weight | < 1MB total (incluindo CSS/JS); >2MB = lento em mobile |
| Concurrent users | Plan-dependent: Per User (limite por user); Per Login (capacity tier) |
| `entityview` Liquid tag | `take=20` máx por página; lazy load via Web API |

CDN para web files grandes e HTTP/2 para multiplexação são configurados em Site Settings — confirme os nomes das keys no portal do ambiente antes de aplicar; eles variam por versão e já houve divergência de documentação aqui.


- **Server-side cache** (~5min default) — Liquid render cacheado por URL + user role. **Não desative** sem razão (kills throughput de portais públicos).
- **Liquid + FetchXML para read** — server-side, hits cache. Para read-heavy lists, sempre preferir over Web API.
- **Web API client-side para UX dinâmica** — lazy load, pagination, edits in-place, sem page reload.
- **Cap em FetchXML loop**: `top="20"` no fetch + paginate via Web API. Loop Liquid sem cap = Dataverse roundtrip por item + memory.
- **CDN para web files >100KB** — bind via Site Setting `Site/Cdn/Endpoint` (Azure Front Door / Akamai). Crítico para first-paint público.
- **HTTP/2** já default em sites com Entra External ID fronting.

## Testing

- **Playwright E2E** contra portal autenticado — login com user de teste (Web Role específico), navegação, submit de form, leitura via Web API.
- **Smoke pós-upload** — após `pac pages upload`, suite mínima que valida homepage + 1 fluxo autenticado + 1 chamada Web API.
- **Mock de Web API client-side** em unit tests do SPA.

## Migration

| De | Para | Comando / Caminho |
|----|------|-------------------|
| Standard Data Model | Enhanced Data Model | Power Pages admin center (pré-req de solutions + Bootstrap 5 + SPA) |
| Azure AD B2C | Entra External ID | App registration novo + Identity Provider config; B2C em sunset |
| Bootstrap 3 | Bootstrap 5 | `pac pages migrate-bootstrap --webSiteId <id>` |
| Legacy Portals (ADX Studio era) | Power Pages | rebrand já completo; ADX Studio EOL |
| OData feeds list | Web API + Liquid | OData feeds **removidos jun/2026** |
| Portal Content Editor | Design Studio + `pac pages` | Content Editor **removido jun/2026** |

## Anti-patterns

- Sem Table Permissions = página em branco (o default é deny, e o sintoma não diz isso)
- Liquid query sem `take` = puxa milhares de registros
- Form usando JS para mascarar campo em vez de Table Permission — é bypassável
- Usuário admin hardcoded no Liquid
- Misturar Web Forms e Multi-step Forms na mesma jornada


- **Editar via Design Studio sem source control** — perde rastreabilidade; conflito multi-dev; sem PR review.
- **`pac pages upload` sem entender delta** — em casos extremos pode sobrescrever config feita via UI fora do branch; combine sempre com pull antes de push em sites colaborativos.
- **Ignorar Table Permissions enforcement (jun/2026)** — sites com `Enable Table Permissions = false` quebram em prod a partir dessa data.
- **SPA em Power Pages ignorando portal context** — perde auth/CSRF; pode quebrar table permissions.
- **Server Logic abusada para lógica de negócio complexa** — vira manutenção infernal sem testes; use Azure Function.
- **Site legado em Standard Data Model + tentativa de pipeline** — não funciona; migre para Enhanced primeiro.

## Referência

- Agent owner: `power-pages-engineer` (`task.type: power-pages`).
- Irmã: `power-pages-security-patterns` (Web Roles + Table Permissions, BOLA/IDOR, CSP/WAF, identity provider, LGPD). O authoring básico (Liquid, forms, Web API, templates) foi absorvido nesta skill.
- Cross-ref: `dataverse-odata-webapi-patterns` (Web API), `accessibility-patterns` (WCAG público), `pp-pipelines-patterns` (PP Pipelines requer Enhanced Data Model).
- Docs MS: [pac pages CLI reference](https://learn.microsoft.com/en-us/power-platform/developer/cli/reference/pages); [Power Pages security](https://learn.microsoft.com/en-us/power-pages/security/power-pages-security); [Bootstrap 5 GA](https://learn.microsoft.com/en-us/power-pages/configure/bootstrap-version-5); [ALM com solutions](https://learn.microsoft.com/en-us/power-platform/alm/pipelines).
