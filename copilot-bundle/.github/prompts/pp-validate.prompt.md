---
description: Pre-PR validator local para o repositório do plugin. Roda checks que historicamente apareceram em Copilot reviews — shellcheck, refs de agent/skill/MCP existentes, JSON parseable, BOM em PS1, ausência de backlog/*.json, counts coerentes, literais de instância hardcoded, refs a skills inexistentes, qualidade das descriptions. Reporta findings agrupados por severidade.
agent: agent
argument-hint: "[--strict] [--json]"
---

# /pp-validate

**Input**: ${input:args}

Valida o estado atual do repositório do plugin antes de abrir PR. Pega bugs nas mesmas categorias que o Copilot reviewer historicamente flagga, evitando o ciclo "merge → review → fix-PR de follow-up".

## Flags

- `--strict` — eleva warnings para erros (exit 1 se qualquer finding). Use em CI.
- `--json` — output como JSON estruturado em vez de markdown.

## Checks

### 1. Shell scripts (CRITICAL) · id: shellcheck

```bash
# Para cada .sh / .bash modificado (git diff main...HEAD --name-only):
shellcheck <file>
# Falha se warnings/errors. shellcheck cobre: quoting, POSIX compat, regex bash, globs.

# Bash-isms proibidos (manual grep):
grep -nE 'done\s*<\s*<\(' <files>     # process substitution non-POSIX
grep -nE '\[\s+-f\s+\*' <files>        # glob em [ -f ]
```

### 2. PowerShell scripts (HIGH) · id: powershell

```powershell
foreach ($f in Get-ChildItem -Recurse -Filter "*.ps1") {
    # Lint (PSAvoidUsingWriteHost excluído — scripts CLI/hook usam Write-Host -ForegroundColor
    # como saída idiomática; ver .github/workflows/pp-gate.yml). Demais Warning+Error valem.
    Invoke-ScriptAnalyzer -Path $f.FullName -Severity Warning,Error -ExcludeRule PSAvoidUsingWriteHost

    # BOM check (PS 5.1 precisa de UTF-8 BOM para acentos)
    # Length check antes de indexar — arquivos vazios ou <3 bytes não têm BOM
    $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
    if ($bytes.Length -lt 3 -or -not ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)) {
        Write-Warning "$($f.Name) sem UTF-8 BOM"
    }
}
```

### 3. Refs de agent/skill/command (CRITICAL) · id: agent-refs

```bash
# Lista os válidos — comm exige BOTH inputs ordenados (sort -u)
ls agents/*.md | xargs -I {} basename {} .md | sort -u > /tmp/valid-agents.txt
find skills -maxdepth 2 -name SKILL.md | sed 's|.*/skills/||;s|/SKILL.md||' | sort -u > /tmp/valid-skills.txt
ls commands/*.md | xargs -I {} basename {} .md | sort -u > /tmp/valid-commands.txt

# Para cada referência em markdown (subagent="X", `Y` skill, /command), confirme existe.
# Pega "fictional skill name" tipo o foundry-rag-config-only do PR #7.
grep -rEnh 'subagent="[a-z-]+"' agents/ commands/ skills/ | \
  sed -E 's/.*subagent="([a-z-]+)".*/\1/' | sort -u > /tmp/referenced-agents.txt

comm -23 /tmp/referenced-agents.txt /tmp/valid-agents.txt
# Output: refs que apontam para agent inexistente. Deve ser vazio.
```

Aplique o mesmo pattern para skills (busca padrão `` `<skill-name>` skill `` em markdowns) e commands (busca `/<command>` que não casa com `commands/<command>.md`).

### 4. MCP tool refs (HIGH) · id: mcp-refs

**Servidor bundlado por plugin tem tool escopada**: `mcp__plugin_<plugin>_<server>__<tool>`. A doc do Claude Code (*Plugin MCP tool names*) manda usar esse nome no `tools:` de subagent, no `allowed-tools` de skill, em hook matcher e em regra de permissão — o nome curto `mcp__<server>__<tool>` **não resolve** quando o plugin está instalado. E entrada de `tools:` que não resolve some em silêncio: o agent só falha ao subir se **nenhuma** entrada resolver.

Foi assim que 10 agents ficaram sem MCP sem ninguém ver: 165 entradas curtas no `tools:`, o tracker engineer caindo no `az boards`, o test engineer sem Playwright.

Os servidores **deste** plugin saem do `.mcp.json` e o nome do plugin do `.claude-plugin/plugin.json` — nada hardcoded.

| Regra | Onde | Reprova quando |
|---|---|---|
| A | qualquer markdown | ref escopada a servidor que não existe no nosso `.mcp.json`, a plugin de terceiro fora da allowlist `EXTERNAL_PLUGIN_SERVERS`, ou a servidor fora da lista daquele plugin |
| B | qualquer markdown | ref curta a servidor que não é nosso nem host-injection (`github`, `computer-use`) |
| C | **`tools:`/`allowed-tools:` do frontmatter** | ref curta a servidor **nosso** — é a regra que teria pego o bug |

**Prosa continua na forma curta**, por legibilidade. Cada agent que usa MCP declara a convenção numa nota no topo do corpo — no agent, e não no `CLAUDE.md`, porque o `CLAUDE.md` não chega aos agents no projeto do usuário.

**`EXTERNAL_PLUGIN_SERVERS`** (em `validate.cjs`) é a lista de MCPs de terceiros que usamos de propósito. Hoje: `powerbi-authoring` → `powerbi-modeling-mcp`. Cada entrada é uma decisão, não um default.

**Não pega**: o nome curto de servidor nosso **em prosa** (é convenção), nem um plugin de terceiro cujo nome mudou depois de entrar na allowlist.

### 5. JSON files parseable (CRITICAL) · id: json-parseable

```bash
for f in hooks/hooks.json .mcp.json .claude-plugin/plugin.json marketplace.json; do
  python3 -c "import json; json.load(open('$f'))" || echo "BROKEN: $f"
done
```

### 6. Enums em fluxos (MEDIUM) · id: flow-enums

Decisões baseadas em enum value devem ter o enum declared em schema. Casos conhecidos:

```bash
# pp-test-engineer return: verdict ∈ {pass, warning, fail, blocked}
# Orchestrator decide com warning, mas schema deve listar todos:
grep -A2 '"verdict"' agents/pp-test-engineer.md | head -20
# Espera ver: "verdict": "pass|warning|fail|blocked" no schema
```

### 7. Anti-pattern: backlog paralelo (CRITICAL) · id: no-parallel-backlog

```bash
# Hard rule do plugin (PR #3): tracker é fonte única
find . -path ./node_modules -prune -o -path './backlog/*.json' -print
# Deve retornar 0 matches.
```

### 8. Counts coerentes (LOW) · id: counts

```bash
N_AGENTS=$(find agents -maxdepth 1 -name '*.md' | wc -l)
N_COMMANDS=$(find commands -maxdepth 1 -name '*.md' | wc -l)
N_SKILLS=$(find skills -maxdepth 2 -name SKILL.md | wc -l)

grep -E "[0-9]+ (agentes|sub-agentes)" README.md package.json .claude-plugin/plugin.json
grep -E "[0-9]+ skills" README.md package.json .claude-plugin/plugin.json
grep -E "[0-9]+ commands" README.md package.json .claude-plugin/plugin.json
```

Confirme que os números no README/package.json/plugin.json batem com o filesystem. PRs anteriores tiveram drift (ver PR #6 onde virou 47→52 sem atualizar package.json descrição inicialmente).

### 9. Spec frontmatter sanity (MEDIUM) · id: spec-frontmatter

Para cada `./_LLM/specs/SPEC-*.md` (spec-driven artifacts owned by `pp-orchestrator`, ver `skills/pp-spec-authoring/SKILL.md`):

```bash
# Lista canônica de task.type (sincronizada com agents/pp-orchestrator.md Delegation Matrix
# e skills/pp-spec-authoring/SKILL.md). Inclui `mda` como alias de `model-driven` usado em
# Test Gate Conventions do CLAUDE.md.
VALID_TASK_TYPES="canvas powerfx custom-page model-driven mda form view bpf ribbon sitemap form-script dataverse-schema plugin-cs cwa custom-api pcf automate-flow desktop-flow power-bi dax m-query fabric lakehouse notebook-pyspark kql data-pipeline data-activator onelake direct-lake alm solution pipeline pp-pipeline sharepoint spfx sp-list sp-page sp-permissions pnp list-formatting hub-site graph teams office-addin adaptive-card teams-toolkit copilot-studio copilot-agent m365-copilot-ext declarative-agent api-plugin graph-connector mcp-bridge azure-func logic-app service-bus key-vault apim bicep foundry openai cognitive ai-search rag tracker-import tracker-sync tracker-provision card-update architecture-decision test-verification qa-gate coverage-audit code-app virtual-table ai-builder agent-flow process-mining power-pages"

# Para cada spec:
find _LLM/specs -maxdepth 1 -name 'SPEC-*.md' 2>/dev/null | while IFS= read -r spec; do
  # spec_id formato SPEC-NNN
  sid=$(awk '/^---$/{c++; next} c==1 && /^spec_id:/ {print $2; exit}' "$spec")
  echo "$sid" | grep -qE '^SPEC-[0-9]{3}$' || echo "INVALID spec_id in $spec: '$sid' (expected SPEC-NNN)"

  # task_id formato T0N
  tid=$(awk '/^---$/{c++; next} c==1 && /^task_id:/ {print $2; exit}' "$spec")
  echo "$tid" | grep -qE '^T[0-9]{2}$' || echo "INVALID task_id in $spec: '$tid' (expected T0N)"

  # status ∈ enum
  status=$(awk '/^---$/{c++; next} c==1 && /^status:/ {print $2; exit}' "$spec")
  case "$status" in
    draft|approved|implemented|deprecated) ;;
    *) echo "INVALID status in $spec: '$status' (expected draft|approved|implemented|deprecated)" ;;
  esac

  # task_type ∈ lista canônica
  ttype=$(awk '/^---$/{c++; next} c==1 && /^task_type:/ {print $2; exit}' "$spec")
  echo "$VALID_TASK_TYPES" | grep -qw "$ttype" || echo "INVALID task_type in $spec: '$ttype' (not in canonical list)"

  # AC bullets (formato `- **ACn** ...`) restritos à seção `## Acceptance criteria`
  ac_count=$(awk '/^## Acceptance criteria/{f=1; next} f && /^## /{f=0} f && /^-[[:space:]]+\*\*AC[0-9]+\*\*/' "$spec" | wc -l)
  ts_rows=$(awk '/^## Test scenarios/{f=1; next} f && /^## /{f=0} f && /^\| (AC|EC)[0-9]+ \|/' "$spec" | wc -l)
  [ "$ac_count" -ge 1 ] || echo "MISSING Acceptance criteria in $spec (expected ≥1 '- **ACn**' bullet in ## Acceptance criteria section)"
  [ "$ts_rows" -ge 1 ] || echo "MISSING Test scenarios in $spec (expected ≥1 row mapping AC to test)"
done
```

Severidade MEDIUM — uma spec com schema quebrado bloqueia o test gate (`verdict: blocked`), mas não derruba o plugin todo. Em CI com `--strict`, vira blocker.

### 10. Frontmatter sanity (LOW) · id: frontmatter

```bash
# name no frontmatter deve casar com nome da pasta/arquivo:
for f in agents/*.md; do
  base=$(basename "$f" .md)
  fm_name=$(awk '/^---$/{c++; next} c==1 && /^name:/ {print $2; exit}' "$f")
  [ "$base" != "$fm_name" ] && echo "MISMATCH: $f → frontmatter name='$fm_name'"
done

for d in skills/*/; do
  base=$(basename "$d")
  fm_name=$(awk '/^---$/{c++; next} c==1 && /^name:/ {print $2; exit}' "$d/SKILL.md")
  [ "$base" != "$fm_name" ] && echo "MISMATCH: $d → frontmatter name='$fm_name'"
done
```

### 11. Dual-harness sync (CRITICAL) · id: dual-harness

O bundle Copilot (`copilot-bundle/`) é **derivado** da fonte por `tools/build-copilot/index.cjs`. Uma PR que muda `agents/skills/commands/.mcp.json/CLAUDE.md` **sem** regenerar o bundle deixa os dois harnesses fora de sync — o `check` pega isso mecanicamente:

```bash
# Falha (exit 1) se copilot-bundle/ != o que o generator produziria da fonte atual.
node tools/build-copilot/index.cjs check
# "dual-harness OK" (exit 0)  → bundle em sync
# "dual-harness OUT OF SYNC"  → rode `node tools/build-copilot/index.cjs build` e commite copilot-bundle/
```

Mesmo check roda no CI do repo (`.github/workflows/dual-harness-check.yml`, required status check). Severidade CRITICAL — bundle stale = a edição não chegou no harness VS Code (viola a Dual-harness discipline do `CLAUDE.md`).

### 12. Literais de instância (HIGH) · id: instance-literals

O plugin é **genérico**: endpoint, chave e host de uma instância concreta de cliente pertencem ao `trackerConfig` (em `~/.claude/plugin-sr-pp-dev/contexts/<consultoria>/consultancy.md`), **nunca** ao repositório. É o que permite a segunda e a terceira consultoria entrarem como config nova, sem código novo — e evita vazar identificador de sistema de terceiro num repo público.

Padrões proibidos em **qualquer arquivo textual** do repo:

| Padrão | O que é |
|--------|---------|
| `<15-30 alnum>.supabase.co` | endpoint de projeto Supabase concreto |
| `eyJ…` de 3 segmentos | JWT completo (chave pública ou token) |
| `sb_publishable_…` / `sb_secret_…` | chave Supabase de formato novo |
| `<sub>.lovable.app` | host concreto de app Lovable |

Os padrões exigem o **valor concreto**. Placeholders (`<ref>`, `${baseUrl}`, `<appUrl>`) e as próprias regexes documentadas em `deskpro-patterns` **não** casam — verificado por teste negativo.

Não há allowlist de extensão — allowlist deixa passar formato não previsto (`.cmd`, `.env`, `.tsx`, `.xml`, extensão em maiúscula, ou qualquer um que ainda não exista no repo). Binário é descartado por heurística (byte `0x00` nos primeiros 8KB, ou arquivo acima de 2MB).

Exclusões: `copilot-bundle/` (gerado da fonte já varrida) e os `META_FILES` (`commands/pp-validate.md`, `tools/pp-gate/validate.cjs`), que contêm os padrões por documentarem o próprio check.

Severidade HIGH: chave elevada ou endpoint de cliente commitado é incidente, não estilo. Ver guardrail G13 em `deskpro-patterns`.

### 13. Refs a skills existem (HIGH) · id: skill-refs

O check 3 valida `subagent="X"` contra `agents/`. **Referência a skill não era validada por nada** — remover ou renomear uma skill e deixar `` `x-patterns` skill `` num agent passava no CI limpo. A rede era a checagem humana de `/pp-validate` e a regra do `CLAUDE.md`; na prática o repo acumulou 6 refs quebradas.

Três regras, todas de baixo falso-positivo:

| Regra | Padrão | Racional |
|---|---|---|
| A | `` `algo-patterns` `` que não é pasta em `skills/` | 60+ das skills usam esse sufixo; um `-patterns` em backtick que não existe é quase sempre ref quebrada |
| B | `` `algo` `` seguido da palavra `skill` | Pega as que não usam o sufixo (`pp-tdd`, `pp-delivery-flow`, `dataverse-python-sdk`…) |
| C | forma **preposta** — `Skill correlata: \`x\``, `Skills: \`a\`, \`b\`` | É a grafia dominante no repo, com a palavra **antes** do identificador; escapava de A e B. Guarda: token só de dígitos é ignorado (`(ver a skill): \`401\`` é status HTTP, não referência) |

Escopo: `agents/`, `commands/`, `skills/`, menos `META_FILES`. Nomes de agent e de command não casam com nenhuma das três regras, então não geram ruído.

Severidade HIGH: uma skill referenciada e inexistente é instrução que o agent não consegue seguir — falha silenciosa, não erro.

### 14. Qualidade da description (HIGH / MEDIUM / LOW) · id: description-quality

A `description` **é o mecanismo de seleção**: o modelo vê `name` + `description` e decide se puxa a skill ou invoca o agent; o corpo só entra depois. Description ruim não gera erro — gera conteúdo inalcançável, que passa em todos os outros checks.

| Regra | Severidade | Racional |
|---|---|---|
| `description` ausente no frontmatter | HIGH | O artefato existe e nunca é selecionado |
| `< 80` chars (skills e agents) | MEDIUM | Limite do `CLAUDE.md`. Commands ficam de fora: são invocados por `/nome`, não por seleção do modelo |
| Duas descriptions **idênticas** | HIGH | Os dois artefatos competem pelo mesmo gatilho e a escolha vira sorte |
| Cobertura de heading `< 10%` | LOW | Heurística: os termos dos próprios `##`/`###` da skill deveriam ter alguma presença na description |

Sobre a heurística de cobertura — limite deliberadamente baixo, e com uma exclusão: heading de **cache datado** (`## X — fetched 2026-04-26`) é dado, não tópico ensinado, e contar seus termos puniria description correta. Foi exatamente o falso-positivo que apareceu no primeiro teste real do check.

**O que este check NÃO pega**, e continua exigindo julgamento no `/pp-validate`:

- Termo que existe no corpo de uma skill e em **nenhuma** description do repo — conteúdo inalcançável. Exigiria saber quais termos um usuário digitaria
- Duas skills que competem por sobreposição **semântica** (não lexical)
- Termo cuja description existe, mas aponta para a skill **errada** — pior que órfão, porque entrega resposta errada com confiança

## Output

### Markdown (default)

```markdown
# /pp-validate report — <YYYY-MM-DD HH:MM>

## Sumário

| Severity | Count |
|----------|-------|
| 🔴 CRITICAL | N |
| 🟠 HIGH | N |
| 🟡 MEDIUM | N |
| 🟢 LOW | N |

## Findings

### 🔴 CRITICAL — agents/foo.md:42 (categoria: ref-existence)
Reference a `subagent="bar-engineer"` mas `agents/bar-engineer.md` não existe.

**Fix**: criar o agent OU corrigir a referência.

### 🟠 HIGH — scripts/install.sh (categoria: shell)
shellcheck SC2086: Double quote to prevent globbing and word splitting.

**Fix**: `"$var"` em vez de `$var` na linha 12.

...

## Veredicto

✅ Clean — pode abrir PR
⚠️ Warnings — abra PR mas mencione no body
🛑 Blockers — fix antes de PR (CRITICAL count > 0)
```

Se `--strict` e há blockers: `exit 1`.

### JSON (--json)

```json
{
  "summary": { "critical": 0, "high": 1, "medium": 0, "low": 2 },
  "findings": [
    { "severity": "HIGH", "category": "shell", "path": "scripts/install.sh", "line": 12, "issue": "...", "fix": "..." }
  ],
  "verdict": "warnings"
}
```

### 15. Agent gerado truncado na cauda (HIGH) · id: bundle-truncated

O `build-copilot check` garante que o bundle está **em sync** — não que está **inteiro**. Quando um agent passa de 30.000 chars, o gerador corta; se o corte sai na **cauda**, somem as seções finais, que é onde moram `Approval Criteria`, o contrato de output e a proibição de `./backlog/`. O harness Copilot regride e o CI passa limpo. Aconteceu no PR #47: o `work-tracker-engineer` cresceu, o bundle ficou em sync com um corpo cortado, e a regra dura sumiu do outro harness.

O gerador passou a cortar do **meio**, na granularidade da subseção `### <ferramenta>` — receita que também vive nas skills incluídas no bundle — preservando as seções de regra e contrato. Esse caso deixa um marcador de "seções omitidas" e **não é finding**: é a degradação desenhada.

O que **é** finding: sobrar truncamento de **cauda**, sinal de que não havia receita droppable e o corte pegou o que não podia.

| Sinal no `.agent.md` gerado | Severidade |
|---|---|
| `Truncado no limite` (corte de cauda) | **HIGH**, exceto para os agents da allowlist (`pp-orchestrator` — grande por natureza, corte conhecido) |
| `omitidas neste bundle` (corte por subseção) | nenhuma — comportamento desenhado |

Correção: compactar o agent-fonte, ou transformar receita por ferramenta em subseção `### ` para que o gerador tenha o que descartar.

### 16. Contrato de delegação: prompt × agent (HIGH) · id: delegation-contract

O modo de falha dominante deste repo é **um arquivo exigir o que o outro não produz**. Cinco PRs seguidos (#42, #43, #46, #47 e a review do #47) tiveram uma instância; a review humana pegou todas, o gate não pegou nenhuma.

Duas regras, ancoradas em convenção que o repo **já usa** — nenhuma sintaxe nova:

| Regra | Padrão | Racional |
|---|---|---|
| R1 | Campo listado no retorno (`Retorne JSON inline: a, b{c,d}, e[]` ou `retornar (a, b, c)`) que não aparece em `agents/<X>.md` | O prompt pede o que o contrato não promete: o caller lê `undefined` e decide errado |
| R2 | Token `chave=` no **preâmbulo** do prompt que não aparece em `agents/<X>.md` | O command passa parâmetro que o agent nunca lê — silencioso, porque prompt não valida |
| R3 | Parâmetro do `**Recebe**:` do modo ausente do prompt | A direção inversa da R2, e a que mais reincidiu: o agent exige e o prompt não passa |

**R3, em detalhe.** A lista é **pura até o primeiro ponto** (`**Recebe**: \`a\`, \`b\` (opcional), \`c\` (deskpro).`); a prosa vai no parágrafo seguinte, que o parser não lê. `(opcional)` é ignorado. `(<tool>)` é condicional: basta o prompt **mencionar** o nome, porque um prompt genérico que serve as cinco ferramentas satisfaz dizendo "em deskpro, passe `instance`". E prompt fixado numa ferramenta concreta (`tool=ADO`) não é cobrado pelo condicional de outra.

**Redução de ruído, e por quê**:

- **Só prompts de uma linha.** Bloco multi-linha é uma especificação inteira, não lista de parâmetros; varrê-lo lia conteúdo de exemplo (`Status=Atrasada` num fluxo) como parâmetro.
- **R2 só no preâmbulo** — até o primeiro ponto final ou a primeira aspa simples. Depois vem prosa e **payload** (`title='...', severity=High`), que são campos do card sendo criado, não da delegação.
- **Payload entre aspas simples sai antes de R1** — `handoffComment='… (tests_run, passed)'` descreve o que resumir, não o contrato.
- **`retorne`/`retornar`, nunca `retornado`** — o particípio aparece em prosa (`resumo retornado pelo executor`) e não introduz contrato.

**Cobertura hoje**: dos 40 sites de delegação do repo, 28 são de uma linha; **8** declaram lista de retorno (R1) e **18** passam parâmetros no preâmbulo (R2). Não foi preciso reescrever prompt nenhum para chegar aí — as três grafias de retorno já existiam no repo, e o parser foi ajustado a elas em vez do contrário. Site novo entra na cobertura de graça se seguir a mesma convenção.

#### O que este check **não** pega

Um check que parece cobrir mais do que cobre é pior que um check ausente: desliga a atenção humana no lugar errado. Dos casos reais desta classe:

| Caso | Pego? | Por quê |
|---|---|---|
| Campo pedido no prompt e ausente do agent | ✅ R1 | É a correspondência de nome |
| Parâmetro passado e desconhecido do agent | ✅ R2 | Idem |
| **Agent devolve MAIS do que o prompt lista** | ❌ | Direção inversa. Foi o caso de `identity{…}` no `/pp-tracker-connect`: o prompt pedia 3 dos 6 campos e o Step 5 persistia só esses — os outros 3 sumiam em silêncio. Pedir subconjunto é legítimo às vezes, então a regra inversa seria ruído |
| Parâmetro que o agent exige e o prompt esquece | ✅ **R3** | Deixou de ser invisível quando o contrato passou a declarar o que espera: cada modo abre com `**Recebe**: <lista>.` Sem essa linha o modo não é verificado — ausência de convenção não vira falso positivo |
| Schema persistido pela metade (`profilesJoin` sem os irmãos) | ❌ | Completude semântica, não nome |
| Prompt multi-linha | ❌ | Fora de escopo por decisão, ver acima |

Ou seja: cobre **uma forma** da classe. As outras continuam dependendo da review.

### 17. Receita × schema: config referenciada e não declarada (HIGH) · id: recipe-config

A receita e o bloco de configuração são **dois artefatos que precisam concordar**, e nada os amarrava. Quebrou duas vezes na classe `deskpro` — `identity` sem os campos de `profiles-lookup` (#47) e a tabela de comentários sem colunas mapeadas (#49) — e uma terceira instância ficou **viva no `main`** até este PR: a receita de leitura de comentários usava `${fk_ticket}`, variável que não existia em lugar nenhum.

**Opt-in por convenção**, como o R3: skill sem a seção `## Variáveis das receitas` não é verificada. Declarar é como a skill compra a proteção, e as outras 76 não geram finding.

A seção tem duas tabelas — **derivadas do config** (com o caminho exato no schema) e **runtime** (declaradas só para constar).

| Regra | Padrão |
|---|---|
| R1 | Variável livre num bloco `bash`/`powershell` (usada e **nunca atribuída** nos blocos da skill) ausente das duas tabelas |
| R2 | Linha da tabela de config cujo caminho **não existe** no bloco `yaml` da skill |

O R2 indexa **caminhos completos** do schema — mapping aninhado por indentação, inline `{a: x}` e a lista em prosa do `fields:` — e casa por **sufixo em fronteira de segmento**: a tabela declara `commentFields.body` e o índice tem `trackerConfig.commentFields.body`. Procurar só a folha aprovava `commentFields.id` enquanto `id` existisse sob `fields`, deixando passar parte do caso do #49. Um `[...]` no caminho declarado (`environments[<env>].baseUrl`) vale por exatamente **um** segmento coringa.

**Redução de ruído** — cada regra saiu de um caso real:

- Atribuições contam como declaração, incluindo `local x=`, `$x =` do PowerShell, variável de laço (`for lit in`) e parâmetro de função PS.
- **Comentário não conta como uso**: `# NÃO use $UID` não torna `UID` uma variável de receita.
- **Comentário dentro do YAML não conta como declaração**: `profilesJoin: null # aponta para profilesKeyColumn` fazia o token parecer declarado quando a chave não existia — falso negativo justamente no caso do #47.
- Nome com menos de 3 caracteres sai (locais de PowerShell como `$p`, `$r`). Foi por isso que o alias `${t}` virou `${tickets}`: uma letra escapa de qualquer verificação e ainda é críptico.

#### O que este check **não** pega

| Caso | Pego? | Por quê |
|---|---|---|
| Receita usa chave que o schema não declara | ✅ R1/R2 | É a classe das três instâncias |
| Chave declarada e nunca usada (config morta) | ❌ | Omissão deliberada: ruído alto, dano baixo |
| Nome bate e o **significado** não | ❌ | Correspondência de nome não é semântica. Caso real: a receita ordenava comentários por `${f_createdAt}` — coluna do **chamado** — em vez de `${cf_createdAt}`. Os dois resolvem no schema; só um está certo |
| Skill sem as tabelas | ❌ | Opt-in por construção |
| Config citada em prosa de agent/command | ❌ | O check lê receita, não prosa |

### 18. Numeração do gate: spec × impl (HIGH) · id: gate-numbering

O `CLAUDE.md` manda *"ao adicionar/mudar um check, reflita nos dois"*. Isso era disciplina pura — e falhou: em quatro PRs seguidos a numeração da implementação divergiu desta spec sem ninguém ver, a ponto de **"check 12" significar coisas diferentes conforme o arquivo aberto**.

**Esta lista é a numeração canônica.** Ela é maior que o `validate.cjs` de propósito: inclui os checks que rodam em outro lugar — `shellcheck` e `PSScriptAnalyzer` no CI (`lint-scripts`), o `build-copilot check`, e os que exigem julgamento do LLM.

Por isso a regra é **assimétrica**:

Cada check carrega um **`· id: <slug>` estável** no cabeçalho, dos dois lados, e a comparação é **por id** — nunca por título:

| Situação | Veredito |
|---|---|
| `id` existe só aqui na spec | ✅ legítimo — a impl é o subconjunto determinístico |
| `id` da impl não existe aqui | 🟠 HIGH |
| Mesmo `id` com números diferentes nos dois arquivos | 🟠 HIGH |
| Cabeçalho de check na impl **sem** `id:` | 🟠 HIGH — sem id não há o que conferir |

**Por que id e não título.** Comparar título por "algum token em comum" não prova nada: trocar os números dos checks 3 e 4 passaria (ambos têm `refs`), e `Shell scripts` numerado como 2 passaria contra `PowerShell scripts` (ambos têm `scripts`). O check ficaria limpo diante do drift que existe para barrar — foi assim que ele nasceu, e a review pegou. O `id` resolve porque é explícito: quem renumera tem de mover o id junto.

**Não pega**: check implementado **sem cabeçalho numerado nenhum** — código solto no `validate.cjs` que não se declara como check não é conferido por ninguém.

## Quando rodar

- **Antes de cada `/pp-review-pr` ou `gh pr create`** — pega 80%+ do que o Copilot reviewer flagga
- **Em hook PreToolUse de `mcp__github__create_pull_request`** — no Claude Code isso **já está ativo** por `hooks/hooks.json` (lembrete, não bloqueio; cala quando `/pp-pr-preflight` grava o marcador do commit). O bundle Copilot não tem mecanismo de hook, então lá é disciplina
- **Em CI**: `claude-code -p "/pp-validate --strict --json" > validate.json`

## Reference

- `CLAUDE.md` (raiz do plugin) — `## PR Review Standards` lista as categorias
- `pp-pr-preflight` agent — versão LLM-driven mais profunda do que esta validação shell-only
- Hooks bundled de `shellcheck` e `PSScriptAnalyzer` rodam em PostToolUse Edit|Write para feedback in-real-time
