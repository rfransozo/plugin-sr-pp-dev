---
name: model-driven-patterns
description: Model-Driven Apps — FormXml e versionamento, formContext vs pageContext no UCI, business rules por escopo (Entity roda no servidor; All Forms e Specific Form no cliente), sub-grids e filtragem avançada, Quick Create Forms, Side Pane, views e charts, e o Power Apps grid control moderno.
---

> Derivado de `skills/model-driven-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Model-Driven Apps Patterns

## When to Activate

- Build/review de MDA forms, views, BPF, sitemap
- Decisão entre Business Rule, JS, ou Plugin
- Migração de form clássico → form moderno

## Core Principles

### 1. Forms — separação header/body/footer

| Seção | Conteúdo |
|-------|----------|
| Header | Identificação (name, key fields, status) |
| Body (tabs) | Detalhes agrupados logicamente |
| Footer | Audit (createdby, modifiedon) — opcional |

Sub-grids: filtre sempre. `<filter><condition attribute="statecode" operator="eq" value="0" /></filter>`.

Quick view forms: para mostrar dados de entidade relacionada sem abrir.

### 2. Views via `savedquery`

Editar via solution unpacked → `Entities/<entity>/SavedQueries/*.xml`.

Tipos:
- Public (savedquery type 0/4) — visíveis no app
- System (associated/lookup/etc) — definições de UI internas

Avoid Advanced Find leakage — use `<filter>` clauses específicos.

### 3. Business Rules vs JavaScript

| Use Business Rule | Use JS |
|-------------------|--------|
| Mostrar/esconder campo simples | Lógica condicional complexa |
| Required dinâmico | Chamadas REST/Graph |
| Set default value | Manipulação de sub-grid programática |
| Lock field | Eventos custom (TabStateChange) |

**Nunca** misture os dois no mesmo campo — ordem de execução é frágil.

### 4. Business Process Flow (BPF)

- Use para processos lineares de múltiplos estágios
- Cada stage = entidade (mesma ou diferente)
- Limit: 30 stages, 30 steps por stage
- Não use BPF para processos não-lineares (use Power Automate)

### 5. Sitemap

```xml
<SiteMap>
  <Area Id="Sales" Title="Vendas">
    <Group Id="Customers" Title="Clientes">
      <SubArea Id="accounts" Entity="account" Title="Contas" />
      <SubArea Id="contacts" Entity="contact" Title="Contatos" />
    </Group>
  </Area>
</SiteMap>
```

Mantenha grupos com 3-7 sub-areas. >10 = navegação ruim.

### 6. Dashboards & Charts

- Dashboards interactive (filter pane) > clássico
- Charts em FormXml: `<chart>` element com FetchXML query
- Limit complexity: dashboards com 6+ charts = lento

### 7. `formContext` vs `pageContext` no UCI

UCI moderno expõe dois contextos diferentes — usar o errado quebra silenciosamente.

| Contexto | Quando | Acesso |
|----------|--------|--------|
| `formContext` | Form scripts (OnLoad/OnSave/OnChange) | `executionContext.getFormContext()` |
| `Xrm.Page` (legacy) | Forms clássicos | **Deprecated** — não usar em código novo |
| `pageContext` | Custom Pages, ribbon scripts globais | Via `Xrm.Utility.getPageContext()` |
| `gridContext` | Subgrid scripts, view scripts | `formContext.getControl("subgrid").getGrid()` |

```javascript
// Form OnSave handler — UCI moderno
function onSaveHandler(executionContext) {
  const formContext = executionContext.getFormContext();
  const accountName = formContext.getAttribute("name").getValue();
  // ...
}

// Subgrid filtering programático
function filterContacts(executionContext) {
  const fc = executionContext.getFormContext();
  const grid = fc.getControl("contacts_subgrid");
  const fetchXml = `<fetch><entity name="contact"><filter><condition attribute="statecode" operator="eq" value="0"/></filter></entity></fetch>`;
  grid.setFilterXml(fetchXml);
  grid.refresh();
}
```

### 8. Async Business Rules

Business Rules clássicos são síncronos (rodam client-side). Async business rules — registradas como server-side workflows — rodam em background, **não bloqueiam o save**, e suportam scope `Entity` (não só `Form`).

| Tipo | Scope disponível | Quando |
|------|------------------|--------|
| BR síncrona | Form, All Forms | Show/Hide/Lock client-side |
| BR async (workflow) | Entity | Default values em backend; chamadas via Web API; integração com plugins |

**Anti-pattern**: usar BR síncrono para chamar Web API — bloqueia UI. Use async ou JS.

### 9. FormXml versioning

Forms em solution unpacked são `Entities/<entity>/FormXml/<formId>.xml`. Edits manuais causam:

- **Conflitos de merge** se 2 devs editam mesmo form (XML é grande, diff difícil)
- **Order-dependent** — sections/tabs/columns têm ordering implícito por posição

Estratégia:
1. **Solution segmentation por form** — dev A edita só `account`, dev B só `contact`
2. **Form Editor → Save → Export** para regerar FormXml limpo (não edite o XML manualmente para mudanças cosméticas)
3. `pac solution sync` antes de edit para baseline atualizada
4. PR review com `git diff --word-diff` no FormXml para legibilidade

### 10. Sub-grid filtering avançado

Filtros estáticos via FormXml `<filter>` (descritos acima) cobrem casos simples. Para filtros dinâmicos baseados no record pai:

```javascript
// Filter sub-grid baseado em campo do form
function applyDynamicFilter(executionContext) {
  const fc = executionContext.getFormContext();
  const accountType = fc.getAttribute("accounttype").getValue();
  const grid = fc.getControl("opportunities_subgrid");

  const fetchXml = `<fetch>
    <entity name="opportunity">
      <filter>
        <condition attribute="opportunitytype" operator="eq" value="${accountType}"/>
        <condition attribute="statecode" operator="eq" value="0"/>
      </filter>
    </entity>
  </fetch>`;

  grid.setFilterXml(fetchXml);
  grid.refresh();
}
```

Evite `addPreSearch` — funciona mas é mais frágil para filtros que dependem de múltiplos campos.

### 11. Quick Create Forms

Quick Create — formulário compacto (5-7 campos) acionado de inline lookup ou botão `+ New`. Use para entidades com modelo simples (contact, lead, task).

| Quando | Quando NÃO |
|--------|------------|
| Inline create de related (ex: nova task num form de account) | Entidade com 30+ required fields |
| Captura rápida (lead capture, support intake) | Workflow de aprovação multi-stage |
| Mobile-first scenarios | Formulário com sub-grids ou BPF |

Configure em Form Editor → New → Quick Create. Default: o tipo `Quick Create` é selecionado automaticamente em inline lookups.

### 12. Side Pane navigation (UCI)

API moderna para mostrar related records sem sair do form atual:

```javascript
// Abrir lista de cases relacionados em side pane
async function openRelatedCases(primaryControl) {
  const accountId = primaryControl.data.entity.getId();
  await Xrm.App.sidePanes.createPane({
    title: "Cases relacionados",
    paneId: "relatedCases",
    canClose: true,
    width: 400
  }).then(pane => {
    pane.navigate({
      pageType: "entitylist",
      entityName: "incident",
      viewId: "<view-guid>"
    });
  });
}
```

Use em ribbon buttons (vs modal dialog) para preservar contexto. Não use para fluxos transacionais (use Custom Pages embedded).

## Anti-Patterns

- Form principal com 200+ campos — refactor em tabs ou quick view
- Sub-grid sem filter — pull de toda entidade
- BPF com 25 stages — refactor em múltiplos BPFs ou Power Automate
- View pública mostrando todos os 150 campos da entidade
- Misturar Business Rule + JS no mesmo campo
- Editar FormXml manualmente para mudanças cosméticas (use Form Editor + re-export)
- Usar `Xrm.Page` em código novo (deprecated; use `executionContext.getFormContext()`)
- Business Rule síncrona chamando Web API (bloqueia UI; use async ou JS)
- Side pane com 5+ panes simultâneos (poluição visual; user perde contexto)
