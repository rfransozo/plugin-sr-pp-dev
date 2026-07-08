---
name: pp-localization-patterns
description: Localização pt-BR/en-US em Power Platform — translations XML, RESX, Power Fx Language(), Canvas/MDA labels, formatação cultura-aware.
---

> Derivado de `skills/pp-localization-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Power Platform Localization Patterns

## Strategies por surface

| Surface | Method |
|---------|--------|
| Dataverse field labels | Translations XML (export/import) |
| Dataverse OptionSet labels | Translations XML |
| Canvas App labels | App.Languages + If/Switch |
| Model-Driven entity/attribute display names | Translations XML |
| Web resources / PCF | RESX files compiled em bundle |
| Power Fx | `Language()` function |

## Dataverse Translations XML

```bash
# Export current translations
pac solution export-translations --path ./translations --solutionName Acme

# Edit Translations.xml
# - <displaystrings> per attribute
# - Add <displaystring languagecode="1046"> for pt-BR (1033 = en-US)

# Re-import
pac solution import-translations --path ./translations/Translations.xml
```

`Translations.xml` excerpt:
```xml
<DisplayString>
  <Languages>
    <Language>1033</Language>
    <Language>1046</Language>
  </Languages>
  <Localizations>
    <Localization>
      <Field>Name</Field>
      <DisplayString languagecode="1033">Account Name</DisplayString>
      <DisplayString languagecode="1046">Nome da Conta</DisplayString>
    </Localization>
  </Localizations>
</DisplayString>
```

## Canvas Apps localization

`App.OnStart`:
```powerfx
Set(gblLanguage, Left(Language(), 2));  // "pt", "en"
```

Loads strings from named formula:
```powerfx
// App.Formulas
Strings = Switch(
    gblLanguage,
    "pt", {
        WelcomeTitle: "Bem-vindo",
        SaveButton: "Salvar",
        CancelButton: "Cancelar",
        ErrorRequired: "Campo obrigatório"
    },
    "en", {
        WelcomeTitle: "Welcome",
        SaveButton: "Save",
        CancelButton: "Cancel",
        ErrorRequired: "Required field"
    }
);
```

Uso em controls: `Text: =Strings.WelcomeTitle`.

Para apps com 100+ strings, considere armazenar em Dataverse table `acme_translation` ou JSON externo.

## PCF — RESX

```typescript
// strings.pt-BR.resx (XML format) compiled into bundle
import { Localized } from "./loc/Localized";

const strings = Localized.getStrings(context.userSettings.dataLocale);
// strings.welcomeTitle, strings.saveButton, ...
```

Setup em manifest:
```xml
<resources>
  <code path="index.ts" order="1" />
  <resx path="strings/MyControl.1033.resx" version="1.0.0" />
  <resx path="strings/MyControl.1046.resx" version="1.0.0" />
</resources>
```

Acesso em código: `context.resources.getString("WelcomeTitle")`.

## Power Fx culture-aware formatting

```powerfx
// Date
Text(Today(), "[$-pt-BR]dd/mm/yyyy")     // 26/04/2026
Text(Today(), "[$-en-US]m/d/yyyy")       // 4/26/2026

// Currency
Text(1234.56, "[$-pt-BR]R$ #,##0.00")    // R$ 1.234,56
Text(1234.56, "[$-en-US]$#,##0.00")      // $1,234.56

// Decimals
Value("1234,56", "pt-BR")                // 1234.56 (parse)
```

`Language()` returns `pt-BR` ou `en-US` per user setting.

## Cloud Flow translations

Use environment variable type "JSON" com schema:
```json
{
  "pt-BR": { "subjectAprovacao": "Aprovação Necessária", "bodyTemplate": "..." },
  "en-US": { "subjectAprovacao": "Approval Required", "bodyTemplate": "..." }
}
```

Lookup em flow: `parameters('translations')['pt-BR']['subjectAprovacao']`.

## Anti-Patterns

- Hardcoded "Salvar" em vez de `Strings.SaveButton`
- Sem fallback se `Language()` retorna locale não-suportado
- Translations XML sobrescrita sem merge (perde edits manuais)
- Currency hardcoded `R$` (não funciona em USD env)
- Date parsing sem locale explícito (assume en-US default)
- PCF strings inline em vez de RESX (refactor doloroso)
