---
name: pcf-patterns
description: PCF (Power Apps Component Framework) — manifest, lifecycle, Fluent UI v9, dataset vs field, virtual controls, build budget.
---

> Derivado de `skills/pcf-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PCF Patterns

## Lifecycle

| Method | Quando |
|--------|--------|
| `init(context, notifyOutputChanged, state, container)` | Once on mount |
| `updateView(context)` | Re-render on context change (every property change, dataset refresh) |
| `getOutputs()` | After `notifyOutputChanged()` to read pending outputs |
| `destroy()` | On unmount; cleanup listeners, timers, observers |

**Capture only `notifyOutputChanged`, `state`, `container` em `init`** — `context` muda a cada updateView.

## Manifest

```xml
<manifest>
  <control namespace="Acme" constructor="MyControl" version="1.0.0"
           display-name-key="MyControl" description-key="..."
           control-type="virtual">  <!-- virtual = React-aware, lighter -->
    <property name="value" of-type="SingleLine.Text" usage="bound" required="true" />
    <property name="onChange" of-type="EventName" usage="output" />
    <resources>
      <code path="index.ts" order="1" />
      <platform-library name="React" version="16.14.0" />
      <platform-library name="Fluent" version="9.46.2" />
    </resources>
  </control>
</manifest>
```

Tipos comuns:
- `SingleLine.Text`, `Multiple.Text`
- `Whole.None`, `Decimal`, `Currency`
- `DateAndTime.DateAndTime`, `DateAndTime.DateOnly`
- `TwoOptions`, `OptionSet`, `MultiSelectOptionSet`
- `Lookup.Simple`

Para dataset controls:
```xml
<data-set name="dataSet" display-name-key="Dataset">
  <property-set name="prop1" display-name-key="Property 1" of-type-group="textOrNumber" usage="bound" />
</data-set>
```

## Fluent UI v9

```typescript
import { FluentProvider, webLightTheme, Input } from "@fluentui/react-components";

public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
    return React.createElement(
        FluentProvider,
        { theme: webLightTheme },
        React.createElement(Input, {
            value: context.parameters.value.raw ?? "",
            onChange: (_, data) => {
                this.currentValue = data.value;
                this.notifyOutputChanged();
            },
        })
    );
}
```

**Tree-shaking matters**: `import { Input } from "@fluentui/react-components"` é tree-shake-friendly; `import * as Fluent` puxa tudo.

## Bundle budget

| Componente | Target |
|------------|--------|
| Field control | < 200KB gzipped |
| Dataset control simples | < 350KB |
| Dataset control com viz (chart) | < 500KB |

Verifique: `npm run build` mostra bundle.js size. >500KB = degrades load.

## Build & deploy

```bash
pac pcf init --namespace Acme --name MyControl --template field
npm install
npm run build
pac pcf push --publisher-prefix acme  # current environment
# Or solution-aware
pac solution add-reference --path ./MyControl
pac solution pack --folder ./solution --zipfile MyControl.zip
```

## Virtual controls

`control-type="virtual"`: React tree controlado pelo PCF host, menor footprint, melhor performance. Recomendado para PCFs novos.

## Anti-Patterns

- `context` capturado em campo (use só `notifyOutputChanged` + `state`)
- Mixed React + DOM imperative (escolha um)
- `getOutputs` retornando `null` quando deveria retornar `undefined` (semântica diferente)
- `destroy` ausente (memory leaks)
- Bundle > 500KB sem code splitting
- Inline styles vs CSS modules / styled (escolha um padrão)
