---
name: power-pages-patterns
description: Power Pages — Liquid templating, web roles, table permissions, Web Forms vs Multi-step forms, Code Editor.
origin: Plugin Sr PP Dev
---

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

## Code Editor (preview)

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

## Anti-Patterns

- Sem Table Permissions = página em branco (forgotten)
- Liquid query sem `take` = pulling milhares de registros
- Form usando JS para mascarar campos em vez de Table Permissions (pode ser bypass)
- Hardcoded usuário admin no Liquid
- Misturar Web Forms + Multi-step Forms para mesma jornada
