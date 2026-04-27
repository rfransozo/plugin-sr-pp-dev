---
name: model-driven-patterns
description: Model-Driven Apps — FormXml, views (savedquery + advanced find), business rules vs JS, Business Process Flows, sitemap, dashboards, charts.
origin: Plugin Sr PP Dev
---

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

## Anti-Patterns

- Form principal com 200+ campos — refactor em tabs ou quick view
- Sub-grid sem filter — pull de toda entidade
- BPF com 25 stages — refactor em múltiplos BPFs ou Power Automate
- View pública mostrando todos os 150 campos da entidade
- Misturar Business Rule + JS no mesmo campo
