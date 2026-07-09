---
description: Solution export + unpack para versionar diff em git.
agent: agent
argument-hint: "[solution-name]"
---

# /pp-solution-export

**Input**: ${input:args}

Export de solution + unpack para tornar diff revisável em PR.

```bash
SOLUTION=${1:-Acme}
mkdir -p ./tmp ./solution

# Export unmanaged (developer mode)
pac solution export --name "$SOLUTION" --managed false --path ./tmp/${SOLUTION}.zip

# Unpack
pac solution unpack --zipfile ./tmp/${SOLUTION}.zip --folder ./solution --packagetype Both --allowDelete

# Show diff
git status ./solution
git diff --stat ./solution
```

## Comportamento

1. Pergunta solution name se não passado
2. Confirma source env: `pac auth list` → `pac org who`
3. Executa
4. Mostra diff resumido
5. Sugere commit + branch para PR

Skill de referência: `pp-alm-verification`.
