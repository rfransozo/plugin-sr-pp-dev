---
name: pp-knowledge-curation-patterns
description: "Knowledge curation + schema dos arquivos de contexto — hierarquia 4-level (me/consultoria/cliente/projeto), enum canônico de tracker e bloco trackerConfig, formato observed-changes (per-cliente + global), proposed-skill-updates, error-patterns, decision rules para \"isto é mudança real ou anomalia\", aplicação de updates em skills do plugin install dir."
---

> Derivado de `skills/pp-knowledge-curation-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Knowledge Curation Patterns

## When to Activate

- Specialist topa erro inesperado → registra em error-patterns
- learn-watcher detecta change → propose update
- Sessão completa + observações estruturais → append em observed-changes
- User aprova skill update → aplicar + log

## Storage layout — hierarquia 4-level

O plugin operates com **4 níveis de contexto em cascata**: `me → consultoria → cliente → projeto`. Veja `pp-orchestrator` Phase Pré CONTEXT_LOAD para mecanismo de carregamento.

```
~/.claude/plugin-sr-pp-dev/contexts/                   # GLOBAL per-machine (canônico)
├── me.md                                              # NÍVEL 1: VOCÊ
│
├── <consultoria-A>/                                   # NÍVEL 2: CONSULTORIA
│   ├── consultancy.md
│   └── clients/
│       ├── <cliente-X>.md                             # NÍVEL 3: CLIENTE
│       └── <cliente-Y>.md
│
└── <consultoria-B>/
    ├── consultancy.md
    └── clients/
        └── <cliente-Z>.md

~/.claude/plugin-data/sr-pp-dev/                       # GLOBAL — caches/logs operacionais (não versionados pessoalmente)
├── observed-changes.md                                # mudanças MS-globais cross-cliente
├── learn-cache-index.md                               # índice de pesquisas globais learn-watcher
└── skill-update-history.md                            # histórico de updates aplicados em skills do plugin

C:\dev\<consultoria>\<cliente>\<projeto>\              # PER-PROJETO (working dir)
├── .mcp.json                                          # config MCP per-projeto (ex: tracker org hardcoded)
├── context/
│   ├── project.md                                     # NÍVEL 4: PROJETO (objetivo, stakeholders, scope)
│   ├── <client>.md                                    # LEGACY (compat) — equivalente ao canônico em ~/.claude/.../clients/
│   ├── <client>-changes.md                            # observed-changes tenant-específicas
│   ├── <client>-calibration.md                        # calibração estimate vs actual (legacy; preferred no client.md canônico)
│   ├── learn-cache.md                                 # cache learn-watcher per-projeto
│   ├── error-patterns.md                              # log de error patterns repetidos
│   ├── proposed-skill-updates/                        # propostas pendentes
│   │   └── copilot-studio-patterns-2026-04-26.md
│   └── applied-updates/                               # propostas aplicadas (arquivo)
├── intake/
│   └── <slug>.md                                      # state file da demanda atual
├── decisions/
│   └── ADR-NNN-<slug>.md                              # ADRs do projeto
├── plans/
│   └── <slug>.md                                      # PRD
├── docs/
│   └── architecture.md                                # diagrama mermaid
└── reports/
    └── <YYYY-MM-DD>.md                                # status reports
```

### Cascata de leitura

Plugin lê na ordem `me → consultoria → cliente → projeto` em todo entry mode. Conflitos: específico ganha. Aditivos (ADRs, calibração, structural learnings): merge.

### Compatibilidade legacy

Path `./_LLM/context/<client>.md` (legacy, no projeto) **continua funcionando**. Quando ambos canônico e legacy existem para o mesmo cliente, **canônico ganha** (mais centralizado, multi-projeto). Recomendação: usar canônico em `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/clients/<X>.md` como source of truth; deixar `./_LLM/context/<client>.md` apenas se você quer versionar com o repo do projeto.

## Tracker — enum canônico e `trackerConfig`

### Enum canônico (source of truth)

Todo lugar que decide fluxo com base na ferramenta de tracker usa **estes valores**, literalmente:

```
azure-devops | jira | planner | github-projects | deskpro
```

Aliases aceitos **apenas** em argumento de CLI (`--tool`), normalizados para o canônico antes de qualquer decisão:

| Alias | Canônico |
|-------|----------|
| `ado` | `azure-devops` |
| `github`, `gh` | `github-projects` |
| `msplanner` | `planner` |
| `helpdesk` | `deskpro` |

> Regra do `CLAUDE.md` ("Enum value usado em decisão de fluxo deve estar declarado no schema/contrato"): não invente grafia nova. Ao adicionar um tracker, adicione **aqui primeiro**, depois nos consumidores.

> **`deskpro` está em rollout.** É a classe de tracker tipo helpdesk (ver `deskpro-patterns`). **Suportado hoje**: descoberta e configuração (`/pp-tracker-connect`, modo CONNECT) e **leitura** (`/pp-tracker-import`, `/pp-pickup`, `/pp-task`; modos INSPECT / STATUS / MY_QUEUE). **Ainda não**: comentário, mudança de status e o Intake Protocol — o P0 não oferece a classe porque o P9.4 PROVISION é mandatory e `capabilities.create: false` não teria saída. Deliberado: oferecer a opção antes de existir a operação seria UX quebrada.

### Enum de estado normalizado

Independente da ferramenta, o plugin raciocina sobre **quatro** estados. Este é o vocabulário que o Execution Loop usa para decidir transição:

```
pending | in_progress | blocked | done
```

O estado literal da ferramenta (`Active`, `Em andamento`, `In Review`…) é preservado à parte — ver `normalizedState` no contrato do `work-tracker-engineer`. Mapeamento literal→normalizado por ferramenta: `work-tracker-sync-flow`.

### `trackerConfig` — bloco de configuração da instância

Declarado no **`consultancy.md`** (a ferramenta pertence à consultoria, não ao cliente). O `client.md` pode sobrescrever campos pontuais; o projeto apenas **aponta** para qual instância usar.

```yaml
trackerConfig:
  tool: azure-devops                # enum canônico acima
  displayName: "ADO Contoso"        # rótulo humano desta instância
  instance: contoso                 # slug — namespace de credencial e de config
  defaultEnvironment: prod
  environments:
    prod: { orgUrl: https://dev.azure.com/contoso, project: PowerPlatform }
    hml:  { ... }                   # opcional
  credentialRef: ado-contoso        # chave lógica no credential store — NUNCA o valor
  capabilities:                     # o que esta instância permite de fato
    read: true
    comment: true
    updateStatus: true
    create: true                    # false em trackers read-mostly (helpdesk)
    delete: false                   # sempre false, por política
  limits: { maxRowsPerRequest: 200, maxPagesPerQuery: 5, minIntervalMs: 0 }
```

**Regras**:

- **Nenhum segredo aqui.** `credentialRef` é uma chave lógica; o valor vive no credential store da máquina. Token/senha/PAT nunca entram em arquivo de contexto.
- **`capabilities` é descoberto, nunca presumido.** É o que permite um tracker read-mostly degradar com elegância em vez de falhar.
- **`instance` namespaceia credenciais** — é o que torna possível operar várias consultorias na mesma máquina sem colisão.
- **Trackers de schema descoberto** (classe `deskpro`) estendem o bloco com `discovery.*` — `schemaSource`, `driftSentinel`, `driftSentinelKind`, `rlsProbe`. O schema da extensão vive em `deskpro-patterns` e **só lá**, para não virar duas cópias que divergem. O que vale como regra geral: antes de qualquer escrita, confira o sentinela de drift; `driftSentinelKind: none` significa que **não há detecção**, não que não há drift.

Consumidores: `commands/pp-tracker-status.md`, `commands/pp-deploy.md`, `agents/work-tracker-engineer.md`.

## Schema dos 4 arquivos de contexto

### Nível 1: `me.md`

```markdown
# Você (cross-consultoria)

## Calibração pessoal (estimate × actual)
- dataverse-schema: você é em média +20% sobre baseline
- pcf: você é -10% (mais rápido que baseline)
- (atualizado automaticamente após N≥10 demandas)

## Preferências
- **Idioma**: pt-BR
- **Modelo default**: opus (o orchestrator pode override por agent)
- **Saída em PRs**: draft sempre

## Aprendizados pessoais cross-cliente
- (lições gerais, ex: "sempre validar DLP antes de prometer integração HTTP")
```

### Nível 2: `consultancy.md`

```markdown
# Consultoria <Nome>

## Standards
- **Code review checklist**: <link ou inline>
- **ADR template**: usa o do plugin OU custom em `<path>`
- **Tech stack autorizado**:
  - Power Apps Premium / Power Automate Premium / Dataverse permitido
  - Azure: Functions, Logic Apps Standard, Bicep AVM, Cosmos DB SQL API
  - Não-autorizado: <X>, <Y>
- **Tracker padrão**: Azure DevOps (org default `<consultoria-org>` se nada específico)

## Tracker desta consultoria

```yaml
trackerConfig:
  tool: azure-devops
  displayName: "ADO Contoso"
  instance: contoso
  defaultEnvironment: prod
  environments:
    prod: { orgUrl: https://dev.azure.com/contoso, project: PowerPlatform }
  credentialRef: ado-contoso
  capabilities: { read: true, comment: true, updateStatus: true, create: true, delete: false }
  limits: { maxRowsPerRequest: 200, maxPagesPerQuery: 5, minIntervalMs: 0 }
```

(schema completo em `## Tracker — enum canônico e trackerConfig` acima)

## Billing
- Rate por task.type (USD/h):
  - dataverse-schema: 150
  - plugin-cs: 180
  - pcf: 200
  - architecture-decision: 250

## Calibração da consultoria
- (média entre todos clientes; usado como fallback quando client.md não tem)

## Aprendizados estruturais cross-cliente
- (padrões repetidos — ex: "tenants regulados sempre exigem MI + KV reference")
```

### Nível 3: `<cliente>.md` — arquivo do cliente (com identity duality)

> Localização canônica: `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/clients/<cliente>.md` (nome do arquivo é o slug do cliente, ex: `acme.md`). Legacy compat: `./_LLM/context/<cliente>.md` no working dir do projeto.

```markdown
# Cliente <Acme>

## Identity duality

### Tracker (quem está logado no sistema de gestão)
- **Tool**: `azure-devops | jira | planner | github-projects` (enum canônico — ver seção acima)
- **Instância**: `contoso` (herda o `trackerConfig` do `consultancy.md`; declare aqui só o que for override)
- **Org/Project**: dev.azure.com/contoso → projeto "PowerPlatform"
- **Auth method**: az login (Entra ID corporate) | PAT | Service Principal
- **Identity source**: `mcp__ado__core_get_identity_ids` resolve em runtime (não armazene email/UPN aqui)

### Tenant (quem executa actions nos ambientes do cliente)
- **Tenant URL**: acme.crm.dynamics.com
- **Auth method**: delegated (sua conta corporate é guest) | service-principal | application-user
- **SP details (se aplicável)**: name=`acme-deploy-sp`, app-id em `~/.claude/.../secrets/<sp-config>`, KV ref se houver
- **Application User no Dataverse**: `acme-deploy-sp` registrado com role System Customizer

### Mesma identidade?
- `same_as_tracker: true | false`
  - **true**: assume mesma conta no tracker e no tenant — comments no tracker em 1ª pessoa direto
  - **false**: tracker é uma conta, tenant é outra (ex: SP) — comments podem citar "via SP `<name>`" quando relevante para auditoria, mas continuam em 1ª pessoa do operador

## Ambientes Power Platform
- DEV: acme-dev.crm.dynamics.com — solution import permitido
- UAT: acme-uat.crm.dynamics.com — solution import via pipeline
- PRD: acme-prd.crm.dynamics.com — solution import via pipeline com approval gate

## Publisher prefix
- `acme_`

## DLP
- Business: Dataverse, SharePoint, Outlook, Teams, OneDrive, Office 365 Users
- Non-business: Twitter, RSS, Notify
- Blocked: HTTP (sem allowlist), Custom AcmeApi (não aprovado ainda)

## ADRs ativos (de demandas anteriores)
- ADR-001 — Bicep AVM em vez de Terraform (2026-03-12)
- ADR-002 — Cosmos DB SQL API para audit log (high-volume)
- ADR-003 — Cloud Flows com Concurrency Control = 1 para flow X (race condition reportada)

## Calibração específica do cliente
- pcf: +30% sobre baseline da consultoria (designs do cliente são complexos)
- dataverse-schema: matches consultancy avg

## Aprendizados estruturais (acumulados)
- 2026-04-30: tenant bloqueia outbound HTTP exceto allowlist específica
- 2026-04-15: SP "acme-deploy-sp" não tem permission em Custom API publish; usar conta delegada
```

### Nível 4: `project.md` (per-projeto)

```markdown
# Projeto <visitas-obra-acme>

## Objetivo de negócio
Reduzir 70% retrabalho em relatórios de visita técnica.

## Stakeholders
- Sponsor: João Silva (Diretor Operações Acme)
- Users: Equipe de campo (~40 usuários, mobile-first)
- Consumidores do output: Engenheiros (web/desktop)

## Sponsor + tracker
- `tracker: azure-devops` · `tracker_instance: contoso` · `tracker_environment: prod`
- Tracker query: tag `demanda:visitas-obra` no ADO contoso/PowerPlatform
- Parent epic: AB#100 "Visitas de Obra"

> O projeto **aponta** para a instância; não redeclara URLs nem credenciais. Trocar `tracker_instance` reaponta a demanda inteira sem tocar em mais nada.

## Deadline / scope cobrado
- Go-live: 2026-06-15
- Fora-de-scope: integração com sistema X (fase 2)

## Dependências externas
- API Acme Trabalhadores (custom connector aprovado em 2026-04-20)
- DLP signoff pendente para premium connector Y
```

### Legacy formats (mantidos para compatibilidade)

Os arquivos abaixo continuam suportados quando aparecem em `./_LLM/context/`:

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
- Source proposal: ./_LLM/context/proposed-skill-updates/copilot-studio-patterns-2026-04-26.md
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

1. learn-watcher gera `./_LLM/context/proposed-skill-updates/<skill>-<date>.md`
2. SessionStart hook ou /pp-intake-status notifica usuário
3. Usuário lê proposta → marca checkbox (Apply / Discard / Manual)
4. Se Apply:
   - Notifica orchestrator
   - Orchestrator invoca learn-watcher: "Apply proposal X"
   - learn-watcher faz Edit no skill file (plugin install dir)
   - Move proposal: `./_LLM/context/proposed-skill-updates/` → `./_LLM/context/applied-updates/`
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
