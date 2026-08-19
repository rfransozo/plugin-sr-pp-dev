---
name: workflow-orchestration-patterns
description: Workflow multi-stage em Dataverse + Power Automate — data model paramétrico (Cadastro, Etapa, EtapaInstancia, Aprovacao, Devolucao, LogAcao), state machine pattern, SLA timer scheduled, devolução/retrabalho flow, audit trail comparando imagens de plugin (o pipeline e as Entity Images em si vivem em dataverse-patterns), métricas DAX (TempoMedio, %DentroPrazo, Gargalos). Pattern combinado dataverse + flows + Power BI pra workflow apps corporativos.
---

> Derivado de `skills/workflow-orchestration-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Workflow Orchestration Patterns

## Quando usar

- App de workflow multi-etapa com aprovações/devoluções entre áreas (típico: cadastro de produtos, abertura de OS, ticket de mudança, onboarding)
- Necessidade de SLA tracking por etapa + total + alertas
- Retrabalho (devolução pra etapa anterior) deve ser auditável (motivo, tempo adicional, responsável)
- Audit trail completo (quem fez o quê, quando, com qual valor antes/depois)
- Métricas gerenciais: tempo médio por área, % dentro do prazo, gargalos, ranking
- Workflow parametrizável (cliente quer adicionar/remover etapas sem código)

## Data model recomendado (Dataverse)

```
┌─────────────────┐
│   Cadastro      │ (header — 1 por solicitação)
│-----------------│
│ CadastroId (PK) │
│ Numero (sequen.)│
│ SKU             │
│ Descricao       │
│ ProdutoSimilar  │
│ AreaSolicitante │
│ Solicitante     │
│ Prioridade      │
│ DataInicio      │
│ PrazoTotalDias  │
│ DueDateTotal    │
│ Status          │  (option: AguardandoInicio|EmAndamento|Aprovado|Reprovado|Concluido|Cancelado)
│ Observacoes     │
└────────┬────────┘
         │ 1:N
         ▼
┌──────────────────────┐
│   EtapaInstancia     │ (1 por etapa do processo de cada cadastro)
│----------------------│
│ EtapaInstanciaId (PK)│
│ CadastroId (FK)      │
│ EtapaId (FK → Etapa) │  (configurável; ver process-modeling-patterns)
│ Ordem (int)          │
│ Status               │  (option: AguardandoInicio|EmAndamento|AguardandoAprovacao|Aprovada|Reprovada|Devolvida|Concluida|Cancelada)
│ ResponsavelEtapa     │  (lookup → SystemUser)
│ ResponsavelArea      │  (lookup → Area)
│ StartedOn            │
│ DueDate              │  (calculated: StartedOn + Etapa.SLAHoras)
│ CompletedOn          │
│ Atrasada (bool)      │  (calculated: DueDate < Now() AND Status NOT IN final)
│ TempoExecucaoHoras   │  (calculated: CompletedOn - StartedOn)
└────────┬─────────────┘
         │ 1:N
         ├──────────────────────┬─────────────────────────┐
         ▼                      ▼                         ▼
┌─────────────────┐    ┌────────────────────┐    ┌─────────────────┐
│  Aprovacao      │    │  Devolucao         │    │  EvidenciaAnexo │ (ver evidence-management-patterns)
│-----------------│    │--------------------│    │-----------------│
│ AprovacaoId (PK)│    │ DevolucaoId (PK)   │    │ EvidenciaId (PK)│
│ EtapaInstId (FK)│    │ EtapaInstId (FK)   │    │ EtapaInstId (FK)│
│ AprovadorId     │    │ DevolverPara (FK)  │    │ Tipo            │
│ Status          │    │ Motivo (text)      │    │ Conteudo        │
│ AprovadoEm      │    │ DevolvidoPor       │    │ ...             │
│ Justificativa   │    │ DevolvidoEm        │    │                 │
└─────────────────┘    │ TempoAdicionalDias │    │                 │
                       └────────────────────┘    └─────────────────┘
```

```
┌────────────────────────┐
│   LogAcao              │ (audit trail completo — 1 por ação relevante)
│------------------------│
│ LogAcaoId (PK)         │
│ CadastroId (FK)        │
│ EtapaInstId (FK, opt)  │
│ TipoAcao               │  (option: Criacao|Update|Aprovacao|Reprovacao|Devolucao|Conclusao|EvidenciaAnexada|EvidenciaRemovida|...)
│ Entidade               │  (string: Cadastro|EtapaInstancia|Evidencia|...)
│ EntidadeId             │  (string GUID)
│ CampoAlterado          │  (string nullable)
│ ValorAnterior          │  (string nullable — snapshot)
│ ValorNovo              │  (string nullable)
│ ExecutadoPor (FK)      │
│ ExecutadoEm            │
│ Observacao             │
└────────────────────────┘
```

## State machine pattern

States (`EtapaInstancia.Status`):

```
                                  ┌─────────────────────┐
                                  │  AguardandoInicio   │ (estado inicial pra cada etapa criada)
                                  └──────────┬──────────┘
                                             │ Iniciar
                                             ▼
                                  ┌─────────────────────┐
                                  │   EmAndamento       │
                                  └──────────┬──────────┘
                                             │ Concluir (sem aprovação)
                                             │      OU
                                             │ Submeter aprovação
                                             ▼
                                  ┌─────────────────────┐
                                  │ AguardandoAprovacao │ (apenas em etapa.tipoEtapa=Aprovacao)
                                  └──┬──────────┬───────┘
                            Aprovar │          │ Reprovar
                                    ▼          ▼
                          ┌──────────────┐   ┌──────────────┐
                          │   Aprovada   │   │   Reprovada  │ → ParaEtapaOnDevolucao
                          └──────┬───────┘   └──────┬───────┘
                                 │                  │ Devolver
                                 │                  ▼
                                 │              ┌──────────────┐
                                 │              │   Devolvida  │ → cria nova EtapaInstancia da etapa-alvo
                                 │              └──────────────┘
                                 ▼
                          ┌──────────────┐
                          │  Concluida   │ → próxima etapa (ProximaEtapaOnSucesso)
                          └──────────────┘
```

**Transições permitidas** (validar em business rule ou plugin):

| De | Para | Condição |
|-----|------|----------|
| `AguardandoInicio` | `EmAndamento` | usuário responsável inicia |
| `EmAndamento` | `Concluida` OU `AguardandoAprovacao` | depende de `etapa.tipoEtapa` |
| `EmAndamento` | `Cancelada` | só admin |
| `AguardandoAprovacao` | `Aprovada` OU `Reprovada` | aprovador com perfil correto |
| `Reprovada` | `Devolvida` (etapa anterior) | cria nova EtapaInstancia |
| `Concluida` → next | `AguardandoInicio` da próxima etapa | seguindo `etapaConfig.ProximaEtapaOnSucesso` |

## SLA timer pattern (Power Automate scheduled)

Flow `SLA-Timer` — trigger: **Recurrence** (a cada 1h):

```
1. Action: List rows from Dataverse
   Table: EtapaInstancia
   Filter: statuscode in (AguardandoInicio, EmAndamento, AguardandoAprovacao)
           AND duedate lt utcNow()
           AND atrasada eq false
   
2. Apply to each (EtapaInstancia atrasada):
   2.1. Update row: set atrasada = true
   2.2. Send notification:
        - To: EtapaInstancia.ResponsavelEtapa.email
        - Subject: "Etapa <Etapa.Nome> em atraso — cadastro <Cadastro.Numero>"
        - Body: link pra app + DueDate original + horas em atraso
   2.3. Create LogAcao:
        TipoAcao = "SLA-Violation"
        Observacao = "Atraso detectado: <horas> horas além DueDate"

3. (Opcional) Action: List rows EtapaInstancia onde dueDate <= utcNow() + 2h
   AND statuscode in (AguardandoInicio, EmAndamento, AguardandoAprovacao)
   AND notificacao-2h-antes eq false
   → Apply: enviar alerta antecipado + set flag
```

**Frequência**: 1h é OK pra maioria. Pra processos críticos com SLA < 4h, considerar 15min (mas avalie custo de Flow runs).

**Alternativa Dataverse-native**: `calculated column` em `EtapaInstancia.Atrasada` = `IF(StartedOn + SLAHoras < Now(), true, false)`. Vantagem: sempre consistente; desvantagem: não dispara notification (precisa flow scheduled mesmo assim).

## Devolução flow

Quando aprovador marca `Reprovada` numa `EtapaInstancia` E quer voltar pra etapa anterior:

```
1. Trigger: When row updated (Dataverse) — table EtapaInstancia
   Filter: statuscode changed to Reprovada
            AND devolverPara IS NOT NULL

2. Get reference: EtapaInstancia (etapa atual reprovada)
3. Get EtapaConfig: filtro processType + etapa anterior
4. Create row: EtapaInstancia (nova instância da etapa-alvo)
   - cadastroId = same as current
   - etapaId = devolverPara
   - status = AguardandoInicio
   - responsavelEtapa = lookup do responsável da área-alvo
   - startedOn = utcNow()
   - dueDate = utcNow() + etapaTarget.SLAHoras
   
5. Create row: Devolucao
   - etapaInstanciaId = original etapa reprovada
   - devolverPara = etapa-alvo
   - motivo = vindo do form
   - tempoAdicionalDias = etapaTarget.SLAHoras / 24
   
6. Create row: LogAcao
   - tipoAcao = Devolucao
   - observacao = "Devolução de <etapa atual> para <etapa anterior>: <motivo>"
   
7. Update Cadastro.Status = EmAndamento (pra reabrir cadastro se estava aguardando)
8. Send notification ao responsável da etapa-alvo
```

## Aprovação routing flow

Quando `EtapaInstancia.Status` muda pra `AguardandoAprovacao`:

```
1. Trigger: When row updated — EtapaInstancia
   Filter: statuscode changed to AguardandoAprovacao
   
2. Get: EtapaInstancia + Etapa (config)
3. Determine aprovador:
   - Se etapa.tipoAprovacao = "AprovadorFixo": user da config
   - Se etapa.tipoAprovacao = "AprovadorPorArea": lookup gestor da área via tabela Area
   - Se etapa.tipoAprovacao = "MultipleAprovadores": parallel approvals (Power Automate parallel branch)
   
4. Send approval (Approval connector):
   - Type: "Approve/Reject — First to respond" ou "Everyone must approve"
   - Assigned to: aprovadores resolved
   - Title: "Aprovação cadastro <Numero> — etapa <Etapa.Nome>"
   - Details: link app + summary cadastro + evidências anexadas
   
5. Branch on outcome:
   - Approved → Update EtapaInstancia: status = Aprovada, aprovadoEm = utcNow()
                Create LogAcao tipo Aprovacao
                Trigger: criar próxima EtapaInstancia (Etapa.ProximaEtapaOnSucesso)
   - Rejected → Update EtapaInstancia: status = Reprovada
                Trigger devolução flow (Step 1 acima)
```

## Audit trail — PostImage compare pattern (Dataverse plugin C#)

Em plugin pre-operation `Update` da entidade `Cadastro` ou `EtapaInstancia`:

```csharp
public void Execute(IServiceProvider serviceProvider)
{
    var context = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
    var target = (Entity)context.InputParameters["Target"];
    var preImage = context.PreEntityImages["PreImage"];
    
    var service = ((IOrganizationServiceFactory)serviceProvider.GetService(typeof(IOrganizationServiceFactory)))
        .CreateOrganizationService(context.UserId);
    
    foreach (var attr in target.Attributes)
    {
        if (!preImage.Contains(attr.Key)) continue;
        if (preImage[attr.Key]?.Equals(attr.Value) == true) continue;
        
        var logAcao = new Entity("acme_logacao");
        logAcao["acme_cadastroid"] = target.GetAttributeValue<EntityReference>("acme_cadastroid")
                                     ?? preImage.GetAttributeValue<EntityReference>("acme_cadastroid");
        logAcao["acme_etapainstid"] = target.ToEntityReference();
        logAcao["acme_tipoacao"] = new OptionSetValue(/* Update */ 100000001);
        logAcao["acme_entidade"] = "EtapaInstancia";
        logAcao["acme_entidadeid"] = target.Id.ToString();
        logAcao["acme_campoalterado"] = attr.Key;
        logAcao["acme_valoranterior"] = SafeFormat(preImage[attr.Key]);
        logAcao["acme_valornovo"] = SafeFormat(attr.Value);
        logAcao["acme_executadopor"] = new EntityReference("systemuser", context.UserId);
        logAcao["acme_executadoem"] = DateTime.UtcNow;
        service.Create(logAcao);
    }
}
```

**Registration step**: Pre-operation Update, Stage 20, sync, com PreImage (todos os atributos).

Alternativa low-code: Cloud Flow trigger "When row updated" + parsing manual de cada campo. Mais frágil; prefira plugin C# pra audit-critical.

## SLA metrics — DAX measures (Power BI)

Tabela base: `EtapaInstancia` (importada do Dataverse via Power BI connector).

```dax
// Tempo médio de execução por área (em dias)
TempoMedioPorArea = 
    AVERAGEX(
        FILTER(EtapaInstancia, EtapaInstancia[CompletedOn] <> BLANK()),
        DIVIDE(
            DATEDIFF(EtapaInstancia[StartedOn], EtapaInstancia[CompletedOn], HOUR),
            24
        )
    )

// % dentro do prazo
PercentDentroPrazo = 
    DIVIDE(
        CALCULATE(
            COUNTROWS(EtapaInstancia),
            EtapaInstancia[Atrasada] = FALSE,
            EtapaInstancia[Status] = "Concluida"
        ),
        CALCULATE(
            COUNTROWS(EtapaInstancia),
            EtapaInstancia[Status] = "Concluida"
        )
    )

// % de retrabalho (cadastros que tiveram ≥1 devolução)
PercentRetrabalho =
    DIVIDE(
        DISTINCTCOUNT(Devolucao[CadastroId]),
        DISTINCTCOUNT(EtapaInstancia[CadastroId])
    )

// Gargalos por etapa (top N etapas com maior tempo médio)
GargaloRanking =
    RANKX(
        ALL(Etapa[Nome]),
        [TempoMedioPorEtapa],
        ,
        DESC,
        DENSE
    )

// Tempo médio total (cadastro completo)
TempoTotalMedio =
    AVERAGEX(
        FILTER(Cadastro, Cadastro[Status] = "Concluido"),
        DATEDIFF(Cadastro[DataInicio], Cadastro[ConcluidoEm], DAY)
    )
```

## Anti-patterns

- **Hardcoded transitions em flows** — uma flow por par (de → para). Cliente quer mudar fluxo = re-implementação.
- **State sem enum centralizado** — strings espalhadas. Use `OptionSet` Dataverse global.
- **Devolução sem motivo obrigatório** — perde causa raiz; impossível analisar gargalos.
- **Audit log via Trace (não persisted)** — Trace só fica em `PluginTraceLog`, expira; use tabela dedicada.
- **SLA calculation só em Power BI** — não dispara notification em tempo real. Combine calculated column (Dataverse) + scheduled flow (notify).
- **Sem CompletedOn distinct de StatusChange** — confusão entre "etapa fechada agora" vs "atualização qualquer". Snapshot explícito.
- **Cadastro.Status descincronizado de EtapaInstancia** — implementar plugin que atualiza header quando última etapa Concluida.

## Refs

- Skill correlata: `process-modeling-patterns` (mapping etapas → data model paramétrico)
- Skill correlata: `evidence-management-patterns` (EvidenciaAnexo tabela)
- Skill correlata: `permissions-matrix-patterns` (perfis × ações no workflow)
- Skill correlata: `power-automate-patterns` (concurrency, throttling em SLA timer)
- Skill correlata: `powerbi-dax-patterns` (medidas avançadas)
- Skill correlata: `dataverse-patterns` (PostImage code patterns, plugin registration)
- Agent correlato: `power-apps-engineer` (telas que consomem este data model)
- Agent correlato: `power-automate-engineer` (implementação flows SLA + devolução + aprovação)
- Agent correlato: `dataverse-plugin-engineer` (plugin C# audit trail)
- Command correlato: `/pp-workflow-init` (scaffold inicial deste data model)
