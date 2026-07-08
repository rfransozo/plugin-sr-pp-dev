---
name: azure-aks-patterns
description: Azure Kubernetes Service (AKS) — Day-0 decisions (cluster sizing, networking CNI/Overlay, identity Entra integration, AKS Automatic vs Standard SKU) e Day-1 features (ingress NGINX/AGIC, observability via Container Insights + Managed Prometheus, security baseline via Azure Policy). Inclui patterns de custo (Spot node pools, cluster autoscaler) e integração com Power Platform/M365 (raro, mas útil pra projetos com workloads server-side).
---

> Derivado de `skills/azure-aks-patterns/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Azure AKS Patterns

> Skill **opt-in** — AKS é raro em demandas Power Platform-first. Use quando o projeto tem componente server-side custom (.NET API hospedando lógica de negócio que escala horizontalmente, agent runtime auto-hospedado, workload de processamento batch).

## Quando usar

- "Vou hostear minha API custom em AKS — quais decisões Day-0?"
- "AKS Automatic ou Standard SKU pra meu caso?"
- "Como integrar AKS com Entra ID pra workloads usarem Managed Identity?"
- "Configurar ingress + observability pra cluster novo"
- "Cluster custando muito — quais opções de cost optimization (Spot, autoscaler)?"
- Day-1: subir prometheus, grafana, container insights numa cluster existente

## Day-0 (decisões irreversíveis ou caras de mudar)

| Decisão | Opções | Recomendação default |
|---------|--------|----------------------|
| **SKU** | Automatic vs Standard | **Automatic** (managed cluster + best-practices defaults) salvo necessidade de control fino |
| **API server access** | Public, Private, API Server VNet Integration | **Private** ou VNet Integration para prod; Public OK em dev |
| **Network plugin** | Azure CNI (legacy), Azure CNI Overlay (recomendado), Kubenet (deprecated) | **Azure CNI Overlay** (best of both: pod IPs não consomem VNet space) |
| **Network policy** | None, Calico, Azure | **Azure Network Policy Manager** (managed) |
| **Identity** | Service Principal (legacy), Managed Identity, Workload Identity | **Workload Identity Federation** (OIDC) para workloads acessarem Azure resources |
| **Node pool architecture** | System + User pools separados | **Sim** — system pool taints `CriticalAddonsOnly=true:NoSchedule` |
| **Region + AZ** | Single AZ vs Multi-AZ | **Multi-AZ** sempre em prod |
| **Container Registry** | ACR own vs shared | **ACR shared** com RBAC pra reduzir custo |

## AKS Automatic vs Standard

| Aspecto | Automatic | Standard |
|---------|-----------|----------|
| Setup | 1-click; defaults Microsoft-hardened | Cada knob explícito |
| Kubernetes upgrades | Automático (Microsoft gerencia) | Manual ou auto-upgrade configurável |
| Node management | Microsoft-managed (BYO node pool ainda permitido) | Customer-managed |
| Networking | Azure CNI Overlay forçado | Qualquer |
| Custo overhead | $0.10/cluster/hora (uptime SLA 99.95%) | Free (sem SLA garantido) |
| **Use quando** | Time pequeno, sem expertise K8s, quer "just works" | Equipe SRE dedicada, requisitos custom (network plugin específico, etc.) |

> **Default rec**: AKS Automatic. Migra pra Standard se hit limit específico.

## Bicep skeleton — AKS Automatic

```bicep
param clusterName string = 'aks-acme-prod'
param location string = resourceGroup().location

resource aks 'Microsoft.ContainerService/managedClusters@2024-09-01' = {
  name: clusterName
  location: location
  sku: { name: 'Automatic', tier: 'Standard' }  // SKU Automatic
  identity: { type: 'SystemAssigned' }
  properties: {
    dnsPrefix: clusterName
    nodeResourceGroup: 'rg-${clusterName}-nodes'
    agentPoolProfiles: [
      {
        name: 'systempool'
        mode: 'System'
        count: 3
        vmSize: 'Standard_D4ds_v5'
        availabilityZones: [ '1', '2', '3' ]
        nodeTaints: [ 'CriticalAddonsOnly=true:NoSchedule' ]
      }
    ]
    networkProfile: {
      networkPlugin: 'azure'
      networkPluginMode: 'overlay'  // Azure CNI Overlay
      networkPolicy: 'azure'
      podCidr: '10.244.0.0/16'
    }
    apiServerAccessProfile: {
      enablePrivateCluster: true  // private API server
    }
    addonProfiles: {
      omsagent: {
        enabled: true
        config: { logAnalyticsWorkspaceResourceID: workspaceId }
      }
    }
  }
}
```

## Day-1 features (configurar pós-create)

### Ingress

| Opção | Quando |
|-------|--------|
| **NGINX Ingress** (open source) | Default seguro; ecossistema maduro; instalar via Helm |
| **Application Gateway Ingress Controller (AGIC)** | Já tem App Gateway no perímetro; WAF integration nativo |
| **Azure Front Door + NGINX** | Multi-region; global LB |

```bash
# NGINX via Helm
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace \
  --set controller.service.annotations."service\.beta\.kubernetes\.io/azure-load-balancer-internal"=true
```

### Observability

- **Container Insights** (AKS addon): logs + metrics agregados em Log Analytics
- **Managed Prometheus** (Azure Monitor managed service): scrape de Prometheus metrics
- **Managed Grafana** (Azure Managed Grafana): dashboards integrados com Prometheus/Log Analytics

Enable via Bicep (`addonProfiles.omsagent`) ou `az aks enable-addons`.

### Security baseline

| Control | Configuração |
|---------|--------------|
| **Image scanning** | Azure Defender for Containers (recomendado) |
| **Policy** | Azure Policy for AKS (built-in baseline: `Kubernetes cluster pod security baseline standards`) |
| **Network restriction** | Network Policy (Azure Network Policy Manager) negando ingress entre namespaces por default |
| **Secret management** | Azure Key Vault Provider for Secrets Store CSI Driver (não use K8s Secrets nativos pra prod) |
| **Workload Identity** | Federated credential entre Entra ID app/MI e K8s service account |

### Workload Identity Federation pattern

```yaml
# K8s service account anotada com client-id da User-assigned Managed Identity
apiVersion: v1
kind: ServiceAccount
metadata:
  name: workload-sa
  namespace: default
  annotations:
    azure.workload.identity/client-id: "<uami-client-id>"
```

```bash
# Federated credential na User-assigned Managed Identity (UAMI)
# (Alternativa: pra usar App Registration em vez de UAMI, troque por
#  `az ad app federated-credential create --id <app-object-id>` mantendo
#  mesmo subject/issuer/audiences. Escolha UMA das duas identities.)
az identity federated-credential create \
  --name "k8s-workload-fic" \
  --identity-name "<uami-name>" \
  --resource-group "<rg>" \
  --issuer "$(az aks show -g <rg> -n <cluster> --query oidcIssuerProfile.issuerUrl -o tsv)" \
  --subject "system:serviceaccount:default:workload-sa" \
  --audience api://AzureADTokenExchange
```

## Cost patterns

| Pattern | Economia | Quando |
|---------|----------|--------|
| **Spot node pools** | 60-90% | Workloads tolerantes a eviction (batch, dev/test) |
| **Cluster autoscaler** | Variable | Workloads sazonais — escala node pool conforme pod demand |
| **HPA (Horizontal Pod Autoscaler)** | N/A direto, mas otimiza utilização | Sempre habilitar pra deployments stateless |
| **VPA (Vertical Pod Autoscaler)** | Rightsize | Workloads com perfil de uso variável |
| **System pool dedicado** | Indireto | Evita user workload competir por recurso com kube-system |
| **Reservations em node VMs** | 30-72% | Pools com node count steady ≥ 75% |

## Integração com Power Platform / M365

Raro mas relevante quando:

- API custom hospedada em AKS é consumida por Power Apps (Canvas custom connector → API gateway → AKS service)
- Agente runtime auto-hospedado (Copilot Studio chamando backend AKS via API plugin)
- Workload de processamento batch (Logic App trigger → AKS Job → resultado em Service Bus → Power Automate)

Para estes casos, manter API gateway (APIM) na frente do AKS pra adicionar throttling, CORS, auth contra Entra. Ver `azure-integration-patterns` (APIM section).

## Refs

- [AKS overview](https://learn.microsoft.com/azure/aks/intro-kubernetes)
- [AKS Automatic](https://learn.microsoft.com/azure/aks/intro-aks-automatic)
- [Azure CNI Overlay](https://learn.microsoft.com/azure/aks/azure-cni-overlay)
- [Workload Identity](https://learn.microsoft.com/azure/aks/workload-identity-overview)
- Skill correlata: `azure-integration-patterns` (APIM gateway frente do AKS)
- Skill correlata: `azure-diagnostics-patterns` (troubleshoot AKS)
- Skill correlata: `azure-cost-patterns` (Spot pools, autoscaler)
- Port adaptado de [microsoft/azure-skills/skills/azure-kubernetes](https://github.com/microsoft/azure-skills/tree/main/skills/azure-kubernetes) (MIT)
