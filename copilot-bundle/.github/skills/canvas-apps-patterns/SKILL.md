---
name: canvas-apps-patterns
description: Canvas Apps — estrutura .fx.yaml, components reutilizáveis, conectores, custom pages, themes/styling, perf budget, offline strategy.
---

> Derivado de `skills/canvas-apps-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Canvas Apps Patterns

## When to Activate

- Build/review de Canvas App
- Decisão entre Canvas, Custom Page, ou MDA
- Implementação de offline-first mobile

## Core Principles

### 1. Source control via `pac canvas unpack`

Sempre versione `.fx.yaml` (não `.msapp` binário).

```bash
pac canvas unpack --msapp app.msapp --sources ./src
git add src/
pac canvas pack --sources ./src --msapp app.msapp
```

Estrutura:
```
src/
├── App.fx.yaml
├── Screens/
│   ├── HomeScreen.fx.yaml
│   └── DetailScreen.fx.yaml
├── Components/
│   ├── HeaderComponent.fx.yaml
│   └── EmptyStateComponent.fx.yaml
└── pkgs/                        # connections, datasources
```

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
