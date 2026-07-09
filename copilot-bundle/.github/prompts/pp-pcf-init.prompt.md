---
description: Scaffold PCF control via pac pcf init + npm install + abre index.ts.
agent: agent
argument-hint: <ControlName>
---

# /pp-pcf-init

**Input**: ${input:args}

Cria PCF control novo no diretório atual.

## Comportamento

1. Lê `<ControlName>` do argumento (ou pergunta — PascalCase)
2. Pergunta:
   - Template: `field` ou `dataset` (default: field)
   - Namespace (default: Acme)
3. Executa:

```bash
mkdir -p $1 && cd $1
pac pcf init --namespace ${NAMESPACE:-Acme} --name $1 --template ${TEMPLATE:-field} --framework react
npm install

# Add Fluent UI v9
npm install @fluentui/react-components @fluentui/react-icons
npm install --save-dev @types/jest jest ts-jest @testing-library/react

# Show next steps
echo "Edit: ./$1/index.ts"
echo "Build: npm run build"
echo "Test: npm test"
echo "Deploy: pac pcf push --publisher-prefix acme"
```

4. Sugere skill `pcf-patterns` para guidance.
