---
name: pp-alm-verification
description: ALM verification multi-phase para Power Platform — pre-commit checks (solution checker), build, deploy dry-run, smoke tests, ALM Accelerator for Power Platform.
origin: Plugin Sr PP Dev
---

# PP ALM Verification

Pipeline de verificação ALM para garantir que solutions promovidas DEV → UAT → PRD não causam outage.

## When to Use

- Antes de cada deploy de solution
- Antes de merge de PR que toca solution package
- Validação de pipeline em ADO/GitHub
- Setup do ALM Accelerator for Power Platform (ALM-AP)

## Phase 1: Pre-commit checks

```bash
# 1. Lint solution package
pac solution check --path ./out/Acme.zip
# Generates SARIF report; review CRITICAL/HIGH

# 2. Validate manifest
test -f ./solution/Other/Solution.xml || (echo "Solution.xml missing"; exit 1)

# 3. Detect early-bound classes drift
pac modelbuilder build --solutionName Acme --output ./Generated --refresh-types
git diff --exit-code ./Generated  # fail if uncommitted changes
```

Severities:
- **High** = blocking
- **Medium** = warning (require justification)
- **Low** = informational

## Phase 2: Build

```bash
# Pack solution
pac solution pack --folder ./solution --zipfile ./out/Acme.zip

# C# plugins
dotnet build ./src/Acme.Plugins/Acme.Plugins.csproj --configuration Release

# PCF
cd ./src/AcmePcf && npm run build

# SPFx (if applicable)
cd ./spfx && gulp bundle --ship && gulp package-solution --ship
```

## Phase 3: Deploy dry-run

Em ambiente UAT (mirror de PRD):

```bash
# Backup current solution version
pac solution export --name Acme --managed true --path ./backup/Acme_pre.zip

# Import new with --skip-dependency-check
pac solution import --path ./out/Acme_managed.zip \
  --activate-plugins \
  --force-overwrite \
  --skip-dependency-check
```

Smoke tests:
- Open Canvas app — abre? loads em <5s?
- Open MDA form — render correto?
- Run flow manually — execução succeeds?
- Check connection references — todas verdes?

## Phase 4: Rollback plan

Se UAT smoke falhar:

```bash
pac solution import --path ./backup/Acme_pre.zip \
  --activate-plugins \
  --force-overwrite
```

Documentar incident no `./reports/<date>.md` com root cause.

## Phase 5: PRD deploy

Igual UAT, mas:
- Add `--publisher-prefix-replacement` se changes affect prefix
- Communicate downtime window se applicable
- Monitor App Insights + plugin trace logs durante 30min pós-deploy

## ALM Accelerator for Power Platform (ALM-AP)

Tooling oficial Microsoft (CoE Starter Kit) para automação ALM.

Setup:
1. Install CoE Starter Kit em env de Governance
2. Install ALM-AP component
3. Configure Azure DevOps connection
4. Provision pipelines per environment

ALM-AP automates:
- Solution export (commit to Git)
- Solution import (UAT → PRD)
- Approval gates
- Solution checker
- Test (Test Engine integration)

Pipelines geradas:
- `solution-source` (export DEV → Git)
- `solution-deploy-uat` (Git → UAT)
- `solution-deploy-prd` (Git → PRD com approval)

## GitOps + GitFlow

| Branch | Env |
|--------|-----|
| `feature/*` | DEV personal env |
| `develop` | DEV shared |
| `release/*` | UAT |
| `main` | PRD |

Cada merge dispara pipeline correspondente.

## Anti-Patterns

- Skipping Phase 1 (Solution Checker) "pra ir mais rápido"
- Deploy direto em PRD sem UAT
- Sem backup pré-deploy (sem rollback)
- ALM-AP sem branch protection rules
- Solution checker errors marcados como "won't fix" sem justificativa documentada
- Pipeline sem approval gate em PRD
- Patch solutions abusados (preferir cumulative)
