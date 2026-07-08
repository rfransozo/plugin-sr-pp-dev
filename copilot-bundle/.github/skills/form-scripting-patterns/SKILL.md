---
name: form-scripting-patterns
description: Form scripting moderno em MDA com TypeScript + webpack — Xrm.formContext, eventos, Xrm.WebApi, web resources.
---

> Derivado de `skills/form-scripting-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Form Scripting Patterns

## When to Activate

- Customização de OnLoad/OnSave/OnChange em MDA forms
- Migração de scripts legados (`Xrm.Page`)
- Setup TypeScript + webpack para web resources

## Core Principles

### 1. Sempre via execution context (não Xrm.Page)

`Xrm.Page` é deprecated. Use:

```typescript
function onLoad(executionContext: Xrm.Events.EventContext): void {
    const formContext = executionContext.getFormContext();
    // ...
}
```

### 2. TypeScript + webpack

`package.json`:
```json
{
  "devDependencies": {
    "@types/xrm": "^9.0.93",
    "typescript": "^5.6.0",
    "webpack": "^5.95.0",
    "webpack-cli": "^5.1.0",
    "ts-loader": "^9.5.0"
  },
  "scripts": {
    "build": "webpack --mode production",
    "watch": "webpack --mode development --watch"
  }
}
```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2019",
    "module": "ES2020",
    "moduleResolution": "node",
    "strict": true,
    "esModuleInterop": true,
    "lib": ["ES2019", "DOM"]
  }
}
```

`webpack.config.js`:
```javascript
const path = require('path');
module.exports = {
  entry: { account: './src/forms/account/AccountForm.ts' },
  output: {
    filename: '[name].bundle.js',
    path: path.resolve(__dirname, 'dist'),
    library: { type: 'umd', name: 'Acme.Forms' },
  },
  module: {
    rules: [{ test: /\.ts$/, use: 'ts-loader' }],
  },
  resolve: { extensions: ['.ts', '.js'] },
};
```

Form: register OnLoad library `acme_/scripts/account.bundle.js` + function `Acme.Forms.AccountForm.onLoad`.

### 3. Event handlers

```typescript
export class AccountForm {
    public static onLoad(ctx: Xrm.Events.EventContext): void {
        const formContext = ctx.getFormContext();

        // Conditional setup
        if (formContext.ui.getFormType() === XrmEnum.FormType.Create) {
            formContext.getAttribute("country")?.setValue("Brasil");
        }

        // Wire change handler
        formContext.getAttribute("revenue")?.addOnChange(this.onRevenueChange);

        // Tab visibility
        formContext.ui.tabs.get("financial").setVisible(false);
    }

    public static onSave(ctx: Xrm.Events.EventContext): void {
        const formContext = ctx.getFormContext();
        const revenue = formContext.getAttribute("revenue")?.getValue() ?? 0;
        if (revenue < 0) {
            (ctx.getEventArgs() as Xrm.Events.SaveEventArgs).preventDefault();
            formContext.ui.setFormNotification("Receita não pode ser negativa.", "ERROR", "revenue_negative");
        }
    }

    private static onRevenueChange(ctx: Xrm.Events.EventContext): void {
        const formContext = ctx.getFormContext();
        const revenue = formContext.getAttribute("revenue")?.getValue() ?? 0;
        formContext.getControl("statuscode")?.setVisible(revenue > 0);
    }
}
```

### 4. Xrm.WebApi para CRUD

```typescript
async function fetchRelatedContacts(formContext: Xrm.FormContext): Promise<void> {
    const accountId = formContext.data.entity.getId().replace(/[{}]/g, "");
    const result = await Xrm.WebApi.retrieveMultipleRecords(
        "contact",
        `?$filter=_parentcustomerid_value eq ${accountId}&$select=fullname,emailaddress1`
    );
    // Use result.entities
}
```

## Anti-Patterns

- IIFE inline em web resource (use bundler)
- `Xrm.Page` (deprecated)
- `setTimeout` para esperar form ready (use OnLoad)
- Sync REST calls bloqueando UI
- `addOnChange` sem `removeOnChange` em destroy → memory leak
- Strings em pt-BR hardcoded (use `pp-localization-patterns`)
