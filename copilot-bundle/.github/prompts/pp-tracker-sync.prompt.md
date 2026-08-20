---
description: Aplica sync incremental de transições da sessão atual no tracker (PATCH idempotente). Flag --final dispara close-out (resumo no card pai + report).
agent: agent
argument-hint: "[--final] [demanda-slug]"
---

# /pp-tracker-sync

**Input**: ${input:args}

Aplica no tracker as transições de estado que aconteceram nesta sessão (TodoWrite ↔ cards). **Não lê arquivo `./backlog/<slug>.json`** — o tracker é a única fonte de verdade; este comando apenas materializa nele as mudanças que ainda estão só na sessão.

## Modos

### Sem flag — incremental

Para cada item do TodoWrite com mudança não propagada:
- transição `pending → in_progress` → PATCH state + comentário "iniciado"
- transição `in_progress → done` → PATCH state + completedWork + handoff comment
- transição `→ blocked` → tag `blocked` + comentário com razão

### Com `--final` — close-out

Adicional ao incremental:
- Tasks `done` → fecha (state=Closed/Resolved)
- Tasks `in_progress` → comment com snapshot de progresso
- Tasks `blocked` → tag `blocked` + comment com razão
- Comentário de sumário no card pai (epic/feature) com link para `./_LLM/reports/<date>.md`

**Helpdesk (`deskpro`)**: não há card pai — o close-out atualiza o **plan-comment** do próprio chamado
(`v` incrementado). E com todas as tasks `done`, o agent devolve `needs_clarification` em vez de
resolver: fechar um chamado pode disparar pesquisa de satisfação ou parar contador de SLA no sistema da
consultoria, então a transição final é sua, não dele. Escrita desabilitada (`authorization.informed` não
é `true`) ⇒ nada é postado e o resumo sai na sessão para você colar.

## Comportamento

1. Identifica demanda: argumento ou intake mais recente em `./_LLM/intake/`
2. Lê do `./_LLM/intake/<slug>.md` o cache de IDs (`task T0N → externalId`) e o state da sessão (TodoWrite atual)
3. Se cache de IDs estiver vazio: orienta o usuário a rodar `/pp-intake` primeiro (P1/P9 popula a referência) ou `/pp-tracker-import` para inspecionar o tracker
4. Invoca: `Task(subagent="work-tracker-engineer", prompt="SYNC mode (--final?), tool=<tool>, items=[{externalId, newState, actualHours?, comment?}, ...]. Aplique idempotente. Sem leitura/escrita de arquivo de backlog. Em deskpro, passe TAMBÉM instance=<slug> e env=<env>; o externalId vem composto (DP#<chamado>::T0N) e o debounce de status é seu.")`
5. Mostra resumo: N tasks atualizadas, K comentários postados

## Output

Atualiza state file `./_LLM/intake/<slug>.md` na seção Auditoria com timestamp do sync. Nenhum `./backlog/*.json` envolvido.

Skills: `work-tracker-sync-flow`.
