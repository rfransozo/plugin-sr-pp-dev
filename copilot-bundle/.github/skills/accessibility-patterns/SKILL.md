---
name: accessibility-patterns
description: Acessibilidade WCAG 2.2 AA em Power Platform — Canvas/MDA/Pages/PCF, screen readers (NVDA/JAWS), keyboard nav, ARIA, contraste, Accessibility Insights.
---

> Derivado de `skills/accessibility-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Accessibility Patterns (WCAG 2.2 AA)

## Why

- Lei brasileira (LBI / Lei 13.146/2015) requer acessibilidade para portais públicos e sistemas governamentais
- Empresas com >100 employees: PCD inclusion → tools internos devem ser usáveis
- WCAG 2.2 AA é o padrão de referência no Brasil

## Quick wins per surface

### Canvas Apps

- **Texto alternativo** em images: `AccessibleLabel` property
- **Contraste mínimo 4.5:1** (3:1 para texto large)
- **Tab order** sequencial via `TabIndex`
- **Focus visível**: `FocusedBorderColor` + `FocusedBorderThickness`
- **Labels associados** a inputs via `AccessibleLabel` (não confunde com `Text`)
- **Live regions** para mensagens dinâmicas: `LiveText` property em label

```powerfx
// Botão acessível
Btn.AccessibleLabel = "Salvar visita";  // screen reader announces
Btn.OnSelect = Patch(Visits, ThisRecord, {...});
```

### Model-Driven Apps

- Forms suportam screen reader nativamente (Microsoft built-in)
- **Tab order** segue ordem dos campos no FormXml
- **Required fields** anunciados automaticamente
- **Labels translated** via Translations XML

### Power Pages

- Use semantic HTML (`<nav>`, `<main>`, `<article>`, `<aside>`)
- Skip-to-main-content link
- ARIA landmarks
- Alt text em images (Liquid: `<img src="..." alt="{{ image.description }}">`)
- Form labels associados via `<label for="...">`

### PCF

```typescript
// Use Fluent UI v9 — accessible by default
import { Input, Label, Field } from "@fluentui/react-components";

return React.createElement(
    Field,
    { label: "Nome do cliente", required: true, validationState: error ? "error" : "none", validationMessage: error },
    React.createElement(Input, {
        value,
        onChange: handleChange,
        "aria-describedby": "customer-help",
    })
);
```

Custom controls: aria attributes (`aria-label`, `aria-describedby`, `aria-live`, `aria-invalid`, `role`).

## Keyboard navigation

- **Tab**: avança foco
- **Shift+Tab**: volta
- **Enter**: ativa botão default
- **Space**: toggle (checkbox, button)
- **Esc**: fecha modal

Test: navegue toda a UI sem mouse.

## Screen reader testing

| OS | Reader |
|----|--------|
| Windows | NVDA (free) ou JAWS |
| macOS | VoiceOver |
| Mobile | TalkBack (Android), VoiceOver (iOS) |

Cenários:
- Login + main flow sem ver tela
- Anúncio claro de erros
- Cards / tabs anunciam estado

## Contraste

Tools:
- Accessibility Insights (Windows / browser extension)
- Color Contrast Analyser

Targets:
- Texto normal: 4.5:1
- Texto grande (18pt+): 3:1
- UI components (borders, icons): 3:1

## Accessibility Insights for Web

Browser extension Microsoft (free):
- Auto-detect issues (passes/fails per WCAG criteria)
- Manual assessment guide

Use em Power Pages, embedded Canvas, SPFx web parts.

## ARIA básico

```html
<button aria-label="Fechar diálogo" aria-pressed="false">×</button>
<div role="status" aria-live="polite">3 visitas salvas</div>
<div role="alert" aria-live="assertive">Erro: salvamento falhou</div>
```

## Anti-Patterns

- Cor como único indicador de estado (red text sem icon)
- Placeholder substituindo label (`<input placeholder="Nome">` sem `<label>`)
- Click handler em `<div>` (não keyboard accessible)
- Modal aberta sem focus trap
- `aria-hidden="true"` em conteúdo focusável
- Skip-to-content link ausente em página com nav longo
- Texto em image (não selecionável, não traduzível)
- AutoFocus em input desabilitando expectation do user
