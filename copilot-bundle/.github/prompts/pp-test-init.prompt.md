---
description: Scaffold Power Apps Test Engine YAML + workflow CI (GitHub Actions ou Azure DevOps).
agent: agent
argument-hint: "[app-name]"
---

# /pp-test-init

**Input**: ${input:args}

Scaffolds um Test Plan YAML para Power Apps Test Engine + workflow de CI.

## Comportamento

1. Pergunta:
   - Nome do app a testar (Canvas ou MDA logical name)
   - Engine: GitHub Actions ou Azure DevOps Pipeline
   - Persona principal (email do user de teste)
2. Cria:
   - `./tests/<app-name>.test.yaml` (test plan template)
   - `./tests/test-config.yaml` (env config)
   - `./tests/.gitignore` (TestOutput/)
   - `.github/workflows/pp-test.yml` OU `.azure/pp-test-pipeline.yml`
3. Adiciona secrets esperados ao README do projeto:
   - `TEST_USER_EMAIL`
   - `TEST_USER_PASSWORD`
   - `UAT_URL`
   - `PP_APP_ID`, `PP_CLIENT_SECRET`, `PP_TENANT_ID`
4. Mostra como rodar local: `pac test run --test-plan-file ./tests/<app-name>.test.yaml`

Skill de referência: `pp-test-engine-patterns`.
