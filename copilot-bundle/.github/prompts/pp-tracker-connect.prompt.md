---
description: Conecta uma instância de tracker tipo helpdesk (classe deskpro — apps Lovable/Supabase) a uma consultoria. Roda a descoberta de schema, aplica os gates de segurança, propõe o mapeamento de campos/status e persiste o trackerConfig no consultancy.md. Re-executável.
agent: agent
argument-hint: <consultoria> [--env prod|hml]
---

# /pp-tracker-connect

**Input**: ${input:args}

Wizard de conexão **por instância**. É assim que a primeira consultoria entra — e a segunda, e a terceira. Nada de instância é escrito no repo do plugin: tudo vai para `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/consultancy.md`.

Re-execute sempre que a app for redeployada (`driftSentinel` divergente) — e, quando o sentinela for `none`, periodicamente e antes de qualquer campanha de escrita.

## Comportamento

### Step 1 — Resolver a instância

- `<consultoria>` = slug da pasta em `~/.claude/plugin-sr-pp-dev/contexts/`. Ausente → `AskUserQuestion` listando as existentes + "criar nova".
- `--env` default `prod`. O ambiente escolhido vira a chave em `trackerConfig.environments`.
- Se já existe `trackerConfig` para essa instância/ambiente: mostre o que está gravado e pergunte se é **reconexão** (re-descobre e faz diff) ou **nova instância**.

### Step 2 — `appUrl` e autorização

- Pergunte a URL da app (ou reaproveite a gravada).
- **Pergunte se a consultoria foi avisada** do acesso automatizado (guardrail G11). A resposta vai para `authorization.informed` / `contact` / `date`. **`informed: false` não bloqueia a conexão** — bloqueia escrita depois. Não empurre para `true` por conveniência; o texto sugerido está em `deskpro-patterns`.

### Step 3 — Descoberta de schema (delegado, sem sessão)

Invoca: `Task(subagent="work-tracker-engineer", prompt="CONNECT mode, phase=schema: instance=<slug>, env=<env>, appUrl=<url>. Extraia baseUrl + chave pública do bundle, aplique GATE 1 (chave elevada), introspeccione o OpenAPI. Se a introspecção retornar 401 com código de TIER DE CHAVE, o data plane segue público — use a recuperação estática da §0.4b (manifest do Vite → literais nos chunks), NÃO conclua branch b. 401/403 sem código de tier é chave errada: reporte e pare. NÃO autentique e NÃO sonde tabela nenhuma — o alvo ainda é desconhecido. Nenhum artefato persistente; artefato público transitório (bundle, manifest, spec) pode ir para o scratchpad da sessão; nunca dado de chamado, nunca screenshot, nunca credencial. Retorne JSON inline com: baseUrl, keyKind, schemaSource, driftSentinel, driftSentinelKind, confidence{}, tables[], columnsByTable{}, branch.")`

**`keyKind: elevated`** (branch (c)): **pare aqui.** Não grave `trackerConfig`, não siga para o Step 4. Reporte e diga que avisar a consultoria deixou de ser cortesia — é vazamento no sistema deles.

**Chave inválida** (401/403 sem código de tier): não é branch nenhum — corrija a chave e repita o Step 3.

**`schemaSource: bundle-static-analysis`**: siga normalmente, mas trate `columnsByTable` como observação, não inventário. A confirmação de que a API vive vem do GATE 2 no Step 4.5 — se ele também falhar por tier de chave, aí sim é (b)/(d).

**`branch: b` ou `d`**: sem PostgREST. O fallback é browser conduzido pelo **próprio `work-tracker-engineer`** (ver §Fallback de browser em `deskpro-patterns`) — não delegue ao `browser-ops-engineer`: a hard rule não abre exceção por camada de acesso, e aquele agent grava screenshots/DOM em disco, o que persistiria PII de terceiro. Grave `api.kind` conforme.

### Step 4 — Propor o mapeamento

`AskUserQuestion` sobre o que a descoberta não decide sozinha:

- Qual tabela é a de chamados, qual é a de comentários
- Qual coluna é título / descrição / status / prioridade / solicitante / SLA
- **Qual coluna carrega o operador** (assignee ou solicitante) — vira `identity.column`. Não pergunte o
  `valueFrom`: isso é descoberto por teste no Step 4.5, não por palpite do usuário
- **Na tabela de comentários**: qual coluna é o corpo, qual é a FK para o chamado, qual é o id → vira
  `commentFields`. `fields` descreve o **chamado** e não serve aqui; sem estas, a escrita de comentário
  nasce bloqueada

Este passo vem **antes** do GATE 2 de propósito: sondar a RLS de "a tabela de chamados" sem saber qual é significaria adivinhar o alvo, e um gate que aprova olhando a tabela errada é pior que gate nenhum.

### Step 4.5 — Gates de acesso + valores de status (delegado)

Invoca: `Task(subagent="work-tracker-engineer", prompt="CONNECT mode, phase=verify: baseUrl=<...>, publishableKey=<...>, ticketsTable=<escolhida>, statusColumn=<escolhida>, identityColumn=<escolhida>, credentialRef=<ref>. Rode GATE 2 (probe de RLS SEM sessão na tabela informada, com HEAD ?select=* + Prefer: count=exact — wildcard, nunca coluna nomeada, porque id pode não existir; e não baixe linha), só então autentique, colete os valores DISTINTOS da coluna informada, e RESOLVA A IDENTIDADE: teste identityColumn=<escolhida> contra o sub do JWT, contra o e-mail, e via join na tabela de perfis — retorne qual forma devolve os chamados do operador. Retorne JSON inline: rlsProbe, authMode, statusValues[], identity{column,valueFrom,profilesTable,profilesMatchColumn,profilesKeyColumn,profilesJoin}, commentFields{id,ticketFk,body,createdAt}, branch.")`

**`identity.valueFrom` não resolvido**: a conexão é gravada, mas com `identity: null` — e a leitura vai
recusar com `identity_unresolved`. Diga isso no resumo, em vez de deixar o usuário descobrir no primeiro
`/pp-pickup`. A causa costuma ser a coluna errada no Step 4: re-rode.

**`rlsProbe: fail`** (branch (c)): **pare.** Sem `trackerConfig` gravado.

Com os valores em mãos, `AskUserQuestion`: para cada status distinto, qual `normalizedState` corresponde (`pending` / `in_progress` / `blocked` / `done`).

**Todo valor precisa de mapa.** Deixar um de fora significa `unmapped_states` em runtime, não default silencioso.

### Step 5 — Persistir

Grava `discovery.schemaSource`, `discovery.driftSentinel` e `discovery.driftSentinelKind` como vieram do Step 3 — inclusive `none`, que é informação, não ausência dela. Grava também os blocos `identity` e `commentFields` do Step 4.5: sem `identity` o provider **não lê** (G3); sem `commentFields` não **comenta**. `null` neles declara a conexão incompleta, não neutra.

Escreve o bloco `trackerConfig` no `consultancy.md` da instância (schema em `pp-knowledge-curation-patterns`, extensões da classe em `deskpro-patterns`). `capabilities.create` fica `false` até prova em contrário; `capabilities.comment` / `updateStatus` só ficam `true` depois do probe de escrita do passo 0.8.

**Segredo nenhum entra aqui** — só `credentialRef`. A credencial em si vai por `scripts/pp-helpdesk-auth.ps1 -Mode setup`.

### Step 6 — Critérios de aceite da conexão

- Os dois gates passaram (`keyKind: public`, `rlsProbe: pass`)
- `schemaSource` e `driftSentinelKind` estão gravados; com `none`, o resumo **diz em voz alta** que não haverá detecção de drift
- A autenticação funcionou com a credencial do operador
- **Todo** valor de status coletado tem `normalizedState` mapeado
- `identity` resolveu — sem isso a leitura recusa, e a conexão está incompleta
- `capabilities` reflete o que foi de fato provado — escrita fica `false` até o probe do passo 0.8, que por sua vez exige `authorization.informed == true`

**Smoke test read-only** — agora existe receita de INSPECT para `deskpro`, então o veredito é produzível:

`Task(subagent="work-tracker-engineer", prompt="INSPECT mode: tool=deskpro, instance=<slug>, env=<env>. Minha fila, no máximo 5 itens. NÃO escreva arquivo. Retorne JSON inline.")`

Passa quando: retornou sem erro; **todos** os itens são do próprio operador (um que não seja é falha de
escopo do G3 — **bloqueante**, não ajuste); `unmapped_states` veio vazio; e o audit log foi escrito no
path certo, sem token e sem corpo de resposta. Falhou qualquer um → reporte e **não** declare a
instância pronta.

## Output

Resumo em pt-BR: instância, ambiente, branch da descoberta, tabelas/colunas mapeadas, tabela de status → `normalizedState`, capabilities e o veredito do smoke test. O `trackerConfig` gravado é exibido para conferência (com a chave pública truncada).

## Hard rules

1. **Gate falhou, fluxo para** — sem `trackerConfig` gravado, sem "só pra testar"
2. **Nenhum valor de instância no repo do plugin** — check 12 do `pp-gate` reprova
3. **`work-tracker-engineer` é quem toca o tracker** — este command orquestra e pergunta; ele executa
4. **Escrita não é habilitada aqui** — Step 6 é read-only por construção

Skills: `deskpro-patterns`, `pp-knowledge-curation-patterns`, `work-tracker-sync-flow`, `secrets-management-patterns`.
