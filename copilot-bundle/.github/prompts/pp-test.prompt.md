---
description: Roda testes — dotnet test (FakeXrmEasy) + npx jest (PCF) + pac test (Test Engine).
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

# Power Apps Test Engine
if find ./tests -name "*.test.yaml" 2>/dev/null | head -1 > /dev/null; then
    pac test run --test-plan-file ./tests/*.test.yaml
fi

# Coverage threshold check (>= 80%)
dotnet test /p:CollectCoverage=true /p:Threshold=80 /p:ThresholdType=line
```

## Output

- Tabela: módulo × tests passed/failed × coverage %
- ❌ Block se cobertura < 80% (com warning)
- Linka para relatórios `./TestResults/`

Skill de referência: `pp-tdd`, `pp-test-engine-patterns`.
