---
name: pp-context-management-patterns
description: "Compactação semântica do contexto vivo em sessões longas do Execution Loop — working summary pattern (reter 1-2 linhas por task done, não o handoff completo), checkpoint semântico a cada K tasks consolidado no state file, reset inteligente preservando constitution + ADRs + tasks pending. Distinto de resumability (persistência) e de verbosidade enxuta no tracker (output). Owner: pp-orchestrator."
---

> Derivado de `skills/pp-context-management-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# PP Context Management Patterns

Em sessões longas do Execution Loop (muitas tasks), o **contexto vivo** do orquestrador infla: handoffs completos, outputs verbosos de execuções anteriores, ida-e-volta de test gates. Isso dilui a atenção — as regras críticas (constitution, ADRs) viram agulha no palheiro (*lost in the middle*) e a qualidade da orquestração cai. A **compactação semântica** mantém o contexto de trabalho enxuto sem perder o núcleo.

## Três coisas distintas (não confundir)

| Mecanismo | O que é | Onde vive |
|-----------|---------|-----------|
| **Resumability** | Persistir estado pra retomar em outra sessão | `./_LLM/intake/<slug>.md` (state file) |
| **Verbosidade enxuta** | Comprimir o **output** postado no tracker | `work-tracker-sync-flow` (comments ≤7 linhas) |
| **Compactação semântica** (esta skill) | Comprimir o **contexto vivo** *durante* o loop | Working summary + checkpoint no state file |

Resumability persiste; verbosidade enxuta é sobre o que sai pro tracker; **compactação é sobre o que o orquestrador retém na cabeça enquanto trabalha.**

## Working summary pattern

Por task `done`, **não retenha o handoff completo** no contexto. Retenha 1-2 linhas:

```
T03 done · AccountValidator + 5 testes (87%) · decisão: singleton p/ reuso de contexto · artefatos: src/Plugins/AccountValidator.cs
```

Detalhe completo já está no **tracker** (handoff comment) e no **state file** — referencie de lá quando precisar, não carregue no contexto por default. O que fica vivo: o resumo compacto + o que é dependência de tasks futuras.

## Checkpoint semântico

A cada **K tasks** (default **4**) ou quando o contexto ficar longo, consolide no state file uma seção compacta e passe a operar a partir dela ("reset inteligente"):

```markdown
### Working summary (compact) — <ISO 8601>
**Constitution/ADRs ativos**: <refs — sempre preservados>
**Done (K)**: T01 (tabela visit + FLS) · T03 (AccountValidator 87%) · T05 (canvas form)
**Pending**: T07 (PCF, dep T05) · T08 (blocked: DLP admin)
**Decisões-chave que afetam pendentes**: usar SP `acme-sap-sp` p/ integração; sem retry interno nos plugins
```

Depois do checkpoint, o orquestrador continua o loop referenciando **essa seção**, não o histórico verboso das K execuções. O que **nunca** é dropado: regras da constitution, ADRs, e decisões que afetam tasks pendentes.

## Quando aplicar (e quando NÃO)

- **Aplique**: Execution Loop com ≥ K tasks numa sessão; demandas grandes; quando você percebe o modelo "perdendo o fio" (ignorando regra combinada, repetindo pergunta já respondida).
- **NÃO aplique**: `/pp-task` avulso (1 task), sessões curtas, ou quando o contexto ainda cabe folgado — compactar cedo demais custa detalhe sem ganho.

## Anti-patterns

- **Compactar cedo demais** — perde decisão/premissa que ainda era relevante. Espere o K ou o sinal de diluição.
- **Dropar regra da constitution no reset** — a constitution é o **núcleo preservado**, nunca o cortado. (Sinergia com o constitution injection: a compactação mantém o contexto enxuto; a injection re-ancora as regras no executor.)
- **Confundir com resumability** — checkpoint semântico é pra compactar o contexto *vivo*, não substitui o state file persistente (que continua sendo a fonte de retomada cross-sessão).
- **Perder rastreabilidade** — o detalhe completo tem que continuar recuperável no tracker/state file; a compactação é do contexto de trabalho, não do registro auditável.

## Referência

- Owner: `pp-orchestrator` (Execution Loop — compaction checkpoint após "find next batch").
- Irmãs: `pp-constitution-patterns` (re-ancoragem das regras no executor), `work-tracker-sync-flow` (verbosidade enxuta do output), `pp-delivery-flow` (Context Persistence Rules).
