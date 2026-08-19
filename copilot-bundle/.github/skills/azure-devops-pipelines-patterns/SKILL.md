---
name: azure-devops-pipelines-patterns
description: Azure DevOps Pipeline YAML best practices — estrutura (stages/jobs/steps), triggers e path filters, build perf (cache, agent pools), testing (publish results, coverage), security (Key Vault, managed identity, approval gates), deployment strategies (blue-green, canary), templates reusáveis, monitoring, anti-patterns.
---

> Derivado de `skills/azure-devops-pipelines-patterns/SKILL.md` (harness Claude Code). origin: awesome-copilot (MIT, github/awesome-copilot)

# Azure DevOps Pipelines Patterns

> **Origem**: portado de [github/awesome-copilot — azure-devops-pipelines](https://github.com/github/awesome-copilot/blob/main/instructions/azure-devops-pipelines.instructions.md) (MIT). Adaptado para formato `SKILL.md` do plugin; conteúdo técnico preservado.

## When to Activate

- Build/review de `azure-pipelines.yml` ou `*.pipeline.yml`
- Setup inicial de pipeline para Power Platform solution / .NET / Node
- Decisão entre stages (sequencial vs paralelo) e templates reusáveis
- Hardening de pipeline em PRD (approval gates, secret management)
- Migração de classic pipeline → YAML

## General Guidelines

- YAML com indent **2 espaços** consistente
- `name` + `displayName` em stages, jobs, steps (visualização clara em runs)
- Implement error handling + conditional execution (`condition:`)
- Variables e parameters para reusabilidade entre envs
- Princípio de **least privilege** em service connections / permissions
- Logging + diagnostics generosos para troubleshooting

## Pipeline Structure

```yaml
trigger:
  branches: { include: [main, develop] }
  paths: { exclude: [docs/*, README.md] }

variables:
  - group: shared-variables
  - name: buildConfiguration
    value: 'Release'

stages:
  - stage: Build
    displayName: 'Build and Test'
    jobs:
      - job: Build
        displayName: 'Build Application'
        pool: { vmImage: 'ubuntu-22.04' }  # Pinado em PRD; ubuntu-latest aceitável só em dev/spike
        steps:
          - task: UseDotNet@2
            inputs: { version: '8.x' }
          - task: DotNetCoreCLI@2
            inputs:
              command: 'restore'
              projects: '**/*.csproj'
          - task: DotNetCoreCLI@2
            inputs:
              command: 'build'
              projects: '**/*.csproj'
              arguments: '--configuration $(buildConfiguration) --no-restore'

  - stage: Deploy
    dependsOn: Build
    condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/main'))
    jobs:
      - deployment: DeployToStaging
        environment: 'staging'
        strategy:
          runOnce:
            deploy:
              steps:
                - task: AzureWebApp@1
                  inputs:
                    azureSubscription: 'staging-service-connection'
                    appType: 'webApp'
                    appName: 'myapp-staging'
                    package: '$(Pipeline.Workspace)/drop/**/*.zip'
```

Princípios:
- **Stages** para visualização e gates (Build → Test → Deploy_UAT → Deploy_PRD)
- **Jobs** dentro de stage para paralelismo (matrix builds, multi-platform)
- **Steps** dentro de job para a sequência de tasks
- Templates para padrões reutilizáveis (não copiar/colar entre pipelines)
- Pipeline files focados — split monolítico em múltiplos arquivos

## Build Best Practices

- **Agent pool versions específicas** (`ubuntu-22.04` não `ubuntu-latest` em PRD — consistência)
- **Cache de dependências** (npm, NuGet, Maven, pip): -50-90% build time
  ```yaml
  - task: Cache@2
    inputs:
      key: 'npm | "$(Agent.OS)" | package-lock.json'
      path: ~/.npm
  ```
- **Artifact management**: nomes descritivos, retention policy ajustado (não default infinito)
- **Build variables** para version/metadata (`$(Build.BuildId)`, `$(Build.SourceVersion)`)
- **Quality gates**: lint, unit tests, security scans **antes** de produzir artifact
- Builds reproducíveis: env-independent (sem deps de máquina específica)

## Testing Integration

- Unit tests no build stage
- Publish em formato standard (JUnit, VSTest, NUnit):
  ```yaml
  - task: PublishTestResults@2
    inputs:
      testResultsFormat: 'JUnit'
      testResultsFiles: '**/test-results.xml'
  ```
- Coverage reporting + quality gates (fail se < threshold):
  ```yaml
  - task: PublishCodeCoverageResults@2
    inputs:
      summaryFileLocation: 'coverage/cobertura-coverage.xml'
  ```
- Integration + E2E em stages apropriados (não no build job se for caro)
- **Test impact analysis** (TIA) quando disponível — só roda tests afetados pelo diff
- **Fail fast** em test failure (não continuar build até deploy se test passou amarelo)

## Security

### Secret management

- **Azure Key Vault** para sensitive config:
  ```yaml
  - task: AzureKeyVault@2
    inputs:
      azureSubscription: 'prod-conn'
      KeyVaultName: 'myvault'
      SecretsFilter: 'apiKey,connectionString'
  ```
- **Variable groups** linkadas a Key Vault — secrets nunca em YAML
- **Service connections** com permissão mínima (não usar conexão admin para deploy de feature)
- **Security scans**: dependency vulnerabilities + static analysis em build stage
- **Approval gates** em deploy para PRD — environments com required approvers
- **Managed identity** > service principal quando possível

### Approval gates

```yaml
- stage: Deploy_PRD
  dependsOn: Deploy_UAT
  jobs:
    - deployment: DeployPRD
      environment: 'production'   # configurar approvers no portal Environment
      strategy:
        runOnce:
          deploy:
            steps: [...]
```

Configure approvers + check policies em Azure DevOps → Environments → Approvals & checks.

## Deployment Strategies

- **Promotion**: dev → staging → production (não pular envs)
- **Deployment jobs** com `environment` targeting — tracking + history per env
- **Blue-green**: 2 slots; swap on success
- **Canary**: % gradual de traffic (Azure Traffic Manager / Front Door rules)
- **Rollback mechanisms** + **health checks** explícitos
- **IaC** (ARM/Bicep/Terraform) para consistência entre envs
- **Configuration management per env** — env-specific config injected at deploy, não hardcoded

## Variable and Parameter Management

| Pattern | Quando |
|---------|--------|
| **Variable groups** | Config compartilhada entre múltiplos pipelines |
| **Runtime parameters** | Flexibilidade na execução manual (`parameters` no YAML root) |
| **Conditional variables** | Diferenciação por branch/env (`${{ if eq(variables['Build.SourceBranch'], 'refs/heads/main') }}`) |
| **Variable secrets** | `isSecret: true`; nunca echo em log |
| **Variable templates** | Lógica complexa em arquivo separado |

Documente o propósito + valores esperados de cada variable. Não use nomes genéricos (`var1`, `value`).

## Performance Optimization

- **Parallel jobs** + **matrix strategies** quando aplicável
- **Caching** apropriado (descrito acima)
- **Shallow clone** (`fetchDepth: 1`) quando histórico full não é necessário
- **Multi-stage Docker builds** + layer caching
- Monitor pipeline analytics → identifica bottlenecks
- Resource triggers eficientes (não trigger geral em commit qualquer)

## Monitoring and Observability

- Logs comprehensive (não suprimir output em PRD)
- Azure Monitor + Application Insights para deployment tracking
- Notification strategies (Teams/email) para falhas e sucessos críticos
- Health checks pós-deploy + automated rollback triggers
- Pipeline analytics: duration trends, flaky tests, failed-stage frequency

## Templates and Reusability

| Template type | Uso |
|---------------|-----|
| **Pipeline templates** | Padrões de pipeline completos (extends) |
| **Stage templates** | Stage reutilizável (build, deploy) |
| **Job templates** | Job comum (test runner) |
| **Step templates** | Sequência de tasks (publish + cleanup) |
| **Variable templates** | Lógica complexa de variáveis |

```yaml
# templates/build.yml
parameters:
  - name: buildConfig
    type: string
    default: 'Release'

steps:
  - task: DotNetCoreCLI@2
    inputs:
      command: 'build'
      arguments: '--configuration ${{ parameters.buildConfig }}'
```

```yaml
# pipeline.yml
steps:
  - template: templates/build.yml
    parameters:
      buildConfig: 'Release'
```

Versione templates apropriadamente (tag/commit pin) — mudança em template não-versionado quebra pipelines downstream.

## Branch and Trigger Strategy

- Triggers apropriados por branch type (CI em feature, CD em main)
- **Path filters** evitam build desnecessário (mudança em `docs/` não dispara build)
- PR triggers (`pr:` no YAML) para validação
- Scheduled triggers para tarefas de manutenção (nightly cleanup, dependency updates)
- Resource triggers para multi-repo scenarios (downstream pipeline reage a upstream artifact)

## Power Platform context (este plugin)

Use junto com:
- `pp-pipelines-patterns` skill — Power Platform CLI tasks (`pac solution`, `pac pages`) específicas
- `pp-alm-verification` skill — pré-deploy checks (Solution Layering, ALM-AP)
- `mcp__ado__pipelines_*` (do `@azure-devops/mcp` bundled) — invocar pipelines, ler builds via MCP

Pipelines típicas em demanda PP:
1. **`solution-source`** — export DEV → unpack → commit (ALM-AP automatiza)
2. **`solution-deploy-uat`** — pack → solution checker → import UAT
3. **`solution-deploy-prd`** — approval gate → pack → import PRD com backup
4. **`tests-pp`** — `dotnet test` (FakeXrmEasy) + `npx jest` (PCF) + `npx playwright test` (E2E) → publish results (`PublishTestResults@2` com `testResultsFormat: 'JUnit'`)

## Anti-Patterns

- Sensitive values **hardcoded** em YAML (Key Vault sempre)
- Triggers overly broad — `branches: include: [*]` causa build em qualquer push
- Build + deploy logic misturados num único stage (separe stages para gates)
- Sem error handling / cleanup (artifacts órfãos consomem storage)
- Task versions deprecated sem upgrade plan (warnings viram failures em update do pool)
- Pipelines monolíticas (1000+ linhas YAML) — split via templates
- Naming inconsistente — `build1`, `Job_2` em vez de `BuildAndTest`, `DeployStaging`
- Approval gates ausentes em PRD
- Service connection com permissão admin para deploy de feature
- Sem path filters em monorepo grande (build trigger custoso)
- Cache key sem invalidação correta (build usa cache stale após dependency update)
- Echo de variable `isSecret: true` em script (vaza no log)

## Reference (deste plugin)

- `pp-alm-engineer` agent — caller típico (gera + revisa pipelines)
- `pp-pipelines-patterns` skill — pac CLI tasks específicas para PP
- `pp-alm-verification` skill — pre-deploy checks
- `secrets-management-patterns` skill — Key Vault, MI hierarchy
- `azure-integration-patterns` skill — quando pipeline deploya Azure resources (Functions, Logic Apps, Bicep)
- Tools `mcp__ado__pipelines_*` (do `@azure-devops/mcp` bundled) — `pipelines_run_pipeline`, `pipelines_get_build_status`, etc.
