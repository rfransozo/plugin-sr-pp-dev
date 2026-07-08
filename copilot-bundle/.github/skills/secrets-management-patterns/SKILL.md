---
name: secrets-management-patterns
description: Gestão de secrets em PP + Azure — .env vs OS env vars vs Key Vault references vs Connection References, rotação, defesa contra commit acidental, Entra ID app-registration (single/multi-tenant, redirect URIs, secrets vs certificates, federated credentials), Agent Identity (Workload Identity Federation, System/User-assigned MI, Entra Agent ID blueprints).
---

> Derivado de `skills/secrets-management-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev · delta: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — Entra ID app-registration patterns + Entra Agent ID patterns

# Secrets Management Patterns

## Hierarquia de "onde colocar secret"

| Localização | Use case | Risco |
|-------------|----------|-------|
| **Source code** | NUNCA | 🔴 Crítico — leak permanente |
| **`.env` no projeto** | Dev local; nunca commitado | 🟡 Risco se commit acidental |
| **OS env var (persistent)** | Dev local + plugin Claude | 🟢 Local-only |
| **Azure Key Vault** | Produção (referenciado por App Settings, Functions, APIM) | 🟢 Seguro com MI |
| **PP Environment Variable (secret type)** | PP-native secrets em flows | 🟢 Recomendado para PP |
| **PP Connection Reference** | Connections OAuth em flows | 🟢 Auto |

## .env file pattern

`.env` (nunca committed):
```
# Power Platform
PAC_TENANT_ID=00000000-0000-0000-0000-000000000000
PAC_APP_ID=00000000-0000-0000-0000-000000000000
PAC_APP_SECRET=secret-aqui

# Azure DevOps tracker
AZDO_PAT=pat-aqui
AZDO_ORG=https://dev.azure.com/acme

# Jira tracker
JIRA_HOST=acme.atlassian.net
JIRA_EMAIL=user@acme.com
JIRA_TOKEN=token-aqui

# Azure
AZURE_SUBSCRIPTION_ID=00000000-0000-0000-0000-000000000000
```

`.env.example` (commitado, sem valores):
```
PAC_TENANT_ID=
PAC_APP_ID=
PAC_APP_SECRET=
...
```

`.gitignore`:
```
.env
.env.local
.env.*.local
local.settings.json
*.pfx
*.cer
*.pem
*.key
```

## OS env vars (persistent on Windows)

Para Claude Code plugin que roda local:

```powershell
# Persistent for current user
[System.Environment]::SetEnvironmentVariable("AZDO_PAT", "your-pat", [System.EnvironmentVariableTarget]::User)

# Verify (new shell)
$env:AZDO_PAT
```

Vantagem: agentes podem ler via `$env:VAR` sem `.env`.

## Azure Key Vault references

### Function App / App Service

App Setting:
```
ACME_API_KEY=@Microsoft.KeyVault(SecretUri=https://kv-acme-prd.vault.azure.net/secrets/AcmeApiKey/)
```

Auto-resolve em runtime via Managed Identity. Cert/secret rotation transparente.

### APIM

Named Value referenciando KV:
```xml
<set-header name="X-API-Key" exists-action="override">
    <value>{{acmeApiKey}}</value>
</set-header>
```

`acmeApiKey` é Named Value type "Key Vault" apontando ao secret URI.

## PP Environment Variables (secret type)

Solution → New → Environment variable → type: Secret.

Para Azure Key Vault secret:
- Schema name: `acme_KvAcmeApiKey`
- Default Value Type: Azure Key Vault
- Key Vault Reference: subscription + KV + secret name

Em flow: `parameters('acme_KvAcmeApiKey')` retorna o secret value (resolved server-side).

## Connection References

Connections OAuth (Dataverse, SP, Outlook) usam Connection Reference. Token gerenciado pelo PP, sem necessidade de manual handling.

## Rotation strategy

| Secret type | Rotação |
|-------------|---------|
| Client secret (Entra ID app) | A cada 6-12 meses (ou continuous via cert) |
| PAT (Azure DevOps) | A cada 90 dias (default ADO) |
| API token (Jira) | Quando comprometido (sem expiração nativa) |
| Connection (PP) | Auto-refresh OAuth |
| Key Vault secret value | Versão automática; consumer lê latest via reference |

## Defesa contra commit acidental

### Pre-commit hook (git-secrets ou trufflehog)

```bash
# Install
brew install trufflesecurity/trufflehog/trufflehog

# Pre-commit
trufflehog filesystem --no-update . --fail
```

### Visual review

Em PRs, Power Platform admins devem revisar `.env`/connection patterns.

### Detection durante session

`secrets-management-patterns` é referenciada por agentes que tocam credentials. Hook PreToolUse opcional:

```powershell
# Block Write/Edit se conteúdo tem PAT-like string
if ($content -match '[A-Za-z0-9_]{52}|sk-[A-Za-z0-9]{48}|password\s*[=:]\s*["''][^"'']+["'']') {
    Write-Error "[secrets] Possível secret detectado no arquivo"
    exit 2
}
```

## Entra ID app-registration patterns

Aplicações que autenticam contra Entra ID precisam de app registration. Conceitos canônicos:

| Conceito | Descrição |
|----------|-----------|
| **App Registration** | Configuração da app no Entra ID (client ID, redirect URIs, permissions) |
| **Application (Client) ID** | Identificador único da app |
| **Tenant ID** | Identificador do tenant Entra |
| **Client Secret** | Senha da app (confidential clients) — evite, prefira cert ou FIC |
| **Redirect URI** | URL onde respostas de auth retornam |
| **API Permissions** | Scopes que a app requisita (Microsoft Graph, Dataverse, custom API) |
| **Service Principal (SP)** | Instância da app no tenant — usada para grant de roles |

### Single-tenant vs Multi-tenant

| Account type | Use case | Notes |
|--------------|----------|-------|
| `AzureADMyOrg` (Single-tenant) | App usada só pelo tenant do cliente | Default seguro |
| `AzureADMultipleOrgs` (Multi-tenant) | SaaS Microsoft consumido por vários tenants | Requer consent flow + tenant isolation rigoroso |
| `AzureADandPersonalMicrosoftAccount` | Apps consumer + work | Raro em PP/M365 enterprise |
| `PersonalMicrosoftAccount` | Consumer only | Não use em projetos enterprise |

### Application types (defaults)

| Type | Redirect URI pattern | Token flow |
|------|---------------------|------------|
| **Web Application** (server-side, .NET API) | `https://<host>/signin-oidc` | Authorization Code + Client Secret/Cert |
| **Single Page App (SPA)** (React/Angular) | `https://<host>/`, `https://<host>/auth-callback` | Authorization Code + PKCE (sem secret) |
| **Mobile/Native** | `msal<client-id>://auth` | Authorization Code + PKCE |
| **Daemon/Service** (sem usuário) | N/A | Client Credentials (cert ou FIC, evite secret) |

### CLI snippets

```bash
# Create app registration (single-tenant, web app)
APP_ID=$(az ad app create \
  --display-name "Acme Credit Validator API" \
  --sign-in-audience AzureADMyOrg \
  --web-redirect-uris "https://localhost:5001/signin-oidc" \
  --query appId -o tsv)

# Create service principal pra grant de roles
az ad sp create --id "$APP_ID"

# Add Microsoft Graph permission (User.Read)
az ad app permission add --id "$APP_ID" \
  --api 00000003-0000-0000-c000-000000000000 \
  --api-permissions e1fe6dd8-ba31-4d61-89e7-88639da4683d=Scope

# Admin consent
az ad app permission admin-consent --id "$APP_ID"
```

### Secret vs Certificate vs Federated Credential

**Ordem de preferência** (do mais seguro pro menos):

1. **Federated Identity Credential (FIC)** — OIDC trust entre Entra app e provider externo (GitHub Actions, AKS Workload Identity, Kubernetes). Zero secrets armazenados. **Use sempre que possível em CI/CD.**
2. **Certificate** — cert auto-renewável no Key Vault. Expiração explícita.
3. **Client Secret** — string opaca. Use só em dev local ou quando FIC/cert não viável.

#### Federated Credential pra GitHub Actions (OIDC)

```bash
az ad app federated-credential create --id "$APP_ID" \
  --parameters '{
    "name": "github-actions-prod-deploy",
    "issuer": "https://token.actions.githubusercontent.com",
    "subject": "repo:acme/credit-validator:environment:prod",
    "audiences": ["api://AzureADTokenExchange"]
  }'
```

`.github/workflows/deploy.yml`:
```yaml
permissions:
  id-token: write   # OIDC
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: prod
    steps:
      - uses: azure/login@v2
        with:
          client-id: ${{ vars.AZURE_CLIENT_ID }}
          tenant-id: ${{ vars.AZURE_TENANT_ID }}
          subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}
      - run: azd deploy
```

> **Zero secrets no GitHub Secrets**. Apenas variables (não-sensitive) pra client/tenant/sub IDs.

### Bicep — app registration completa (com cert auto-rotation)

Bicep não tem resource direto pra app registration (precisa do Graph API ou Bicep com `Microsoft.Graph` extensions/Bicep-Graph). Para enterprise, prefira **Terraform `azuread_application`** ou **PowerShell `New-MgApplication`** integrado ao pipeline.

## Agent Identity (Workload Identity Federation + Entra Agent ID)

Para AI agents que precisam autenticar contra Azure resources, há três opções modernas:

### 1. System-assigned Managed Identity (SAMI)

- **Quando**: agent runs em Function/App Service/Container App/AKS, sempre 1:1 com resource
- **Lifecycle**: gerenciado automaticamente pelo Azure; some quando resource é deletado
- **Pros**: zero setup; sem secret pra rotar
- **Cons**: 1 identidade por resource; não compartilhável

```bash
# Habilita SAMI numa Function App
az functionapp identity assign --name func-acme-prd --resource-group rg-acme
# principalId aparece no output — use pra role assignments
```

### 2. User-assigned Managed Identity (UAMI)

- **Quando**: múltiplos resources precisam da mesma identidade (ex: vários Function Apps lendo do mesmo KV); ou pré-criar identity antes do resource
- **Lifecycle**: independente; persiste mesmo se resource consumer for deletado
- **Pros**: reusável; pré-provisionável com role assignments antes do deploy
- **Cons**: gerenciar lifecycle explicitamente

```bash
# Create UAMI
az identity create --name mi-acme-functions --resource-group rg-acme

# Assign UAMI ao Function App
az functionapp identity assign --name func-acme-prd --resource-group rg-acme \
  --identities "/subscriptions/<sub>/resourceGroups/rg-acme/providers/Microsoft.ManagedIdentity/userAssignedIdentities/mi-acme-functions"
```

### 3. Workload Identity Federation (WIF) pra runtimes não-Azure

- **Quando**: workload roda em AKS, GitHub Actions, GitLab, ou outro cloud — quer auth contra Azure resources sem secret
- **Funciona**: OIDC token do issuer externo trocado por token Entra
- **Setup**: 1 federated credential por (issuer, subject, audience) tuple

Exemplo AKS — pod K8s acessa Azure Storage:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: workload-sa
  namespace: default
  annotations:
    azure.workload.identity/client-id: "<entra-app-or-uami-client-id>"
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: my-app }
spec:
  template:
    metadata:
      labels: { azure.workload.identity/use: "true" }
    spec:
      serviceAccountName: workload-sa
      containers:
        - name: app
          image: acmeacr.azurecr.io/app:1.0
          env:
            - { name: AZURE_STORAGE_ACCOUNT, value: stacmeprod }
```

### 4. Entra Agent ID (Preview — AI agents enterprise)

Para AI agents que precisam de identity per-instance (cada conversa/agent instance com identity própria pra audit + permissão granular):

| Conceito | Descrição |
|----------|-----------|
| **Blueprint (Application)** | Template da identity de agent — define credentials, permissions base |
| **BlueprintPrincipal (SP)** | Instância da blueprint no tenant |
| **Agent Identity** | Identity per-instance, criada sob a Blueprint |

Use cases:
- Audit trail: cada session de agent tem ID único → fácil rastreamento "quem fez o quê"
- Permissões granulares: agent instance X só tem acesso aos blobs do user que iniciou a sessão (via OBO — On-Behalf-Of token exchange)
- Cross-tenant: agent em tenant A acessa Graph API em tenant B com trust explícito

> **Status**: Preview. Use Workload Identity Federation pra produção hoje; migra pra Entra Agent ID quando GA. Veja Microsoft Learn "Microsoft Entra Agent ID setup" pra setup atual.

## Anti-Patterns

- `local.settings.json` commitado (Functions secret leak)
- Client secret em texto claro em pipeline YAML
- Same secret entre DEV / UAT / PRD
- PAT/token sem expiração configurada
- Logs com `?api_key=...` na URL
- KV access via shared identity (use unique MI per service)
- Cert sem auto-rotation
- Secret rotacionado sem update em consumers (outage silenciosa)
- Client secret em CI/CD quando FIC funciona (drift de prática)
- App registration multi-tenant sem tenant isolation enforcement (cross-tenant leak)
- SAMI compartilhada via reattach (não dá — SAMI é 1:1; use UAMI pra share)
- Federated credential subject pattern aberto (ex: `repo:acme/*:*`) — escope sempre por branch ou environment
- Agent identity via long-lived client secret em vez de WIF ou per-instance identity

## Refs

- [Entra ID app registration overview](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app)
- [Workload Identity Federation](https://learn.microsoft.com/entra/workload-id/workload-identity-federation)
- [AKS Workload Identity](https://learn.microsoft.com/azure/aks/workload-identity-overview)
- Skill correlata: `azure-rbac-patterns` (role assignment pra MI / SP)
- Skill correlata: `azure-aks-patterns` (WIF em AKS pod)
- Delta de [microsoft/azure-skills/skills/entra-app-registration](https://github.com/microsoft/azure-skills/tree/main/skills/entra-app-registration) + [entra-agent-id](https://github.com/microsoft/azure-skills/tree/main/skills/entra-agent-id) (MIT)
