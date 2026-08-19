---
name: deskpro-patterns
description: Helpdesk como tracker (classe deskpro) — apps Lovable/Supabase em que o operador recebe chamados mas não os cria. Runbook de descoberta (bundle JS → OpenAPI do PostgREST), dois gates de segurança (chave elevada vazada, RLS aberta), schema do trackerConfig por instância, auth Supabase password/refresh-token via credential store DPAPI, e guardrails para acesso automatizado a sistema de terceiro.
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

### 0.4 — Schema auto-descoberto

```powershell
$spec = Invoke-RestMethod -Uri "$base/rest/v1/" -Headers @{ apikey = $key }
$spec.definitions.PSObject.Properties.Name                          # tabelas/views expostas
$spec.definitions.'<tabela>'.properties | ConvertTo-Json -Depth 3   # colunas + tipos
```

404 ou spec vazia → PostgREST não exposto → branch (b).

### 0.5 — GATE 2: probe de RLS, ANTES de autenticar (G2)

```powershell
try {
  $r = Invoke-WebRequest -Uri "$base/rest/v1/<tabela-de-chamados>?select=id" `
        -Headers @{ apikey = $key; Prefer = 'count=exact'; Range = '0-0' }
  $r.Headers['Content-Range']    # "*/0" ou "0-0/0" = OK; contagem > 0 = RLS ABERTA
} catch { $_.Exception.Response.StatusCode }   # 401/403 também é OK
```

**Qualquer contagem > 0 sem sessão → PARE.** Branch (c). Registre `discovery.rlsProbe: fail` e **não crie o `trackerConfig`**.

### 0.6 — Autenticar com o login do próprio operador

`POST $base/auth/v1/token?grant_type=password`, header `apikey`, body `{email,password}` → `{access_token (~1h), refresh_token}`. Use `scripts/pp-helpdesk-auth.ps1 -Mode setup` para gravar a credencial; nunca digite senha em linha de comando.

`invalid_grant` = credencial errada. `email_provider_disabled` ou 422 → password grant desligado → branch (a2).

### 0.7 — Varredura de tabelas, colunas e valores de status

Com `Authorization: Bearer <token>` + `apikey`. Colete:

- Quais tabelas respondem e com quais colunas → alimenta `tables` e `fields`
- Os valores **distintos** da coluna de status → alimenta `stateMap` (são literais do negócio, tipicamente em português)
- Se existe número humano de chamado, coluna de tags, e o padrão de deep-link → `fields.number`, `fields.tags`, `urlTemplate`

Respeite `limits.minIntervalMs` entre requests já nesta varredura.

### 0.8 — Capabilities de escrita

**Pré-condição: `authorization.informed == true` (G11).** Sem isso, pule o passo inteiro — `capabilities.comment` e `updateStatus` **permanecem `false`** e a instância opera read-only. Probar escrita num sistema de terceiro que não foi avisado é exatamente o que o G11 existe para impedir.

Com a autorização registrada: não há como descobrir permissão de INSERT/UPDATE sem escrever. Faça **um** comentário de teste em **um** chamado seu, confirme na UI, e reverta manualmente. Registre o resultado em `capabilities`. **Nunca** faça probe de DELETE.

### Branches

| Branch | Sinal | Ação |
|---|---|---|
| **(a)** PostgREST OK | spec responde, login retorna token | Segue; preenche o `trackerConfig` |
| **(a2)** password grant off | `email_provider_disabled` / 422 | Login manual no browser → DevTools → Local Storage → `sb-<ref>-auth-token` → guarde o `refresh_token` no credential store e renove via `grant_type=refresh_token`. É a sessão dele próprio. Só muda `api.authMode: refresh-token` |
| **(b)** não é Supabase | sem endpoint no bundle; chamadas para a própria origem (`/api/…`) ou `functions/v1` | Descoberta pelo `work-tracker-engineer` em modo browser (§Fallback de browser), lendo as requisições XHR da app. API REST estável e autenticada por Bearer → `api.kind: custom-rest`, mesmo shape de config. GraphQL/RPC opaco → (d) |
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
    openapiHash: <sha256 da spec OpenAPI completa, canonicalizada>   # G12 — detecta drift
    rlsProbe: pass             # pass | fail — fail ⇒ nada roda
  tables: { tickets: <t>, comments: <t>, profiles: <t> }
  fields:                      # conceito → coluna real; null = não existe nesta instância
    id, number, title, description, state, priority, category,
    requester, assignee, createdAt, slaDueAt, timeSpent, tags, parent
  stateMap: { "<literal do negócio>": pending|in_progress|blocked|done }
  typeMap:  { "<categoria>": Task|Bug|User Story, _default: Task }
  capabilities: { read, comment, updateStatus, create: false, delete: false }
  limits: { maxRowsPerRequest: 100, maxPagesPerQuery: 3, minIntervalMs: 1000 }
  urlTemplate: "{appUrl}/tickets/{id}"
```

`capabilities` e `stateMap` são **descobertos**, nunca presumidos. É o que permite a mesma classe atender instâncias com permissões e vocabulários diferentes.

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
| G3 | **Nunca leia além do escopo próprio.** Toda query carrega filtro pela identidade do operador ou é por `id` de um chamado dele. `select=*` sem filtro é recusado **antes** de enviar |
| G4 | **Sem bulk export.** `maxRowsPerRequest` / `maxPagesPerQuery`; passar disso exige confirmação. Nunca gravar o resultado bruto em arquivo |
| G5 | **Rate limit** — `minIntervalMs` entre requests + backoff em 429 (tabela de erro em `work-tracker-sync-flow`) |
| G6 | **Allowlist de escrita, deny-by-default** — só a tabela de comentários e a coluna de status. Qualquer outra coluna/tabela: não |
| G7 | **DELETE proibido, sempre** — sem exceção, mesmo que a RLS permita |
| G8 | **Nunca tocar `auth.users`, `storage`, ou perfis de terceiros.** Nada fora de `trackerConfig.tables` é acessível |
| G9 | **Token nunca vaza** — nunca ecoado, nunca em `./_LLM/`, nunca no audit log |
| G10 | **Audit log local** em `./_LLM/tracker-logs/<data>.md`: `<ts> · <METHOD> /rest/v1/<tabela> · filtro=<forma, sem valores> · <status> · rows=<n>`. **Sem corpos de resposta** — são PII de terceiro |
| G11 | **Gate de autorização** — se `authorization.informed != true`, o provider opera **read-only** e recusa escrita |
| G12 | **Drift de schema** — confira `openapiHash`; divergiu, peça re-descoberta em vez de escrever contra schema mudado. Hash da resposta **inteira**, chaves ordenadas: prefixo curto não detecta coluna alterada mais adiante na serialização |
| G13 | **Nenhum valor de instância no repo** — enforced pelo check 12 do `pp-gate` |

### Avisar a consultoria

G11 existe porque avisar é o caminho correto, e a config precisa registrar que isso aconteceu. Três coisas acontecem mesmo dando tudo certo: o padrão de tráfego pode parecer anômalo para quem monitora; o audit trail deles registra atividade que não parece humana; e se a RLS estiver errada — coisa fora do seu controle — você verá dados que não deveria, e o log mostrará que foi você.

Texto curto e factual funciona melhor que pedir permissão técnica:

> "Uso um assistente local para triar e comentar meus chamados. Ele usa o meu próprio login, pela mesma API que o front-end da app usa, e só enxerga o que eu já vejo na tela. Não exporto dados nem toco em chamados de outras pessoas. Se preferirem que eu não faça isso, é só falar."

Registre a resposta em `authorization`. Disseram não → `informed: false`, e o provider fica read-only.

Dois adendos: guardar senha de sistema de terceiro num store local pode violar a **política de credenciais deles**, mesmo criptografada — pergunte junto. E se a Fase 0 cair no branch (c), avisar deixa de ser cortesia: é vazamento de dados no sistema deles.

## Operations — pendente até a Fase 0

**Esta seção está deliberadamente vazia.** As receitas de leitura e escrita (filtros, paginação, insert de comentário, transição de status, idempotência) dependem dos nomes reais de tabela e coluna e dos valores reais de status, que só a Fase 0 revela — e mudam por instância.

Escrever receitas contra um schema presumido produziria documentação que parece autoritativa e está errada. São entregues depois da primeira descoberta, escritas contra `${trackerConfig.tables.*}` e `${trackerConfig.fields.*}`, nunca contra nomes literais.

O que já está decidido e vale independente do schema:

- **Idempotência sem tags** — o marcador vai no corpo do comentário (`<!-- pp:<slug>/T0N kind=<tipo> -->`); busca-se antes de escrever e faz-se PATCH em vez de POST. Se o campo renderizar texto puro, rodapé discreto e visível.
- **Degradação do PROVISION** — com `capabilities.create: false`, o plano vira uma checklist idempotente num único comentário do chamado, e o `externalId` fica composto (`<chamado>::T0N`). O Execution Loop trata `externalId` como string opaca, então não muda.
- **Debounce de status** — o chamado tem um status, o plano tem N tasks. Task concluída marca o checkbox; só a primeira transição mexe no chamado; fechar exige confirmação humana.

## Anti-Patterns

- **Hardcodar qualquer valor de instância** em skill, agent ou command — URL, chave, tabela, coluna, status. O check 12 reprova
- **Usar a chave elevada porque "estava no bundle"** — estar exposta não é autorização
- **Continuar depois de um gate falhar** — os gates existem exatamente para o caso em que continuar é tentador
- **Default silencioso de status não mapeado para `pending`** — faz o Execution Loop decidir errado sem sinal nenhum; use `unmapped_states`
- **Escrever horas na descrição do chamado** porque não há coluna de tempo
- **Criar chamado de teste** no sistema da consultoria para validar a integração
- **Logar corpo de resposta** no audit log — são dados de clientes de terceiro
- **Presumir que a segunda instância tem o mesmo schema da primeira** — `stateMap` e `capabilities` são por instância

## Referência

- Schema canônico do `trackerConfig` e enum de tracker: `pp-knowledge-curation-patterns`
- Contrato de retorno (`normalizedState`, `unmapped_states`), templates de comment e idempotência: `work-tracker-sync-flow`
- Molde de tracker REST não-Microsoft: `jira-patterns`
- Fallback de browser: `browser-automation-patterns` (o `browser-ops-engineer` **não** conduz helpdesk — ver §Fallback de browser)
- Credential store: `secrets-management-patterns`, `scripts/pp-helpdesk-auth.ps1`
- Entrada: `/pp-tracker-connect`
