---
name: azure-compliance-azqr
description: Compliance e security audit Azure via azqr (Azure Quick Review) + Key Vault expiration checks. Cobre assessment automático de melhores práticas, identificação de resources órfãos, audit de keys/secrets/certificates expirados ou sem expiration date. Output em markdown/JSON/CSV pra consumo por pp-security-reviewer.
---

> Derivado de `skills/azure-compliance-azqr/SKILL.md` (harness Claude Code). origin: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — port adaptado

# Azure Compliance & Security Audit via azqr

## Quando usar

- Auditoria periódica (mensal/trimestral) de subscription/RG pra detectar drift de compliance
- Pré-deploy: validar baseline antes de promover ambiente
- Post-incident: scan rápido pra ver se o issue causou misconfig em outros resources
- "Quais secrets/certificates do meu Key Vault estão expirando nos próximos 30 dias?"
- "Tem resource órfão (storage account vazio, public IP sem associação) custando dinheiro?"
- "Meu tenant atende WAF Security pillar?"

## azqr — instalação e setup

[Azure Quick Review (`azqr`)](https://github.com/Azure/azqr) é uma CLI OSS da Microsoft que scaneia resources Azure contra um conjunto de regras WAF-aligned + best practices.

### Install

```bash
# Linux/Mac (homebrew)
brew install azqr

# Windows (winget)
winget install Azure.azqr

# Manual download (binário standalone)
curl -L https://github.com/Azure/azqr/releases/latest/download/azqr-linux-amd64 -o azqr
chmod +x azqr && sudo mv azqr /usr/local/bin/
```

### Pré-requisitos

- `az login` (azqr usa token do Azure CLI)
- Role `Reader` na subscription (ou RG específico)
- Para Key Vault scan: `Key Vault Reader` no vault

## Comandos básicos

```bash
# Scan completo de uma subscription
azqr scan -s <subscription-id>

# Scan limitado a um RG
azqr scan -s <subscription-id> -g <resource-group>

# Output em formato específico
azqr scan -s <sub-id> --format json   # ou csv, markdown
azqr scan -s <sub-id> --output report.json

# Scan paralelo (mais rápido em subs grandes)
azqr scan -s <sub-id> --concurrency 10
```

### Output structure

`azqr` produz um relatório com:

| Coluna | Descrição |
|--------|-----------|
| `Resource` | Path do resource scaneado |
| `Category` | WAF pillar (Reliability, Security, Cost, OperationalExcellence, PerformanceEfficiency) |
| `Recommendation` | Texto da regra violada |
| `Severity` | Critical, High, Medium, Low |
| `LearnMore` | Link Microsoft Learn pra remediação |

## Categorias cobertas

| Categoria | Exemplos de checks |
|-----------|---------------------|
| **Reliability** | SLA, geo-redundancy, backup config, availability zones |
| **Security** | HTTPS-only, MI vs SP, network restrictions, encryption at rest, RBAC vs Access Policies |
| **Cost** | Orphaned resources, unattached disks, idle VMs, SKU rightsizing |
| **OperationalExcellence** | Tagging, diagnostic settings, monitor alerts |
| **PerformanceEfficiency** | Sizing, caching, throughput tier |

## Key Vault expiration audit

Pra checar expiração de keys/secrets/certificates (não coberto direto pelo `azqr`):

```bash
KV="acme-kv-prod"

# Secrets expirando em ≤ 30 dias
az keyvault secret list --vault-name "$KV" --query "[?attributes.expires!=null && attributes.expires<'$(date -u -d '+30 days' +%Y-%m-%dT%H:%M:%SZ)'].{name:name, expires:attributes.expires}" -o table

# Certificates sem expiration date (anti-pattern — todo certificate deveria ter)
az keyvault certificate list --vault-name "$KV" --query "[?attributes.expires==null].name" -o tsv

# Keys expirando em ≤ 30 dias
az keyvault key list --vault-name "$KV" --query "[?attributes.expires!=null && attributes.expires<'$(date -u -d '+30 days' +%Y-%m-%dT%H:%M:%SZ)'].{name:name, expires:attributes.expires}" -o table
```

> **Pattern**: rodar esse check em pipeline CI/CD weekly + alertar via Logic App / Teams webhook quando encontrar items.

## Integração com pp-security-reviewer

O `pp-security-reviewer` (agent canônico de security review) consulta esta skill pra:

1. Após `gh pr` review, se PR toca Bicep/Terraform com `Microsoft.KeyVault` ou role assignments → sugerir rodar `azqr` no RG-alvo antes do merge
2. Quando intake P9 menciona "audit de compliance" → orientar usuário a executar `azqr scan` localmente + colar output pra análise estruturada
3. Post-deploy de ambiente novo → checklist inclui `azqr scan -s <sub> -g <new-rg>` como gate

## Workflow recomendado

1. **Define scope**: subscription completa ou RG específico
2. **Run scan**: `azqr scan -s <sub> -g <rg> --format markdown -o azqr-report.md`
3. **Classify findings**: filtrar por `Severity` (Critical primeiro)
4. **Remediate**:
   - Critical → fix imediato (ex: storage account público)
   - High → ticket no tracker (Sprint próxima)
   - Medium/Low → backlog
5. **Re-scan**: confirmar fix
6. **Re-run weekly/monthly**: detectar drift

## Anti-patterns

- **Rodar `azqr` sem `--format`** e tentar parsear stdout — usa tabela ANSI, frágil
- **Ignorar Medium/Low** — drift acumula; weekly scan + small batch de fixes é mais sustentável
- **Scan em produção sem RBAC mínimo** — `Reader` é suficiente; não dê `Contributor` pra `azqr` user
- **Esquecer Key Vault expiration** — `azqr` cobre config mas não certificate expiration dates

## Refs

- [Azure Quick Review (azqr) repo](https://github.com/Azure/azqr)
- [Azure WAF (Well-Architected Framework)](https://learn.microsoft.com/azure/well-architected/)
- Skill correlata: `azure-rbac-patterns` (least-privilege findings do `azqr`)
- Skill correlata: `secrets-management-patterns` (Key Vault hygiene)
- Agent correlato: `pp-security-reviewer` (consume `azqr` output)
- Port adaptado de [microsoft/azure-skills/skills/azure-compliance](https://github.com/microsoft/azure-skills/tree/main/skills/azure-compliance) (MIT)
