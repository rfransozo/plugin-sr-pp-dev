---
name: office-scripts-patterns
description: Office Scripts — TypeScript automation para Excel/Word/PowerPoint, integração com Power Automate, limitações vs VBA vs Office Add-ins.
---

> Derivado de `skills/office-scripts-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Office Scripts Patterns

## When to Use Office Scripts

- Automação reproducible em Excel Online (web)
- Integração com Power Automate via "Run script"
- Substituir VBA em planilhas modernas (cloud-first)

**NÃO use** quando:
- Cliente desktop (use Office Add-ins ou VBA legado)
- Necessita acesso filesystem local (use Add-in)
- Volume massivo de dados (use Functions + Graph)

## Boilerplate

```typescript
function main(workbook: ExcelScript.Workbook): { processed: number; errors: string[] } {
    const sheet = workbook.getActiveWorksheet();
    const range = sheet.getUsedRange();
    if (!range) {
        return { processed: 0, errors: ["Sheet vazio"] };
    }

    const values = range.getValues();
    const errors: string[] = [];
    let processed = 0;

    for (let row = 1; row < values.length; row++) {  // skip header
        const email = values[row][2] as string;
        if (!email || !email.includes("@")) {
            errors.push(`Linha ${row + 1}: email inválido`);
            continue;
        }
        // Process row
        processed++;
    }

    return { processed, errors };
}
```

## Integração com Power Automate

Cloud Flow trigger → "Run script" action:

1. Salve script em **OneDrive** (não shared)
2. Action `Excel Online (Business) → Run script`
3. Selecione workbook + script
4. Inputs/outputs do `main()` são auto-detectados
5. Retorno é JSON parseável no flow

## Limitações do runtime

- **Sem `fetch` / chamadas HTTP** — orquestre via Power Automate (Flow chama Office Script + chama HTTP)
- **Sem leitura filesystem** — só workbook ativo
- **Timeout 30s** por execução
- **Sem `Date.now()` UTC offset** confiável — confirme timezone do user
- **Limit 100K cells** processadas

## Casos comuns

### Limpar dados

```typescript
function main(workbook: ExcelScript.Workbook): void {
    const sheet = workbook.getWorksheet("RawData");
    const range = sheet.getUsedRange();
    if (!range) return;

    // Trim whitespace + lowercase em colunas A:C
    range.setValues(
        range.getValues().map(row =>
            row.map((cell, idx) =>
                idx < 3 && typeof cell === "string" ? cell.trim().toLowerCase() : cell
            )
        )
    );
}
```

### Aplicar formatação condicional

```typescript
function main(workbook: ExcelScript.Workbook): void {
    const sheet = workbook.getWorksheet("Sales");
    const dataRange = sheet.getRange("B2:B100");

    const cf = dataRange.addConditionalFormat(ExcelScript.ConditionalFormatType.cellValue);
    cf.getCellValue().setRule({
        formula1: "1000",
        operator: ExcelScript.ConditionalCellValueOperator.greaterThan,
    });
    cf.getCellValue().getFormat().getFill().setColor("#dff6dd");
}
```

### Pivot table

```typescript
function main(workbook: ExcelScript.Workbook): void {
    const dataSheet = workbook.getWorksheet("Data");
    const dataRange = dataSheet.getUsedRange();

    const pivotSheet = workbook.addWorksheet("Pivot");
    const pivot = workbook.addPivotTable("SalesPivot", dataRange, pivotSheet.getRange("A1"));

    pivot.addRowHierarchy(pivot.getHierarchy("Region"));
    pivot.addColumnHierarchy(pivot.getHierarchy("Quarter"));
    pivot.addDataHierarchy(pivot.getHierarchy("Amount"));
}
```

## Office Scripts vs VBA vs Office Add-ins

| | Office Scripts | VBA | Office Add-ins |
|---|----------------|-----|----------------|
| Runtime | Excel web (cloud) | Excel desktop | Excel web/desktop |
| Linguagem | TypeScript | VBA | JS/TS + manifest |
| Distribuição | OneDrive / SP | embedded em workbook | tenant catalog / store |
| HTTP/external | via Flow | via WinHttp | nativamente |
| Power Automate | nativamente | não | via webhook |

## Anti-Patterns

- Office Scripts para lógica que precisa de HTTP (use Flow)
- Não retornar erros do `main()` (Flow não vê)
- `console.log` em produção (logs aparecem só em dev)
- Hardcoded sheet/range names (parametrize)
- Loop sobre 100K linhas síncrono (chunked + async via Flow)
