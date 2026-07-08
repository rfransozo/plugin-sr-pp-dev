---
name: pp-licensing-cost-patterns
description: Licensing + cost estimation para Power Platform + Azure — license types, connector tiers, AI capacity, Azure consumption, otimização de custo. Usado pelo pp-architect no PRD.
---

> Derivado de `skills/pp-licensing-cost-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PP Licensing & Cost Patterns

> **Atenção**: preços são referência (USD, sujeitos a mudança). Sempre validar em https://powerapps.microsoft.com/pricing e https://azure.microsoft.com/pricing/calculator.

## Power Platform licenses

### Power Apps

| SKU | Preço (USD/user/mês) | Inclui |
|-----|----------------------|--------|
| Per User Plan | $20 | Ilimitado apps; premium connectors; Dataverse |
| Per App Plan | $5 | 1 app por user (até 2 apps); premium connectors; Dataverse |
| Pay-as-you-go | $10/active user/app/mês | Cobra apenas active users por app (max $20/user/app); requer Azure subscription |

### Power Automate

| SKU | Preço (USD/user/mês) | Inclui |
|-----|----------------------|--------|
| Per User Plan | $15 | Ilimitado cloud flows; premium connectors |
| Per User w/ attended RPA | $40 | Per User + Power Automate Desktop attended |
| Per Process Plan | $150/process/mês | Unattended RPA + ilimitado users |
| Hosted Process | $215/process/mês | Per Process + Microsoft hosted machines |

### Copilot Studio

| SKU | Preço |
|-----|-------|
| Tenant capacity | $200/mês = 25K messages |
| Add-on | $1500/mês = 50K messages |

### Power Pages

| SKU | Preço (USD/mês) |
|-----|-----------------|
| Authenticated user | $200 / 100 users |
| Anonymous user | $75 / 100 users |
| Pay-as-you-go | $0.30 anonymous / $0.20 authenticated visit |

### AI Builder

| SKU | Preço (USD/mês) | Crédits |
|-----|-----------------|---------|
| Add-on | $500 | 1M credits/mês |

Custos típicos:
- Form Processing: ~3 credits/page
- Predict: ~1 credit/row
- Sentiment / Classify: ~1 credit/text
- Custom training: 1000+ credits one-time

### Dataverse capacity

Inclui no plano Per User. Add-on:
- Database: $40/GB/mês
- File: $2/GB/mês
- Log: $10/GB/mês

## Azure services (referência BR South)

### Functions Consumption

- $0.20 per 1M execuções
- $0.000016 per GB-second

### Azure OpenAI (referência)

| Modelo | Input (USD/M tokens) | Output (USD/M tokens) |
|--------|----------------------|------------------------|
| GPT-4o | $2.50 | $10.00 |
| GPT-4o-mini | $0.15 | $0.60 |
| text-embedding-3-large | $0.13 | n/a |

### Azure AI Search

| Tier | Preço (USD/mês) | Inclui |
|------|-----------------|--------|
| Basic | $75 | 2GB, 1 unit |
| Standard S1 | $250 | 25GB, 1 SU |
| Standard S2 | $1000 | 100GB |

### Service Bus Standard

- $10/M ops + base $0.05/hr per namespace

### Key Vault

- $0.03 / 10K operations

### App Insights

- $2.30/GB ingested (with sampling) — typical app: $50-200/mês

## Cost estimation template (PRD inline)

```markdown
## Licenciamento e Custos (estimativa mensal)

| Componente | Tipo | Quantidade | Unidade | Custo unit (USD) | Custo total (USD) |
|------------|------|------------|---------|------------------|-------------------|
| Power Apps Premium | Per User | 40 users | mês | $20 | $800 |
| Power Automate Premium | Per User | 5 makers | mês | $15 | $75 |
| AI Builder credits | Capacity | 1 add-on | mês | $500 | $500 |
| Azure Function Consumption | execuções | 1M execs | mês | $0.20 | $0.20 |
| Azure OpenAI GPT-4o input | tokens | 10M tokens | mês | $2.50/M | $25 |
| Azure OpenAI GPT-4o output | tokens | 2M tokens | mês | $10/M | $20 |
| AI Search Standard S1 | tier | 1 SU | mês | $250 | $250 |
| Key Vault Standard | operations | 100K ops | mês | $0.03/10K | $0.30 |
| App Insights | ingested | 5GB | mês | $2.30/GB | $11.50 |
| **Total estimado USD** | | | | | **~$1682/mês** |
| **Total estimado BRL** (cotação 5.00) | | | | | **~R$ 8410/mês** |

**Premissas**: 40 usuários ativos, 1M cloud flow runs/mês, 100K LLM queries/mês, retenção logs 30 dias.
**Risco de variação**: ±30% (consumo Azure depende de uso real).
```

## Otimizações comuns

### Power Apps

- Per App em vez de Per User para users que tocam 1-2 apps
- Pay-as-you-go para apps com low usage (sazonal)
- Embedded em Teams (sem licença adicional para Teams users)

### Power Automate

- Cloud flow nativo Microsoft 365 (Standard) em vez de Premium quando possível
- Child flows compartilhados (uma licença Owner)
- Pay-as-you-go para flows sazonais

### Azure OpenAI

- GPT-4o-mini para tasks simples (classify, extract) — 16x mais barato
- Caching de respostas comuns (Redis)
- Streaming não cobra por output incremental (mesmo total tokens)

### AI Builder

- Use Custom Prompts em vez de retrain custom model (menor custo)
- Avaliar AI Prompts (PP-native) vs Foundry direto

### AI Search

- Basic tier para PoC; S1 para produção pequena
- Compress vector dimensions (3072 → 1536) com modelo embedding menor

### Azure Functions

- Consumption tier para spike traffic; Premium para always-on baixa-latência
- Right-size memory (default 512MB, monitor + ajustar)

## Anti-Patterns

- Per User Plan para users que usam 1 app só (use Per App)
- Sem monitoring de AI capacity (esgota mid-month)
- AI Search Standard tier em PoC (use Basic)
- App Insights sem sampling em high-traffic
- KV ops contadas em loop (cache secrets em-memória)
- Ignorar diferenças de pricing entre regiões (Brazil South pode ser ~10-15% mais caro)
- Sem alertas de cost spike (surpresa no fim do mês)
