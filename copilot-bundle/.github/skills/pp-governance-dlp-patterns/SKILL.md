---
name: pp-governance-dlp-patterns
description: Data Loss Prevention em Power Platform — políticas DLP, connector classification (Business / Non-business / Blocked), HTTP connector governance, tenant vs environment policy, DLP exceptions, compliance audit.
---

> Derivado de `skills/pp-governance-dlp-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Platform Governance & DLP Patterns

DLP (Data Loss Prevention) policies controlam quais connectors podem ser combinados em flows/apps. **Mismatch quebra apps em runtime**, não em design — daí a importância de validar antes de promover.

## When to Activate

- Setup inicial de tenant DLP (CoE Starter Kit)
- Decisão de tier de novo connector (Business vs Non-business)
- Review pré-deploy de flow/app que mistura connectors
- Resposta a incident de "connector classification policy violation"
- Audit de compliance trimestral

## Modelo DLP

### Tiers

Cada connector cai em **um** dos três grupos por policy:

| Tier | Significado | Exemplos default |
|------|-------------|------------------|
| **Business** | Dados corporativos sensíveis | Dataverse, SharePoint, Outlook, Teams |
| **Non-business** | Dados pessoais / casual | Twitter, Bitly, Notify, RSS |
| **Blocked** | Não pode ser usado nesse env | Custom connector não aprovado, conexões legadas |

**Hard rule do DLP**: connectors de **tiers diferentes não podem ser usados no mesmo flow/app**. Misturar Business + Non-business → save funciona em DEV, mas execução em PRD bloqueia.

### Default action

| Setting | Significado |
|---------|-------------|
| `Business by default` | Connectors novos vão para Business até reclassificação |
| `Non-business by default` | Connectors novos vão para Non-business |
| `Blocked by default` | **Recomendado** para tenants regulados — exige aprovação explícita |

## Tenant vs Environment policies

| Tipo | Aplicação | Quando |
|------|-----------|--------|
| **Tenant policy** | Todos os envs do tenant (com exclusões) | Baseline mínimo de segurança |
| **Environment policy** | Envs específicos | Ambiente PRD com regras mais estritas que UAT |

Ordem de aplicação:
```
[Tenant policy: "AllEnvs default"]
        ↓ override por env
[Environment policy: "PRD-Strict"]
        ↓ aplica
[Flow / App execution]
```

Conflict: env policy **override** tenant policy para os envs alvo. Use com cuidado — fragmentação de policies vira pesadelo de governance.

## HTTP connector — caso especial

`HTTP` connector é o **vetor #1 de exfiltration**. Pode chamar qualquer URL → bypass DLP de outros connectors.

### Estratégias

| Estratégia | Quando |
|------------|--------|
| `HTTP` em **Blocked** tier | Tenant regulado; force uso de Custom Connector aprovado |
| `HTTP` em **Business** com URL pattern | Permite mas restringe domínios via Endpoint Filter |
| `HTTP with Azure AD` em vez de `HTTP` | Auth obrigatória; melhor auditoria |
| Custom Connector dedicado | URL fixa, schema tipado, auth gerida |

### Endpoint Filter

```yaml
# Em DLP policy → Connector → HTTP → Configure connector → Endpoint URLs
Allowed:
  - https://*.contoso.com/*
  - https://api.acme.com/v1/*
Blocked:
  - https://*.bit.ly/*
  - https://*.tinyurl.com/*
  - https://discord.com/*
```

Sem endpoint filter, `HTTP` é tunnel para qualquer destino.

## Custom Connector governance

Custom Connectors são **third-tier risk** — schema/auth podem ser frouxos.

### Approval workflow

```
Maker submits custom connector
    ↓
CoE: Detect new connector via PowerPlatformAdmin/Get-PowerAppConnector
    ↓
Reviewer: avalia schema, auth, hosts called
    ↓
Decisão:
  - Approve → move from "default" tier → "Business"
  - Reject → "Blocked"
  - Conditional → "Non-business" + flag for audit
```

CoE Starter Kit tem flow `Connector Approval` automatizando isso.

### Hosts whitelisting

Para custom connector aprovado, configure hosts allowlist em DLP:

```
Connector: AcmeApiConnector
Allowed hosts:
  - api.acme.com
  - api-staging.acme.com
```

## Connector tier hardening — defaults recomendados

Para tenant regulado (financial, health, gov):

| Connector | Tier sugerido |
|-----------|---------------|
| Dataverse, SharePoint, Outlook, Teams, OneDrive | Business |
| Common Data Service, SQL Server, Oracle | Business |
| Office 365 Users, Microsoft Forms | Business |
| HTTP, HTTP with Azure AD | Business + endpoint filter restrito |
| Twitter, Facebook, LinkedIn | Blocked |
| RSS, Notify, Bitly, FTP | Non-business ou Blocked |
| Webhook receiver custom | Blocked até review |
| Custom AcmeApi | Business (após approval) |

## DLP exception process

Quando um maker precisa de mistura proibida:

1. Maker abre ticket: "Preciso usar HTTP + Dataverse no flow X para Y"
2. Reviewer avalia: justificativa, dados envolvidos, alternative
3. Opções:
   - **Negar**: oferecer alternativa (custom connector dedicado)
   - **Aprovar with scope**: criar env-specific policy mais permissiva, mover flow para esse env
   - **Aprovar tenant-wide**: raro; requer signoff do CISO

**Nunca** abra exceção tenant-wide sem signoff registrado.

## Compliance audit

Mensal:

```powershell
# CoE Starter Kit fornece o admin module
Connect-PowerPlatformAdmin

# Listar policies
Get-DlpPolicy

# Listar flows que violam policy (CoE auditing analytics)
Get-FlowsViolatingDlp -Policy "AllEnvs default"

# Listar connectors em uso por env
Get-PowerAppConnectionsByEnv -EnvironmentId <id>
```

Reports devem cobrir:
- Connectors em uso vs aprovados
- Flows/apps com mistura cross-tier (deveria ser zero)
- Custom connectors em "default" sem approval
- HTTP connector calls fora do allowlist (App Insights logs)

## Managed Environments

Managed Environments são a camada de governança "premium" por environment — em 2026 são **enforced** como alvo de PP Pipelines e crescentemente o default em tenants governados.

| Controle | O que faz |
|----------|-----------|
| **Sharing limits** | Limita over-sharing de Canvas apps (ex: máx N usuários / sem share com security groups) |
| **Solution checker enforcement** | Bloqueia import de solution com issues críticos |
| **Weekly digest / usage insights** | Telemetria de uso + makers inativos pro admin |
| **Maker welcome content** | Onboarding guiado pro maker no primeiro acesso |
| **IP firewall + cookie binding** | Restringe acesso por IP e amarra sessão ao IP |
| **Data policies (DLP) por env** | DLP environment-scoped além da policy de tenant |

Pré-requisito: licença Premium/per-user no environment. Habilite no PP admin center → Environments → Managed Environment. Code Apps exigem Managed Environment (ver `power-apps-code-apps-patterns`).

## Setup checklist

- [ ] Tenant DLP policy "AllEnvs default" criada e ativa
- [ ] Default action = Blocked (ou Non-business em tenant menos regulado)
- [ ] Connectors core MS classificados em Business
- [ ] HTTP em Business com endpoint filter ou Blocked
- [ ] Custom connectors em default-Blocked até review
- [ ] Inventário de tenant ativo (PPAC → Resources; CoE Starter Kit só se legado)
- [ ] Flow "Connector Approval" configurado
- [ ] Env PRD com policy mais estrita que DEV/UAT
- [ ] DLP review trimestral agendado
- [ ] App Insights coletando custom connector calls
- [ ] Process de exceção documentado e auditável

## Referências

Agents: `pp-alm-engineer` (validação pré-deploy), `pp-architect` (ADR de DLP). Skill `coe-starter-kit-patterns` para governança de tenant em escala (PPAC nativo; CoE Starter Kit é legado desde fev/2026).

## Anti-Patterns

- Tenant sem nenhuma DLP policy
- `Default action = Business by default` em tenant regulado
- HTTP em Business sem endpoint filter
- Custom connectors aprovados sem review de schema/auth/hosts
- Env-specific policies fragmentadas (>5 policies = ingovernável)
- Flow que faz `HTTP → Outlook send mail` (exfil clássica)
- Maker auto-aprovando próprio custom connector
- Logs de DLP violations sem alerting
