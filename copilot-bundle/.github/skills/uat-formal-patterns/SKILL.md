---
name: uat-formal-patterns
description: UAT (User Acceptance Testing) formal pra workflow apps — scenarios Given/When/Then por funcionalidade, sign-off template stakeholder × scenario, defect log com severity e tracker integration, execution roteiro (treinamento pré-UAT, execução guiada, sign-off ceremony), 24h feedback cycle pattern. Complementa pp-test-engineer (test gate automatizado) com UAT humano formal.
---

> Derivado de `skills/uat-formal-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# UAT Formal Patterns

## Quando usar

- Semana 4 (homologação) de delivery — RFP exige UAT formal com sign-off
- "Evidência de testes" é entregável formal exigido pelo cliente
- Stakeholders precisam validar funcionalidades antes de go-live
- Defects descobertos em UAT precisam virar bugs no tracker
- Premissa cliente: feedback em 24h pra não atrasar cronograma

## Diferença vs test gate automatizado

| Aspecto | Test Gate (`pp-test-engineer`) | UAT Formal |
|---------|--------------------------------|------------|
| **Quem executa** | Automated (FakeXrmEasy/Jest/Playwright) | Humanos (stakeholders, usuários-chave) |
| **Quando** | Após cada task de implementação | Semana 4 (pré-go-live) |
| **Output** | Verdict pass/warning/fail/blocked + coverage | Sign-off por scenario + defect log |
| **Critério** | Acceptance criteria + spec coverage | "Funciona como esperado pela área?" |
| **Audit trail** | JSON return + LogAcao | Document formal assinado |

UAT formal **complementa** o test gate — não substitui.

## UAT scenarios — template Given/When/Then

Estrutura padrão (BDD-like, fácil de validar com não-técnicos):

```markdown
## UAT-001 — Abertura de cadastro com anexos

**Funcionalidade**: 5.1 Tela de abertura de cadastro (RFP)
**Área owner**: Solicitante
**Pré-condição**: usuário logado com perfil "Solicitante"

### Given
- App Power Apps "Workflow Cadastro Produtos" está acessível
- Usuário Maria (perfil Solicitante) está logada
- Existe ao menos 1 produto similar "ABC-001" cadastrado pra reuso

### When
1. Maria abre tela "Novo Cadastro"
2. Preenche campos: SKU=XYZ-999, Descricao="Almofada nova", ProdutoSimilar=ABC-001, Prioridade=Alta, PrazoPrevisto=5 dias
3. Anexa 1 print (PNG, 2MB) como evidência inicial
4. Clica em "Submeter"

### Then
- Sistema cria cadastro com Numero auto-gerado (formato CAD-YYYY-NNNNNN)
- Status = "AguardandoInicio"
- Primeira EtapaInstancia (P&D Análise) criada automaticamente
- DueDate calculado = today + 5 dias
- Evidência anexada visível na tela de detalhes
- Notificação enviada ao Responsável P&D via email + Teams
- LogAcao registrado com TipoAcao=Criacao

### Defeitos potenciais a observar
- Numero duplicado se múltiplos usuários submeterem simultaneamente
- DueDate em sábado/domingo (ignorar dias úteis?)
- Anexo > 32MB rejeitado silently

---

## UAT-002 — Aprovação entre etapas

**Funcionalidade**: 5.3 Controle de aprovações (RFP)
...

(repetir pra cada UAT-NNN cobrindo todas as funcionalidades obrigatórias)
```

**Cobertura mínima** (mapeada às funcionalidades obrigatórias 5.1-5.6 da RFP):

| ID | Funcionalidade | Cenários sugeridos |
|----|----------------|---------------------|
| UAT-001..003 | 5.1 Abertura de cadastro | Happy path / Campos obrigatórios faltando / Anexo grande |
| UAT-010..014 | 5.2 Tela trabalho por área | Visualização filtrada / Update etapa / Anexar evidência / Marcar concluída / Devolução |
| UAT-020..024 | 5.3 Controle de aprovações | Aprovação simples / Reprovação com justificativa / Devolução etapa anterior / Histórico / Permissão errada |
| UAT-030..033 | 5.4 Controle de SLA | Cálculo prazo por etapa / Cadastro em atraso / Tempo médio área / Gargalo identificado |
| UAT-040..042 | 5.5 Controle de retrabalho | Registro motivo devolução / % retrabalho / Tempo adicional |
| UAT-050..053 | 5.6 Evidências | Print anexado / Arquivo grande / Código SAP / Numero chamado |
| UAT-060..061 | Dashboard Power BI | 12 KPIs visíveis / Drill-down por área |
| UAT-070..072 | Perfis de acesso | Solicitante sem aprovar / Aprovador sem editar tela / Admin completo |

Total: ~30-40 scenarios. Documento `_LLM/intake/<slug>/uat-scenarios.md`.

## Sign-off template

Tabela markdown stakeholder × scenario × status:

```markdown
# UAT Sign-off — Workflow Cadastro Produtos

**Período UAT**: 2026-06-17 a 2026-06-21
**Build**: v0.9.0 (UAT-1)
**Ambiente**: acme-uat.crm.dynamics.com

| Scenario ID | Owner | Stakeholder Sign-off | Status | Data | Observação |
|-------------|-------|----------------------|--------|------|------------|
| UAT-001 | Solicitante | Maria Silva (P&D) | ✅ Pass | 2026-06-17 | OK |
| UAT-002 | Solicitante | Maria Silva (P&D) | ❌ Fail | 2026-06-17 | Anexo > 32MB sem mensagem clara — DEF-001 |
| UAT-010 | Eng Responsável | João Santos (Eng) | ✅ Pass | 2026-06-18 | — |
| UAT-020 | Aprovador | Carlos Lima (Sup) | ⚠️ Conditional | 2026-06-18 | Funciona mas UX pode melhorar — DEF-002 (low) |
| UAT-030 | Gestor processo | Ana Souza (PCP) | ✅ Pass | 2026-06-19 | — |
...

## Sumário

- Scenarios totais: 35
- Pass: 28 (80%)
- Fail: 4 (11%)
- Conditional (low-priority defect): 3 (9%)

## Defects abertos

Ver `defect-log.md` — 7 bugs (1 critical, 2 high, 4 medium/low).

## Aprovação final do UAT

- [ ] **Sponsor do projeto**: <nome>, <cargo>, assinado em ___/___/___
- [ ] **Líder técnico cliente**: <nome>, <cargo>, assinado em ___/___/___
- [ ] **Áreas-chave (cada uma)**:
  - [ ] P&D — <nome>
  - [ ] Engenharia — <nome>
  - [ ] Suprimentos — <nome>
  - [ ] Produção — <nome>
  - [ ] Financeiro — <nome>
  - [ ] TI — <nome>
  - [ ] CQ — <nome>
  - [ ] Logística — <nome>
  - [ ] PCP — <nome>

**Decisão**: ✅ Aprovado pra go-live | ⚠️ Aprovado condicionalmente | ❌ Reprovado (re-trabalho)
```

## Defect log — pattern

Documento `_LLM/intake/<slug>/uat-defect-log.md`:

```markdown
# UAT Defect Log

| Bug ID | Severity | Scenario | Title | Status | Assignee | Tracker ID | Screenshot |
|--------|----------|----------|-------|--------|----------|------------|-----------|
| DEF-001 | High | UAT-002 | Anexo > 32MB falha silently | Open | Dev1 | AB#1234 | def-001.png |
| DEF-002 | Low | UAT-020 | UX de aprovação pode ser melhor | Won't Fix (cosmetic) | — | AB#1235 | — |
| DEF-003 | Critical | UAT-030 | SLA cálculo errado em fim de semana | In Progress | Dev2 | AB#1236 | def-003.png |
```

### Severity guidelines

- **Critical**: bloqueia funcionalidade obrigatória da RFP; go-live impossível sem fix
- **High**: funciona mas comportamento inesperado em caso comum; impacta UX significativamente
- **Medium**: funciona com workaround; UX pode ser melhor
- **Low**: cosmético; observação sem impacto operacional

### Status

`Open` → `In Progress` → `Resolved` → `Verified` (re-testado em UAT-2)
`Won't Fix` (decidido não corrigir; documentar razão)
`Cannot Reproduce`

### Integração com tracker

Cada defect vira bug no tracker via `work-tracker-engineer`:

```
Task(subagent="work-tracker-engineer", prompt="PROVISION mode: tool=ADO, project=<X>, parent=<UAT epic>. Create bug: title='DEF-001: Anexo > 32MB falha silently', severity=High, scenario=UAT-002, assignee=<dev>. Retornar externalId. Em deskpro, passe TAMBEM instance=<slug> e env=<env> (o trackerConfig mora no consultancy.md da consultoria).")
```

`TrackerID` no defect log = externalId retornado.

## Execution roteiro

### Pré-UAT (dia D-1)

- [ ] Build deployado em ambiente UAT
- [ ] Massa de teste populada (10 cadastros em estados variados)
- [ ] Usuários UAT criados com perfis corretos
- [ ] Documento `uat-scenarios.md` distribuído aos stakeholders
- [ ] Sessão de 30min: walkthrough da app + objetivo do UAT

### UAT day-1 (Manhã)

- [ ] Treinamento pré-UAT 60min (overview funcionalidades + cada perfil)
- [ ] Distribuição de credenciais
- [ ] Acesso confirmado por todos os stakeholders

### UAT day-1 a day-3 (Execução)

- [ ] Stakeholders executam scenarios alocados
- [ ] Defects registrados no log via formulário compartilhado (SP List ou form Power Apps)
- [ ] Daily standup 15min (status + bloqueios)
- [ ] Devs em standby pra triage de Critical/High (24h cycle)

### UAT day-4 (Re-test)

- [ ] Fixes deployados
- [ ] Stakeholders re-executam scenarios com defect resolved
- [ ] Status atualizado: Resolved → Verified

### Sign-off ceremony (day-5)

- [ ] Reunião 60min com sponsor + áreas
- [ ] Walkthrough do sumário + defects pending (com decisão "go com debt" ou "block")
- [ ] Assinatura formal (digital ou física)
- [ ] Decisão: ✅ Go-live | ⚠️ Conditional (com lista) | ❌ Reprovado

## 24h feedback cycle pattern

Premissa da RFP: feedback em 24h pra não atrasar cronograma.

Pra alcançar:
1. **Daily standup 15min** com stakeholders UAT
2. **Triage imediato** (≤2h) de defects Critical/High
3. **Fix + deploy hotfix** em ≤24h pra Critical
4. **Comunicação proativa** — devs reportam status diariamente, mesmo sem mudança
5. **Slack/Teams channel dedicado** — `#projeto-uat` com bot integrado ao tracker pra updates auto

## Integração com agents

- `pp-orchestrator` em Mode 1 (INTAKE) na fase P10 (VALIDATION_GATE) — antes do go-live, valida UAT sign-off completo
- `pp-test-engineer` consulta esta skill quando task.type = `uat-execution` (extensão futura) ou quando recebe input "uat scenarios" do orchestrator
- `work-tracker-engineer` registra defects como bugs no tracker (1 task por defect)

## Anti-patterns

- **UAT sem scenarios escritos** — stakeholders testam ad-hoc, perdem cobertura, defects escapam
- **Sign-off informal** — "todo mundo concordou no email" → sem prova formal pra audit
- **Defects rastreados em Excel local** — perde rastreabilidade; use tracker
- **Sem severity bem definida** — cliente quer tudo Critical; priorização errada
- **Pular re-test após fix** — fix introduz regressão não detectada
- **UAT < 3 dias úteis** — stakeholders sem tempo de testar com profundidade
- **Sem ceremony de sign-off** — vai pra produção sem aprovação formal

## Refs

- Skill correlata: `playwright-e2e-patterns` (E2E automatizado — o UAT humano complementa, não substitui)
- Skill correlata: `pp-tdd` (TDD durante implementação)
- Skill correlata: `workflow-orchestration-patterns` (entender o que está sendo testado)
- Skill correlata: `end-user-documentation-patterns` (manual usado durante UAT como referência)
- Agent correlato: `pp-test-engineer` (complementa UAT com test gate automatizado)
- Agent correlato: `pp-orchestrator` (P10 valida sign-off antes de go-live)
- Agent correlato: `work-tracker-engineer` (defects → bugs no tracker)
