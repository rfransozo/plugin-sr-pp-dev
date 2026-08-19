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

### Step 3 — Descoberta + gates (delegado)

Invoca: `Task(subagent="work-tracker-engineer", prompt="CONNECT mode: instance=<slug>, env=<env>, appUrl=<url>. Execute a Fase 0 da skill deskpro-patterns: extraia baseUrl + chave pública do bundle, aplique GATE 1 (chave elevada) e GATE 2 (probe de RLS sem sessão), introspeccione o OpenAPI, autentique com a credencial de <credentialRef> e levante tabelas, colunas e os valores DISTINTOS da coluna de status. NÃO escreva arquivo. Retorne JSON inline com: baseUrl, keyKind, rlsProbe, openapiHash, tables[], columnsByTable{}, statusValues[], authMode, branch (a|a2|b|c|d).")`

**Se o retorno trouxer `rlsProbe: fail` ou `keyKind: elevated`** (branch (c)): **pare aqui**. Não grave `trackerConfig`, não prossiga para o Step 4. Reporte o achado ao usuário e diga que avisar a consultoria deixou de ser cortesia — é vazamento no sistema deles.

**Se `branch: b` ou `d`**: sem API utilizável por REST. Ofereça o caminho de browser (`/pp-browser-do` → `browser-ops-engineer`) e grave `api.kind` conforme. O fallback é decidido **aqui**, não pelo tracker engineer — ele não tem a tool `Task`.

### Step 4 — Propor o mapeamento

`AskUserQuestion` sobre o que a descoberta não decide sozinha:

- Qual tabela é a de chamados, qual é a de comentários
- Qual coluna é título / descrição / status / prioridade / solicitante / SLA
- Para cada valor distinto de status encontrado: qual `normalizedState` corresponde (`pending` / `in_progress` / `blocked` / `done`)

**Todo valor de status precisa de mapa.** Deixar um de fora significa `unmapped_states` em runtime, não default silencioso.

### Step 5 — Persistir

Escreve o bloco `trackerConfig` no `consultancy.md` da instância (schema em `pp-knowledge-curation-patterns`, extensões da classe em `deskpro-patterns`). `capabilities.create` fica `false` até prova em contrário; `capabilities.comment` / `updateStatus` só ficam `true` depois do probe de escrita do passo 0.8.

**Segredo nenhum entra aqui** — só `credentialRef`. A credencial em si vai por `scripts/pp-helpdesk-auth.ps1 -Mode setup`.

### Step 6 — Smoke test read-only

Delegue um INSPECT de poucos itens e confira contra a UI. Critérios de aceite:

- Todos os itens retornados pertencem ao operador (um que não pertença = falha de escopo, G3)
- 100% dos status mapeiam — nenhum `unmapped_states`
- `./_LLM/tracker-logs/<data>.md` tem uma linha por request, sem token e sem corpo de resposta

Falhou qualquer um: corrija o mapa e repita **antes** de habilitar escrita.

## Output

Resumo em pt-BR: instância, ambiente, branch da descoberta, tabelas/colunas mapeadas, tabela de status → `normalizedState`, capabilities e o veredito do smoke test. O `trackerConfig` gravado é exibido para conferência (com a chave pública truncada).

## Hard rules

1. **Gate falhou, fluxo para** — sem `trackerConfig` gravado, sem "só pra testar"
2. **Nenhum valor de instância no repo do plugin** — check 12 do `pp-gate` reprova
3. **`work-tracker-engineer` é quem toca o tracker** — este command orquestra e pergunta; ele executa
4. **Escrita não é habilitada aqui** — Step 6 é read-only por construção

Skills: `deskpro-patterns`, `pp-knowledge-curation-patterns`, `work-tracker-sync-flow`, `secrets-management-patterns`.
