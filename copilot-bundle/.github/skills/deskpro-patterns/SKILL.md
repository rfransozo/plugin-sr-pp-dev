---
name: deskpro-patterns
description: Helpdesk como tracker (classe deskpro) — apps Lovable/Supabase em que o operador recebe chamados mas não os cria. Runbook de descoberta (bundle JS → OpenAPI do PostgREST, com recuperação estática via manifest do Vite quando a introspecção exige chave elevada), dois gates de segurança (chave elevada vazada, RLS aberta), schema do trackerConfig por instância com sentinela de drift e identidade do operador, auth Supabase password/refresh-token via credential store DPAPI, receitas de leitura em curl/jq (minha fila, chamado por id, paginação com Range, agregado de status por HEAD) e guardrails para acesso automatizado a sistema de terceiro.
---

> Derivado de `skills/deskpro-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# DeskPro Patterns — helpdesk como tracker

## O que é essa classe

`tool: deskpro` designa uma **classe** de tracker, não um produto: helpdesk onde o operador **recebe** chamados de um cliente/consultoria e os atende. Caracteristicamente **read-mostly** — você lê, comenta e muda status, mas não abre chamado.

O caso que originou a classe são apps geradas no [Lovable](https://lovable.dev): React+Vite SPA com Supabase por trás. O Lovable embute a URL do projeto Supabase e a chave pública no bundle JS, o que significa que **já existe uma REST API completa** (PostgREST auto-gerada), autenticável com o login do próprio operador, com RLS limitando exatamente ao que ele já vê na UI. É a mesma API que o front-end usa, com a mesma identidade.

**Nada nesta skill é específico de uma instância.** URLs, chaves, nomes de tabela/coluna e valores de status vivem no `trackerConfig` da consultoria e são resolvidos em runtime. Uma segunda consultoria com outra app é config nova, não código novo.

## When to Activate

- `/pp-tracker-connect` — descoberta/reconexão de uma instância
- `work-tracker-engineer` em modo CONNECT
- Qualquer demanda cujo `trackerConfig.tool == deskpro`

## Diferenças estruturais vs. um tracker convencional

| Premissa do plugin | No helpdesk |
|---|---|
| O operador cria os cards (P9.4 PROVISION) | **Não cria.** `capabilities.create: false` — a decomposição precisa degradar |
| Work item type (`Task\|Bug\|User Story\|Feature\|Epic`) | Não existe; deriva-se de uma coluna de categoria, com fallback `Task` |
| Estimativa / horas trabalhadas | Não existe. A estimativa nasce na P9.3 e vive só no state file |
| Hierarquia parent/child, sprint, area path | Tipicamente ausente |
| Tags para idempotência | Frequentemente ausente → a chave vai no corpo do comentário |
| — | **Existem** `priority`, `requester` e SLA, que não têm casa no shape normalizado e são o que mais importa operacionalmente |

## Fase 0 — descoberta (roda na máquina do operador)

Windows, PowerShell 5.1+, sessão interativa. **Nada do que sai daqui vai para o repositório do plugin.**

### 0.1 — Bundles da SPA

```powershell
$app  = '<appUrl da instância>'
$html = (Invoke-WebRequest -Uri $app -UseBasicParsing).Content
[regex]::Matches($html, '<script[^>]+src="([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
```

Esperado: `/assets/index-<hash>.js`. Havendo vários chunks, colete todos.

### 0.2 — Extrair endpoint e chave pública

```powershell
$js = ''
foreach ($s in @('<paths do passo 0.1>')) { $js += (Invoke-WebRequest -Uri "$app$s" -UseBasicParsing).Content }

# endpoint do projeto
[regex]::Matches($js, 'https://[a-z0-9]{15,30}\.supabase\.co') | ForEach-Object { $_.Value } | Select-Object -Unique

# chave — formato legado (JWT) E formato novo
[regex]::Matches($js, 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}') | ForEach-Object { $_.Value } | Select-Object -Unique
[regex]::Matches($js, 'sb_(publishable|secret)_[A-Za-z0-9_-]{20,}') | ForEach-Object { $_.Value } | Select-Object -Unique
```

### 0.3 — GATE 1: a chave é pública mesmo? (G1)

```powershell
function ConvertFrom-JwtPayload([string]$Jwt) {
  $p = $Jwt.Split('.')[1].Replace('-','+').Replace('_','/')
  switch ($p.Length % 4) { 2 { $p += '==' } 3 { $p += '=' } }
  [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p)) | ConvertFrom-Json
}
```

- `role: anon`, ou chave `sb_publishable_…` → segue.
- **`role: service_role`, ou chave `sb_secret_…` → PARE.** Branch (c). Não use a chave, não leia dados, não continue a descoberta.

### 0.4 — Schema auto-descoberto (introspecção do OpenAPI)

```powershell
try {
  $r    = Invoke-WebRequest -Uri "$base/rest/v1/" -Headers @{ apikey = $key }
  $spec = $r.Content | ConvertFrom-Json
  $spec.definitions.PSObject.Properties.Name                          # tabelas/views expostas
  $spec.definitions.'<tabela>'.properties | ConvertTo-Json -Depth 3   # colunas + tipos
} catch {
  $_.Exception.Response.StatusCode.value__     # 401 / 403 / 404
  $_.ErrorDetails.Message                      # corpo do erro — é aqui que vem o código
  $_.Exception.Response.Headers['sb-error-code']   # idem no header (PS 5.1)
}
```

**O resultado não é binário.** Introspecção bloqueada **não** significa que não há API: o gateway
pode exigir chave elevada para **descrever** o schema e continuar servindo **dados** com a chave
pública. Ler 401 como "não é Supabase" manda uma instância legítima para o caminho mais invasivo.

| Resposta | Leitura | Destino |
|---|---|---|
| `200` com `definitions` populado | PostgREST exposto e introspectável | **(a)** · `discovery.schemaSource: openapi` |
| `401` + código de **tier de chave** (sufixo `_INVALID_API_KEY_TYPE` ou equivalente) | a introspecção exige chave secreta; o data plane segue público | **(a)** via §0.4b · `discovery.schemaSource: bundle-static-analysis` — **confirmado pelo GATE 2**, nunca auto-declarado |
| `404`, ou `200` com `definitions` vazio | PostgREST não exposto | **(b)** |
| `401`/`403` **sem** código de tier | a chave está errada ou inválida | **nem (a) nem (b)** — corrija a chave, repita 0.2–0.3 |
| tier-error **e** §0.4b não recupera schema | sem schema por nenhuma via | **(b)/(d)** |

Regra de fecho do caso tier-error: quem prova que o data plane vive é o **GATE 2 na tabela escolhida
retornando 200** (§0.5). GATE 2 devolvendo o mesmo erro de tier ⇒ a chave não serve nem para dados ⇒ (b)/(d).

### 0.4b — Recuperação estática de schema (quando a introspecção está bloqueada)

Com o data plane vivo e a spec inacessível, o schema sai do **bundle da própria app** — o mesmo código
público que o browser baixa. Cinco regras, todas aprendidas em execução real:

1. **Leia o manifest do Vite, não as tags `<script>` do HTML.** O HTML lista o entry e os preloads; o
   manifest (`manifest.json` / `.vite/manifest.json` no output do build) lista o build inteiro. Numa
   rodada real o HTML expôs 30 arquivos e o manifest 63 — e os chunks que continham as chamadas de
   tabela estavam **só** no manifest.
2. **Extraia literais, não identificadores.** Minificação preserva string e destrói nome de variável.
   Procure `.from('<literal>')`, `.eq('<coluna>', …)`, `.select('a,b,c')`, `.order('<coluna>')`.
3. **Valide enum cruzando dois mapas independentes** — tipicamente um `status → rótulo` e um
   `status → classe CSS`. Valor que aparece num só é **candidato**, não fato.
4. **Declare confiança por dimensão** no que for reportado:

   | Dimensão | Confiança típica | Por quê |
   |---|---|---|
   | Tabelas | `high` | O literal do `.from()` é o nome real |
   | Colunas | **`medium`** | Só aparece o que o front de fato referencia; chave primária pode nunca ser citada |
   | Valores de status | `high` se duplamente atestado, senão `medium` | Ver regra 3 |

5. **Cuidado com prefixo de rota sem path** ao derivar `urlTemplate` — roteadores baseados em arquivo
   usam segmentos de agrupamento (ex.: `_authenticated`) que **não** aparecem na URL final.

**Consequência operacional**: com `schemaSource: bundle-static-analysis`, coluna ausente do mapa
significa "não foi observada", não "não existe" — **verifique que a coluna existe antes do primeiro
uso em escrita**. Não presuma `id`.

**Artefatos**: manifest, chunks e spec são servidos publicamente pela app; baixá-los para o
scratchpad da sessão é parte do passo. Nada disso vira artefato persistente, e **nenhum dado de
chamado** é baixado aqui — esta fase lê código, não conteúdo.

### 0.5 — GATE 2: probe de RLS, ANTES de autenticar (G2)

```powershell
try {
  $r = Invoke-WebRequest -Method Head -Uri "$base/rest/v1/<tabela-de-chamados>?select=*" `
        -Headers @{ apikey = $key; Prefer = 'count=exact' }
  $r.Headers['Content-Range']    # leia o total DEPOIS da barra: "*/0" = OK; qualquer N > 0 = RLS ABERTA
} catch {
  $_.Exception.Response.StatusCode.value__   # 401/403 = OK (RLS fechada)
  $_.ErrorDetails.Message                    # PRESERVE o código: é o que distingue tier de chave
  $_.Exception.Response.Headers['sb-error-code']
}
```

`HEAD` + `count=exact` é a forma canônica de contar sem corpo — é literalmente o que o
`supabase-js` emite com `{ count: 'exact', head: true }`. Se o `HEAD` não for honrado por algum
intermediário, o equivalente é `GET …?select=*&limit=0`: `LIMIT 0` devolve array vazio e mantém a
contagem no header. Nos dois casos **nenhuma linha é baixada** — deliberado, porque um gate que
existe para detectar exposição indevida de dado de terceiro não pode ele próprio baixar dado de
terceiro (`Range: 0-0` trazia uma linha real sempre que a contagem fosse > 0).

**Wildcard, nunca `select=<coluna>`.** O PostgREST valida a lista de colunas **antes** de contar,
inclusive com `limit=0`: pedir uma coluna que não existe nessa instância devolve `400` (`42703`) em
vez da contagem. E `id` é exatamente o que a §0.4b não garante ter observado. Presumi-la aqui
transformaria o gate em teste do meu palpite de schema.

**`400` nunca é "o gate passou".** Só `2xx` com contagem `0`, ou `401`/`403`, classificam a RLS como
fechada. Qualquer outra coisa é resultado indeterminado: corrija e repita.

Este passo é também o que **confirma o data plane** no caso tier-error da §0.4: `200` aqui prova que a
chave pública serve para dados. Erro de tier também aqui ⇒ (b)/(d).

**Qualquer contagem > 0 sem sessão → PARE.** Branch (c). Registre `discovery.rlsProbe: fail` e **não crie o `trackerConfig`**.

### 0.6 — Autenticar com o login do próprio operador

`POST $base/auth/v1/token?grant_type=password`, header `apikey`, body `{email,password}` → `{access_token (~1h), refresh_token}`. Use `scripts/pp-helpdesk-auth.ps1 -Mode setup` para gravar a credencial; nunca digite senha em linha de comando.

`invalid_grant` = credencial errada. `email_provider_disabled` ou 422 → password grant desligado → branch (a2).

### 0.7 — Varredura de tabelas, colunas e valores de status

Com `Authorization: Bearer <token>` + `apikey`. Colete:

- Quais tabelas respondem e com quais colunas → alimenta `tables` e `fields`
- Os valores **distintos** da coluna de status → alimenta `stateMap` (são literais do negócio, tipicamente em português)
- Se existe número humano de chamado, coluna de tags, e o padrão de deep-link → `fields.number`, `fields.tags`, `urlTemplate`
- **Como esta instância identifica o operador** → alimenta `identity`. Descubra por teste, não por palpite:
  com a sessão já ativa, filtre a tabela de chamados por cada candidato (`<coluna>=eq.<sub do JWT>`,
  `=eq.<e-mail>`, ou via join na tabela de perfis) e veja **qual devolve os chamados que ele reconhece**.
  Nenhum candidato devolvendo nada é resultado: significa `identity` indeterminado, e sem ele a leitura
  não roda (§Operations).

Respeite `limits.minIntervalMs` entre requests já nesta varredura.

### 0.8 — Capabilities de escrita

**Pré-condição: `authorization.informed == true` (G11).** Sem isso, pule o passo inteiro — `capabilities.comment` e `updateStatus` **permanecem `false`** e a instância opera read-only. Probar escrita num sistema de terceiro que não foi avisado é exatamente o que o G11 existe para impedir.

Com a autorização registrada: não há como descobrir permissão de INSERT/UPDATE sem escrever. Faça **um** comentário de teste em **um** chamado seu, confirme na UI, e reverta manualmente. Registre o resultado em `capabilities`. **Nunca** faça probe de DELETE.

### Branches

| Branch | Sinal | Ação |
|---|---|---|
| **(a)** PostgREST OK | spec responde, login retorna token | Segue; preenche o `trackerConfig` |
| **(a2)** password grant off | `email_provider_disabled` / 422 | Login manual no browser → DevTools → Local Storage → `sb-<ref>-auth-token` → guarde o `refresh_token` no credential store e renove via `grant_type=refresh_token`. É a sessão dele próprio. Só muda `api.authMode: refresh-token` |
| **(b)** não é Supabase | sem endpoint no bundle, **ou** introspecção `404`/spec vazia; chamadas para a própria origem (`/api/…`) ou `functions/v1`. **Não** entra aqui o `401` de tier de chave — ver §0.4 | Descoberta pelo `work-tracker-engineer` em modo browser (§Fallback de browser), lendo as requisições XHR da app. API REST estável e autenticada por Bearer → `api.kind: custom-rest`, mesmo shape de config. GraphQL/RPC opaco → (d) |
| **(c)** chave elevada vazada **ou** RLS aberta | GATE 1 ou GATE 2 falhou | **PARE — terminal.** Não existe rota de (c) para (d): o browser não é contorno de gate. Ver §Guardrails — avisar vira obrigação, não cortesia |
| **(d)** sem API utilizável | (b) sem API estável, ou a RLS bloqueia até os chamados do próprio operador | Fallback de browser **conduzido pelo `work-tracker-engineer`** (§Fallback de browser). `api.kind: none`. A modelagem toda continua valendo; muda só a camada de acesso |

### Fallback de browser

Quando não há API REST utilizável (branches (b) e (d)), a app é operada pelo browser. Duas regras não-negociáveis:

**Quem conduz é o `work-tracker-engineer`, não o `browser-ops-engineer`.** A hard rule do `CLAUDE.md` — só o tracker engineer toca tracker — não abre exceção por camada de acesso. Um helpdesk dirigido por browser continua sendo tracker, e passar por outro agent romperia o audit trail e a identity duality.

**Nenhum artefato em disco.** O `browser-ops-engineer` grava screenshots e DOM snapshots em `./browser-ops-logs/<task-id>/` por design — adequado para automação de tenant, inadequado aqui: persistiria chamados e dados de clientes de terceiro. O `work-tracker-engineer` recebe um subset de tools de browser **sem `browser_take_screenshot`**, de modo que o artefato com PII é impossível de produzir, não apenas proibido. O G10 continua valendo: só a linha de audit log, sem conteúdo.

Nada disso vale para o branch (c). Chave elevada vazada ou RLS aberta encerra a operação — o browser não é rota alternativa para um gate que falhou.

## `trackerConfig` do helpdesk

Estende o schema canônico (`pp-knowledge-curation-patterns`) com o que é específico da classe. Vive no `consultancy.md`.

```yaml
trackerConfig:
  tool: deskpro
  displayName: "<rótulo humano desta instância>"
  instance: <slug-consultoria>
  defaultEnvironment: prod
  environments:
    prod: { appUrl: <url>, baseUrl: <endpoint do projeto>, publishableKey: <chave pública> }
  api:
    kind: postgrest            # postgrest | custom-rest | none
    authMode: password         # password | refresh-token
  credentialRef: deskpro-<slug>
  authorization:               # G11 — sem isso o provider é read-only
    informed: false
    contact: "<contato na consultoria>"
    date: null
  discovery:
    discoveredAt: <ISO 8601>
    schemaSource: openapi          # openapi | bundle-static-analysis | browser
    driftSentinel: <sha256>        # G12 — ver tabela abaixo
    driftSentinelKind: openapi     # openapi | vite-manifest-hash | none
    rlsProbe: pass                 # pass | fail — fail ⇒ nada roda
  tables: { tickets: <t>, comments: <t>, profiles: <t> }
  commentFields:               # colunas da tabela de COMENTÁRIOS — `fields` acima descreve o chamado
    id: <coluna>               # sem estes quatro, a escrita de comentário é recusada
    ticketFk: <coluna>         # FK para o chamado
    body: <coluna>
    createdAt: <coluna>
  fields:                      # conceito → coluna real; null = não existe nesta instância
    id, number, title, description, state, priority, category,
    requester, assignee, createdAt, slaDueAt, timeSpent, tags, parent
  identity:                    # como ESTA instância identifica o operador — sem isto, G3 não é executável
    column: <coluna de assignee ou requester na tabela de chamados>
    valueFrom: jwt-sub         # jwt-sub | email | profiles-lookup
    # os 4 abaixo só em profiles-lookup, e TODOS obrigatórios nesse caso:
    profilesTable: null        # tabela de perfis
    profilesMatchColumn: null  # coluna do perfil que casa com o sub/e-mail
    profilesKeyColumn: null    # coluna do perfil devolvida pela busca
    profilesJoin: null         # coluna da tabela de CHAMADOS que aponta para profilesKeyColumn
  stateMap: { "<literal do negócio>": pending|in_progress|blocked|done }
  typeMap:  { "<categoria>": Task|Bug|User Story, _default: Task }
  commentBodyFormat: text      # html | text — descoberto olhando o 1º comentário real na UI.
                               # Ausente ⇒ trate como `text`: rodapé discreto é aceitável em qualquer
                               # renderização; comentário HTML cru exposto ao cliente, não.
  capabilities: { read, comment, updateStatus, create: false, delete: false }
  limits: { maxRowsPerRequest: 100, maxPagesPerQuery: 3, minIntervalMs: 1000 }
  urlTemplate: "{appUrl}/tickets/{id}"
```

`commentFields` existe porque `fields` descreve o **chamado**, não o comentário: a FK, o corpo e o id do
comentário são colunas de outra tabela e nunca foram deriváveis dali. Ausentes ⇒
`comment_schema_unresolved`, e a escrita de comentário não roda — inclusive a busca de idempotência,
que sem o nome certo volta vazia e faz o fluxo postar um **segundo** comentário.

`identity` é o que torna o **G3 executável em vez de exortativo**: toda query de lista precisa dele para
montar o filtro do operador. Ausente ⇒ o provider **recusa ler**, com a mesma dureza de `rlsProbe: fail` —
uma query sem filtro de identidade contra um sistema de terceiro é exatamente o que o guardrail existe para
impedir, e "esqueci de configurar" não é atenuante.

`capabilities` e `stateMap` são **descobertos**, nunca presumidos. É o que permite a mesma classe atender instâncias com permissões e vocabulários diferentes.

### Sentinela de drift

O `openapiHash` sozinho não serve: quando a introspecção é bloqueada (§0.4), ele é **estruturalmente
incalculável** — e era o único valor que o G12 conferia antes de liberar escrita.

| `driftSentinelKind` | O que é hasheado | Quando |
|---|---|---|
| `openapi` | a spec inteira, canonicalizada (chaves ordenadas) | `schemaSource: openapi` |
| `vite-manifest-hash` | a **lista ordenada de nomes de arquivo** do manifest | `schemaSource: bundle-static-analysis` |
| `none` | nada — **não existe detecção de drift** | branch de browser, ou manifest ausente |

Com `driftSentinelKind: none`, `driftSentinel` é **`null`** — nunca a string `"none"`, nunca um hash
antigo preservado. Valor sem validade guardado no campo vira sentinela falso para quem lê depois.

**Por que a lista de nomes e não o conteúdo dos chunks**: as chamadas de tabela ficam espalhadas por
dezenas de chunks de rota, e um concat fixo dos chunks conhecidos não enxerga uma rota **nova**
aparecer. Nome de arquivo em build Vite é content-hashed, então a lista muda a cada rebuild.

Isso torna o sentinela **super-sensível**: qualquer deploy dispara, mesmo sem mexer em schema. É a
direção certa para um gate que guarda escrita — falso alarme custa re-rodar `/pp-tracker-connect`;
falso negativo custa escrever contra schema mudado.

`openapiHash` sobrevive só como **alias legado** de leitura em configs antigas; escreva sempre
`driftSentinel` + `driftSentinelKind`.

## Auth

Dois modos, ambos com a identidade do operador:

| Modo | Quando | Fluxo |
|---|---|---|
| `password` | password grant habilitado | `POST /auth/v1/token?grant_type=password` → access (~1h) + refresh |
| `refresh-token` | branch (a2) | refresh capturado da sessão do browser; renova via `grant_type=refresh_token` |

**Onde cada coisa mora:**

| Item | Onde | Por quê |
|---|---|---|
| `baseUrl`, `publishableKey`, tabelas, mapas, capabilities | `consultancy.md` | Não-secreto — a chave pública já está no bundle JS. Precisa versionar/portar |
| e-mail, senha, `refresh_token` | credential store DPAPI (`scripts/pp-helpdesk-auth.ps1`) | Credencial de terceiro; o refresh é bearer de longa duração |
| `access_token` | só em memória do processo | Nunca em disco, nunca no transcript, nunca no audit log |
| Qualquer um deles | **nunca** no repo nem em `./_LLM/` | Enforced pelo check 12 do `pp-gate` |

Fallback documentado e **de baixa segurança**: env vars `<PREFIX>_EMAIL` / `<PREFIX>_PASSWORD`. Env var de usuário no Windows é plaintext em `HKCU\Environment`, visível a qualquer processo do usuário — prefira o credential store.

## Guardrails

Acesso automatizado a um sistema de terceiro com credencial pessoal. Estes não são conselhos; são condição de operação.

| # | Regra |
|---|---|
| G1 | **Nunca usar chave elevada** (`service_role` / `sb_secret_`), mesmo achando no bundle. Achou → pare e reporte |
| G2 | **Pare se a RLS parecer aberta.** `rlsProbe` só pode ser `pass`; com `fail`, recuse qualquer operação |
| G3 | **Nunca leia além do escopo próprio.** Toda query carrega filtro pela identidade do operador ou é por `id` de um chamado dele. `select=*` sem filtro é recusado **antes** de enviar. **Exceção única**: o probe do GATE 2 (§0.5), que usa wildcard com `HEAD`/`limit=0` — mede exposição sem baixar linha, e é o que evita presumir nome de coluna |
| G4 | **Sem bulk export.** `maxRowsPerRequest` / `maxPagesPerQuery`; passar disso exige confirmação. Nunca gravar o resultado bruto em arquivo |
| G5 | **Rate limit** — `minIntervalMs` entre requests + backoff em 429 (tabela de erro em `work-tracker-sync-flow`) |
| G6 | **Allowlist de escrita, deny-by-default** — só a tabela de comentários e a coluna de status. Qualquer outra coluna/tabela: não |
| G7 | **DELETE proibido, sempre** — sem exceção, mesmo que a RLS permita |
| G8 | **Nunca tocar `auth.users`, `storage`, ou perfis de terceiros.** Nada fora de `trackerConfig.tables` é acessível |
| G9 | **Token nunca vaza** — nunca ecoado, nunca em `./_LLM/`, nunca no audit log |
| G10 | **Audit log local**, linha `<ts> · <METHOD> /rest/v1/<tabela> · filtro=<forma, sem valores> · <status> · rows=<n>`. **Sem corpos de resposta** — são PII de terceiro. Path: `./_LLM/tracker-logs/<data>.md` quando há raiz de projeto; **senão** `~/.claude/plugin-sr-pp-dev/contexts/<slug>/tracker-logs/<data>.md` — conexão de tracker é por consultoria e roda sem repo aberto. **Nunca** no repo do plugin (G13), **nunca** só no scratchpad da sessão (some junto com ela) |
| G11 | **Gate de autorização** — se `authorization.informed != true`, o provider opera **read-only** e recusa escrita |
| G12 | **Drift de schema** — confira `driftSentinel` antes de escrever; divergiu, peça re-descoberta. Com `driftSentinelKind: none` **não há detecção nenhuma**: re-rode a descoberta periodicamente e **sempre antes de uma campanha de escrita**; ausência de sentinela não é evidência de ausência de drift. Legado: `openapiHash` equivale a `driftSentinelKind: openapi` |
| G13 | **Nenhum valor de instância no repo** — enforced pelo check 12 do `pp-gate` |

### Avisar a consultoria

G11 existe porque avisar é o caminho correto, e a config precisa registrar que isso aconteceu. Três coisas acontecem mesmo dando tudo certo: o padrão de tráfego pode parecer anômalo para quem monitora; o audit trail deles registra atividade que não parece humana; e se a RLS estiver errada — coisa fora do seu controle — você verá dados que não deveria, e o log mostrará que foi você.

Texto curto e factual funciona melhor que pedir permissão técnica:

> "Uso um assistente local para triar e comentar meus chamados. Ele usa o meu próprio login, pela mesma API que o front-end da app usa, e só enxerga o que eu já vejo na tela. Não exporto dados nem toco em chamados de outras pessoas. Se preferirem que eu não faça isso, é só falar."

Registre a resposta em `authorization`. Disseram não → `informed: false`, e o provider fica read-only.

Dois adendos: guardar senha de sistema de terceiro num store local pode violar a **política de credenciais deles**, mesmo criptografada — pergunte junto. E se a Fase 0 cair no branch (c), avisar deixa de ser cortesia: é vazamento de dados no sistema deles.

## Operations — leitura

Todas as receitas usam `curl` + `jq`, com `Authorization: Bearer <token>` **e** `apikey`, e respeitam
`limits.minIntervalMs` entre chamadas. **Nenhum nome literal aparece aqui**: tudo sai do `trackerConfig`
resolvido em runtime, que é o que faz a segunda instância ser config nova e não código novo.

Toda variável das receitas está declarada em `## Variáveis das receitas`, no fim desta skill: as que saem
do `trackerConfig` (com o caminho exato) e as que vêm do runtime. É o que impede uma receita de
referenciar chave que o schema não declara — já aconteceu duas vezes nesta classe.

### Pré-condições — recusadas antes de enviar

Três checagens, todas terminais e todas antes do primeiro request:

| Condição | Motivo |
|---|---|
| `discovery.rlsProbe != pass` | O gate reprovou; ler seria operar contra uma exposição conhecida |
| `identity` ausente ou incompleto | Sem ele não há filtro de operador, e query de lista sem filtro é o que o G3 proíbe |
| `driftSentinel` divergente do gravado | Schema pode ter mudado (G12); re-rode `/pp-tracker-connect` |

### Filtro de identidade — construído, nunca improvisado

```bash
# JWT é base64URL, não base64: troque o alfabeto e reponha o padding antes de decodificar.
b64url() { local s=${1//-/+}; s=${s//_//}
           case $(( ${#s} % 4 )) in 2) s+='==' ;; 3) s+='=' ;; esac
           printf '%s' "$s" | base64 -d; }

AUTH=(-H "apikey: $KEY" -H "Authorization: Bearer $ACCESS_TOKEN")

case "$id_valueFrom" in
  jwt-sub)
    # NÃO use $UID: é readonly no Bash e a atribuição falha em silêncio,
    # deixando o uid numérico do usuário do sistema no lugar do sub do token.
    OP_SUB=$(b64url "$(printf '%s' "$ACCESS_TOKEN" | cut -d. -f2)" | jq -r .sub)
    IDF="${id_column}=eq.${OP_SUB}" ;;
  email)
    IDF="${id_column}=eq.${OPERATOR_EMAIL}" ;;
  profiles-lookup)
    PID=$(curl -s --get "$base/rest/v1/${id_profilesTable}" "${AUTH[@]}" \
            --data-urlencode "select=${id_profilesKeyColumn}" \
            --data-urlencode "${id_profilesMatchColumn}=eq.${OP_SUB}" \
          | jq -r ".[0].${id_profilesKeyColumn} // empty")
    IDF="${id_profilesJoin}=eq.${PID}" ;;
esac
[ -z "${IDF##*=eq.}" ] && { echo "identity_unresolved"; exit 1; }
```

`IDF` vazio em qualquer ramo **aborta**. Não existe caminho em que a lista sai sem ele.

Os quatro campos de `profiles-lookup` são persistidos justamente para que **outra sessão reconstrua a
query verificada** sem adivinhar schema. Faltando um, o ramo não roda — é `identity_unresolved`, não
tentativa e erro.

### Minha fila

```bash
# order só com campo DESCOBERTO — fields.* é null quando o conceito não existe nesta instância,
# e "order=.asc" derruba a leitura inteira. Cadeia de fallback, primeira que existir:
ORDER=""
for c in "$f_slaDueAt" "$f_priority" "$f_createdAt"; do
  [ -n "$c" ] && [ "$c" != "null" ] && { ORDER="${c}.asc"; break; }
done

Q=(--data-urlencode "select=${cols}" --data-urlencode "$IDF"
   --data-urlencode "${f_state}=not.in.(${done_literals})")
[ -n "$ORDER" ] && Q+=(--data-urlencode "order=${ORDER}")

curl -s --get "$base/rest/v1/${tickets}" "${AUTH[@]}" "${Q[@]}" \
  -H "Range: 0-$((max_rows-1))" -H "Prefer: count=exact"
```

**Percent-encoding não é opcional.** Os literais de status são de negócio e vêm em português — `Em
andamento` tem espaço, e e-mail de operador pode ter `+`. Concatenar na URL faz o PostgREST recusar a
chamada ou, pior, entender outro filtro. `--get --data-urlencode` codifica o **valor** de cada
parâmetro; é o que mantém verdadeira a promessa de preservar o literal verbatim.

`${cols}` é montado a partir de `fields` — só os conceitos que existem nesta instância. `${done_literals}`
sai dos literais do `stateMap` que mapeiam para `done`, entre aspas duplas quando têm espaço ou vírgula
(`"Em andamento","Resolvido"`); **nunca** de um palpite.

### Um chamado específico

```bash
curl -s --get "$base/rest/v1/${tickets}" "${AUTH[@]}" \
  --data-urlencode "${f_id}=eq.<id>" \
  --data-urlencode "$IDF" \
  --data-urlencode "select=${cols}"
```

**O filtro de identidade vai junto, mesmo tendo o `id`.** A tentação é dizer "a RLS garante" — mas o
GATE 2 só provou que uma sessão **anônima** não vê linhas; ele não diz nada sobre a policy do papel
`authenticated`. Se ela for ampla, um `DP#` de terceiro — adivinhado ou vindo de um link — devolve o
chamado. Somar `${IDF}` custa zero e troca torcida por autorização por objeto.

Zero resultado é **resposta legítima** ("não é seu, ou não existe"), não erro: reporte vazio.

### Paginação

`Range: <a>-<b>` + `Prefer: count=exact`, lendo o total depois da barra em `Content-Range`.

Aqui o `Range` **é** a ferramenta certa — leitura real de dados, ao contrário do GATE 2 (§0.5), onde pedir
uma linha era o bug. Tetos do G4: `limits.maxRowsPerRequest` por página, `limits.maxPagesPerQuery` no total.
Estourar exige confirmação do usuário via orchestrator (`needs_clarification`) — nunca paginar "só mais
um pouco" por conta própria, e **nunca** gravar o resultado bruto em arquivo.

### Comentários de um chamado

```bash
# 1) o chamado é do operador? (mesma query da seção acima, com IDF)
OWNED=$(curl -s --get "$base/rest/v1/${tickets}" "${AUTH[@]}" \
          --data-urlencode "${f_id}=eq.<id>" --data-urlencode "$IDF" \
          --data-urlencode "select=${f_id}" | jq -r 'length')
[ "$OWNED" = "1" ] || { echo "not_owned"; exit 1; }

# 2) só então os comentários
curl -s --get "$base/rest/v1/${tables_comments}" "${AUTH[@]}" \
  --data-urlencode "${cf_ticketFk}=eq.<id>" \
  --data-urlencode "select=${comment_cols}" \
  --data-urlencode "order=${cf_createdAt}.asc"
```

A ordenação usa `${cf_createdAt}`, **não** `${f_createdAt}`: são tabelas diferentes e as colunas podem
ter nomes diferentes — ordenar comentários por uma coluna do chamado dá `42703`. É o tipo de troca que
o check 17 **não** pega, porque o nome resolve e só o significado está errado.

**A validação do passo 1 não é cerimônia.** A tabela de comentários costuma ter policy mais frouxa que a
de chamados, e autorizar só pelo id do chamado significa que conhecer um id de terceiro expõe o
histórico inteiro — inclusive dados de cliente que nada têm a ver com o operador. Se houver filtro
relacional disponível (`${tables_comments}?${tickets}.${id_column}=eq....`), ele substitui os dois passos.

Leitura só. Alimenta o handoff e, quando a escrita existir, a busca do marcador de idempotência.

### Agregado por status

O PostgREST não faz `GROUP BY`. Contar sobre uma página baixada **mente** assim que há mais de uma página.
A forma correta é um `HEAD` por literal do `stateMap`:

```bash
for lit in "${state_literals[@]}"; do
  curl -sI --get "$base/rest/v1/${tickets}" "${AUTH[@]}" \
    --data-urlencode "select=*" \
    --data-urlencode "${f_state}=eq.${lit}" \
    --data-urlencode "$IDF" \
    -H "Prefer: count=exact"
  sleep "$min_interval"
done
```

Encoding pelos mesmos motivos da fila, e aqui o risco é maior: o loop percorre **exatamente** os literais
de negócio, que são os mais propensos a ter espaço e acento.

São **N requests** (N = número de literais, tipicamente 4-8) e **zero linhas baixadas**. O custo está dito
de propósito: é o preço de um agregado honesto num backend sem `group by`.

### Mapeamento para o contrato do INSPECT

| Contrato | Origem | Regra |
|---|---|---|
| `externalId` | `DP#${f.number}`, ou `DP#<uuid completo>` se não houver número humano | O prefixo desambigua o parse do `/pp-task`. **UUID inteiro, nunca truncado**: a busca por id faz igualdade, e não existe mapa persistido nem lookup por prefixo — um `DP#` encurtado não volta a ser consultável |
| `title` / `description` | `${f.title}` / `${f.description}` | Descrição truncada em ~500 chars no return |
| `state` | `${f.state}` | **Literal, verbatim** |
| `normalizedState` | `stateMap[literal]` | Fora do mapa ⇒ `null` + entra em `unmapped_states`. **Nunca** `pending` silencioso |
| `type` / `sourceType` | `typeMap[categoria]` / categoria literal | Helpdesk não tem Feature/Epic |
| `priority`, `requester`, `slaDueAt` | colunas reais | **Aditivos** — é o que um helpdesk tem e o ADO não; o orchestrator usa para ordenar fila |
| `originalEstimate`, `remainingWork` | **`null`** | Helpdesk não estima; a estimativa nasce no P9.3 e vive no state file |
| `completedWork` | **`null`**, salvo `fields.timeSpent` descoberto | Não inventar coluna, e **não escrever horas na descrição do chamado** |
| `iterationPath`, `parent`, `dependencies`, `acceptanceCriteria` | **`null`** | `slaDueAt` **não** é `iterationPath`: deadline não é sprint |
| `url` | `urlTemplate` | Cuidado com segmento de agrupamento de rota (§0.4b) |

### Erros

| Sinal | Leitura | Ação |
|---|---|---|
| `401` com token presente | access token expirou (~1h) | Renova pelo `credentialRef`; **não** re-autentique pedindo senha |
| `401` com código de tier | chave errada para o data plane | Pare — é problema de configuração, não de sessão |
| `400` / `42703` | coluna que a análise estática não garantia (§0.4b) | Corrija `fields`; nunca "tente outra coluna" às cegas |
| `PGRST116` | filtro devolveu vazio onde se esperava um registro | Resultado válido, não erro — reporte vazio |
| `429` | rate limit | Backoff (tabela em `work-tracker-sync-flow`) e aumente `minIntervalMs` |
| `403` em tabela que respondia | RLS mudou | Pare e peça re-descoberta |

## Escrita

Mesmo estilo da leitura: `curl` + `jq`, filtros por `--data-urlencode`, corpo JSON por `--data @-`,
tudo contra `${trackerConfig.*}`. O que muda é o custo do erro: leitura errada devolve lixo, escrita
errada aparece no sistema de um terceiro.

### Pré-condições — quatro, todas terminais, antes de montar o request

| Condição | Retorno |
|---|---|
| `authorization.informed != true` | `write_not_authorized` — **não é falha técnica, é política** (G11). A saída é avisar a consultoria, não contornar |
| `discovery.rlsProbe != pass` | `rls_probe_failed` |
| `identity` ausente/incompleto | `identity_unresolved` |
| `driftSentinel` divergente | `schema_drift` — escrever contra schema mudado é como se corrompe dado alheio (G12) |
| `commentFields` incompleto | `comment_schema_unresolved` — só bloqueia comentário; transição de status segue |
| `capabilities.comment != true` | `comment_not_permitted` |
| `capabilities.updateStatus != true` | `status_update_not_permitted` |

**A capability é por operação, não por instância.** `authorization.informed: true` libera o G11, mas o
probe do passo 0.8 pode ter deixado `comment` ou `updateStatus` em `false` — nesse caso a config já
declarou que aquela escrita não existe, e tentar assim mesmo é ignorar a própria descoberta.

### Allowlist — deny-by-default (G6/G7)

| Operação | Permitida? |
|---|---|
| `POST`/`PATCH` em `${tables.comments}` | ✅ |
| `PATCH` de `${fields.state}` em `${tables.tickets}` | ✅ |
| `PATCH` de `${fields.timeSpent}` | ✅ **só** se descoberto **e** autorizado |
| Qualquer outra coluna ou tabela | ❌ |
| `DELETE`, em qualquer tabela | ❌ **sempre**, mesmo que a RLS permita |

**Confirme a coluna antes do primeiro uso.** Com `schemaSource: bundle-static-analysis` a confiança de
`columns` é `medium` (§0.4b): coluna ausente do mapa significa "não observada", não "não existe".
Escrever contra palpite é como `42703` chega em produção — e num `PATCH` o estrago não é só um erro.

### Comentar (com idempotência)

```bash
# percent-encode de valor para query string. Necessário porque PATCH/POST não podem usar `--get`
# (ele forçaria GET e o corpo viraria query string), então a URL é montada à mão.
enc() { jq -rn --arg v "$1" '$v|@uri'; }

# 0) o chamado é do operador? Mesma checagem da leitura (§Operations) e pelo mesmo motivo: a tabela
#    de comentários costuma ter policy mais frouxa, e um DP# de terceiro nao pode nem revelar o
#    marcador, quanto mais receber POST.
OWNED=$(curl -s --get "$base/rest/v1/${tickets}" "${AUTH[@]}" \
          --data-urlencode "${f_id}=eq.${ticketId}" --data-urlencode "$IDF" \
          --data-urlencode "select=${f_id}" | jq -r 'length')
[ "$OWNED" = "1" ] || { echo "not_owned"; exit 1; }

# 1) já existe comentário meu para este marcador?
MARK="pp:${slug}/${taskId}"
EXISTING=$(curl -s --get "$base/rest/v1/${tables_comments}" "${AUTH[@]}" \
             --data-urlencode "${cf_ticketFk}=eq.${ticketId}" \
             --data-urlencode "select=${cf_id},${cf_body}" \
           | jq -r --arg m "$MARK" --arg b "$cf_body" --arg i "$cf_id" \
                '.[] | select(.[$b] | contains($m)) | .[$i]' | head -1)

# 2) PATCH quando existe, POST quando não — nunca dois comentários para o mesmo marcador
if [ -n "$EXISTING" ]; then
  jq -n --arg k "$cf_body" --arg b "$BODY" '{($k): $b}' | \
    curl -s -X PATCH "$base/rest/v1/${tables_comments}?${cf_id}=eq.$(enc "$EXISTING")" \
    "${AUTH[@]}" -H 'Content-Type: application/json' -H 'Prefer: return=representation' --data @-
else
  jq -n --arg fk "$cf_ticketFk" --arg t "$ticketId" --arg k "$cf_body" --arg b "$BODY" '{($fk): $t, ($k): $b}' | \
    curl -s -X POST "$base/rest/v1/${tables_comments}" \
    "${AUTH[@]}" -H 'Content-Type: application/json' -H 'Prefer: return=representation' --data @-
fi
```

Chaves do JSON montadas por `--arg` + `{($k): …}`, nunca literais: `commentFields` é por instância, e
`.body` fixo no `jq` é como a busca de idempotência volta vazia e nasce o comentário duplicado.

`Prefer: return=representation` devolve a linha gravada — confirma sem um `GET` extra, e é o que permite
detectar que a RLS aceitou o request e descartou o conteúdo.

### O marcador, e o formato do corpo

O helpdesk pode não ter tags, então a chave de idempotência mora no **corpo do comentário** — a única
superfície de escrita garantida:

| Tipo | Marcador |
|---|---|
| Tipo | `commentBodyFormat: html` | `commentBodyFormat: text` |
|---|---|---|
| Handoff / blocker / test report | `<!-- pp:<slug>/T0N kind=<tipo> -->` | `— pp:<slug>/T0N` |
| Plano de atendimento | `<!-- pp:plan demanda=<slug> v=<n> -->` | `— pp:plan <slug> v=<n>` |

**A chave de busca do plano é `pp:plan <slug>`, sem o `v`.** O `v` incrementa a cada atualização, então
procurar pelo marcador inteiro nunca acha a versão anterior — e o resultado é um segundo comentário de
plano, exatamente o que a idempotência existe para impedir.

**Incerteza que a Fase 0 não resolve**: se o campo renderiza texto puro, o comentário HTML fica
**visível para a consultoria**. Não presuma. O primeiro comentário real é conferido na UI pelo operador,
e o resultado vira `trackerConfig.commentBodyFormat`:

- `html` → marcador em comentário HTML, invisível
- `text` → rodapé discreto e legível: `— pp:<slug>/T0N`

Sem o campo gravado, use `text`: um rodapé discreto é aceitável em qualquer renderização; um comentário
HTML cru exposto no chamado de um cliente, não.

### Transicionar status

```bash
# IDF vem como `coluna=eq.valor`; encode só o valor, preservando o operador
IDF_ENC="${IDF%%=eq.*}=eq.$(enc "${IDF#*=eq.}")"

jq -n --arg k "$f_state" --arg s "$novoLiteral" '{($k): $s}' | \
  curl -s -X PATCH "$base/rest/v1/${tickets}?${f_id}=eq.$(enc "$ticketId")&${IDF_ENC}" \
    "${AUTH[@]}" -H 'Content-Type: application/json' -H 'Prefer: return=representation' --data @-
```

**Encoding aqui não é detalhe.** No ramo `identity.valueFrom: email`, um `+` sem encode vira espaço, o
`PATCH` não acha a linha e devolve corpo vazio — que a tabela de erros manda ler como "RLS descartou".
Diagnóstico errado garantido, e sobre um sintoma que eu mesmo criei.

`${IDF}` **também aqui** — pelo mesmo motivo da leitura por id (§Operations): a policy do papel
`authenticated` pode ser ampla, e um `PATCH` em chamado de terceiro é bem pior que um `SELECT`.

O valor gravado é **literal do `stateMap`**, nunca o `normalizedState`: o banco não conhece
`in_progress`.

### Erros de escrita

| Sinal | Leitura | Ação |
|---|---|---|
| `409` / `23514` | check constraint — a transição é **barrada por policy** | Não é bug: mapeie as transições permitidas e reporte ao usuário |
| `42501` | a RLS recusou o `INSERT`/`UPDATE` | Pare. `capabilities` está otimista demais; corrija-a, não force |
| `200` com corpo vazio e `return=representation` | a RLS aceitou e descartou | Trate como **falha**, não sucesso |
| `401` com token presente | access token expirou | Renove pelo `credentialRef` |
| `PGRST204` | coluna inexistente no `PATCH` | É o palpite de coluna chegando em produção — volte à confirmação acima |

### Degradação do PROVISION — `plan-comment`

**Gatilho**: `capabilities.create == false` — permanente em helpdesk, porque o operador recebe chamados
e não os cria. O P9.4 continua **mandatory**: muda o *como*, não a obrigação.

Um comentário por (chamado × demanda), com a checklist `T01..T0N`, atualizado por `PATCH` a cada
transição e `v` incrementando. Preserva decomposição, dependências, spec e test gate; mantém fonte
única; e a consultoria **vê o plano**. Template canônico em `work-tracker-sync-flow`.

`externalId` composto `DP#<id>::T0N`. O Execution Loop trata `externalId` como string opaca, então
**não muda nada nele** — só o SYNC parseia o `::`.

### Debounce de status

O chamado tem **um** status; o plano tem **N** tasks.

| Evento no loop | Ação no chamado |
|---|---|
| Primeira task → `in_progress` | Status → em andamento, **uma vez só** |
| Qualquer task → `blocked` | Status → aguardando + blocker comment |
| Task → `done` | **Só** marca `[x]` no plan-comment |
| **Todas** → `done` | `needs_clarification` ao orchestrator → transiciona **apenas** após o "sim" |

O gate humano no fechamento não é cerimônia: resolver um chamado pode disparar pesquisa de satisfação
ou parar contador de SLA no sistema deles. E o `work-tracker-engineer` não tem `AskUserQuestion`, então
a pergunta sobe pelo protocolo `needs_clarification` que já existe.

## Anti-Patterns

- **Hardcodar qualquer valor de instância** em skill, agent ou command — URL, chave, tabela, coluna, status. O check 12 reprova
- **Usar a chave elevada porque "estava no bundle"** — estar exposta não é autorização
- **Continuar depois de um gate falhar** — os gates existem exatamente para o caso em que continuar é tentador
- **Default silencioso de status não mapeado para `pending`** — faz o Execution Loop decidir errado sem sinal nenhum; use `unmapped_states`
- **Escrever horas na descrição do chamado** porque não há coluna de tempo
- **Criar chamado de teste** no sistema da consultoria para validar a integração
- **Logar corpo de resposta** no audit log — são dados de clientes de terceiro
- **Presumir que a segunda instância tem o mesmo schema da primeira** — `stateMap` e `capabilities` são por instância
- **Montar filtro de identidade "na mão"** em vez de derivá-lo de `identity` — é como o G3 vira decorativo
- **Contar status sobre uma página baixada** — mente a partir da segunda página; use `HEAD` por literal
- **Paginar além do teto do G4** porque "faltava pouco" — o teto existe para não virar bulk export
- **Gravar `normalizedState` na coluna de status** — o banco conhece o literal do negócio, não o enum do plugin
- **Tratar `200` com corpo vazio como sucesso** quando se pediu `return=representation` — foi a RLS descartando
- **`PATCH` por `id` sem o filtro de identidade** — pior que o `SELECT` equivalente, e pela mesma razão
- **Forçar escrita depois de `42501`** ajustando `capabilities` na mão: a config estava otimista, o banco não

## Variáveis das receitas

Duas tabelas, e a razão de existirem: as receitas e o bloco de `trackerConfig` são **dois artefatos que
precisam concordar**, e nada os amarrava. Nesta classe isso quebrou duas vezes — `identity` sem os
campos de `profiles-lookup` e a tabela de comentários sem colunas mapeadas. O check 17 do `pp-gate`
confere as duas direções a partir daqui.

### Derivadas do `trackerConfig`

| Variável | Caminho no schema |
|---|---|
| `${base}` | `environments[<env>].baseUrl` |
| `${KEY}` | `environments[<env>].publishableKey` |
| `${tickets}` | `tables.tickets` |
| `${tables_comments}` | `tables.comments` |
| `${f_id}` | `fields.id` |
| `${f_state}` | `fields.state` |
| `${f_priority}` | `fields.priority` |
| `${f_slaDueAt}` | `fields.slaDueAt` |
| `${f_createdAt}` | `fields.createdAt` |
| `${cf_id}` | `commentFields.id` |
| `${cf_ticketFk}` | `commentFields.ticketFk` |
| `${cf_body}` | `commentFields.body` |
| `${cf_createdAt}` | `commentFields.createdAt` |
| `${id_column}` | `identity.column` |
| `${id_valueFrom}` | `identity.valueFrom` |
| `${id_profilesTable}` | `identity.profilesTable` |
| `${id_profilesMatchColumn}` | `identity.profilesMatchColumn` |
| `${id_profilesKeyColumn}` | `identity.profilesKeyColumn` |
| `${id_profilesJoin}` | `identity.profilesJoin` |
| `${min_interval}` | `limits.minIntervalMs` |
| `${max_rows}` | `limits.maxRowsPerRequest` |
| `${cols}` | `fields` — lista montada só com os conceitos que existem na instância |
| `${comment_cols}` | `commentFields` — idem |
| `${state_literals}` | `stateMap` — as chaves |
| `${done_literals}` | `stateMap` — as chaves que mapeiam para `done` |

### Runtime

Não saem do `trackerConfig` e por isso não são conferidas contra ele; estão aqui para constar.

| Variável | De onde vem |
|---|---|
| `${ACCESS_TOKEN}` | token da sessão, só em memória (G9) |
| `${OPERATOR_EMAIL}` | e-mail do operador, do credential store |
| `${BODY}` | corpo do comentário montado pelo caller |
| `${ticketId}` | id do chamado, do `externalId` |
| `${taskId}` | `T0N`, do plano |
| `${slug}` | slug da demanda |
| `${novoLiteral}` | literal de status alvo, resolvido pelo `stateMap` |
| `${base}`, `${key}` na Fase 0 | extraídos do bundle **antes** de existir `trackerConfig` — é a descoberta que os produz |

## Referência

- Schema canônico do `trackerConfig` e enum de tracker: `pp-knowledge-curation-patterns`
- Contrato de retorno (`normalizedState`, `unmapped_states`), templates de comment e idempotência: `work-tracker-sync-flow`
- Molde de tracker REST não-Microsoft: `jira-patterns`
- Fallback de browser: `browser-automation-patterns` (o `browser-ops-engineer` **não** conduz helpdesk — ver §Fallback de browser)
- Credential store: `secrets-management-patterns`, `scripts/pp-helpdesk-auth.ps1`
- Entrada: `/pp-tracker-connect`
