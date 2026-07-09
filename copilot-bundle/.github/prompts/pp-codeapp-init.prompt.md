---
description: Scaffold Power Apps Code App (Vite React TS + @microsoft/power-apps SDK) via npm CLI npx power-apps init.
agent: agent
argument-hint: <AppName>
---

# /pp-codeapp-init

**Input**: ${input:args}

Cria um Power Apps **Code App** (code-first TS/React) no diretório atual. Requer **Managed Environment** + licença Premium.

## Comportamento

1. Lê `<AppName>` do argumento (ou pergunta — PascalCase/kebab).
2. Pergunta:
   - Display name (default: `<AppName>`)
3. Executa (caminho recomendado — **npm CLI `npx power-apps`**; `init` autentica automaticamente):

```bash
# Scaffold frontend (Vite React TS)
npm create vite@latest $1 -- --template react-ts
cd $1 && npm install

# Power Apps SDK (>= 1.0.4 traz o npm CLI npx power-apps)
npm install @microsoft/power-apps@latest

# Deps de teste
npm install --save-dev vitest @testing-library/react @testing-library/jest-dom
# (E2E opcional) npm install --save-dev @playwright/test

# Registra o Code App no environment (gera power.config.json; init já autentica)
npx power-apps init

# Próximos passos
echo "Adicionar data source: npx power-apps add-data-source   (gera TS services em ./generated/)"
echo "Dev local:            npx power-apps run   (ou npm run dev)"
echo "Deploy:               npm run build && npx power-apps push"
echo "Ajuda:                npx power-apps <cmd> --help"
```

4. Sugere skill `power-apps-code-apps-patterns` para guidance (PowerProvider, data binding, ALM, anti-patterns).

## Notas

- **Managed Environment obrigatório** — Code Apps não rodam em env não-gerenciado.
- `power.config.json` é por-environment (appId difere DEV/UAT/PRD); não commitar binding de PRD num branch de DEV.
- DLP do tenant se aplica aos connectors usados — valide antes do push.
- **Legado**: o grupo `pac code` (`pac code init/add-data-source/run/push`) faz o mesmo, mas está **em depreciação** — prefira o npm CLI. O npm CLI está em preview com GA prevista; confira `npx power-apps --help` se a superfície evoluir.
