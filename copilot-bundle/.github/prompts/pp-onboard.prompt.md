---
description: Bootstrap o orquestrador num projeto que JÁ EXISTE no tracker externo (sem ter passado por /pp-intake). Pulls todos os cards do escopo (epic/area/query/tag), gera summary do projeto, cria ./_LLM/intake/<slug>.md retroativo com P10 marcado como imported-pre-approved + cache de IDs T0N→externalId. Após isso, /pp-pickup e /pp-resume-demand funcionam normalmente.
agent: agent
argument-hint: <scope> [--slug <name>] [--client <client>]
---

# /pp-onboard

**Input**: ${input:args}

Caso típico: você herdou um projeto que já está totalmente lançado no Azure DevOps (epic + N tasks). Você quer que o orquestrador entenda o **panorama completo** antes de pegar uma task específica — não rodar intake (P0-P10 não fazem sentido pra projeto pré-existente), mas ter o state file + cache de IDs preparados para `/pp-pickup` e `/pp-resume-demand` daqui pra frente.

## Quando usar (vs alternativas)

| Caso | Use |
|------|-----|
| Projeto novo, ainda não há nada no tracker | `/pp-intake` (12 fases) |
| **Projeto inteiro já no tracker, primeira sessão minha** | **`/pp-onboard <scope>`** |
| Projeto já onboarded (`./_LLM/intake/<slug>.md` existe), continuar execução | `/pp-resume-demand <slug>` |
| Cards isolados, não-vinculados a projeto | `/pp-task <id>` (single) ou `/pp-pickup` |

## Comportamento

### Step 1 — Identificar escopo

`<scope>` aceita:

- **Epic ID** (ADO `AB#100`, Jira `ACME-1`, GH issue) → usa o epic como root, pulls children/linked
- **Area path** (`Acme\Visitas\Obra` — backslash literal, ADO matcha string exata) → ADO query por areaPath
- **Tag** (`demanda:visitas-obra`) → ADO/Jira query por tag/label
- **Query/board URL** → executa query como source-of-truth
- **Project name + filter** → Jira project ACME + JQL custom

Se ambíguo, `AskUserQuestion` ("Qual escopo? Epic / Area path / Tag / Query?")

### Step 2 — Detect tool + auth

Mesma lógica de `/pp-task` e `/pp-pickup` — URL pattern + env + `git remote`. Aborta com instrução acionável se não autenticado.

### Step 3 — Pull cards

Invoca: `Task(subagent="work-tracker-engineer", prompt="ONBOARD mode (variante de STATUS): tool=<tool>, scope=<scope-spec>. Retorne TODOS os cards do escopo (sem cap padrão; se >100, retorne os 100 mais relevantes ordenados por estado: Active → Blocked → To Do → Done recente). Para cada card inclua (externalId, title, description-summary 200chars, type, state, parent, areaPath, assignedTo, tags, dependencies, lastModified, estimateHours, actualHours). Inclua também metadata do epic pai se houver: title, description, criadoEm, owner. Em deskpro, passe TAMBEM instance=<slug> e env=<env> (o trackerConfig mora no consultancy.md da consultoria).")`

### Step 4 — Detect cliente

`Glob ./_LLM/context/*.md`:
- 0 arquivos: pergunta se quer criar `./_LLM/context/<client>.md` agora (skill `pp-knowledge-curation-patterns`) ou seguir sem contexto cliente
- 1 arquivo: confirma `AskUserQuestion` "Esta demanda é para o cliente <X>?"
- 2+ arquivos: lista, pergunta qual

Permite override via `--client <name>`.

### Step 5 — Slug

`--slug <name>` ou heurística do epic title / scope (ex: epic "Visitas de Obra Acme" → `visitas-obra-acme`). Confirma com `AskUserQuestion` se não confiante.

Verifica que `./_LLM/intake/<slug>.md` não existe ainda (senão sugere `/pp-resume-demand <slug>` em vez deste command).

### Step 6 — Gerar project summary

Output em pt-BR ao usuário:

```markdown
# Projeto onboarded: <slug>

**Cliente**: <X>
**Tracker**: <tool> · <board/query/area>
**Epic pai**: <id> — "<title>" (criado em <date> por <owner>)

## Panorama

- Total de cards: 47
- Por estado:
  - 🟢 Done/Resolved: 12
  - 🟡 Active/Doing: 3
  - ⚪ To Do: 28
  - 🔴 Blocked: 4

## Top blockers

1. AB#1242 — "Aprovação DLP HTTP connector" — bloqueando 5 tasks downstream
2. AB#1255 — "Service Principal sem Application User no Dataverse" — bloqueia plugins
3. ...

## Tasks em andamento (Active)

- AB#1234 — "AccountValidator FakeXrmEasy tests" — assigned: Frans · last edit 2h ago
- AB#1238 — "Canvas form submit handler" — assigned: Frans · last edit 1d ago
- ...

## Próximas no pipeline (To Do, sem dep não-resolvida, ordenadas por priority)

- AB#1240 — "PCF CreditWidget setup"
- AB#1245 — "Logic App nightly ETL"
- ...

## Calibration baseline

Tasks done com estimateHours/actualHours diferentes de zero:
- dataverse-schema: estimate 8h vs actual avg 11h (+37%)
- pcf: estimate 16h vs actual 14h (-12%)

(usado pra ajustar estimates futuros)
```

### Step 7 — Criar state file retroativo

Grava `./_LLM/intake/<slug>.md` com a estrutura padrão do `pp-orchestrator`, mas:

- Phase Pré CONTEXT_LOAD: marcado `[x] · imported · cliente=<X> · loaded N ADRs prévios + calibration` (se context existia)
- P0 TRACKER_DISCOVERY: marcado `[x] · imported · resposta=<tool> (pré-existente)`
- P1 TRACKER_INSPECT: marcado `[x] · imported · org=X project=Y · N items existentes` + cache de IDs em `### P1 referência`
- **P2 a P9 marcados `[x] · imported-from-tracker`** com placeholder explicativo: "Demanda pré-existente; objetivo/stakeholders/inputs/outputs/constraints/acceptance/artefatos não foram capturados via intake estruturada. Veja epic pai no tracker para o contexto original."
- **P10 VALIDATION_GATE: `[x] · Aprovar (imported-pre-approved) · <ts>`** — formato dual com `Aprovar` literal **garante compatibilidade com o validator do `/pp-resume-demand`** (que checa P10 = "Aprovar"). O sufixo `(imported-pre-approved)` preserva audit trail de que a aprovação veio via onboarding e não via P10 GATE explícito do `/pp-intake`.

Section `### P9 cards provisionados`: tabela `T0N | externalId | title | state | type | dependencies` com todos os cards retornados.

**Section `### Onboard scope` (NOVO — específico para demandas onboarded)**: persiste o filtro original usado no Step 3 para que `/pp-resume-demand <slug>` saiba como re-pesquisar os cards. Sem isso, demandas onboarded por areaPath/tag/query não são recuperáveis (cards não têm tag `demanda:<slug>` automaticamente — onboarding não modifica os cards existentes para evitar intrusão).

```markdown
### Onboard scope

**Tipo**: epic | areaPath | tag | query
**Valor**: <conteúdo>
**Tracker**: <tool>
**Org/Project**: <X>/<Y>
**Onboarded em**: <ISO 8601>

# Exemplos:
# - epic: AB#100 (parent epic ID — re-fetch via children/linked)
# - areaPath: Acme\Visitas\Obra (re-query: System.AreaPath under this path)
# - tag: demanda:visitas-obra (re-query: tag exists)
# - query: <ADO query GUID> ou <Jira JQL string>
```

`/pp-resume-demand` lê esta seção e usa o `Tipo + Valor` como filter no STATUS mode (em vez de assumir tag-based default). Para demandas criadas via `/pp-intake` (não-onboarded), a seção não existe e o validator usa o default `tag:demanda:<slug>`.

Section `Auditoria`: log inicial `<ts> · /pp-onboard executado · imported N cards de <scope>`.

### Step 8 — AskUserQuestion: próxima ação

```
Projeto contextualizado. Próximo passo?
- (a) /pp-pickup — escolher card da minha fila
- (b) /pp-task <id> — pegar card específico (sugerido: AB#1234 que tá Active assigned to me)
- (c) /pp-resume-demand <slug> — começar a executar próximas tasks
- (d) Parar aqui — só queria entender o projeto
```

## Flags

- `--slug <name>` — força o slug em vez de inferir
- `--client <name>` — força o contexto cliente (skip detection)

## Examples

```
/pp-onboard AB#100
# → epic ADO 100, pulls children/linked, gera summary, cria ./_LLM/intake/visitas-obra.md

/pp-onboard "Acme\\Visitas\\Obra"
# → query por areaPath ADO

/pp-onboard demanda:visitas-obra --slug visitas-obra-acme
# → query por tag, slug forçado

/pp-onboard https://dev.azure.com/contoso/Acme/_workitems/recentlyupdated/
# → URL de query board do ADO; --client questionado se não detectado
```

## Hard rules

1. **Não roda intake** — todas as fases P0-P10 são marcadas como `imported`
2. **Tracker é a fonte única** — não cria `./backlog/*.json` (hook bloqueia mesmo)
3. **Idempotente em re-execução** — se `./_LLM/intake/<slug>.md` já existe, NÃO sobrescreve; sugere `/pp-resume-demand <slug>` em vez disso
4. **State file marcado claramente como imported** — distintive das demandas que passaram por intake real (importante para auditoria + decisões de revisar P2-P7 manualmente depois)

## Output

- Project summary em pt-BR exibido ao usuário
- `./_LLM/intake/<slug>.md` criado com fases marcadas `imported`
- AskUserQuestion final com 4 próximas ações sugeridas

Skills: `pp-delivery-flow`, `work-tracker-sync-flow`. Reference: `pp-orchestrator` Mode 5 (ONBOARD).
