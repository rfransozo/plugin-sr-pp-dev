---
description: Scaffold Power Apps Code App (Vite React TS + @microsoft/power-apps SDK) + pac code init.
argument-hint: "<AppName>"
---

# /pp-codeapp-init

**Input**: $ARGUMENTS

Cria um Power Apps **Code App** (code-first TS/React) no diretório atual. Requer **Managed Environment** + licença Premium.

## Comportamento

1. Lê `<AppName>` do argumento (ou pergunta — PascalCase/kebab).
2. Pergunta:
   - Display name (default: `<AppName>`)
   - Solution name p/ deploy (default: `<AppName>Solution`)
3. Pré-checa auth: `pac auth list` — se sem profile no env alvo, instrui `pac auth create --environment <env-url>`.
4. Executa:

```bash
# Scaffold frontend (Vite React TS)
npm create vite@latest $1 -- --template react-ts
cd $1 && npm install

# Power Apps SDK (NÃO usar 1.0.0 — deprecada; não chamar initialize())
npm install @microsoft/power-apps@^1.0.3

# Deps de teste
npm install --save-dev vitest @testing-library/react @testing-library/jest-dom
# (E2E opcional) npm install --save-dev @playwright/test

# Registra o Code App no environment (gera power.config.json)
pac code init --displayName "${DISPLAY_NAME:-$1}"

# Próximos passos
echo "Adicionar data source: pac code add-data-source --apiId <connector|dataverse-table>"
echo "Dev local:            pac code run   (ou npm run dev)"
echo "Deploy:               npm run build && pac code push --solutionName ${SOLUTION:-$1Solution}"
```

5. Sugere skill `power-apps-code-apps-patterns` para guidance (PowerProvider, data binding, ALM, anti-patterns).

## Notas

- **Managed Environment obrigatório** — Code Apps não rodam em env não-gerenciado.
- `power.config.json` é por-environment (appId difere DEV/UAT/PRD); não commitar binding de PRD num branch de DEV.
- DLP do tenant se aplica aos connectors usados — valide antes do push.
- ⚠️ Comandos `pac code` em GA fev/2026; se a CLI evoluir, confira `pac code --help`.
