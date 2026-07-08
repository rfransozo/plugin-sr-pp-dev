---
name: coe-starter-kit-patterns
description: Center of Excellence (CoE) Starter Kit — Core, Governance, Innovation Backlog, ALM Accelerator. Templates Microsoft para governance dev em PP em escala.
---

> Derivado de `skills/coe-starter-kit-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# CoE Starter Kit Patterns

## What

Conjunto de soluções Microsoft para gerir Power Platform em escala enterprise. Open-source: https://aka.ms/CoEStarterKit

## Components

| Component | Função |
|-----------|--------|
| **Core** | Inventory de apps/flows/conexões/makers — single pane of glass |
| **Governance** | Compliance reports, archive policies, risk evaluation |
| **Nurture** | Welcome emails, training resources, Champions program |
| **Innovation Backlog** | Coleta + triagem de ideas dos makers |
| **ALM Accelerator** | Pipelines automatizados (deploy DEV→UAT→PRD) — destaque |
| **Theming** | Theme switcher centralizado para Canvas apps |

## Setup base

```
1. Provision env "CoE Production" (region BR)
2. Configure 3 cloud flow connections: Office 365, Power Platform Admin, Dataverse
3. Run "CoE Setup Wizard" canvas app
4. Set tenant settings:
   - Audit log retention: 30+ dias
   - Power Platform service admin role para SP que coleta data
5. Schedule sync flows (daily inventory pull)
```

## Inventory dashboards (Power BI)

CoE inclui Power BI .pbix com:
- Apps overview (top makers, environments)
- Flow run history + failures
- Connectors usage (premium vs standard)
- Maker leaderboard
- Risk/compliance score

Refresh diário via gateway.

## Governance Modules

### App Auditing

Auto-flagga apps inativos (> 90 dias sem use), apps de ex-employees, apps com premium connectors sem licença assigned.

### Archive policies

Auto-archive apps inativos:
- Email maker
- Wait 30 dias
- Disable
- Wait 30 dias
- Delete

### Risk evaluation

Score per app/flow:
- Sensitivity dos connectors
- Volume de users
- Critical business process
- Compliance flags (premium sem licença, DLP violation)

## Innovation Backlog

Form em Canvas onde makers/business user submetem ideas:
- Approval workflow (Sponsor → Architect)
- Triage por value vs effort
- Convert para project se aprovado

Use para:
- Capturar shadow IT antes de virar problema
- Pipeline de demand para time PP

## ALM Accelerator (ALM-AP)

Componente principal para devs sêniors. Setup:

1. Install CoE Core
2. Install ALM-AP component
3. Configure Azure DevOps connection (or GitHub)
4. Provision per-environment pipelines via wizard
5. Onboard makers: register Maker → Branch → ADO project mapping

ALM-AP gera pipelines:
- `commit-from-DEV` (export solution → commit em branch)
- `validate-PR` (build + checker em PR)
- `deploy-to-UAT` (após PR merge → UAT)
- `deploy-to-PRD` (após approval gate)

Custom pipelines via "Pipeline Templates" canvas.

## Champions program

Identificar makers de alto desempenho:
- Trainings personalizados
- Early access a previews
- Recognition program
- Feedback loop com Microsoft

## Tenant settings recommendations

```
Power Platform admin center → Settings → Tenant settings:

✓ Allow guest sharing: NO
✓ Block trial environments: YES (use approved process)
✓ Allow makers to create environments: NO
✓ Default DLP: at least 2 (Business / Non-Business / Blocked)
✓ Audit logs: enabled, 90+ days retention
✓ Service Principal access enabled
```

## Deployment

CoE é grande (10+ solutions). Strategy:
1. Install em env separado "CoE-Production"
2. Não combine com env de aplicação
3. Install incremental (Core primeiro, depois adicionais)
4. Backup regular do CoE env (CMT export)

## Updates

Microsoft publica releases mensais. Update strategy:
- Test em CoE-DEV antes de CoE-Production
- Read changelog (breaking changes raros mas existem)
- Backup pré-update

## Anti-Patterns

- Instalar CoE em env de aplicação (mistura)
- ALM Accelerator sem branch protection (PRs viram bagunça)
- Skip Setup Wizard (settings ficam erradas)
- CoE owner = personal account (knife-edge — pessoa sai = caos)
- Inventory sync schedule menor que diário (overhead)
- Innovation Backlog sem triage process (fila infinita)
