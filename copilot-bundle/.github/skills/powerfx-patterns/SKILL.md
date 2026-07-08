---
name: powerfx-patterns
description: Power Fx idiomático — delegation, performance, expressões, named formulas, conventions.
---

> Derivado de `skills/powerfx-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Fx Patterns

## When to Activate

- Escrita ou review de fórmulas Power Fx em Canvas Apps, Custom Pages, ou agentes Copilot Studio
- Diagnóstico de delegation warnings
- Refactor de expressões longas em named formulas

## Core Principles

### 1. Delegation antes de tudo

Funções que não delegam contra a fonte de dados quebram em >2000 registros (default; pode ir até 4000+).

**Good:**
```powerfx
Filter(Accounts, StartsWith(name, txtSearch.Text))
// StartsWith delega para Dataverse/SP
```

**Bad:**
```powerfx
Filter(Accounts, "Acme" in name)
// "in" não delega — pull de tudo, filter local
```

Verifique sempre o "delegation warning" (ícone azul). Liste delegação:
- Dataverse: `=`, `<>`, `<`, `>`, `Filter`, `LookUp`, `StartsWith`, `Sort`, `SortByColumns`
- SharePoint: subset menor
- SQL: maior

### 2. Use named formulas para derivações

Named formulas (`App.Formulas`) são lazy + cached + reativas. Substituem `OnStart` para state derivado.

**Good:**
```powerfx
// App.Formulas
ActiveAccounts = Filter(Accounts, statecode = 'StateCode (Accounts)'.Active);
HighValueAccounts = Filter(ActiveAccounts, revenue > 1000000);
```

**Bad:**
```powerfx
// OnStart
Set(gblActiveAccounts, Filter(Accounts, statecode = 0));  // não-reativo, custoso
```

### 3. Conventions

| Prefix | Uso |
|--------|-----|
| `gbl` | global (Set) |
| `loc` | local de tela (UpdateContext) |
| `col` | collection (Collect/ClearCollect) |
| `var` | parameter de component |

Nomes em `camelCase` ou `PascalCase` consistente — não misture.

### 4. ClearCollect vs Concurrent

Para múltiplas chamadas independentes:

**Good:**
```powerfx
Concurrent(
    ClearCollect(colAccounts, Filter(Accounts, ...)),
    ClearCollect(colContacts, Filter(Contacts, ...))
)
```

**Bad:**
```powerfx
ClearCollect(colAccounts, Filter(Accounts, ...));
ClearCollect(colContacts, Filter(Contacts, ...));
// sequencial, dobra latência
```

### 5. With para clareza

```powerfx
With(
    { selected: gblSelectedAccount },
    Patch(Accounts, selected, { name: txtName.Text, revenue: Value(txtRevenue.Text) })
)
```

## Anti-Patterns

- `If` aninhado profundo → use `Switch`
- `UpdateContext` em loop → `ClearCollect` + `Patch` no fim
- Magic numbers (`If(revenue > 1000000, ...)`) → constantes em named formulas
- `Today()` em filtro delegable → atribua a variável uma vez
- Acessar `.Value` em `Lookup` que retorna record → use `LookUp(...).campoX`
