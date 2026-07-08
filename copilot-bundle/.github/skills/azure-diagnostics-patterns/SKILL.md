---
name: azure-diagnostics-patterns
description: Troubleshooting flow estruturado pra issues Azure em produção — symptom → Resource Health → Activity Log → Diagnostic Settings → KQL query. Cobre patterns comuns (Function throttled, Logic App stuck, APIM 5xx, AKS pod CrashLoopBackOff, Service Bus message lock lost, App Service deployment failure).
---

> Derivado de `skills/azure-diagnostics-patterns/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Azure Diagnostics Patterns

## Quando usar

- "Minha Function está lenta, qual o root cause?"
- "Logic App falhou — tem erro no run history, mas não entendi"
- "APIM retornando 5xx esporádicos"
- "Pod AKS em CrashLoopBackOff, mas logs estão vazios"
- "Service Bus listener parou de receber mensagens"
- "Deploy App Service falhou silenciosamente — `az webapp deployment` retornou OK mas app não responde"
- Post-incident: documentar root cause via KQL + Resource Health timeline

## Fluxo de diagnóstico canônico

```
1. Identificar symptom
   ↓
2. Resource Health (mcp__azure__resourcehealth)
   ↓ healthy?
3. Activity Log (control plane events: deployments, scale, restart)
   ↓
4. Diagnostic Settings (data plane logs: HTTP, app logs, dependencies)
   ↓
5. KQL query em Log Analytics (App Insights / AKS Container Insights / etc.)
   ↓
6. Root cause + remediação
```

## Step 1 — Identificar symptom

Categorize o issue:

| Sintoma | Service típico | Próximo step |
|---------|----------------|--------------|
| 5xx HTTP | App Service, Function, APIM, Container App | Resource Health → Diagnostic Settings (`AppServiceHTTPLogs` ou `ApiManagementGatewayLogs`) |
| Latência alta | Qualquer | App Insights (`requests`, `dependencies`) |
| Timeout | Function, Logic App, AKS pod | Logs + execution duration vs configured timeout |
| Exception | Função/app | App Insights (`exceptions`) |
| Mensagem stuck em queue | Service Bus, Storage Queue | Dead-letter inspection + lock duration |
| Pod CrashLoopBackOff | AKS | `kubectl describe pod`, Container Insights logs |
| Cold start lento | Function consumption, Container App | App Insights cold-start metric, preheat options |
| Deployment falhou | App Service, Function, AKS | `az webapp deployment list-runtime-tag` + `az webapp log tail` |

## Step 2 — Resource Health

Verifica se Azure está reportando issues no resource. Sempre primeiro check — se Azure declarou unhealthy, não adianta debugar app code.

```bash
# Via Azure MCP
mcp__azure__resourcehealth get --resource-id <full-id>

# Via CLI
az rest --method GET \
  --uri "https://management.azure.com/<resource-id>/providers/Microsoft.ResourceHealth/availabilityStatuses/current?api-version=2022-10-01"
```

States possíveis: `Available`, `Unavailable`, `Degraded`, `Unknown`. Se `Unavailable` → check Service Health (region-wide issues).

## Step 3 — Activity Log

Eventos de control plane (deploy, scale, restart, config change, role assignment, secret rotation). Window de 90 dias.

```bash
# Últimos 7 dias de eventos no resource
az monitor activity-log list \
  --resource-id <full-id> \
  --start-time $(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ) \
  --query "[].{time:eventTimestamp, op:operationName.value, status:status.value, caller:caller}" \
  -o table
```

**Pattern típico**: error começou às 14:32 → Activity Log mostra `Microsoft.Web/sites/restart/action` às 14:30 (alguém clicou Restart no portal sem aviso).

## Step 4 — Diagnostic Settings (Data Plane Logs)

Diagnostic Settings precisam estar **habilitados** previamente — senão, sem logs. Verifique:

```bash
az monitor diagnostic-settings list --resource <full-id>
```

Se vazio → habilite (deveria estar no Bicep do app, mas frequentemente esquecido):

```bicep
resource diag 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'send-to-loganalytics'
  scope: functionApp
  properties: {
    workspaceId: workspace.id
    logs: [
      { category: 'FunctionAppLogs', enabled: true }
    ]
    metrics: [
      { category: 'AllMetrics', enabled: true }
    ]
  }
}
```

## Step 5 — KQL queries comuns

Veja também `appinsights-instrumentation-patterns` pra queries de telemetria de app.

### Function App — invocations failing

```kql
FunctionAppLogs
| where TimeGenerated > ago(1h)
| where Level == "Error"
| project TimeGenerated, FunctionName, Message
| order by TimeGenerated desc
| take 50
```

### APIM — 5xx by backend

```kql
ApiManagementGatewayLogs
| where TimeGenerated > ago(1h)
| where ResponseCode >= 500
| summarize count() by BackendUrl, ResponseCode
| order by count_ desc
```

### Logic App Standard — failed runs

```kql
LogicAppWorkflowRuntime
| where TimeGenerated > ago(24h)
| where Status == "Failed"
| project TimeGenerated, WorkflowName, RunId, Error
```

### AKS — pod restart count

```kql
KubePodInventory
| where TimeGenerated > ago(1h)
| summarize Restarts = max(PodRestartCount) by Name, Namespace
| where Restarts > 3
| order by Restarts desc
```

### Service Bus — dead-letter messages

Não tem log direto; use métrica `DeadletteredMessages`:

```bash
az monitor metrics list \
  --resource <sb-namespace-id> \
  --metric DeadletteredMessages \
  --interval PT5M \
  --output table
```

## Patterns conhecidos (sintoma → root cause + fix)

### Function throttled (HTTP 429 do Function)

- **Symptom**: `Microsoft.Web.Http.Throttle` no FunctionAppLogs; 429 esporádicos
- **Root cause**: Consumption plan tem limite de 200 instances; throughput excede
- **Fix**: Premium plan (Always Ready instances) ou App Service plan dedicado

### Logic App stuck em "Running"

- **Symptom**: Run aparece "Running" há horas, sem progresso
- **Root cause**: long-running action (ex: HTTP call sem timeout configurado, esperando indefinidamente)
- **Fix**: configurar `runTimeout` no settings.json (Logic App Standard) ou inspect action mais lenta no run history

### APIM 5xx intermitente

- **Symptom**: ResponseCode 500/502 random
- **Root cause comum**: backend rate-limited (5xx do upstream), backend health probe falhando, policy `<retry>` insuficiente
- **Fix**: APIM diagnostic — habilite `Errors` em backend → ver `ServiceError` field

### AKS pod CrashLoopBackOff

- **Symptom**: pod restart loop
- **Root cause comum**: liveness probe muito agressiva, OOMKilled (memory limit), config error
- **Fix**: `kubectl describe pod <name>` → seção `Last State` mostra OOMKilled ou exit code; ajuste `resources.limits.memory` ou debug app

### Service Bus message lock lost

- **Symptom**: `MessageLockLostException` no processor
- **Root cause**: app demora mais que `LockDuration` (default 30s) pra processar mensagem; lock expira antes de Complete
- **Fix**: aumentar `LockDuration` (max 5 min); ou implementar `RenewMessageLockAsync` (auto-renewal em SDKs modernos)

### App Service deployment failure silencioso

- **Symptom**: `az webapp deployment` OK; app não responde
- **Root cause comum**: app crash no startup; Startup Command errado; missing config (`APPSETTING_X`)
- **Fix**: `az webapp log tail` (live stream); verifique App Insights `traces` table

## Anti-patterns

- **Pular Resource Health** — gasta horas debugando app code quando Azure declarou region degraded
- **Confiar em "Last seen healthy" do portal** — refresh-cache de 60s; cheque por API
- **Logs do Diagnostic Settings não habilitados** — sem dados, sem diagnóstico
- **Activity Log ignorado** — frequentemente revela "alguém mexeu no portal há 5 min"

## Integração com agents

- `azure-integration-engineer`: chama essa skill quando task envolve troubleshoot Function/Logic App/Service Bus
- `pp-security-reviewer`: cross-reference Activity Log com diff de PR pra detectar mudanças não documentadas
- Quando spec-driven mode ativo (`spec_id` no input), test gate falha pode mandar pra esse flow pra root cause analysis

## Refs

- [Azure Monitor overview](https://learn.microsoft.com/azure/azure-monitor/overview)
- [KQL reference](https://learn.microsoft.com/azure/data-explorer/kusto/query/)
- [Resource Health](https://learn.microsoft.com/azure/service-health/resource-health-overview)
- Skill correlata: `appinsights-instrumentation-patterns` (app telemetry)
- Skill correlata: `azure-integration-patterns` (Function/Logic App config)
- Port adaptado de [microsoft/azure-skills/skills/azure-diagnostics](https://github.com/microsoft/azure-skills/tree/main/skills/azure-diagnostics) (MIT)
