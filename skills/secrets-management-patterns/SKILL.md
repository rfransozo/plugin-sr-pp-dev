---
name: secrets-management-patterns
description: Gestão de secrets em PP + Azure — .env vs OS env vars vs Key Vault references vs Connection References, rotação, defesa contra commit acidental.
origin: Plugin Sr PP Dev
---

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

## Anti-Patterns

- `local.settings.json` commitado (Functions secret leak)
- Client secret em texto claro em pipeline YAML
- Same secret entre DEV / UAT / PRD
- PAT/token sem expiração configurada
- Logs com `?api_key=...` na URL
- KV access via shared identity (use unique MI per service)
- Cert sem auto-rotation
- Secret rotacionado sem update em consumers (outage silenciosa)
