---
name: ribbon-patterns
description: Ribbon (command bar) em Model-Driven Apps — Ribbon Workbench, comandos, regras de exibição, JS actions, RibbonXml manual.
---

> Derivado de `skills/ribbon-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Ribbon Patterns

## When to Activate

- Adicionar/modificar botão no command bar de form, grid, ou subgrid
- Customizar ribbon clássico (legacy MDA forms)
- Modern Command Designer (novo MDA — preferred)

## Modern Command Designer (preferred)

Power Apps maker portal → app → command designer. Visual:
- Run JavaScript / Run Power Fx / Open Webresource
- Visibility: Show/hide via Power Fx expression
- Enable: Enable/disable via Power Fx

Para gerar via código, exporte solução:

```bash
pac solution export --name AcmeCommands --managed false --path tmp/
# Edit ./solution/AppModuleSiteMap/<id>/CommandConfiguration.json
```

## Ribbon Workbench (clássico)

Para forms clássicos ou edge cases:

1. Criar solução **somente com a entidade alvo** (sem dependências)
2. Export → abrir em Ribbon Workbench (XrmToolBox)
3. Adicionar Command/Display Rule/Enable Rule
4. Re-import solução

## Components

### Command

```xml
<CommandDefinition Id="acme.account.Form.AcmeAction.Command">
  <EnableRules>
    <EnableRule Id="acme.account.IsRecordActive" />
  </EnableRules>
  <DisplayRules>
    <DisplayRule Id="acme.account.UserHasRole" />
  </DisplayRules>
  <Actions>
    <JavaScriptFunction Library="$webresource:acme_/scripts/account-ribbon.js" FunctionName="onAcmeAction">
      <CrmParameter Value="PrimaryControl" />
    </JavaScriptFunction>
  </Actions>
</CommandDefinition>
```

### Enable Rule (campo obrigatório preenchido)

```xml
<EnableRule Id="acme.account.IsRecordActive">
  <ValueRule Field="statecode" Value="0" />
</EnableRule>
```

### Display Rule (controle de visibilidade por role)

```xml
<DisplayRule Id="acme.account.UserHasRole">
  <CustomRule Library="$webresource:acme_/scripts/role-check.js" FunctionName="hasManagerRole">
    <CrmParameter Value="PrimaryControl" />
  </CustomRule>
</DisplayRule>
```

### JS action target

```javascript
function onAcmeAction(formContext) {
    const id = formContext.data.entity.getId().replace(/[{}]/g, "");
    Xrm.Navigation.openConfirmDialog({ text: "Executar ação?" })
        .then(({ confirmed }) => {
            if (!confirmed) return;
            return Xrm.WebApi.createRecord("acme_log", { name: "ribbon-action", regarding_account: id });
        })
        .catch(err => Xrm.Navigation.openErrorDialog({ message: err.message }));
}
```

## Anti-Patterns

- Botão sem `EnableRule` (sempre habilitado mesmo em registros readonly)
- Botão sem `DisplayRule` quando exposição depende de role
- JS chamando `Xrm.Page` (deprecated) — use `formContext` via execution context
- Ribbon command duplicado em múltiplas entidades — extract reusable JS lib
- RibbonDiffXml com >50 commands — UI bagunçada
