---
description: Detecta tipo de projeto e roda build correspondente (dotnet, npm, func, gulp).
agent: agent
---

# /pp-build

Detecta tipo de projeto na pasta atual ou subpastas e roda o build apropriado.

## Detection logic

```bash
# C# (.cs ou .csproj) — glob-safe: `ls glob` retorna 0 só se houver match ([ -f "*.csproj" ] testa arquivo literal)
if ls ./*.csproj >/dev/null 2>&1 || [ -d "src/Plugins" ]; then dotnet build --nologo; fi

# PCF (.pcfproj)
if ls ./*.pcfproj >/dev/null 2>&1 || [ -f "ControlManifest.Input.xml" ]; then npm run build; fi

# Teams app
if [ -f "teamsapp.yml" ]; then npx @microsoft/teamsapp-cli validate manifest && npm run build; fi

# Azure Functions
if [ -f "host.json" ]; then func build || dotnet build; fi

# SPFx
if [ -d "spfx" ] || [ -f "config/package-solution.json" ]; then gulp bundle --ship && gulp package-solution --ship; fi

# Bicep
if [ -f "main.bicep" ]; then az bicep build --file main.bicep --stdout; fi

# Power Platform solution
if [ -d "solution/Other" ]; then pac solution pack --folder solution --zipfile out/Acme.zip; fi
```

## Output

Resumo do build em pt-BR:
- ✅ sucesso (warnings count)
- ❌ falha (último 8 linhas de erro)
- Tempo total

Se múltiplos tipos detectados: roda todos em paralelo (background).
