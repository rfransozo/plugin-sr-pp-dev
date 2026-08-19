---
name: azure-cost-patterns
description: Cost Management Azure — query histórico, forecast, optimization. Cobre scopes (MG/sub/RG/tag), budgets + alerts, Reservations vs Savings Plans vs Spot, tagging strategy pra cost allocation, identificação de resources órfãos. Adjacente a pp-licensing-cost (Power Platform side).
---

> Derivado de `skills/azure-cost-patterns/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Azure Cost Patterns

## Quando usar

- "Quanto gastei em <serviço> este mês?"
- "Cost breakdown por tag (env=prod vs env=dev)?"
- "Forecast: vou ultrapassar budget no final do mês?"
- Pre-deploy: estimate de custo mensal pra novo ambiente (PRD/UAT) antes de aprovar
- Audit: identificar resources órfãos (storage account vazio, disk não-anexado, public IP não usado)
- "Vale a pena Reservation vs Savings Plan vs Pay-as-you-go pra estes VMs?"
- Tagging strategy: standardize tags pra alocação de custo por cliente/projeto

## Cost Management API — scopes

```
/subscriptions/<sub-id>                                              ← sub-level
/subscriptions/<sub-id>/resourceGroups/<rg>                          ← RG-level
/providers/Microsoft.Billing/billingAccounts/<billing-id>            ← EA billing
/providers/Microsoft.Management/managementGroups/<mg-id>             ← MG-level (rollup)
```

**Required roles**: `Cost Management Reader` + `Monitoring Reader` + `Reader` no scope.

## Query histórico de cost

```bash
# Cost last 30 days, breakdown por service
az rest --method POST \
  --uri "/subscriptions/<sub-id>/providers/Microsoft.CostManagement/query?api-version=2023-11-01" \
  --body '{
    "type": "ActualCost",
    "timeframe": "MonthToDate",
    "dataset": {
      "granularity": "Daily",
      "aggregation": {
        "totalCost": { "name": "Cost", "function": "Sum" }
      },
      "grouping": [
        { "type": "Dimension", "name": "ServiceName" }
      ]
    }
  }'
```

### Cost by tag

```bash
# Cost atual breakdown por tag "env"
az rest --method POST \
  --uri "/subscriptions/<sub-id>/providers/Microsoft.CostManagement/query?api-version=2023-11-01" \
  --body '{
    "type": "ActualCost",
    "timeframe": "MonthToDate",
    "dataset": {
      "aggregation": { "totalCost": { "name": "Cost", "function": "Sum" } },
      "grouping": [ { "type": "Tag", "name": "env" } ]
    }
  }'
```

> Tag deve estar **propagada** pelos resources (Azure Policy `Inherit a tag from the resource group` ou Bicep com `tags:` em cada resource). Tags em RG NÃO propagam automaticamente.

## Forecast

```bash
# Forecast 30 dias adiante baseado em últimos 30 dias
az rest --method POST \
  --uri "/subscriptions/<sub-id>/providers/Microsoft.CostManagement/forecast?api-version=2023-11-01" \
  --body '{
    "type": "Usage",
    "timeframe": "Custom",
    "timePeriod": {
      "from": "'$(date -u -d 'today' +%Y-%m-%d)'T00:00:00Z",
      "to": "'$(date -u -d '+30 days' +%Y-%m-%d)'T23:59:59Z"
    },
    "dataset": {
      "granularity": "Daily",
      "aggregation": { "totalCost": { "name": "Cost", "function": "Sum" } }
    }
  }'
```

## Budgets + alerts

```bash
# Cria budget $5,000/mês com alerts em 80% e 100%
az consumption budget create \
  --resource-group rg-acme-prod \
  --budget-name "monthly-prod" \
  --amount 5000 \
  --time-grain Monthly \
  --start-date 2026-05-01 \
  --end-date 2027-05-01 \
  --notifications '{
    "actual_GreaterThan_80_Percent": {
      "enabled": true, "operator": "GreaterThan", "threshold": 80,
      "contactEmails": ["finops@acme.com"]
    },
    "actual_GreaterThan_100_Percent": {
      "enabled": true, "operator": "GreaterThan", "threshold": 100,
      "contactEmails": ["finops@acme.com", "cto@acme.com"]
    }
  }'
```

> **Pattern**: budget no nível RG (não sub), uma por env (`rg-acme-prod`, `rg-acme-uat`, `rg-acme-dev`). Sub-level só pra rollup.

## Cost optimization patterns

### Resources órfãos

```bash
# Storage accounts sem blob/file/queue containers
for sa in $(az storage account list --query '[].name' -o tsv); do
  containers=$(az storage container list --account-name "$sa" --auth-mode login --query length -o tsv 2>/dev/null)
  if [ "$containers" = "0" ]; then
    echo "EMPTY: $sa"
  fi
done

# Public IPs sem associação
az network public-ip list --query "[?ipConfiguration==null].{name:name, rg:resourceGroup, sku:sku.name}" -o table

# Managed disks sem attachment
az disk list --query "[?managedBy==null].{name:name, rg:resourceGroup, sizeGB:diskSizeGB, sku:sku.name}" -o table
```

> Rode `azqr scan` (ver `azure-compliance-azqr`) pra detecção sistemática.

### Rightsize VMs / App Service plans

```bash
# VMs com CPU médio < 20% nos últimos 7 dias → candidatas a downsize
az monitor metrics list \
  --resource <vm-id> \
  --metric "Percentage CPU" \
  --interval PT1H \
  --aggregation Average \
  --start-time $(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ) \
  --query "value[0].timeseries[0].data[].average" -o tsv | awk '{sum+=$1; count++} END {print "Avg CPU:", sum/count}'
```

App Service: monitor → CPU Time, Memory Working Set. Se < 30% sustained, considerar SKU menor.

### Reservations vs Savings Plans vs Spot

| Compute opção | Quando |
|---------------|--------|
| **Pay-as-you-go** | Workloads sazonais, dev/test |
| **Reservation (1y ou 3y)** | VM/SQL/Cosmos com workload steady — savings 30-72% |
| **Savings Plan (1y ou 3y)** | Compute commitment flexível entre VM SKUs/regions — savings 11-65% |
| **Spot VMs** | Workloads tolerantes a interrupção (batch processing, dev) — savings até 90% |
| **Auto-shutdown VMs** | Dev VMs fora de horário comercial — economiza 60%+ |

> **Regra**: reserve só workload `steady-state` >= 75% utilization. Para mix, prefira Savings Plan.

## Tagging strategy

```bicep
// Tags mínimas em cada resource (NÃO confie em RG-level inheritance)
var commonTags = {
  env: 'prod'
  client: 'acme'
  project: 'credit-validator'
  costCenter: 'finance'
  owner: 'team-platform@acme.com'
  managedBy: 'bicep'
}

resource sa 'Microsoft.Storage/storageAccounts@2023-01-01' = {
  name: 'stacmeprod'
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  tags: commonTags  // ← propaga aqui
  properties: { /* ... */ }
}
```

Tags úteis pra cost allocation: `env`, `client`, `project`, `costCenter`, `owner`. Mantenha set pequeno e enforce via **Azure Policy** (`Require a tag and its value on resources`).

## Comparação com `pp-licensing-cost`

| Aspecto | `pp-licensing-cost` (PP) | `azure-cost-patterns` (Azure) |
|---------|-------------------------|------------------------------|
| Modelo | Per User / Per App / Dataverse capacity / Premium connectors | Pay-as-you-go / Reserved / Savings Plan / Consumption |
| Granularidade | Por user/app/env | Por resource/RG/tag |
| Estimate em PRD | Tabela components × monthly cost via `pp-architect` | Tabela components × monthly cost via Azure pricing calculator |
| Quem consome | `pp-architect` (P9.1 architecture decisions) | `pp-architect` (mesma fase) + `azure-integration-engineer` (cost-aware design) |

Para demandas que misturam PP + Azure (típico), `pp-architect` chama **ambas as skills** no PRD pra ter cost completo.

## Refs

- [Azure Cost Management overview](https://learn.microsoft.com/azure/cost-management-billing/costs/overview-cost-management)
- [Cost Management REST API](https://learn.microsoft.com/rest/api/cost-management/)
- [Azure Pricing Calculator](https://azure.microsoft.com/pricing/calculator/)
- Skill correlata: `pp-licensing-cost-patterns` (PP side)
- Skill correlata: `azure-compliance-azqr` (orphaned resources detection)
- Agent correlato: `pp-architect` (PRD cost section)
- Port adaptado de [microsoft/azure-skills/skills/azure-cost](https://github.com/microsoft/azure-skills/tree/main/skills/azure-cost) (MIT)
