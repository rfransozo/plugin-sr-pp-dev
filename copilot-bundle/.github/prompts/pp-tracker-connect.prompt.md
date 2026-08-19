---
description: Conecta uma instância de tracker tipo helpdesk (classe deskpro — apps Lovable/Supabase) a uma consultoria. Roda a descoberta de schema, aplica os gates de segurança, propõe o mapeamento de campos/status e persiste o trackerConfig no consultancy.md. Re-executável.
agent: agent
argument-hint: <consultoria> [--env prod|hml]
---

# /pp-tracker-connect

**Input**: ${input:args}

Wizard de conexão **por instância**. É assim que a primeira consultoria entra — e a segunda, e a terceira. Nada de instância é escrito no repo do plugin: tudo vai para `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/consultancy.md`.

Re-execute sempre que a app for redeployada e o schema mudar (`openapiHash` divergente).

## Comportamento

### Step 1 — Resolver a instância

- `<consultoria>` = slug da pasta em `~/.claude/plugin-sr-pp-dev/contexts/`. Ausente → `AskUserQuestion` listando as existentes + "criar nova".
- `--env` default `prod`. O ambiente escolhido vira a chave em `trackerConfig.environments`.
- Se já existe `trackerConfig` para essa instância/ambiente: mostre o que está gravado e pergunte se é **reconexão** (re-descobre e faz diff) ou **nova instância**.

### Step 2 — `appUrl` e autorização

- Pergunte a URL da app (ou reaproveite a gravada).
- **Pergunte se a consultoria foi avisada** do acesso automatizado (guardrail G11). A resposta vai para `authorization.informed` / `contact` / `date`. **`informed: false` não bloqueia a conexão** — bloqueia escrita depois. Não empurre para `true` por conveniência; o texto sugerido está em `deskpro-patterns`.

### Step 3 — Descoberta de schema (delegado, sem sessão)

Invoca: `Task(subagent="work-tracker-engineer", prompt="CONNECT mode, phase=schema: instance=<slug>, env=<env>, appUrl=<url>. Extraia baseUrl + chave pública do bundle, aplique GATE 1 (chave elevada), introspeccione o OpenAPI. NÃO autentique e NÃO sonde tabela nenhuma — o alvo ainda é desconhecido. NÃO escreva arquivo. Retorne JSON inline com: baseUrl, keyKind, openapiHash, tables[], columnsByTable{}, branch.")`

**`keyKind: elevated`** (branch (c)): **pare aqui.** Não grave `trackerConfig`, não siga para o Step 4. Reporte e diga que avisar a consultoria deixou de ser cortesia — é vazamento no sistema deles.

**`branch: b` ou `d`**: sem PostgREST. O fallback é browser conduzido pelo **próprio `work-tracker-engineer`** (ver §Fallback de browser em `deskpro-patterns`) — não delegue ao `browser-ops-engineer`: a hard rule não abre exceção por camada de acesso, e aquele agent grava screenshots/DOM em disco, o que persistiria PII de terceiro. Grave `api.kind` conforme.

### Step 4 — Propor o mapeamento

`AskUserQuestion` sobre o que a descoberta não decide sozinha:

- Qual tabela é a de chamados, qual é a de comentários
- Qual coluna é título / descrição / status / prioridade / solicitante / SLA

Este passo vem **antes** do GATE 2 de propósito: sondar a RLS de "a tabela de chamados" sem saber qual é significaria adivinhar o alvo, e um gate que aprova olhando a tabela errada é pior que gate nenhum.

### Step 4.5 — Gates de acesso + valores de status (delegado)

Invoca: `Task(subagent="work-tracker-engineer", prompt="CONNECT mode, phase=verify: baseUrl=<...>, publishableKey=<...>, ticketsTable=<escolhida>, statusColumn=<escolhida>, credentialRef=<ref>. Rode GATE 2 (probe de RLS SEM sessão na tabela informada), só então autentique, e colete os valores DISTINTOS da coluna informada. Retorne JSON inline: rlsProbe, authMode, statusValues[], branch.")`

**`rlsProbe: fail`** (branch (c)): **pare.** Sem `trackerConfig` gravado.

Com os valores em mãos, `AskUserQuestion`: para cada status distinto, qual `normalizedState` corresponde (`pending` / `in_progress` / `blocked` / `done`).

**Todo valor precisa de mapa.** Deixar um de fora significa `unmapped_states` em runtime, não default silencioso.

### Step 5 — Persistir

Escreve o bloco `trackerConfig` no `consultancy.md` da instância (schema em `pp-knowledge-curation-patterns`, extensões da classe em `deskpro-patterns`). `capabilities.create` fica `false` até prova em contrário; `capabilities.comment` / `updateStatus` só ficam `true` depois do probe de escrita do passo 0.8.

**Segredo nenhum entra aqui** — só `credentialRef`. A credencial em si vai por `scripts/pp-helpdesk-auth.ps1 -Mode setup`.

### Step 6 — Critérios de aceite da conexão

O INSPECT ainda não tem receita para `deskpro` (as operações da skill estão pendentes até a primeira descoberta real), então **este comando não lista chamados**. O que ele verifica:

- Os dois gates passaram (`keyKind: public`, `rlsProbe: pass`)
- A autenticação funcionou com a credencial do operador
- **Todo** valor de status coletado tem `normalizedState` mapeado
- `capabilities` reflete o que foi de fato provado — escrita fica `false` até o probe do passo 0.8, que por sua vez exige `authorization.informed == true`

O smoke test com chamados reais (escopo por operador, audit log sem corpo) entra junto com o INSPECT, no PR seguinte. Prometer aqui um veredito que o provider não sabe produzir seria pior que não prometer.

## Output

Resumo em pt-BR: instância, ambiente, branch da descoberta, tabelas/colunas mapeadas, tabela de status → `normalizedState`, capabilities e o veredito do smoke test. O `trackerConfig` gravado é exibido para conferência (com a chave pública truncada).

## Hard rules

1. **Gate falhou, fluxo para** — sem `trackerConfig` gravado, sem "só pra testar"
2. **Nenhum valor de instância no repo do plugin** — check 12 do `pp-gate` reprova
3. **`work-tracker-engineer` é quem toca o tracker** — este command orquestra e pergunta; ele executa
4. **Escrita não é habilitada aqui** — Step 6 é read-only por construção

Skills: `deskpro-patterns`, `pp-knowledge-curation-patterns`, `work-tracker-sync-flow`, `secrets-management-patterns`.
