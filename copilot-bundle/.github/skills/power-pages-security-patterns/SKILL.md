---
name: power-pages-security-patterns
description: Segurança de portal Power Pages — Web Roles e Table Permissions (o default é deny), BOLA/IDOR, column security, Web API restritiva com anti-CSRF, CSP e headers de hardening, WAF/Front Door, escolha de identity provider (Entra External ID; Azure AD B2C em sunset), session timeout e lockout, rate limiting, LGPD/GDPR e checklist de auditoria.
---

> Derivado de `skills/power-pages-security-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Pages Security Patterns

Power Pages **expõe dados Dataverse na internet pública** — qualquer falha de Table Permissions ou Web API config vira CVE. Esta skill cobre defesas em camadas.

## When to Activate

- Build/review de portal externo com dados PII / LGPD-sensíveis
- Setup inicial de Web Roles + Table Permissions
- Auditoria de portal existente (BOLA/IDOR check)
- Configuração de CSP, WAF, rate limit

## Modelo de autorização

### 1. Web Roles + Table Permissions

**Sem Table Permission correta, NADA aparece no portal** — o default é deny, e o sintoma (página em branco) não sugere permissão. É a causa nº 1 de "o portal não funciona".

Configuração:

1. Portal Management → **Web Roles** (ex: `Authenticated Users`, `Partners`, `Anonymous`)
2. Portal Management → **Table Permissions**: nome, tabela, access type, privilégios (Read/Write/Create/Delete/Append/AppendTo) e o Web Role vinculado

Access type — o escopo, análogo à profundidade de privilégio do Dataverse:

| Access type | Alcance |
|---|---|
| Global | qualquer registro da tabela |
| Contact | só registros do contact logado |
| Account | só registros do account do contact |
| Self | só o próprio registro |
| Parental | via relacionamento com a tabela pai |



Web Role = grupo de usuários do portal (ex: `Authenticated Users`, `Admin`, `Vendor`). Table Permission = grant de Read/Write/Create/Delete/Append/AppendTo numa tabela, com escopo:

| Escopo | Quem vê |
|--------|---------|
| **Global** | Todos do role | qualquer row |
| **Contact** | Só rows linkadas ao Contact do user | own data |
| **Account** | Rows linkadas ao Account do Contact (parent) | dados da empresa |
| **Self** | Só o próprio Contact record | profile |
| **Parent** | Via parent table permission cascading | hierarquia |

**Hard rule**: cada tabela exposta no portal **precisa** de Table Permission explícita. Sem permission = página em branco. Permission errada = data leak.

### 2. BOLA / IDOR — Broken Object Level Authorization

Sintoma: portal retorna `entity?id=<guid>` sem checar se o user tem direito de ver aquele row.

```
# RUIM — IDOR clássico
GET /_api/customer_orders(<guid>)
# Server retorna sem checar Account scope

# OK — Table Permission Account scope
GET /_api/customer_orders(<guid>)
# Server filtra: 401 se row.customerid != user.contactid.parentcustomerid
```

Defesa:
1. Sempre escope `Account` ou `Contact` em Table Permissions de tabelas com PII
2. Nunca confiar em parameter `?customerid=` do client — server deve resolver via `user.Contact`
3. Test: tente acessar row de **outro** contact com role authenticated — deve dar 401 ou filtrar

### 3. Column Security Profiles

Para **field-level security** dentro de uma row visível:

```
Web Role: "Vendor"
Table Permission: account, scope Global, Read only

Column Security Profile:
  account.creditlimit → blocked for Vendor role
  account.taxid       → blocked for Vendor role
```

Use para: SSN, salários, credit limits, dados regulados.

## Web API security

### 1. Habilitação restritiva

```
# Site Setting
Webapi/account/enabled  = true
Webapi/account/fields   = name,address1_city  # whitelist explícita

# Não fazer:
Webapi/account/fields   = *  # expõe TUDO
```

### 2. Anti-CSRF token

POST/PATCH/DELETE via Web API exigem `__RequestVerificationToken` no header. Renderizado pelo portal em cada page load:

```html
{% include "anti_forgery_token" %}
```

```javascript
const token = document.querySelector("[name=__RequestVerificationToken]").value;

fetch("/_api/contacts", {
    method: "POST",
    headers: { "__RequestVerificationToken": token, "Content-Type": "application/json" },
    body: JSON.stringify(data)
});
```

Sem o token → 403. Não desabilite o check "para facilitar dev".

### 3. Read-only para anonymous

`Anonymous Users` web role NUNCA deve ter Write/Create/Delete via Web API. Anonymous = read-only consultas a catálogo público (produtos, FAQ).

## CSP, headers, WAF

### Content Security Policy

Configure em **Site Settings**:

```
HTTP/X-Content-Security-Policy = default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.dynamics.com https://*.crm.dynamics.com
```

`unsafe-inline` em script-src é necessário porque o portal injeta JS inline para Liquid — preferir mover para Web Files quando possível.

### Headers de hardening

```
HTTP/X-Frame-Options              = SAMEORIGIN  # ou DENY se não embeda
HTTP/X-Content-Type-Options       = nosniff
HTTP/Strict-Transport-Security    = max-age=31536000; includeSubDomains
HTTP/Referrer-Policy              = strict-origin-when-cross-origin
HTTP/Permissions-Policy           = geolocation=(), microphone=(), camera=()
```

### Azure Front Door + WAF

Para portais sob ataque ou compliance: front com Azure Front Door + WAF.

```
[Internet] → [Front Door (custom domain TLS)] → [WAF rules] → [Power Pages]
```

WAF rules úteis:
- OWASP Core Rule Set 3.2+ (SQLi, XSS, RCE)
- Rate limit: 100 req/min/IP em endpoints `/_api/`
- Geo-blocking se aplicável (LGPD/data residency)
- Bot protection (Microsoft Bot Manager)

## Authentication hardening

### Escolha do identity provider

| Provider | Quando |
|---|---|
| **Microsoft Entra External ID** | **Default para cliente externo.** Sucessor do Azure AD B2C |
| Microsoft Entra ID | Funcionários do próprio tenant |
| Local (Dataverse-managed) | PoC apenas — sem MFA nativa, sem política de senha decente |
| Social (Google, Facebook…) | Casos específicos, geralmente somados a outro provider |

> **Azure AD B2C está em sunset.** Portal novo nasce em Entra External ID; portal existente entra na fila de migração (ver `power-pages-pro-patterns` → Migration). Documentação e tutoriais antigos ainda recomendam B2C — não são referência para projeto novo.

### Configuração do provider (OIDC / SAML)

Site Settings com prefixo `Authentication/OpenIdConnect/<provider>/…` ou `Authentication/SAML/<provider>/…`:

```
Authentication/OpenIdConnect/<provider>/ClientId     = <app-id>
Authentication/OpenIdConnect/<provider>/ClientSecret = <secret>   # prefira Key Vault reference
Authentication/OpenIdConnect/<provider>/RedirectUri  = https://<site>/signin-oidc
Authentication/OpenIdConnect/<provider>/Authority    = <authority do tenant>
Authentication/OpenIdConnect/<provider>/Scope        = openid email profile
```

Depois: `Authentication/Registration/LoginButtonAuthenticationType` = `OpenIdConnect` ou `Saml2`; ClaimsMapping de `email`/`firstname`/`lastname`/`objectId` para os campos de Contact; e uma **External User Sync rule** para criar/atualizar o Contact no primeiro login — sem ela, o usuário autentica e não tem registro para as Table Permissions ancorarem.

MFA obrigatória para roles privilegiadas (admin do portal) é configuração do provider, não do Power Pages.

### Session timeout

```
Authentication/ApplicationCookie/ExpireTimeSpan  = 00:30:00  # 30 min
Authentication/ApplicationCookie/SlidingExpiration = true
```

Default é 24h — reduzir para 30min em portais com PII.

### Lockout

```
Authentication/Registration/RegistrationLockout/Enabled = true
Authentication/Registration/RegistrationLockout/MaxFailedAccessAttempts = 5
Authentication/Registration/RegistrationLockout/DefaultLockoutTimeSpan = 00:15:00
```

## Rate limiting

Power Pages out-of-the-box não tem rate limit. Implemente:

1. **Front Door WAF** (preferred): rate limit por IP em `/_api/*`
2. **Custom Web Template**: middleware Liquid que checa Dataverse `RequestLog` table contra threshold
3. **APIM** entre Front Door e portal (cenário enterprise)

## LGPD / GDPR compliance

| Requisito | Implementação |
|-----------|---------------|
| Direito de acesso | Self-service via portal (lista campos próprios do Contact) |
| Direito ao esquecimento | Workflow de delete: anonimizar Contact + cascade soft-delete |
| Portabilidade | Export JSON via Web API (todos campos próprios) |
| Consent | Checkbox obrigatório no signup; auditável |
| Cookie banner | Web Template `cookie_consent` |
| Data residency | Tenant region + Front Door geo-routing |

Ver também: skill `lgpd-data-classification-patterns`.

## Audit checklist

- [ ] Toda tabela exposta tem Table Permission explícita
- [ ] Tabelas com PII têm scope Contact/Account (nunca Global)
- [ ] Web API endpoints têm whitelist de fields (não `*`)
- [ ] Anti-CSRF habilitado e testado
- [ ] CSP header restritivo aplicado
- [ ] HSTS habilitado
- [ ] MFA obrigatória no identity provider para roles privilegiadas
- [ ] Session timeout <= 60min
- [ ] Lockout policy ativo
- [ ] WAF/rate limit em endpoints sensíveis
- [ ] Logs centralizados (App Insights ou Sentinel)
- [ ] Pen test executado antes de go-live com PII

## Anti-Patterns

- Anonymous Users com permission Write/Create
- Web API expondo `fields = *`
- Confiar em parâmetro `?customerid=` do client
- CSP `default-src 'unsafe-eval' 'unsafe-inline' *`
- Sessão de 24h em portal com dados financeiros
- Sem WAF em portal exposto à internet com PII
- Logs com PII em texto claro (mascare antes de logar)
- Fallback de auth para "anonymous read-all" quando user não logou (deve dar 401)
