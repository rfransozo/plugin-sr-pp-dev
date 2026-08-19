---
description: Solution export → pack → import no env target (com confirm).
agent: agent
argument-hint: "<solution-name> <target-env: dev|uat|prd>"
---

# /pp-deploy

**Input**: ${input:args}

Deploy de solution Power Platform com confirmação explícita.

## Comportamento

1. Lê solution name + target env do argumento (ou pergunta)
2. **Confirmação obrigatória**: AskUserQuestion "Deploy `<name>` para `<env>` (URL: <url>)?" (Confirmar / Cancelar)
3. Se PRD: exige confirmação dupla + lembrete de backup
4. Execução:

```bash
# Backup current
pac auth select --name <target>
pac solution export --name <solution> --managed true --path ./backup/<solution>_pre.zip

# Pack source (managed para deploy no target — mesmo artefato usado no check e import)
pac solution pack --folder ./solution --zipfile ./out/<solution>_managed.zip --packagetype Managed

# Solution checker pre-import
pac solution check --path ./out/<solution>_managed.zip

# Import
pac solution import --path ./out/<solution>_managed.zip \
  --activate-plugins \
  --force-overwrite \
  --skip-dependency-check
```

5. Pós-deploy:
   - Smoke test simples: `pac org who`
   - Lembra rodar `/pp-tracker-sync --final` se a demanda tem `trackerConfig` resolvido (schema em `pp-knowledge-curation-patterns`)
   - Sugere monitorar App Insights por 30min

Em caso de falha: instrução clara para rollback usando `./backup/<solution>_pre.zip`.

Skill de referência: `pp-alm-verification`.
