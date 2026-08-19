---
name: canvas-apps-patterns
description: Canvas Apps — source em .pa.yaml (formato atual; .fx.yaml foi retirado), components reutilizáveis com props tipadas, conectores, custom pages, themes e named formulas, orçamento de performance, estratégia offline com LoadData/SaveData.
---

> Derivado de `skills/canvas-apps-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Canvas Apps Patterns

## When to Activate

- Build/review de Canvas App
- Decisão entre Canvas, Custom Page, ou MDA
- Implementação de offline-first mobile

## Core Principles

### 1. Source control — versione o source, não o `.msapp`

O binário `.msapp` não é revisável nem mergeável. O que se versiona é o source desempacotado.

**Formato atual: `.pa.yaml`.** O `.fx.yaml` (formato experimental, usado pelo Git version control experimental e pelo `pac canvas unpack` antigo) **foi retirado** — a doc oficial é explícita: *"Only `*.pa.yaml` files within the `\src` folder can be used as source code."*

Layout do `\src`:

```
src/
├── App.pa.yaml                  # o App
├── <NomeDaTela>.pa.yaml         # um arquivo por tela
└── Component/
    └── <NomeDoComponente>.pa.yaml
```

**Não há conversão direta de `.fx.yaml` para `.pa.yaml`.** Projeto legado: reempacote como `.msapp` e importe no Power Apps Studio, que regrava no formato atual.

> Repo brownfield ainda com `.fx.yaml` continua roteando para o `power-apps-engineer` (o hook cobre as duas extensões) — mas trate como dívida, não como estado normal.

### 2. Components com tipos explícitos

Components reutilizáveis têm input/output properties tipadas. Evite `Object` quando possível.

**Good:**
```yaml
- HeaderComponent:
    Component:
      AccessAppScope: false
      Input:
        TitleText: { Type: Text, Default: "" }
        ActionText: { Type: Text, Default: "Action" }
      Output:
        ActionPressed: { Type: Boolean }
```

### 3. Offline strategy

Para mobile + desconexões:

```powerfx
// OnStart (or app initialization)
LoadData(colCustomers, "customers", true);  // ignore errors

// Periodic sync if online
If(Connection.Connected,
    ClearCollect(colCustomers, Customers);
    SaveData(colCustomers, "customers")
)

// On record change offline
Patch(colCustomers, ThisRecord, { sync_pending: true });
SaveData(colCustomers, "customers")
```

Sync helper flow: pickup `colCustomers where sync_pending=true` → push to Dataverse → mark synced.

### 4. Performance budget

| Métrica | Target |
|---------|--------|
| Initial load (mobile) | < 5s |
| Screen transition | < 300ms |
| Data fetch (typical) | < 2s |
| Concurrent connections | ≤ 30 (limite plataforma) |

Otimizações:
- `OnStart` mínimo; use named formulas + `OnVisible`
- Imagens com `Image.Image: SVG.string` em vez de URLs externas
- Limite tamanho de collections em memória; use paginação

### 5. Themes & styling

Centralize em named formulas:
```powerfx
// App.Formulas
Theme = {
    Primary: ColorValue("#0078D4"),
    Background: ColorValue("#F3F2F1"),
    Text: ColorValue("#323130"),
    Spacing: { S: 8, M: 16, L: 24 }
};
```

Use em controls: `Fill: =Theme.Primary`, `Padding: =Theme.Spacing.M`.

## Custom Pages (híbrido em MDA)

Custom Pages são Canvas dentro de MDA. Casos de uso:
- Dashboards com lógica complexa
- Modais com formulários custom
- Visualizações que não cabem em FormXml

Edição: Maker portal → "Add page" → "+New page" → Custom page.

## Anti-Patterns

- App com 50+ screens em vez de TabbedScreen com renderização condicional
- Hardcoded environment URL/IDs (use environment variables)
- Imagens em base64 inline com >100KB (use storage)
- `OnStart` com dezenas de chamadas → migrar para named formulas
