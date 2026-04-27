---
name: pp-knowledge-curation-patterns
description: Knowledge curation — formato observed-changes (per-cliente + global), proposed-skill-updates, error-patterns, decision rules para "isto é mudança real ou anomalia", aplicação de updates em skills do plugin install dir.
origin: Plugin Sr PP Dev
---

# Knowledge Curation Patterns

## When to Activate

- Specialist topa erro inesperado → registra em error-patterns
- learn-watcher detecta change → propose update
- Sessão completa + observações estruturais → append em observed-changes
- User aprova skill update → aplicar + log

## Storage layout

```
./context/                                         # per-projeto/cliente
├── <client>.md                                    # contexto cliente persistente
├── <client>-changes.md                            # observed-changes tenant-específicas
├── <client>-calibration.md                        # calibração estimate vs actual
├── learn-cache.md                                 # cache learn-watcher per-cliente
├── error-patterns.md                              # log de error patterns repetidos
├── proposed-skill-updates/                        # propostas pendentes
│   ├── copilot-studio-patterns-2026-04-26.md
│   └── pp-licensing-cost-patterns-2026-04-25.md
└── applied-updates/                               # propostas aplicadas (arquivo)
    └── ai-builder-patterns-2026-03-15.md

~/.claude/plugin-data/sr-pp-dev/                   # global compartilhado
├── observed-changes.md                            # mudanças MS-globais
├── learn-cache-index.md                           # índice de pesquisas globais
└── skill-update-history.md                        # histórico de updates aplicados
```

## File formats

### observed-changes.md (per-cliente OR global)

```markdown
# Observed Changes — <Acme | MS Global>

## YYYY-MM-DD — <título da mudança>

- **ANTES**: <comportamento anterior>
- **AGORA**: <comportamento atual>
- **Detectado por**: <agent name | error pattern auto-trigger | manual>
- **Skills afetadas**: <lista>
- **Status**: ⏳ pendente | ✅ aplicado | ❌ ignorado
- **Notes**: <opcional>
```

Per-cliente é para mudanças **tenant-específicas**:
- DLP atualizou no tenant
- Publisher renomeou
- Connector premium custom adicionado/removido
- Approver mudou

Global é para mudanças **MS-cross-tenant**:
- pac CLI breaking change
- Microsoft renomeia produto (Copilot Studio history)
- Pricing change
- Azure region availability
- API version deprecated

### error-patterns.md

```markdown
# Error Patterns

## Pattern: <título>

- **First seen**: YYYY-MM-DD
- **Occurrences**: N
- **Signature**: `<exact error message>`
- **Specialists affected**: <list>
- **Status**: ⏳ pesquisando | ✅ resolved | ❌ unresolvable | 🔬 auto-triggered learn-watcher
- **Resolution**: <solução aplicada se resolved>
- **Related learn-cache entry**: <link>
```

### proposed-skill-updates/<skill>-<date>.md

```markdown
# Proposta de update — <skill-name>

**Data**: 2026-04-26
**Triggered by**: <error pattern | on-demand | refresh scan>
**Source**: <Microsoft Learn URL>
**Versão mencionada**: <e.g., pac CLI 1.36.4>

## Diff sugerido

### Skill atual (skill: <path>; line: <NN>):
\`\`\`<lang>
<código atual>
\`\`\`

### Proposed:
\`\`\`<lang>
<código novo>
\`\`\`

## Outras mudanças relacionadas detectadas
- ...

## Justificativa
<por que aplicar? que riscos se NÃO aplicar?>

## Apply?

- [ ] Yes — orchestrator aplica edit ao plugin install dir + log
- [ ] No — descarta proposta
- [ ] Manual — usuário edita manualmente
```

### applied-updates/<skill>-<date>.md

(mesmo formato, mas com header "STATUS: ✅ Applied YYYY-MM-DD HH:MM by <user>")

### skill-update-history.md (global)

```markdown
# Skill Update History — Plugin Sr PP Dev

## 2026-04-26 14:42 — copilot-studio-patterns updated
- Source proposal: ./context/proposed-skill-updates/copilot-studio-patterns-2026-04-26.md
- Approved by: <user>
- Diff summary: pac copilot list flag rename --environment → --env-id
- Files touched: <plugin-install-dir>/skills/copilot-studio-patterns/SKILL.md
- Lines changed: 47, 89
- Rollback: git checkout <commit-hash>~1 -- <file>
```

## Decision rules

### "Isto é mudança real ou anomalia?"

Mudança REAL se:
- ✅ Microsoft Learn confirma + cita versão/data
- ✅ Reproduz com >= 3 specialists diferentes
- ✅ Aparece em release notes / changelog oficial
- ✅ Multiple sources independentes citam

ANOMALIA se:
- ❌ Erro intermitente sem padrão
- ❌ Não reproduz após retry/refresh auth
- ❌ Específico a uma session ou env tenant
- ❌ Sem confirmação em Learn

Anomalias NÃO geram observed-changes nem proposed-skill-updates. Vão pra error-patterns com status "investigating" e fecham com "transient" se não voltam.

### "Per-cliente ou global?"

Per-cliente:
- Tenant-specific (DLP, publisher, environment names)
- Customer-imposed (process choices)
- Specific solution decisions

Global:
- Microsoft-issued (CLI updates, pricing, deprecations)
- Cross-tenant SKU changes
- Region availability shifts

Quando duvida: per-cliente. Pode ser promovida a global depois (>=3 clientes observam).

### "Quando aplicar update vs proposta?"

**SEMPRE proposta primeiro.** Nunca apply silently.

Exceção: typo fix óbvio (sem mudança semântica). Ainda assim, log em skill-update-history.md.

## Workflow de aprovação

1. learn-watcher gera `./context/proposed-skill-updates/<skill>-<date>.md`
2. SessionStart hook ou /pp-intake-status notifica usuário
3. Usuário lê proposta → marca checkbox (Apply / Discard / Manual)
4. Se Apply:
   - Notifica orchestrator
   - Orchestrator invoca learn-watcher: "Apply proposal X"
   - learn-watcher faz Edit no skill file (plugin install dir)
   - Move proposal: `./context/proposed-skill-updates/` → `./context/applied-updates/`
   - Append entry em `~/.claude/plugin-data/sr-pp-dev/skill-update-history.md`
5. Se Discard: move proposal para applied-updates/ com header "DISCARDED"
6. Se Manual: usuário edita; learn-watcher re-checa após próxima session se aplicado

## Rollback

Se update introduziu regression:

1. Read `~/.claude/plugin-data/sr-pp-dev/skill-update-history.md` para localizar
2. `cd <plugin-install-dir> && git log skills/<name>/SKILL.md`
3. `git checkout <commit-hash>~1 -- skills/<name>/SKILL.md`
4. Append entry em history: "ROLLED BACK YYYY-MM-DD"
5. Re-abrir proposed-skill-update com flag "needs-rework"

## Anti-Patterns

- ❌ Apply skill update sem proposta + aprovação
- ❌ Misturar per-cliente vs global (DLP de Acme não vai pro global)
- ❌ Acumular error-patterns sem investigar (>30 dias sem auto-trigger learn-watcher)
- ❌ Skill update sem source citation
- ❌ Rollback sem entry em history
- ❌ Proposal sem diff claro (só "atualizar")
- ❌ Tentativa silent de aplicar update via Edit direto (deve sempre passar pelo workflow)
