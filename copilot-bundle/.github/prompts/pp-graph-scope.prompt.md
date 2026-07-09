---
description: Lista scopes Graph mínimos para uma feature descrita em pt-BR.
agent: agent
argument-hint: <descrição da feature em pt-BR>
---

# /pp-graph-scope

**Input**: ${input:args}

Recebe descrição em pt-BR e retorna lista mínima de scopes Microsoft Graph + justificativa por scope.

## Comportamento

1. Analyze a descrição da feature
2. Identifique os endpoints Graph necessários
3. Para cada endpoint, determine scope mínimo:
   - Delegated vs Application
   - Read vs ReadWrite vs ReadAll
4. Retorne tabela markdown:

```markdown
## Scopes Graph para: <feature>

| Endpoint | Scope | Tipo | Justificativa |
|----------|-------|------|---------------|
| /me/messages | Mail.Read | Delegated | Ler emails do usuário |
| /me/events | Calendars.ReadWrite | Delegated | Criar evento no calendário |

## Recomendações
- Use **delegated** quando ação é em nome do user (mantém audit)
- Use **app-only** apenas para background jobs ou full-tenant ops
- Consent: usuário consente delegated; admin consente app-only

## Setup em App Registration
- Authentication → Add scope (delegated) ou App permission (application)
- After grant: api.permissions[*].admin_consent_required → true para app-only
```

5. Sugira skill `graph-api-patterns` para detalhes de auth.

Não invoca outro agente — execução direta de raciocínio + lookup.
