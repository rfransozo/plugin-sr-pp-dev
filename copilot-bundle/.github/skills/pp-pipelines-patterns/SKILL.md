---
name: pp-pipelines-patterns
description: PP-native Pipelines — host environment, deployment stages, approvals, validations, custom steps via inputs/outputs. PP Pipelines vs Azure DevOps trade-offs.
---

> Derivado de `skills/pp-pipelines-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PP-native Pipelines Patterns

## What

Pipelines nativos do Power Platform (lançado 2023). Alternativa ao Azure DevOps Pipelines + GitHub Actions para teams que querem ALM dentro do PP admin center.

## Managed Environments (pré-requisito)

Os **environments alvo** de PP Pipelines são (e em 2026 tendem a ser **enforced** como) **Managed Environments**. Managed Environment habilita os controles de governança que o pipeline assume:

- **Solution checker enforcement** no deploy (bloqueia import com issues críticos).
- **Sharing limits** (limita over-sharing de Canvas apps), **maker welcome content**, **usage insights / weekly digest**.
- **IP firewall / cookie binding**, **data policies** por environment.
- Habilite via PP admin center → Environment → Managed Environment (requer licença Premium/per-user no env).

Cross-ref governança: `pp-governance-dlp-patterns` (Managed Environments + DLP por env).

## Setup

### Host environment

Cria-se um **environment dedicado** para hospedar metadata dos pipelines (não confundir com os env target).

```
Power Platform admin center → New environment → Type: Production → Habilita Dataverse
```

Aplica solução "Microsoft.PowerPlatform.Pipelines" automaticamente.

### Stages

Em PP admin center → Pipelines → New pipeline:

```
Pipeline: AcmeDeployment
Source environment: acme-dev (DEV)
Stages:
  1. UAT (target: acme-uat)
     - Pre-deployment: validation steps
     - Approvers: tech lead + QA
     - Post-deployment: smoke tests via Power Automate
  2. PRD (target: acme-prd)
     - Pre-deployment: solution checker
     - Approvers: product owner + tech lead
     - Post-deployment: notification
```

## PP Pipelines vs Azure DevOps Pipelines vs GitHub Actions

| | PP Pipelines | Azure DevOps | GitHub Actions |
|---|--------------|--------------|----------------|
| Onde vive | PP admin center | ADO Project | GitHub repo |
| Setup | UI low-code | YAML em repo | YAML em repo |
| Audit | Within PP | ADO + Azure AD | GitHub audit log |
| Custom steps | PP Cloud Flow (limited) | YAML script + tasks | YAML script + actions |
| Source control | Não nativo (PP é fonte) | Repo external | Repo é fonte |
| Cost | Incluído PP licensing | Incluído ADO | Incluído GitHub |
| Best for | PP-only teams, low-code | Teams já em ADO | Teams já em GitHub |

**Regra geral**: se cliente já tem ADO/GitHub com discipline, mantenha. PP Pipelines vale para quem está partindo do zero.

## Pre-deployment validations

Validations são **Cloud Flows** que rodam antes do deploy. Inputs/outputs definidos no flow → expostos no UI da pipeline.

Flow trigger: "When an action is performed (Power Platform Pipelines)"

Inputs típicos:
- Source env URL
- Target env URL
- Solution name

Lógica:
- Run solution checker
- Validate DLP compatibility
- Check connection references availability
- Notify Slack/Teams

Output: `result` (boolean) + `message` (string). Pipeline para se `result=false`.

## Custom steps (post-deployment)

Mesmo padrão. Common use cases:
- Post deployment success em canal Teams
- Update tracker (work-tracker-engineer)
- Run E2E tests via Playwright (`npx playwright test`)

## Migration path ADO → PP Pipelines

Não existe migration tool oficial. Strategy:
1. Identifique pipelines simples (lift-and-shift)
2. Recrie em PP Pipelines (custom steps as Power Automate)
3. Mantenha pipelines complexos (deploy de Functions, Bicep) em ADO/GH
4. PP Pipelines invoca ADO via webhook quando necessário (hybrid)

## Anti-Patterns

- Tentar replicar pipeline ADO complexo em PP Pipelines (low-code não comporta)
- Sem approver em PRD stage
- Validations sem fail-fast (deploy continua mesmo com checker red)
- Host environment compartilhado com env de aplicação (separar)
- Não testar pipeline em env sandbox antes de PRD
