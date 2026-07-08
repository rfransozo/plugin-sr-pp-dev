---
name: process-modeling-patterns
description: Modelagem formal de processos pra projetos de workflow — SIPOC (Suppliers/Inputs/Process/Outputs/Customers), Matriz RACI (Responsible/Accountable/Consulted/Informed), BPMN/mermaid flowcharts, mapping etapas → data model paramétrico em Dataverse. Inclui patterns de consolidação quando cliente traz múltiplas versões em XLSX/PPT e workshop facilitation tips pra Semana 1 de delivery.
---

> Derivado de `skills/process-modeling-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Process Modeling Patterns

## Quando usar

- Semana 1 de delivery — projeto exige SIPOC + RACI + fluxo de etapas como entregável formal
- Cliente trouxe rascunhos (RACI em XLSX com várias sheets, fluxo em PPT, processo em PDF) e precisa consolidar
- Workshop com stakeholders pra validar processo
- Mapping processo → data model Dataverse paramétrico (não-hardcoded — `Etapa` configurable)
- Decisão arquitetural: workflow stateful (parametrizable em runtime) vs hardcoded (flows fixos)

## SIPOC — template canônico

| Componente | Significado | Exemplo (Cadastro de Produtos) |
|------------|-------------|-------------------------------|
| **Suppliers** | Quem fornece input (área/sistema) | P&D, Engenharia, SAP |
| **Inputs** | O que é fornecido | EF-DMR, Descrição, Volume, Depósitos, Centros de Custo |
| **Process** | Etapas do processo (high-level, 5-7 max) | (1) Abertura → (2) Análise dados → (3) Cadastro SAP → (4) Aprovação → (5) Conclusão |
| **Outputs** | O que é produzido | SKU cadastrado, código SAP, evidências |
| **Customers** | Quem recebe o output | Produção, Financeiro, PCP |

Template markdown:

```markdown
# SIPOC — <nome do processo>

## S — Suppliers
- <Área 1>
- <Sistema externo X>

## I — Inputs
- <Documento Y>
- <Dado Z>

## P — Process (high-level)
1. <Etapa 1>
2. <Etapa 2>
...

## O — Outputs
- <Artefato A>
- <Aprovação B>

## C — Customers
- <Área receptora>
```

## Matriz RACI — template canônico

| Letra | Significado |
|-------|-------------|
| **R** | Responsible — quem executa a tarefa |
| **A** | Accountable — quem é responsável final (1 por linha) |
| **C** | Consulted — quem é consultado (input bidirecional) |
| **I** | Informed — quem é informado (output unidirecional) |

Template markdown:

```markdown
| Tarefa / Etapa | P&D | Engenharia | Suprimentos | Produção | Financeiro | TI | CQ | Logística | PCP |
|----------------|-----|------------|-------------|----------|------------|-----|----|-----------|-----|
| Abrir solicitação cadastro | R/A | I | I | I | I | I | I | I | I |
| Definir centros de custo | C | C | I | C | R/A | I | I | I | I |
| Cadastrar no SAP (recursos) | I | R/A | I | I | C | C | I | I | I |
| Aprovação final | C | C | C | C | C | I | C | C | R/A |
```

**Regras**:
- Cada linha tem **exatamente 1 A** (accountability single-point)
- R pode ser múltiplo (vários executores)
- C/I podem ser múltiplos
- Linha sem A = bug; precisa correção
- Linha sem R = bug; precisa correção

## Pattern "consolidação de múltiplas versões"

Quando cliente traz RACI em XLSX com 10+ sheets (versões rascunho, FINALÍSTICO, REV_V1, REV_V2, FINALÍSTICO (2), BACKOFFICE, etc.), pattern:

### Step 1 — Extração

```bash
# Para cada sheet relevante, extrair tabela RACI
# Usar XLSX → CSV ou python parse
# Salvar em ./_LLM/intake/<slug>/raci-versions/<sheet-name>.csv
```

### Step 2 — Comparison matrix

Construir tabela comparativa (linha = tarefa, coluna = versão):

```markdown
| Tarefa | FINALÍSTICO | REV_V1 | REV_V2 | FINALÍSTICO (2) | BACKOFFICE | Decisão final |
|--------|-------------|--------|--------|-----------------|------------|---------------|
| Abrir solicitação | R/A P&D | R/A P&D | R/A P&D | R/A P&D | — | R/A P&D |
| Cadastrar SAP | R Eng / A Sup | R Eng / A CQ | R Sup / A Sup | R Sup / A Eng | R Sup / A Sup | **REVISAR** |
```

### Step 3 — AskUserQuestion via orchestrator pra decidir conflitos

Para cada linha onde versões divergem, gerar `needs_clarification` ao orchestrator (ver `agents/pp-orchestrator.md` → "Specialist clarification protocol") com opções das versões.

### Step 4 — Output: RACI_FINAL

Single source-of-truth consolidada em markdown, arquivar versões anteriores em `./_LLM/intake/<slug>/raci-versions-archived/`.

## Pattern "input do cliente parcial" (PPT/PDF)

Quando SIPOC/fluxo vem em slide deck:

1. **Extração**: ler texto + estrutura (via python-pptx ou unzip + XML parse)
2. **Mapping pra template canônico**: campos do slide → seções SIPOC/RACI
3. **Gap analysis**: identificar o que falta (ex: Customers não claros; Outputs vagos)
4. **Validação**: AskUserQuestion via orchestrator pra preencher gaps
5. **Output formal**: markdown estruturado em `./_LLM/intake/<slug>/sipoc.md` e `raci.md`

**Não partir do zero** — sempre tentar extrair primeiro.

## BPMN / Mermaid flowchart pra fluxo multi-etapa

```mermaid
flowchart LR
    A[Abertura<br/>P&D] --> B[Análise Dados<br/>Engenharia]
    B --> C{Aprovação<br/>Suprimentos}
    C -->|Aprovado| D[Cadastro SAP<br/>Suprimentos]
    C -->|Devolução| A
    D --> E{Aprovação<br/>Financeiro}
    E -->|Aprovado| F[Conclusão<br/>PCP]
    E -->|Devolução| D
```

**Convenções**:
- Retângulo = etapa de execução
- Losango = decisão (aprovação/reprovação)
- Setas voltando = devolução/retrabalho
- Label da seta = label do gate

## Mapping etapas → data model paramétrico (Dataverse)

**Anti-pattern**: hardcoded — uma flow por etapa, condicionais aninhadas no Power Automate.

**Pattern recomendado**: paramétrico — tabelas `Etapa` (master), `EtapaConfig` (por processo), `Transicao` (permitida). State machine roda em runtime baseado em config.

```
Tabela: Etapa (master)
- EtapaId (PK)
- Nome (string)
- Ordem (int, default sort)
- TipoEtapa (option: Execucao | Aprovacao | Notificacao)
- AreaResponsavel (lookup → Area)
- SLAHoras (decimal)

Tabela: EtapaConfig (per process type)
- EtapaConfigId (PK)
- ProcessType (option: CadastroProduto | OutroProcesso)
- EtapaId (lookup → Etapa)
- Obrigatoria (bool)
- ProximaEtapaOnSucesso (lookup → Etapa)
- ProximaEtapaOnDevolucao (lookup → Etapa, nullable)

Tabela: Transicao (audit log)
- TransicaoId (PK)
- EtapaInstanciaId (lookup → EtapaInstancia)
- DeEtapa (string snapshot)
- ParaEtapa (string snapshot)
- TipoTransicao (option: Conclusao | Aprovacao | Devolucao | Reprovacao)
- ExecutadoPor (lookup → SystemUser)
- ExecutadoEm (datetime)
- Motivo (string nullable — obrigatório em Devolucao/Reprovacao)
```

Veja `workflow-orchestration-patterns` skill pra detalhes de state machine em runtime.

## Workshop facilitation tips — Semana 1

| Atividade | Duração sugerida | Output |
|-----------|------------------|--------|
| Apresentação processo atual (cliente) | 30min | Material de input registrado |
| Walkthrough do SIPOC rascunho | 45min | SIPOC validado em quadro/mural |
| Construção RACI por bloco de tarefas | 90min (2x45) | RACI consolidada |
| Identificação de gaps + áreas de iteração | 30min | Lista pendências pra próxima sessão |
| Validação fluxo (mermaid no quadro) | 45min | Fluxo aprovado por stakeholders |

**Total**: ~4h (1 dia útil). Premissa: stakeholders alinhados antes — disponibilidade confirmada na premissa da RFP.

## Anti-patterns

- **Hardcoded workflow** — cada etapa é um Cloud Flow separado com IF aninhado. Inviável manutenção quando cliente quer mudar fluxo.
- **RACI sem A único** — duas pessoas accountables = conflito de decisão garantido.
- **SIPOC sem Customers definidos** — outputs vão pra "todos" = ninguém recebe responsabilidade clara.
- **Skip workshop por pressão de cronograma** — cliente vai rejeitar entregáveis em Semana 4 por gap não validado.
- **Reusar uma versão antiga sem comparar com outras** — RACI desatualizada gera fricção operacional.

## Refs

- Skill correlata: `workflow-orchestration-patterns` (data model implementation + state machine)
- Skill correlata: `permissions-matrix-patterns` (matriz formal de perfis × ações)
- Skill correlata: `evidence-management-patterns` (evidências por etapa)
- Agent correlato: `pp-architect` (ADR Dataverse paramétrico vs SP Lists)
- Agent correlato: `pp-orchestrator` (intake P1-P7 — process modeling vive aqui)
