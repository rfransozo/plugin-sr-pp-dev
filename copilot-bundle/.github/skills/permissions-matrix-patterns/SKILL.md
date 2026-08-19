---
name: permissions-matrix-patterns
description: Matriz formal de permissões perfil × entidade × ação como entregável — 6 perfis canônicos de workflow app, mapeamento para Dataverse Security Roles com profundidade de privilégio (User/BU/Parent-Child/Org), column security para FLS, equivalente em SharePoint Lists, e os três gaps que o hook permissions-matrix-validator detecta (entidade sem role, perfil sem cobertura, overprivileged).
---

> Derivado de `skills/permissions-matrix-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Permissions Matrix Patterns

Matriz **perfil × entidade × ação** como artefato formal: o documento que responde "quem pode fazer o quê, em qual registro" antes de alguém tocar em Security Role, e que depois serve de referência para auditar se o que foi implementado bate com o que foi combinado.

## When to Activate

- RFP ou contrato exige matriz de permissões como **entregável** (`pp-architect` puxa por isso)
- Workflow app com múltiplos perfis — o `/pp-workflow-init` gera um ADR de Security Roles que depende desta matriz
- O hook `permissions-matrix-validator.ps1` avisou que schema/forms foram tocados sem matriz declarada
- Auditoria: entidade nova entrou no modelo e ninguém revisou cobertura de perfil

## Onde a matriz vive

**Path canônico**: `./_LLM/intake/<slug>/permissions-matrix.md`

É exatamente onde o hook procura. Fallbacks que ele também aceita: `./_LLM/intake/<slug>/data-model.md`, `./_LLM/decisions/ADR-*-permissions*.md`, `./_LLM/decisions/ADR-*-security-roles*.md`.

Ficar num desses paths não é preferência de organização — é o que faz o hook parar de avisar e começar a lembrar de validar.

## Os 6 perfis canônicos

Vocabulário default de workflow app (`/pp-workflow-init`). Renomeie para a linguagem do cliente, mas **mantenha os papéis** — a maioria dos processos aprovativos cai neles:

| Perfil | Papel |
|---|---|
| **Solicitante** | Abre a demanda, edita enquanto rascunho, acompanha o próprio pedido |
| **Responsável por Área** | Triagem e enriquecimento dentro da própria área |
| **Aprovador** | Decide (aprova/rejeita/devolve) dentro da alçada |
| **Gestor de processo** | Enxerga o fluxo inteiro, reatribui, destrava, ajusta SLA |
| **Admin** | Configuração, dados-mestre, correção de exceção |
| **Visualizador** | Leitura para auditoria/BI, sem escrita |

Perfil que não existe no processo real: **não crie**. Perfil vazio na matriz é ruído que envelhece mal.

## Shape da matriz

Uma tabela por entidade. Colunas = ações; células = **escopo**, não sim/não — é o escopo que vira profundidade de privilégio depois.

```markdown
### Entidade: `acme_solicitacao`

| Perfil | Create | Read | Update | Delete | Append | AppendTo | Assign | Share |
|---|---|---|---|---|---|---|---|---|
| Solicitante | ✅ | 👤 | 👤 (só rascunho) | ❌ | 👤 | 👤 | ❌ | ❌ |
| Responsável por Área | ❌ | 🏢 | 🏢 (campos de triagem) | ❌ | 🏢 | 🏢 | 🏢 | ❌ |
| Aprovador | ❌ | 🏢 | 🏢 (só decisão) | ❌ | 🏢 | 🏢 | ❌ | ❌ |
| Gestor de processo | ✅ | 🌐 | 🌐 | ❌ | 🌐 | 🌐 | 🌐 | 🌐 |
| Admin | ✅ | 🌐 | 🌐 | 🌐 | 🌐 | 🌐 | 🌐 | 🌐 |
| Visualizador | ❌ | 🌐 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
```

Legenda de escopo: ❌ nenhum · 👤 próprio (User) · 🏠 unidade de negócio (BU) · 🏢 BU + filhas (Parent-Child) · 🌐 organização (Org)

**Condições em parênteses** (`só rascunho`, `só decisão`) não são implementáveis por Security Role sozinha — marcam onde vai precisar de regra adicional. Ver §Quando o escopo não basta.

## Mapeamento para Dataverse

Escopo da matriz → profundidade de privilégio, 1:1:

| Matriz | Security Role | Significa |
|---|---|---|
| 👤 | User | só registros que o usuário possui |
| 🏠 | Business Unit | registros da BU dele |
| 🏢 | Parent: Child Business Units | a BU dele e as descendentes |
| 🌐 | Organization | todos |

As 8 ações da matriz são exatamente os privilégios de tabela do Dataverse. Duas que costumam ser esquecidas e causam bug difícil de diagnosticar:

- **Append / AppendTo** governam *relacionamento*, não o registro. Anexar um `anexo` a uma `solicitacao` precisa de **Append** no anexo **e** **AppendTo** na solicitação. Faltando um dos dois, o usuário recebe erro de privilégio apontando para a tabela errada.
- **Assign** é o que permite reatribuir. Sem ele, o Gestor de processo não destrava nada.

### Field-level security (FLS)

Escopo por tabela não resolve "o Aprovador vê o valor, o Solicitante não". Isso é **column security profile**, declarado à parte:

```markdown
### FLS — `acme_solicitacao`

| Coluna | Solicitante | Aprovador | Gestor | Admin |
|---|---|---|---|---|
| `acme_valorestimado` | ❌ | 🔍 | 🔍 | ✏️ |
| `acme_parecerjuridico` | ❌ | 🔍 | ✏️ | ✏️ |
```

🔍 read · ✏️ read+update · ❌ sem acesso. FLS é caro em performance e em manutenção — use só onde o dado realmente exige, não como organização visual (para isso existe form/section por role).

## Quando o escopo não basta

A matriz frequentemente pede coisas que Security Role não expressa. Declare **onde** cada uma será implementada, senão viram lacuna silenciosa:

| Requisito | Onde resolve |
|---|---|
| "só edita enquanto rascunho" | Business rule / plugin Pre-Validate por `statuscode` |
| "aprova só até R$ X" | Plugin ou flow validando alçada; a role não conhece valor |
| "vê só a própria região" | BU hierárquica, ou team ownership + `Parent: Child BU` |
| "acesso temporário durante a aprovação" | **Access Team** ou share programático — não role nova |
| "não pode ver o registro depois de fechado" | Nenhum mecanismo nativo limpo; reavalie o requisito |

Regra prática: se aparece "só", "somente", "até", "durante" numa célula, **não é escopo — é regra de negócio**. Escreva onde ela vive.

## SharePoint Lists

Quando o ADR-001 escolhe SP Lists em vez de Dataverse, a matriz sobrevive mas o mapeamento muda e perde granularidade:

| Matriz | SharePoint |
|---|---|
| 👤 | Item-level permission "only their own" nas configurações avançadas da lista |
| 🏠 / 🏢 | Grupos do SharePoint por área — não há hierarquia nativa, é manual |
| 🌐 | Permissão na lista |
| FLS | **Não existe.** Ou a coluna está visível, ou está fora da view — que não é segurança |

Quebrar herança item a item escala mal (limite prático ~5.000 itens únicos). Se a matriz tem muito 👤 e FLS, isso é argumento técnico para Dataverse no ADR-001.

## Power Pages

Perfil externo não usa Security Role: usa **Web Role + Table Permission**, com escopo próprio (Global / Contact / Account / Parental / Self). Mantenha a matriz de portal em tabela separada e trate o mapeamento em `power-pages-security-patterns` — **não duplique aqui**.

## Os três gaps

São os que o `permissions-matrix-validator.ps1` avisa para procurar quando schema ou forms mudam:

1. **Entidade nova sem role mapping** — tabela entrou no modelo e nenhum perfil ganhou linha. Sintoma: só quem é System Administrator consegue usar a funcionalidade, e ninguém percebe até o UAT.
2. **Perfil sem cobertura em alguma table** — coluna inteira de ❌ para um perfil que precisa operar. Sintoma: erro de privilégio numa etapa específica do fluxo, geralmente a menos testada.
3. **Overprivileged** — 🌐 onde 👤 bastava. Não gera erro, então não aparece em teste; aparece em auditoria, ou quando alguém edita o registro de outro.

Revisar os três a cada mudança de schema é mais barato que auditar depois.

## Anti-Patterns

- **Matriz que só diz sim/não** — sem escopo, ela não vira Security Role; alguém decide a profundidade sozinho na hora de implementar
- **Perfil por pessoa** ("role da Maria") — role é papel; pessoa entra em team
- **Copiar uma role built-in e ajustar** — as built-in mudam entre versões e trazem privilégio que ninguém revisou; comece de role vazia
- **`System Administrator` para destravar UAT** — vira permanente e mata o valor da matriz inteira
- **FLS como recurso de layout** — esconder campo por role de form é apresentação; FLS é segurança e custa caro
- **Matriz escrita uma vez e nunca revisitada** — schema muda, matriz não acompanha, e o gap 1 se acumula
- **Duplicar aqui a matriz de Power Pages** — Web Role tem escopo próprio; referencie a skill de portal

## Referência

- Hook que cobra a matriz: `hooks/permissions-matrix-validator.ps1` (PostToolUse em `customizations.xml`, `/FormXml/`, schema de lista SP, DLP)
- Scaffold que gera o ADR de Security Roles: `/pp-workflow-init` (ADR-002)
- Perfis externos e Table Permissions: `power-pages-security-patterns`
- Perfis × ações dentro do fluxo: `workflow-orchestration-patterns`
- Modelagem das entidades: `dataverse-patterns`, `process-modeling-patterns`
- Entregável formal em RFP: `pp-architect`
