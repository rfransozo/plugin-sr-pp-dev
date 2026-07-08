---
name: dataverse-auth-patterns
description: Dataverse authentication — Application User vs interactive user, Service Principal registration + Dataverse role, Connection References, common 401/403 deploy failures.
---

> Derivado de `skills/dataverse-auth-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Dataverse Auth Patterns

## Identity types

| Type | Use case |
|------|----------|
| **Interactive User** | Maker dev/test — has license, signs in interactively |
| **Application User** | App-to-app, server-to-server — backed by Service Principal in Entra ID |
| **System** | Plugin context — bypass FLS unless explicit user impersonation |
| **Stub** | Workflow/plugin internal user (Power Automate connector references) |

## Application User setup

### 1. Create Service Principal in Entra ID

```bash
az ad sp create-for-rbac --name "sp-acme-prd" --role "Reader" --skip-assignment
# Save: appId (client ID), password (client secret), tenant
```

### 2. Add Application User in Dataverse

Power Platform admin center → Environment → Settings → Users + permissions → Application users → New app user

- Add an app → busca pelo client ID do SP
- Business unit → root (default)
- Security roles → assign roles necessárias (e.g., "Acme System Integrator", custom role com privileges mínimos)

```bash
pac admin assign-user --environment <env-id> --user <app-id> --role "Acme System Integrator" --application-user
```

### 3. Use no Power Automate / Function

```csharp
var serviceClient = new ServiceClient(
    new Uri("https://acme.crm2.dynamics.com"),
    clientId: "<appId>",
    clientSecret: "<secret>",  // ou cert
    useUniqueInstance: true
);
```

## Connection References — SP-based

Em soluções managed promovidas DEV → UAT → PRD, conexões precisam ser **SP-based** para evitar prompts de auth interativa.

1. Criar Connection Reference no solution
2. New → Connection → "Authenticate with Service Principal" → fornece appId/secret
3. Flows referenciam Connection Reference (não connection direta)
4. Cada env atribui SP diferente ao mesmo Connection Reference (separation of duties)

## Common deploy failures

### 401 Unauthorized

- App User não criado no env target → criar antes de import
- SP role insuficiente → adicionar privileges
- Token expirado / cert vencida → renovar

### 403 Forbidden

- Privilege ausente (e.g., `prvCreateAccount` falta) → adicionar role
- Field Security restringe acesso → ajustar FSP
- Hierarchy security bloqueia → check manager hierarchy

### "User does not have a license"

App User **NÃO precisa de licença** — mas o admin que criou precisa ter Dataverse access.

### Connection Reference vazia em PRD

- Solution importou unmanaged em PRD (não fez assign de connection)
- Resolver: import managed + assign connection no env target

## Cert vs Secret

| | Secret | Certificate |
|---|--------|-------------|
| Setup | Simples (string) | Complex (cert in KV + thumbprint) |
| Rotation | Manual a cada N meses | Auto via cert lifecycle |
| Security | Médio | Alto (não exposed even if logs leak) |
| Recommended for prod | ❌ | ✅ |

Cert flow:
1. Cert gerado em Azure Key Vault
2. Public key uploaded to Entra ID App Registration
3. Function/Logic App lê cert via MI + KV reference
4. Authenticate with cert → Dataverse

## Audit & monitoring

- Plugin Trace Logs: capturar `ctx.UserId` vs `ctx.InitiatingUserId` para distinguir SP de user
- App Insights: log SP appId em custom dimensions
- Dataverse audit table: filter by user (App User aparece como "user" mas com displayName do SP)

## Anti-Patterns

- Hardcoded client secret em código (use KV)
- App User com role "System Administrator" (over-privileged — assign role custom)
- SP credential compartilhado entre múltiplos environments (separar por env)
- Sem cert rotation strategy (secret stale → outage)
- Connection direta em flow exportado para outro env (quebra)
- Logs com client_secret em texto claro
