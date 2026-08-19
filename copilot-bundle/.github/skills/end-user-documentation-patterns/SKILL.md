---
name: end-user-documentation-patterns
description: "Documentação end-user e materiais de treinamento — manual do usuário (visão geral, telas, FAQ), treinamento usuários-chave (roteiro 90min), treinamento técnico sustentação (roteiro 4h: arch + troubleshooting + rollback operacional (material de treinamento; o plano de rollback de deploy vive em pp-alm-verification)), plano de implantação (cutover D-1/D0/D+1/D+7), suporte pós-go-live (SLA, ticketing, knowledge transfer). Distingue artefatos técnicos (ADRs, PRD) de artefatos end-user."
---

> Derivado de `skills/end-user-documentation-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# End-User Documentation Patterns

## Quando usar

- RFP exige Manual do Usuário, Treinamento, Plano de Implantação, Suporte pós-go-live como entregáveis formais
- Semana 4 da delivery — produção de docs + treinamento + cutover
- Cliente vai sustentar internamente após go-live — material de handoff técnico
- Stakeholders precisam validar comportamento esperado vs documentado

## Tipos de doc

| Tipo | Audiência | Owner produção | Quando |
|------|-----------|----------------|--------|
| **ADR** (Architecture Decision Record) | Time técnico + futuros mantenedores | `pp-architect` | P9 — Semana 1 |
| **PRD** (Product Requirements Document) | Stakeholders + time | `pp-orchestrator` | P9 — Semana 1 |
| **architecture.md** (diagrama topologia) | Time técnico | `pp-architect` | P9 — Semana 1 |
| **Manual do usuário** | Usuários finais (operadores) | `pp-orchestrator` consulta esta skill | Semana 4 |
| **Treinamento usuários-chave** | Champions/multiplicadores | idem | Semana 4 |
| **Treinamento sustentação** | Time interno TI cliente | idem | Semana 4 |
| **Plano de implantação** | Sponsor + time | idem | Semana 4 |
| **Runbook suporte** | Time interno TI cliente | idem | Semana 4 |

Esta skill foca nos **end-user-facing** (linhas 4-8). ADRs/PRD/architecture.md são cobertos por `pp-architect`.

## Manual do usuário — template canônico

Estrutura sugerida:

```markdown
# Manual do Usuário — <Nome do Sistema>

**Versão**: 1.0
**Data**: <YYYY-MM-DD>
**Audiência**: Operadores finais (perfis Solicitante, Responsável por Área, Aprovador)

---

## 1. Visão geral

### 1.1 Objetivo do sistema
<O que o sistema faz e por quê — 2-3 parágrafos>

### 1.2 Quem usa
<Perfis e responsabilidades em alto nível>

### 1.3 Onde acessar
- URL Web: <https://...>
- App Teams: <link instalação>
- App Mobile: instalação via Power Apps Mobile

### 1.4 Pré-requisitos
- Conta corporativa Microsoft 365 ativa
- Perfil atribuído (verificar com TI)
- Navegador moderno (Edge / Chrome / Safari)

---

## 2. Telas — guia detalhado

### 2.1 Home

**Print**: screenshot Home com legendas

**O que você vê**:
- Card "Minhas Atividades": cadastros sob sua responsabilidade
- Card "Aprovações Pendentes" (apenas perfil Aprovador)
- Card "Em Atraso" (alerta)
- Botão "Novo Cadastro" (apenas perfil Solicitante)

**O que você pode fazer**:
- Clicar em qualquer card → navegação pra tela específica
- Botão "Novo Cadastro" → tela 2.2

### 2.2 Abertura de cadastro

**Print**: screenshot tela abertura com legendas dos campos

**Campos obrigatórios**:
- SKU
- Descrição
- Área solicitante
- Prioridade
- Prazo previsto

**Campos opcionais**:
- Produto similar (autocomplete; ajuda no preenchimento)
- Observações
- Anexos iniciais

**Passo-a-passo**:
1. Clique "Novo Cadastro"
2. Preencha campos
3. (Opcional) Anexe arquivos via "Anexar evidência"
4. Clique "Submeter"
5. Sistema confirma com número (CAD-YYYY-NNNNNN) — anote pra referência

### 2.3 Minhas Atividades
...

(repetir pra cada tela)

---

## 3. Fluxo passo-a-passo por papel

### 3.1 Solicitante

1. Abrir novo cadastro (tela 2.2)
2. Aguardar atribuição automática a área responsável
3. Receber notificações de status (email/Teams)
4. Em caso de devolução: receber notificação, complementar info, re-submeter

### 3.2 Responsável por Área
1. Receber notificação de nova atividade
2. Abrir "Minhas Atividades" (tela 2.3)
3. Executar etapa: preencher info técnica, anexar evidências, marcar concluída
4. Encaminhar pra próxima etapa (automático após "Concluir")
5. Em caso de problema: usar opção "Solicitar correção" (devolve etapa anterior com motivo)

### 3.3 Aprovador
...

### 3.4 Gestor do Processo
1. Acessar Dashboard Power BI (link no menu)
2. Acompanhar KPIs: cadastros totais, em atraso, tempo médio, retrabalho
3. Identificar gargalos: drill-down por área no painel
4. Tomar decisões: realocar responsáveis, ajustar SLA, escalar

---

## 4. FAQ

### "Não recebi notificação — o que faço?"
- Verifique caixa SPAM
- Confirme que seu email está cadastrado em Configurações > Perfil
- Contatar suporte (seção 5)

### "Anexei arquivo errado — como removo?"
- Abrir cadastro
- Tela da etapa atual → seção "Evidências" → ícone lixeira
- (Soft delete — arquivo continua no audit log)

### "Sistema diz 'sem permissão' — por quê?"
- Seu perfil não tem acesso a essa ação
- Contatar TI pra revisar perfil atribuído

(adicionar 15-20 perguntas comuns)

---

## 5. Glossário + Contatos

### Glossário
- **SLA**: Service Level Agreement — prazo acordado
- **Devolução**: retorno de etapa pro responsável anterior pra correção
- **Evidência**: arquivo/print/código que comprova execução da etapa
- ...

### Contatos suporte
- Email: <suporte@acme.com>
- Teams: canal #suporte-cadastro-produtos
- Telefone (urgências): <ramal>
- SLA suporte: <horário comercial / 24x7>
```

## Treinamento usuários-chave — roteiro 90min

| Tempo | Atividade | Material |
|-------|-----------|----------|
| 0-15min | **Overview** — objetivo do sistema + impacto no processo atual | Slides 1-10 |
| 15-30min | **Demo guiada** — instrutor faz cadastro completo end-to-end | Ambiente UAT live |
| 30-75min | **Hands-on** — cada participante faz 2-3 cadastros em pares | Roteiros impressos |
| 75-90min | **Q&A + dicas avançadas** | Slides 11-15 |

**Material**:
- Slide deck (10-15 slides com screenshots)
- Roteiro hands-on impresso (3 cenários: abertura, aprovação, devolução)
- Cartão de referência rápida (1 página A4 com atalhos)
- Acesso ao ambiente UAT pra cada participante

**Checklist de cenários a cobrir** (hands-on):
- [ ] Abertura de cadastro com anexo
- [ ] Visualizar minhas atividades
- [ ] Executar etapa + anexar evidência
- [ ] Aprovar / reprovar
- [ ] Devolver etapa anterior com motivo
- [ ] Buscar histórico de cadastro
- [ ] Acessar dashboard Power BI

**Pós-treinamento**:
- Email com link do manual, vídeo gravado (se aplicável), e Q&A consolidado
- Champion designado por área pra dúvidas locais (multiplicador)

## Treinamento sustentação — roteiro 4h

Pra time interno TI do cliente (não devs do projeto, mas quem vai manter).

| Bloco | Tempo | Conteúdo |
|-------|-------|----------|
| **A. Architecture Overview** | 45min | Topologia (architecture.md walkthrough); decisões críticas (ADRs); stack (Dataverse/SP/PA/PB/M365) |
| **B. Decisões e trade-offs** | 30min | Por que Dataverse vs SP Lists; por que parametrizable vs hardcoded; SLA strategy |
| **C. Code walkthrough** | 60min | Plugin C# (se houver); flows críticos (SLA timer, aprovação routing, devolução); Power BI model |
| **D. Common Troubleshooting** | 45min | "Cadastro travado em status X"; "Notificação não chegou"; "Dashboard com dados errados"; "Performance lenta" |
| **E. Rollback procedures** | 30min | Como reverter deploy; backup/restore Dataverse; soft-rollback (feature flag) |
| **F. Maintenance backlog** | 15min | Lista de melhorias futuras + débito técnico documentado |
| **G. Handoff de credenciais** | 15min | Service Principals, ambientes (DEV/UAT/PRD), Key Vault references, perfis admin |

**Material**:
- Documento técnico (~30 páginas) com tudo o acima
- Repo Git access (read + selected write pra time cliente)
- Runbook escrito (seção D-E expandida em formato runbook)
- Lista de contatos do time projeto pra escalation

## Plano de implantação — template

```markdown
# Plano de Implantação — <Nome do Sistema>

**Data go-live**: 2026-07-15 às 08:00 BRT
**Ambiente alvo**: Production (acme.crm.dynamics.com)

## Timeline

### D-7 (2026-07-08)
- [ ] Confirmação final de readiness (test gate + UAT sign-off completo)
- [ ] Comunicação 1 aos usuários: "Sistema novo em 1 semana — material de treinamento"
- [ ] Confirmação ambiente PRD provisionado + DLP policies
- [ ] Backup Dataverse PRD (snapshot pré-deploy)

### D-3 (2026-07-12)
- [ ] Solution import em PRD (managed) via pipeline
- [ ] Smoke tests em PRD (5 cenários críticos)
- [ ] Comunicação 2 aos usuários: "Sistema novo em 3 dias — link manual + treinamento gravado"
- [ ] Confirmação de Service Principals + perfis em PRD

### D-1 (2026-07-14)
- [ ] Final pre-go-live checklist (abaixo)
- [ ] Comunicação 3 aos usuários: "Amanhã às 08:00 — sistema ativo"
- [ ] Standby de devs + sustentação confirmado

### D0 (2026-07-15) — Go-Live
- [ ] 06:00 — Smoke test final em PRD
- [ ] 07:00 — Habilitar acesso (remover restrições de teste)
- [ ] 08:00 — **GO-LIVE** — sistema disponível
- [ ] 08:00-12:00 — War room ativo (devs + sustentação + key users em standby)
- [ ] 12:00 — Status update aos stakeholders

### D+1 a D+7 — Suporte intensivo
- [ ] Daily standup 30min com sustentação
- [ ] Tickets de bugs / dúvidas priorizados (SLA Critical 2h, High 4h)
- [ ] Métricas: cadastros abertos, completion rate, defects reportados
- [ ] D+7 — Comunicação 4: "Sistema 1 semana ativo — métricas + próximos passos"

## Checklist pre-go-live

- [ ] Test gate pass em PRD
- [ ] UAT sign-off assinado por sponsor + 9 áreas
- [ ] Manual usuário distribuído
- [ ] Treinamento usuários-chave concluído
- [ ] Treinamento sustentação concluído + Q&A resolvido
- [ ] Service Principals + perfis configurados em PRD
- [ ] DLP policies aplicadas em PRD
- [ ] Backup Dataverse snapshot
- [ ] War room agendado (08:00-12:00 D0)
- [ ] Canal Teams #cadastro-produtos-suporte ativo
- [ ] Comunicação D-7, D-3, D-1 enviadas

## Rollback plan

**Trigger pra rollback** (Critical):
- Sistema indisponível > 30min
- Data corruption (cadastros perdidos, status invalidos)
- > 10% dos usuários reportam falha bloqueante em primeiras 2h

**Rollback steps**:
1. Anunciar congelamento (Comunicação Critical)
2. Pipeline rollback: solution unmanaged previous version
3. Restore Dataverse backup (D-7 snapshot)
4. Validar integridade (smoke tests)
5. Comunicar status (estimativa nova data)
6. Postmortem em ≤48h

## Comunicações timing

| Comunicação | Quando | Canal | Audiência |
|-------------|--------|-------|-----------|
| C1 — Pré-anúncio | D-7 | Email + Teams | Todos usuários |
| C2 — Treinamento | D-3 | Email + Teams | Todos usuários |
| C3 — Confirmação | D-1 | Email + Teams + intranet | Todos usuários |
| C4 — Go-live | D0 08:00 | Email + Teams | Todos usuários |
| C5 — Status D+1 | D+1 | Email | Sponsor + áreas |
| C6 — Sumário D+7 | D+7 | Email + reunião | Sponsor + sustentação |
```

## Suporte pós-go-live

### SLA padrão

| Severidade | Definição | Resposta inicial | Resolução alvo |
|------------|-----------|------------------|----------------|
| **Critical** | Sistema indisponível ou cadastros bloqueados | 30min | 4h |
| **High** | Funcionalidade major degraded | 2h | 24h |
| **Medium** | Bug em caso comum, com workaround | 4h | 5 dias |
| **Low** | Cosmético / nice-to-have | 1 dia | Próxima release |

### Ticketing flow

1. Usuário abre ticket via Teams ou email
2. Sustentação recebe + triage (severity)
3. SLA initiated
4. Investigation (logs Dataverse + Application Insights se aplicável)
5. Fix → deploy → verify
6. Communicate resolution

### Knowledge transfer back-to-internal

Após período de suporte intensivo (típico 4-8 semanas):
- Internal team assume tier 1 (perguntas usuário)
- Vendor (você) fica tier 2-3 (bugs complexos, mudanças arquiteturais) com SLA reduzido
- Após 6 meses: cliente decide se renova contrato de manutenção ou self-sustains

## Anti-patterns

- **Manual auto-gerado** sem revisão humana — captura schema mas não captura UX flow
- **Treinamento só em vídeo** sem hands-on — usuários "assistem" mas não aprendem
- **Plano de implantação sem rollback plan** — vai pra produção sem net
- **War room sem dev presence** — sustentação fica perdida no D0
- **Suporte sem SLA documentado** — clientes esperam 24x7 quando contrato é horário comercial
- **Sem comunicação D-7/D-3/D-1** — usuários surpresos no D0 → adoção baixa
- **Postmortem opcional** — repete erros em próximos go-lives

## Refs

- Skill correlata: `process-modeling-patterns` (SIPOC/RACI usado em treinamento)
- Skill correlata: `uat-formal-patterns` (UAT sign-off é pré-requisito do plano de implantação)
- Skill correlata: `workflow-orchestration-patterns` (entendimento do que documentar)
- Skill correlata: `pp-pipelines-patterns` (solution deploy DEV→UAT→PRD)
- Agent correlato: `pp-orchestrator` (gera manual + treinamento + plano usando esta skill em fase final)
- Agent correlato: `pp-architect` (handoff doc técnica de architecture)
- Agent correlato: `pp-alm-engineer` (deploy + rollback procedures)
