---
description: Roda testes — dotnet test (FakeXrmEasy) + npx jest (PCF) + npx playwright test (E2E).
agent: agent
---

# /pp-test

Detecta projetos com testes e roda todos.

## Detection + execution

```bash
# Plugin tests (FakeXrmEasy)
find . -name "*.Tests.csproj" -exec dotnet test {} --nologo \;

# PCF tests (Jest)
if [ -f "package.json" ] && grep -q '"jest"' package.json; then npx jest; fi

# E2E (Playwright) — só roda se houver config.
# Sem --reporter: a flag de CLI sobrescreve o config e manda o junit pra stdout,
# deixando test-results/junit.xml sem existir.
if [ -f playwright.config.ts ] || [ -f playwright.config.js ]; then
    npx playwright install --with-deps >/dev/null 2>&1 || true
    npx playwright test
fi

# Coverage threshold check (>= 80%)
dotnet test /p:CollectCoverage=true /p:Threshold=80 /p:ThresholdType=line
```

## Output

- Tabela: módulo × tests passed/failed × coverage %
- ❌ Block se cobertura < 80% (com warning)
- Linka para relatórios: `./TestResults/` (dotnet), `./coverage/` (jest), `./playwright-report/` + `./test-results/junit.xml` (E2E)

Skill de referência: `pp-tdd`, `playwright-e2e-patterns`.
