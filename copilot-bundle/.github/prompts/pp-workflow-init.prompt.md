---
description: "Scaffold inicial pra Workflow Multi-Stage App (cadastro de produtos, abertura de OS, ticket mudança, etc.) — cria Dataverse tables ou SP Lists base, Cloud Flows skeleton (SLA timer, notificações, aprovação, devolução), Canvas Apps skeleton (6 telas canônicas), Power BI template (12 KPIs), ADRs base. Args: <demand-slug>."
agent: agent
argument-hint: <demand-slug>
---

# /pp-workflow-init

**Input**: ${input:args} (esperado: 1 demand-slug em kebab-case)

Bootstrap de Workflow Multi-Stage App seguindo patterns canônicos do plugin. Cria estrutura base (tables + flows + canvas + BI + ADRs) que serve de ponto de partida pra projetos como cadastro de produtos, abertura de OS, ticket de mudança, onboarding, etc.

## Quando usar

- Início de projeto de workflow multi-etapa em Power Platform
- Cliente trouxe RFP/processo mapeado e precisa scaffold rápido pra acelerar Semana 1
- Iteração 0 de demanda já passada por `/pp-intake` (P0-P9 OK, P10 aprovado)

## Pre-requisitos

1. `pp-orchestrator` já fez intake completo (P0-P10 aprovado) — `./_LLM/intake/<slug>.md` existe
2. ADRs base de arquitetura presentes ou serão gerados nesta invocação
3. Ambiente Power Platform DEV identificado
4. Permissões adequadas (criar tables Dataverse OU sites SharePoint)

## Workflow

### Step 1 — Validar input + load state

```
1. Parse ${input:args} → demand_slug (validar kebab-case)
2. Load: ./_LLM/intake/<demand_slug>.md
3. Validate: P10 = APROVADO
4. Verificar: tracker selected (P0/P8)
5. Se algum check fail → AskUserQuestion ao orchestrator pra resolver
```

### Step 2 — AskUserQuestion: rota arquitetural

```
Question: "Qual base de dados? Dataverse (recomendado pra workflows complexos com aprovações, audit, plugins) ou SharePoint Lists (mais simples, sem licença premium, ok pra workflows simples)?"

Options:
- "Dataverse" (Recommended): "Audit trail nativo, plugins C# pra business logic, melhor performance em volumes >1000 registros, requires Power Apps Premium license"
- "SharePoint Lists": "Simples, sem licença premium, ok até ~5000 registros e workflows simples; sem plugin C#; audit via SP Audit Log"
- "Microsoft Lists": "Similar a SP Lists com UI moderna; OK pra workflows pessoais; limitado em integração"

Aguardar resposta; salvar como decisão arquitetural.
```

### Step 3 — Invocar pp-architect pra ADRs base

```
Task(subagent="pp-architect", prompt="
  Gerar ADRs base pra projeto workflow-app slug=<slug>:
  
  ADR-001: Decisão de base — <Dataverse|SP Lists> com justificativa (referenciar Step 2 resposta + workflow-orchestration-patterns skill)
  
  ADR-002: Topology de Security Roles — 6 perfis canônicos (Solicitante, Responsável por Área, Aprovador, Gestor processo, Admin, Visualizador) + cobertura por entidade (use permissions-matrix-patterns skill)
  
  ADR-003: SLA calculation strategy — calculated column em Dataverse vs scheduled flow vs combinação (referenciar workflow-orchestration-patterns skill)
  
  ADR-004: Audit trail — plugin C# Post-Op vs flow trigger (Dataverse only)
  
  Output: 4 arquivos em ./_LLM/decisions/ADR-NNN-<slug>.md
")
```

### Step 4 — Invocar specialist pra criar data layer

**Se Dataverse**:

```
Task(subagent="dataverse-plugin-engineer", prompt="
  Solution name: WorkflowGestaoCadastro_<slug>
  Publisher: <do client context>
  
  Criar tabelas canônicas (ver workflow-orchestration-patterns skill pra schema completo):
  - Cadastro (header)
  - Etapa (master config)
  - EtapaConfig (per process type)
  - EtapaInstancia (uma por etapa do cadastro)
  - Aprovacao
  - Devolucao
  - LogAcao (audit)
  - Evidencia (ver evidence-management-patterns skill)
  - SistemaExternoConfig (pra códigos SAP/Silk)
  
  Relationships:
  - Cadastro 1:N EtapaInstancia (mandatory)
  - EtapaInstancia 1:N Aprovacao
  - EtapaInstancia 1:N Devolucao
  - EtapaInstancia 1:N Evidencia
  - Cadastro 1:N LogAcao
  
  Security Roles:
  - Solicitante (User-level on Cadastro: Create+Read+Write próprio; Read EtapaInstancia próprios)
  - ResponsavelArea (Business Unit-level: Read+Write EtapaInstancia da própria área; sem Create de Cadastro)
  - Aprovador (Org-level Read EtapaInstancia; Write campo aprovacao apenas)
  - GestorProcesso (Org-level Read tudo + dashboards)
  - Admin (Owner — full access)
  - Visualizador (Org-level Read tudo, no Write)
  
  OptionSets globais:
  - StatusEtapaInstancia (AguardandoInicio | EmAndamento | AguardandoAprovacao | Aprovada | Reprovada | Devolvida | Concluida | Cancelada)
  - StatusCadastro (AguardandoInicio | EmAndamento | Aprovado | Reprovado | Concluido | Cancelado)
  - TipoAcao (Criacao | Update | Aprovacao | Reprovacao | Devolucao | Conclusao | EvidenciaAnexada | EvidenciaRemovida | SLAViolation)
  - TipoEvidencia (Print | Arquivo | CodigoExterno | NumeroChamado | Comentario | URLExterna)
  - TipoEtapa (Execucao | Aprovacao | Notificacao)
  
  Output: solution exportada em ./solutions/WorkflowGestaoCadastro_<slug>_unmanaged.zip + schema.md em ./_LLM/intake/<slug>/data-model.md
")
```

**Se SP Lists**:

```
Task(subagent="sharepoint-engineer", prompt="
  Site name: <slug>-workflow
  
  Criar SP Lists equivalentes (mesmas entidades + colunas; sem OptionSets globais — usar choice columns):
  - Cadastro (Lista)
  - EtapaConfig
  - EtapaInstancia
  - Aprovacao
  - Devolucao
  - LogAcao
  - Evidencia (com Document Library separada pra arquivos)
  - SistemaExternoConfig
  
  Permissions:
  - Solicitante (Contribute em Cadastro próprio + Read em EtapaInstancia)
  - ResponsavelArea (SP Group por área, Contribute em EtapaInstancia)
  - Aprovador (Read + Edit em campos aprovacao)
  - GestorProcesso (Read em tudo)
  - Admin (Full Control)
  - Visualizador (Read em tudo)
  
  Output: links das listas + permissions matrix em ./_LLM/intake/<slug>/data-model.md
")
```

### Step 5 — Invocar power-automate-engineer pra flows skeleton

```
Task(subagent="power-automate-engineer", prompt="
  Solution: WorkflowGestaoCadastro_<slug>
  
  Criar 4 Cloud Flows skeleton (ver workflow-orchestration-patterns skill pra implementação detalhada):
  
  1. Flow_SLA_Timer (trigger: Recurrence 1h):
     - Query EtapaInstancia atrasada
     - Update Atrasada=true
     - Send notification ao Responsavel
     - Create LogAcao tipo SLA-Violation
  
  2. Flow_Devolucao_Handler (trigger: When row updated EtapaInstancia com Status=Reprovada):
     - Lookup EtapaConfig pra etapa-alvo
     - Create new EtapaInstancia da etapa alvo
     - Create row Devolucao
     - Create LogAcao
     - Update Cadastro.Status
     - Send notification ao novo responsável
  
  3. Flow_Aprovacao_Routing (trigger: When row updated EtapaInstancia com Status=AguardandoAprovacao):
     - Determine aprovador (config-driven)
     - Send Approval connector (FirstToRespond)
     - Branch on approve: update EtapaInstancia, criar próxima
     - Branch on reject: trigger flow Devolucao
  
  4. Flow_Notificacao (trigger: When row created EtapaInstancia):
     - Send email + Teams notification ao Responsavel
     - Adaptive Card com link + summary
  
  Output: flows publicadas no ambiente DEV + tabela de configuração em ./_LLM/intake/<slug>/flows-config.md
")
```

### Step 6 — Invocar power-apps-engineer pra Canvas skeleton

```
Task(subagent="power-apps-engineer", prompt="
  Solution: WorkflowGestaoCadastro_<slug>
  App name: AppCadastroProdutos_<slug>
  
  Criar Canvas Apps skeleton com 6 telas canônicas (ver wireframing-patterns + workflow-orchestration-patterns skills):
  
  1. Scr_Home — cards: Minhas Atividades (Gal_MinhasAtividades), Aprovações Pendentes (Gal_Aprovacoes), Em Atraso (Gal_Atrasos), Btn_NovoCadastro
  
  2. Scr_NovoCadastro — Frm_CadastroProduto com campos canônicos (Txt_SKU, Txa_Descricao, Cbo_ProdutoSimilar, Rdo_Prioridade, Dpk_DataInicio, Txt_PrazoDias, Btn_AnexarEvidencia, Txa_Observacoes, Btn_Cancelar, Btn_Salvar)
  
  3. Scr_DetalheCadastro — header info + Gal_EtapaInstancias + Gal_Evidencias + Gal_LogAcoes
  
  4. Scr_TrabalhoEtapa — Frm_Etapa (campos específicos da etapa via context), Gal_Evidencias da etapa, Btn_Concluir, Btn_Devolver, Mdl_DevolucaoMotivo (popup)
  
  5. Scr_Aprovacao — Lbl_Cadastro + Lbl_EtapaAtual + Gal_Evidencias + Cmp_Decision (Aprovar/Reprovar com justificativa)
  
  6. Scr_Historico — filtros (Dpk_DataInicial, Dpk_DataFinal, Cbo_Status, Cbo_Area) + Gal_Cadastros
  
  Naming convention: prefixos Frm_, Lbl_, Txt_, Cbo_, Dpk_, Btn_, Gal_, Cmp_, Mdl_, Scr_, Cdt_ (ver wireframing-patterns skill)
  
  Navigation flow: ver mermaid em ./_LLM/intake/<slug>/screen-flow.md
  
  Output: app publicada no DEV + screen specs em ./_LLM/intake/<slug>/canvas-screens.md
")
```

### Step 7 — Invocar powerbi-dax-engineer pra PBIX template

```
Task(subagent="powerbi-dax-engineer", prompt="
  Dataset: WorkflowGestaoCadastro_<slug>
  
  Criar PBIX template com 12 KPIs canônicos (ver workflow-orchestration-patterns skill pra medidas DAX completas):
  
  Cards:
  1. Cadastros totais
  2. Em andamento
  3. Concluídos
  4. Em atraso
  
  Visuals:
  5. Tempo médio de cadastro (gauge)
  6. SLA por área (bar chart horizontal, sorted)
  7. Retrabalho por área (bar chart)
  8. Demandas por status (donut)
  9. Demandas por responsável (table)
  10. Demandas por etapa (funnel)
  11. Ranking de gargalos (table, top 10)
  12. Histórico mensal (line chart)
  
  Medidas DAX:
  - TempoMedioPorArea
  - PercentDentroPrazo
  - PercentRetrabalho
  - GargaloRanking
  - TempoTotalMedio
  - CadastrosAbertosCount
  - CadastrosAtrasoCount
  - CadastrosConcluidosCount
  
  Data source: Dataverse (EtapaInstancia, Cadastro, Devolucao, Etapa) via Power BI connector
  
  Output: .pbix em ./reports/<slug>-dashboard.pbix + medidas documentadas em ./_LLM/intake/<slug>/bi-measures.md
")
```

### Step 8 — Update state file + report

```
Update ./_LLM/intake/<slug>.md:
- ### P9 specs gerados — adicionar entries das tasks criadas pelo scaffold
- ### Auditoria — log: timestamp + /pp-workflow-init + outputs criados
- ### P9.6 Workflow scaffold (NEW phase) — [x] · <ts> · /pp-workflow-init executado: 4 ADRs, 9 Dataverse tables, 4 flows, 6 Canvas screens, 12 BI medidas

Reportar ao usuário:
"
✅ Workflow scaffold completo pra <slug>

Criados:
- 4 ADRs base em ./_LLM/decisions/
- 9 tabelas Dataverse (ou SP Lists) em solution WorkflowGestaoCadastro_<slug>
- 4 Cloud Flows skeleton (SLA / Devolução / Aprovação / Notificação)
- 6 telas Canvas Apps com naming canônico
- 1 PBIX template com 12 KPIs

Próximos passos:
1. Refinar cada artefato com regras específicas do cliente (Semana 2-3)
2. Provisionar Service Principals em DEV/UAT/PRD (pp-alm-engineer)
3. Configurar pipelines DEV → UAT → PRD
4. Importar dados de teste pra UAT

Para continuar: /pp-resume-demand <slug>
"
```

## Output esperado

- 4 ADRs em `./_LLM/decisions/`
- Solution `WorkflowGestaoCadastro_<slug>` no Dataverse OU lista de SP Lists configuradas
- 4 Cloud Flows publicadas no DEV
- App Canvas publicada no DEV (6 telas)
- PBIX template em `./reports/`
- Documentação em `./_LLM/intake/<slug>/`:
  - `data-model.md`
  - `flows-config.md`
  - `canvas-screens.md`
  - `screen-flow.md` (mermaid)
  - `bi-measures.md`
- State file `<slug>.md` atualizado com fase P9.6

## Não-escopo

- Refinamento de campos específicos da entidade (cada cliente personaliza)
- Plugin C# de business logic complexa (delega ao `dataverse-plugin-engineer` em P9.5 spec)
- Power BI deployment em PRD com refresh schedule (delega ao `pp-alm-engineer`)
- DLP policies (delega ao `pp-alm-engineer`)
- Custom connectors (delega ao `azure-integration-engineer` se necessário)

## Anti-patterns

- **Pular `/pp-intake` antes de `/pp-workflow-init`** — sem P10 APROVADO, falta contexto e tracker
- **Modificar manualmente o scaffold sem documentar** — quebra audit trail; faz via Task ao specialist
- **Não escolher Dataverse vs SP Lists conscientemente** — decisão arquitetural mandatória da RFP, vira ADR-001
- **Reusar nome de solution sem versionar** — colisão DEV; use `WorkflowGestaoCadastro_<slug>_v2` em re-run

## Refs

- Skill correlata: `workflow-orchestration-patterns` (schema completo + state machine)
- Skill correlata: `process-modeling-patterns` (SIPOC + RACI antes de scaffold)
- Skill correlata: `wireframing-patterns` (Canvas naming conventions)
- Skill correlata: `evidence-management-patterns` (tabela Evidencia + storage)
- Skill correlata: `permissions-matrix-patterns` (6 perfis canônicos)
- Agent correlato: `pp-orchestrator` (caller deste command em P9.6)
- Agent correlato: `pp-architect` (ADRs base — Step 3)
- Agent correlato: `dataverse-plugin-engineer` / `sharepoint-engineer` (data layer — Step 4)
- Agent correlato: `power-automate-engineer` (flows — Step 5)
- Agent correlato: `power-apps-engineer` (Canvas — Step 6)
- Agent correlato: `powerbi-dax-engineer` (BI — Step 7)
