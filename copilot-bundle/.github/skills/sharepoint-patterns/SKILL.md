---
name: sharepoint-patterns
description: SharePoint Online completo — Lists/Libraries (schema, content types, retention, list formatting JSON), Modern Pages, Hub Sites, SPFx (web parts/extensions/library components), PnP (PowerShell + PnP.Core SDK + provisioning templates), permissions, sensitivity labels, search.
---

> Derivado de `skills/sharepoint-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# SharePoint Online Patterns

## Lists & Libraries

### Schema design

- **Site Columns** > List Columns para reuso (declare em site, herde em listas)
- **Content Types** quando múltiplos tipos de item na mesma lista (Document, Contract, Invoice em mesma library)
- **Choice columns** ≤ 50 opções; > 50 use Lookup ou external data
- **Lookup columns** criam relação implícita; *cap*: 12 lookups por view

### List threshold (5000 items)

Acima de 5000:
- Indexes obrigatórios em colunas filtradas/ordenadas (Settings → Indexed columns)
- Lookup column NÃO é indexada (cria relação, não index)
- Calculated columns NÃO são indexáveis
- Compound indexes (até 2 columns)

### List formatting JSON (column / view / row)

Coluna com badge condicional:
```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/sp/v2/column-formatting.schema.json",
  "elmType": "div",
  "style": {
    "background-color": "=if(@currentField == 'Concluído', '#dff6dd', if(@currentField == 'Atrasado', '#fde7e9', '#fff4ce'))",
    "padding": "4px 8px",
    "border-radius": "12px",
    "color": "#323130",
    "font-weight": "600"
  },
  "txtContent": "@currentField"
}
```

View formatting (linhas alternadas + ícones):
```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/sp/v2/row-formatting.schema.json",
  "additionalRowClass": "=if([$Priority] == 'Alta', 'sp-field-severity--severeWarning', '')"
}
```

## Modern Pages

### Hub sites

Tenant admin habilita um site como hub; outros sites se associam.

Boas práticas:
- ≤ 50 sites por hub (perf de navegação degrada)
- Hub navigation centralizada
- Theme aplicado a todos associados (consistência visual)

### Page templates

Save as template em Pages library → reuse via "+ New".

## SPFx

### Solution structure

```
spfx-acme/
├── config/
│   ├── config.json
│   ├── package-solution.json
│   ├── serve.json
│   └── deploy-azure-storage.json
├── src/
│   ├── webparts/
│   │   └── myWebPart/
│   │       ├── MyWebPartWebPart.ts
│   │       ├── components/
│   │       │   └── MyComponent.tsx
│   │       └── loc/
│   │           ├── pt-br.js
│   │           └── en-us.js
│   └── extensions/
│       └── headerCustomizer/
│           └── HeaderCustomizerApplicationCustomizer.ts
├── package.json
└── gulpfile.js
```

### Domain isolation

`isDomainIsolated: true` em `package-solution.json` — cada SPFx solution roda em iframe com unique origin. Necessário para sensitive data + tenant API access.

### Build & deploy

```bash
# Dev (browser hosted workbench)
gulp serve --nobrowser
# https://acme.sharepoint.com/_layouts/15/workbench.aspx

# Production bundle
gulp bundle --ship
gulp package-solution --ship
# Output: ./sharepoint/solution/acme.sppkg

# Upload to App Catalog
m365 spo app add --filePath ./sharepoint/solution/acme.sppkg --appCatalogScope tenant
m365 spo app deploy --name acme.sppkg --appCatalogScope tenant
```

### API permissions (tenant grant required)

`package-solution.json`:
```json
"webApiPermissionRequests": [
  { "resource": "Microsoft Graph", "scope": "User.ReadBasic.All" },
  { "resource": "Microsoft Graph", "scope": "Sites.Read.All" }
]
```

Após `gulp package-solution --ship` + upload, **tenant admin deve aprovar** em SharePoint admin → Advanced → API access.

## PnP

### PnP PowerShell

```powershell
Connect-PnPOnline -Url "https://acme.sharepoint.com/sites/projects" -Interactive

# List items in batch
$batch = New-PnPBatch
1..100 | ForEach-Object {
    Add-PnPListItem -List "Visitas" -Values @{ Title = "Visita $_"; Date = Get-Date } -Batch $batch
}
Invoke-PnPBatch -Batch $batch

# Apply provisioning template
Invoke-PnPSiteTemplate -Path .\templates\projects.xml -Parameters @{
    "ProjectName" = "Obras2026"
    "SponsorEmail" = "diretor@acme.com"
}
```

### PnP.Core SDK (.NET)

```csharp
using PnP.Core.Services;

var serviceProvider = new ServiceCollection()
    .AddPnPCore(o => { o.Sites.Add("Default", new PnPCoreSiteOptions { SiteUrl = "https://acme.sharepoint.com/sites/projects" }); })
    .BuildServiceProvider();

using var ctx = await serviceProvider.GetRequiredService<IPnPContextFactory>().CreateAsync("Default");
var visits = await ctx.Web.Lists.GetByTitleAsync("Visitas", l => l.Items);
```

## Permissions

| Concept | Use |
|---------|-----|
| **Group permissions** | Default — assign group to permission level |
| **Item-level unique permissions** | Avoid > 5000 unique scopes per list |
| **Sensitivity labels** | Encryption + retention + sharing controls |
| **Sharing settings** | Disable "everyone" + "anonymous" tenant-wide |

## Search

### Managed properties

Custom column → site columns → "Add as managed property" via Search admin (centralized) or `Set-PnPManagedProperty`.

```powershell
Set-PnPManagedProperty -Name "AcmeProjectStatus" -CrawledProperty "ows_AcmeProjectStatus" -Searchable $true -Queryable $true -Refinable $true
```

Aguarde reindex (até 24h).

## Anti-Patterns

- List > 5000 sem indexes (queries falham)
- Lookup column como única "indexação" (não funciona)
- SPFx sem `isDomainIsolated` em soluções com Graph access
- Inline scripts em SPFx extensions (CSP violation)
- Hardcoded URLs em PnP templates (use tokens `{site}`, `{web}`, `{guid:webid}`)
- "Compartilhar com everyone in organization" enabled
- Calculated columns em views > 5000 items
