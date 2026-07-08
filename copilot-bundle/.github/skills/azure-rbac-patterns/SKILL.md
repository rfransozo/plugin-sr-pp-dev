---
name: azure-rbac-patterns
description: Azure RBAC least-privilege helper — escolha de built-in roles, design de custom roles, scope hierarchy (Management Group → subscription → RG → resource), PIM (Privileged Identity Management) básico, snippets Bicep + Azure CLI pra role assignments. Inclui pré-requisitos pra granting roles.
---

> Derivado de `skills/azure-rbac-patterns/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Azure RBAC Patterns

## Quando usar

- "Qual role devo atribuir pra <identity> ler blobs no Storage Account X?"
- Plugin C# precisa de Managed Identity com mínimo de permissão pra escrever em Service Bus
- Custom role necessário porque built-in role tem permissões a mais (over-privileged)
- Setup CI/CD: GitHub Actions OIDC precisa de role pra deploy via `azd up`
- Privileged Identity Management (PIM): elevar role temporariamente pra Owner durante incident
- "Quem pode atribuir esse role?" (Pre-requisite: `Microsoft.Authorization/roleAssignments/write`)

## Princípio: least privilege sempre

1. **Comece pelo built-in role mais restrito** que cubra a necessidade. Lista: [Azure built-in roles](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles).
2. Se built-in role inclui permissões desnecessárias → considere **custom role**.
3. **Escope no menor nível possível**: resource > resource group > subscription > management group.
4. **Use Managed Identity (MI)** em vez de service principal com client secret quando possível.

## Hierarquia de scope

```
Management Group       ← role atribuído aqui herda pra TODAS as subscriptions
  └─ Subscription      ← herda pra TODOS os RGs
       └─ Resource Group   ← herda pra TODOS os resources do RG
            └─ Resource    ← escopo mais restrito
```

**Regra de thumb**: para apps em produção, escope no resource group (RG por app/feature) ou resource individual. Evite role assignments em subscription/MG para identidades de aplicação — só pra humanos com função operacional ampla.

## Built-in roles comuns (atalho)

| Cenário | Role | Scope sugerido |
|---------|------|----------------|
| Function lê secret do Key Vault | `Key Vault Secrets User` | Key Vault resource |
| Function escreve mensagem em Service Bus | `Azure Service Bus Data Sender` | Service Bus namespace ou queue |
| Function lê mensagem de Service Bus | `Azure Service Bus Data Receiver` | Service Bus namespace ou queue |
| App lê blob em Storage | `Storage Blob Data Reader` | Storage Account ou container |
| App escreve blob em Storage | `Storage Blob Data Contributor` | Storage Account ou container |
| App consulta AI Search | `Search Index Data Reader` | Search service ou index |
| App indexa AI Search | `Search Index Data Contributor` | Search service ou index |
| Function chama OpenAI/Foundry model | `Cognitive Services OpenAI User` | OpenAI/Foundry resource |
| CI/CD deploy via OIDC | `Contributor` (RG) + `Role Based Access Control Administrator` (se precisar criar role assignments) | Resource Group |
| Read-only audit / compliance | `Reader` + `Security Reader` | Subscription |

> Para Dataverse/Power Platform, **não use Azure RBAC** — Power Platform tem seu próprio modelo (Environment Security Roles, Application Users, Field-Level Security). Ver `dataverse-auth-patterns` para a contraparte PP.

## Bicep snippet — role assignment

```bicep
// Atribui Storage Blob Data Reader à Managed Identity da Function
resource roleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, functionApp.id, '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1')
  scope: storageAccount
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1') // Storage Blob Data Reader
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
```

**Convenções**:
- `name` = `guid(scope.id, principal.id, roleDefId)` → idempotente (mesmo GUID em redeploy)
- `principalType: 'ServicePrincipal'` para MI (não 'User' nem 'Group')
- `roleDefinitionId` deve usar `subscriptionResourceId(...)` pra construir o path correto

## Azure CLI snippet — role assignment

```bash
# Variáveis
SUB_ID=$(az account show --query id -o tsv)
RG="rg-acme-prod"
PRINCIPAL_ID="<managed-identity-object-id>"
ROLE="Storage Blob Data Reader"
SCOPE="/subscriptions/$SUB_ID/resourceGroups/$RG/providers/Microsoft.Storage/storageAccounts/stacmeprod"

az role assignment create \
  --assignee-object-id "$PRINCIPAL_ID" \
  --assignee-principal-type ServicePrincipal \
  --role "$ROLE" \
  --scope "$SCOPE"
```

> Use `--assignee-object-id` + `--assignee-principal-type` (não `--assignee`) para evitar problemas quando o SP é recém-criado (replication lag no Graph API).

## Custom role definition

Quando built-in não serve, defina custom role em JSON:

```json
{
  "Name": "Function Storage Audit Reader",
  "IsCustom": true,
  "Description": "Read storage account properties and blob metadata; cannot read blob content.",
  "Actions": [
    "Microsoft.Storage/storageAccounts/read",
    "Microsoft.Storage/storageAccounts/blobServices/containers/read"
  ],
  "NotActions": [],
  "DataActions": [],
  "NotDataActions": [],
  "AssignableScopes": [
    "/subscriptions/<sub-id>"
  ]
}
```

Deploy: `az role definition create --role-definition role.json`

**Regra**: separe `Actions` (control plane — metadata) de `DataActions` (data plane — content de blob/keyvault secret/etc.). Custom role read-only no data plane requer `DataActions` vazio.

## PIM (Privileged Identity Management) — basics

PIM permite **role just-in-time**: usuário ativa um role com escopo temporal (ex: 2h) + MFA + approval workflow. Reduz attack surface de admin standing access.

**Quando usar**:
- Roles ricos (Owner, Contributor em produção) atribuídos a humanos
- Compliance (SOC2, ISO 27001) exige time-bound privileged access
- Multi-region eligible: usuário tem o role mas precisa ativá-lo

**Não use PIM para**:
- Managed Identities (sempre-ativas; PIM não se aplica)
- CI/CD service principals (sempre-ativos; use OIDC + role escopo mínimo no RG)

Setup via portal Entra ID → Privileged Identity Management. Bicep/Terraform têm suporte limitado; CLI via `az rest` é viável mas verboso.

## Pré-requisitos pra granting roles

Pra atribuir um role a outra identidade, **você precisa de role com `Microsoft.Authorization/roleAssignments/write`**. Os mais comuns:

| Role | Quando usar |
|------|-------------|
| **User Access Administrator** | Apenas role assignment (least privilege para essa função) |
| **Owner** | Full control + role assignment (use só pra Subscription Owners) |
| **Role Based Access Control Administrator** | Role assignment + management (Azure RBAC built-in role atribuído via ARM scope; recomendado pra CI/CD que precisa criar assignments) |
| Custom role com `Microsoft.Authorization/roleAssignments/write` | Quando você quer escope mais restrito |

> **Não confundir com directory roles do Entra ID**: os roles acima são **Azure RBAC** (control plane Azure, escopados em MG/sub/RG/resource). Para gerenciamento de identities/groups/apps no tenant (objetos do diretório), use **directory roles do Entra** como `Privileged Role Administrator`, `User Administrator`, `Groups Administrator`, etc. — separados, atribuídos via portal Entra ou Microsoft Graph.

**CI/CD pattern**: SP do GitHub Actions/ADO Pipelines com `Contributor` no RG + `Role Based Access Control Administrator` no mesmo RG → pode deployar tudo + criar role assignments pra MIs criadas no deploy.

## Refs

- [Azure built-in roles](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles)
- [Custom roles](https://learn.microsoft.com/azure/role-based-access-control/custom-roles)
- [PIM overview](https://learn.microsoft.com/entra/id-governance/privileged-identity-management/pim-configure)
- Skill correlata: `secrets-management-patterns` (KV access via RBAC vs Access Policies)
- Skill correlata: `azure-compliance-azqr` (audit de role assignments excessivos)
- Port adaptado de [microsoft/azure-skills/skills/azure-rbac](https://github.com/microsoft/azure-skills/tree/main/skills/azure-rbac) (MIT)
