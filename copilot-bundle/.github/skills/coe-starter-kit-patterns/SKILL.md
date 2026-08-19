---
name: coe-starter-kit-patterns
description: Governança de tenant Power Platform em escala — Power Platform Admin Center nativo (Inventory GA mar/2026, Usage, Monitor, Actions, Advisor) como caminho atual, e CoE Starter Kit como legado em modo brownfield (releases pararam em fev/2026, issues não são mais tratados desde abr/2026). Inclui rota de saída do Kit e o que sobreviveu sem equivalente nativo.
---

> Derivado de `skills/coe-starter-kit-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Governança de tenant em escala

## O que mudou

O **CoE Starter Kit não é mais mantido**: as releases mensais pararam em fev/2026 e a Microsoft comunicou em abr/2026 que issues do repositório não são mais tratados. As capacidades migraram para dentro do **Power Platform Admin Center (PPAC)**, agora produto suportado em vez de solution de exemplo.

Isso muda a recomendação padrão:

- **Tenant novo**: PPAC nativo. Não instale o Kit.
- **Tenant com o Kit rodando**: continua funcionando, mas é dívida. Migre por capacidade, não de uma vez.
- **Proposta comercial**: não venda "implantação do CoE Starter Kit" como entregável de governança em 2026.

## Caminho atual — PPAC nativo

| Capacidade | Onde | Substitui no Kit |
|---|---|---|
| **Inventory** (GA mar/2026) | PPAC → Resources | Os dashboards de inventário do Core |
| **Usage** | PPAC → Analytics | Relatórios de adoção do Power BI do Kit |
| **Monitor** | PPAC → Monitor | Telemetria que o Kit coletava por flow |
| **Actions** | PPAC → Actions | Os flows de housekeeping (notificar owner, arquivar) |
| **Advisor** | PPAC → Advisor | Recomendações que o Risk evaluation tentava dar |
| **Managed Environments** | PPAC → Environments | Sharing limits, weekly digest, solution checker enforcement |

**Advisor** é o que não tinha equivalente: recomendações acionáveis geradas pela própria plataforma (uso, segurança, licenciamento), sem depender de um pipeline de coleta que alguém precisa manter.

## O que o Kit fazia e ainda não tem equivalente nativo

Ser honesto sobre isso importa para decidir migração:

| Capacidade do Kit | Situação |
|---|---|
| **Innovation Backlog** | Sem equivalente. Ideação/priorização de apps vira processo próprio (Planner, ADO, ou app dedicada) |
| **Champions program** | Nunca foi produto — é processo. As templates de comunidade seguem úteis como referência |
| **ALM Accelerator (ALM-AP)** | **Deprecado.** O caminho é Power Platform Pipelines (nativo) ou ADO/GH Actions com `pac` — ver `pp-pipelines-patterns` e `azure-devops-pipelines-patterns` |
| **Customizações locais** do Kit | Se o time estendeu os flows, isso é código próprio; PPAC não migra automaticamente |

## Rota de saída (brownfield)

Migre por capacidade, verificando paridade antes de desligar cada peça:

1. **Inventário** — compare o inventário do PPAC com o do Kit por 1-2 ciclos; divergência quase sempre é ambiente que o Kit não varria ou conector novo
2. **Housekeeping** — reescreva os flows de notificação/arquivamento como Actions do PPAC; o gatilho e o público mudam
3. **DLP** — sempre foi PPAC + `Microsoft.PowerApps.Administration.PowerShell`; o Kit só orquestrava. Ver `pp-governance-dlp-patterns`
4. **ALM** — se ainda usa ALM Accelerator, essa é a peça mais urgente (deprecada, não só sem manutenção)
5. **Desligar o Kit** — só depois que nada depender dos flows dele. Manter instalado sem uso consome capacity e confunde auditoria

Não desinstale antes de ter paridade demonstrada: o Kit costuma ser a única fonte de histórico de inventário do tenant.

## Tenant settings

Independem do Kit e continuam valendo — configurados em PPAC ou via PowerShell de admin:

- Trial/developer environment creation restrito a quem deve
- Sharing limits em Managed Environments (evita "compartilhado com toda a organização")
- Solution checker enforcement em import
- Data policies por grupo de ambiente, não uma global só
- Weekly digest para donos de ambiente

## Anti-Patterns

- **Instalar o CoE Starter Kit em tenant novo em 2026** — adota dívida no dia 1
- **Vender implantação do Kit como entregável de governança** — o cliente compra algo sem manutenção
- **Continuar no ALM Accelerator** — deprecado; migre para Pipelines ou ADO/GH
- **Desinstalar o Kit antes de ter paridade** no PPAC — perde histórico de inventário
- Rodar o Kit no mesmo ambiente das apps de negócio (sempre foi ambiente dedicado de governança)
- Tratar governança como instalação de ferramenta em vez de processo — Champions e Innovation Backlog nunca foram software
- Confiar em inventário do Kit desatualizado para decisão de licenciamento

## Referência

- DLP, connector classification e checklist de tenant: `pp-governance-dlp-patterns`
- ALM e promoção entre ambientes: `pp-pipelines-patterns`, `azure-devops-pipelines-patterns`, `pp-alm-verification`
- Custo e licenciamento: `pp-licensing-cost-patterns`
- Agent que opera isso: `pp-alm-engineer`
