---
name: xrmtoolbox-patterns
description: XrmToolBox tools — Ribbon Workbench, Plugin Registration Tool, FetchXML Builder, Solution Layers Explorer, Easy Translator, Bulk Data Updater. Quando usar cada um.
---

> Derivado de `skills/xrmtoolbox-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# XrmToolBox Patterns

## What

Suite gratuita open-source de tools para Dataverse devs. Download: https://www.xrmtoolbox.com/

Após install, conecte com env via Connection Manager (suporta Service Principal).

## Tools essenciais

### Ribbon Workbench (by Scott Durow)

Edita ribbons (command bar) de forms/grids/subgrids visualmente.

Workflow:
1. Crie solution **somente com a entidade alvo** (sem dependencies)
2. Open Ribbon Workbench → load solution
3. Add Command/Display Rule/Enable Rule
4. Publish
5. Re-import solution

Use também para:
- Auditar ribbons existentes
- Remover botões legados
- Descobrir Display Rules ocultas

### Plugin Registration Tool (PRT)

Registra plugin assemblies + steps + images.

Alternativa CLI: `pac plugin push` (preferred para CI).

Use PRT para:
- Debug com Profiler (atacha ao plugin live)
- Inspecionar steps já registrados
- Modificar step configuration sem rebuild
- Trace logs em tempo real

### FetchXML Builder (by Jonas Rapp)

Visual builder para FetchXML.

Use para:
- Construir queries complexas (LinkEntity, aggregates, filter expressions)
- Converter SQL/QueryExpression → FetchXML
- Test query antes de embedar em plugin
- Generate C# / TypeScript / OData URL equivalent

### Solution Layers Explorer

Mostra **todas as camadas** (managed/unmanaged) de cada componente.

Use para:
- Diagnosticar "por que esta customização não está funcionando" (camada acima sobrepondo)
- Identificar quem fez última edit
- Decidir remoção de camadas órfãs

### Easy Translator (by Carfup)

Bulk translate (ou export-to-Excel) de translations XML.

Use para:
- Export → Excel → translator humano → re-import
- Identificar campos sem translation
- Compare translations entre soluções

### Bulk Data Updater

Update massivo de records com filters.

Use para:
- Migrar values de OptionSet (mass change)
- Backfill colunas novas com defaults
- Limpar dados (set null)

⚠️ **Sempre faça backup antes**.

### Latebound Constants Generator (by Tanguy Touzard)

Gera constants C# para early-bound (alternative ao `pac modelbuilder`).

### Sitemap Editor

Edita sitemap visualmente.

Use para forms clássicos. Modern app uses app designer.

### Data Audit (by Carl de Souza et al.)

Audit reports de records modificados em janela de tempo.

## Practitioner workflow

| Task | Tool primário |
|------|---------------|
| "Adicionar botão 'Aprovar' no form de Account" | Ribbon Workbench |
| "Plugin não está disparando" | Plugin Registration Tool (Profiler) |
| "Query DAX-like com 5 joins" | FetchXML Builder |
| "Traduzir 200 fields para pt-BR" | Easy Translator |
| "Update do statuscode de 5000 records" | Bulk Data Updater |
| "Por que minha customização sumiu" | Solution Layers Explorer |

## Connect via Service Principal

```
Connection Manager → New connection
Type: Connection string
Connection: AuthType=ClientSecret;Url=https://acme.crm2.dynamics.com;ClientId=<id>;ClientSecret=<secret>
```

## Anti-Patterns

- Bulk Data Updater sem backup pré-execução
- Plugin Profiler ativo em prod (overhead + storage)
- Editar ribbon direct via XML em vez de Ribbon Workbench (UI-friendly)
- Ignorar Solution Layers (deploy quebra com causa não-óbvia)
- Easy Translator com auto-translate (revise pt-BR humano antes)
