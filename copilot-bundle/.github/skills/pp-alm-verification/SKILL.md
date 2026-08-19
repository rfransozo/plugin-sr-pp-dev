---
name: pp-alm-verification
description: "Verificação de ALM antes do deploy — build e deploy dry-run, solution checker, validação de dependências e connection references, solution layering, plano de rollback, GitFlow/GitOps para Power Platform. É a fase de conferência: não executa o deploy, atesta que ele pode acontecer."
---

> Derivado de `skills/pp-alm-verification/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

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

Documentar incident no `./_LLM/reports/<date>.md` com root cause.

## Phase 5: PRD deploy

Igual UAT, mas:
- Add `--publisher-prefix-replacement` se changes affect prefix
- Communicate downtime window se applicable
- Monitor App Insights + plugin trace logs durante 30min pós-deploy

## ALM Accelerator for Power Platform (ALM-AP)

Legado: o ALM Accelerator do CoE Starter Kit foi deprecado. O caminho atual é Power Platform Pipelines ou ADO/GH Actions com `pac` — ver `pp-pipelines-patterns`. Mantido aqui só para quem ainda opera o acelerador.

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
- Test (E2E Playwright — ver `playwright-e2e-patterns`)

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

## Solution Layering

O Power Platform aplica **layers** sobrepondo customizações em ordem:

```
[Active Customization Layer]   ← user/maker edits no env
        ↓ override
[Unmanaged Solution Layer]     ← se solution unmanaged foi importada
        ↓ override
[Managed Solution Layer N]     ← managed solutions na ordem de import (N = mais recente)
        ↓ override
[Managed Solution Layer 1]
        ↓ override
[System Layer]                 ← out-of-the-box Microsoft components
```

Regras:
- Cada componente (form, view, workflow, web resource, etc.) tem **um layer ativo** — o topo da pilha
- **Active Customization Layer** sempre ganha — qualquer edit feito direto no env (não via solution import) cria entrada nesse layer e **trava o componente** dos layers debaixo
- Para ver layers de um componente: Solution → Component → "See solution layers"

### Conflicts no Active Customization Layer

Sintoma: você importa solution managed nova, deploy "OK", mas o form não atualiza.

Causa: alguém editou o form direto pelo Make Designer no env alvo → criou entrada no Active Layer → import managed posterior é **suprimido** por essa entrada.

Resolução:
1. **Identificar**: Solution → Default Solution → Component → "See solution layers" → buscar entrada "Active"
2. **Remover** active layer entry: `Remove-CrmActiveLayer -ComponentId <guid> -ComponentType <int>` (PowerShell + Microsoft.Xrm.Tooling) ou via UI "Remove active layer"
3. **Re-import** managed solution → agora o componente do top managed layer fica ativo

**Comando útil** (Plugin Registration Tool ou XrmToolBox tem GUI):
```powershell
# Listar componentes com active layer no env
Get-CrmActiveLayers -conn $conn -SolutionUniqueName <solution>
```

### Solution Segmentation

Solutions são **monolíticas por padrão** — adicionar entity inclui todos os fields/views/forms. Para diff/merge sãos, segmente:

| Estratégia | Quando |
|------------|--------|
| **Full entity** (default) | Entity nova exclusiva da feature |
| **Entity assets only** | Adicionar só novos fields/views numa entity OOB (account, contact) — preserva delivery do MS |
| **Per-form solution** | Equipe grande dividindo work em forms diferentes da mesma entity |
| **Helper solution** (env vars + connection refs apenas) | Cross-cutting infrastructure |

```bash
# Adicionar só campos novos a account (não a entity inteira)
pac solution add-component --solution-name FeatureX \
  --component-type 2 \
  --component <field-id> \
  --add-required-components false  # KEY: senão arrasta entity OOB completa
```

### Multi-Publisher

Cada solution tem 1 publisher (prefix). Para casos multi-team / ISV:

| Cenário | Estratégia |
|---------|------------|
| Cliente único, 1 team | 1 publisher, 1+ solutions feature |
| Cliente único, multi-team | 1 publisher por team (`acme_sales_*`, `acme_ops_*`) — evita name collision |
| ISV vendendo para cliente | Publisher do ISV (`isv_*`) **+** publisher do cliente (`acme_*`) — separação de IP |
| AppSource ISV | Publisher registrado, prefix unique aprovado pela MS |

**Anti-pattern**: usar `cr` (default) prefix em produção — colisão garantida com outros makers do tenant.

### Managed vs Unmanaged

| Layer | Quando |
|-------|--------|
| **Unmanaged** | DEV environment apenas — fonte de verdade para edits |
| **Managed** | UAT/PRD — install para distribuição; impede edição direta no env |
| **Both** | Anti-pattern — exporta unmanaged em PRD = deploy difícil de reverter |

**Hard rule**: PRD recebe **só managed**. Unmanaged em PRD permite edit direto via Make → ativa Customization Layer → quebra ALM.

### Patch solutions

Patch solution = delta sobre uma base. Use quando:
- Hotfix urgente sem rebase de toda solution
- Distribuir mudança incremental para muitos environments

Não abuse: patch solutions acumulam dependency chain. Prefira **cumulative releases** (re-pack solution inteira) quando possível.

```bash
# Criar patch a partir de base 1.0
pac solution clone --name AcmeBase --version 1.0 --target-solution-name AcmePatch_1_0_1

# Após edits, export como managed
pac solution export --name AcmePatch_1_0_1 --managed true --path ./out/AcmePatch.zip
```

## Anti-Patterns

- Skipping Phase 1 (Solution Checker) "pra ir mais rápido"
- Deploy direto em PRD sem UAT
- Sem backup pré-deploy (sem rollback)
- ALM-AP sem branch protection rules
- Solution checker errors marcados como "won't fix" sem justificativa documentada
- Pipeline sem approval gate em PRD
- Patch solutions abusados (preferir cumulative)
- Edit direto no Make Designer em env UAT/PRD (cria active layer; quebra ALM)
- Publisher `cr_` em produção
- Unmanaged solution em PRD
- Solution monolítica que arrasta entity OOB completa via `add-required-components true`
