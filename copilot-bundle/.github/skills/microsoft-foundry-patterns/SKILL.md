---
name: microsoft-foundry-patterns
description: Microsoft Foundry — nome anterior Azure AI Foundry (renomeado no Ignite de nov/2025), e Azure AI Studio antes disso — projects, model catalog, prompt flow, evaluations, Agent Service, content safety filters, deployment endpoints, agent lifecycle (create/deploy/invoke/observe/trace), RBAC para projects e agents, eval patterns (groundedness, relevance, coherence, fluency, retrieval).
---

> Derivado de `skills/microsoft-foundry-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev · delta: microsoft/azure-skills (MIT, Copyright Microsoft 2025) — agent lifecycle + RBAC + eval patterns

# Microsoft Foundry Patterns

> **Nome**: o produto se chama **Microsoft Foundry** desde o Ignite de 18/nov/2025, efetivo 01/jan/2026. A linhagem é **Azure AI Studio** → **Azure AI Foundry** → **Microsoft Foundry**; a funcionalidade não mudou e deployments existentes transicionaram sozinhos. Documentação e tutorial antigos dizem "Azure AI Foundry" ou "Azure AI Studio" — são o mesmo produto sob nomes anteriores, não versões diferentes.

## Project structure

| Concept | Use |
|---------|-----|
| **Hub** | Tenant-level AI workspace; manages compute, identity, models |
| **Project** | Solution-level workspace; assets (prompts, flows, evals) |
| **Connections** | External resources (Azure OpenAI, AI Search, Storage) |
| **Compute** | Serverless ou cluster — para flows + evaluations |

## Model Catalog

Modelos disponíveis:
- Azure OpenAI (GPT-4o, GPT-4o-mini, embedding-3-large, etc.)
- Open source (Llama, Mistral, Phi, etc.)
- Microsoft proprietary (Phi family)
- Curated third-party (Cohere, Stability)

Deploy options:
- **Serverless API** (pay-per-token) — fastest, no infra
- **Managed compute** (dedicated GPU) — predictable cost, high QPS
- **Standard / Provisioned** (Azure OpenAI) — regional + SLA

## Prompt Flow

DAG declarativo com nodes (LLM, Python, embedding, vector_db).

### Estrutura

```
my-flow/
├── flow.dag.yaml           # DAG definition
├── requirements.txt
├── data.jsonl              # eval dataset
├── nodes/
│   ├── retrieve.py
│   ├── augment.jinja2      # prompt template
│   └── eval_groundedness.jinja2
└── connections.json
```

### flow.dag.yaml

```yaml
inputs:
  question: { type: string }
  chat_history: { type: list, default: [] }
outputs:
  answer:
    reference: ${chat.output}
nodes:
  - name: retrieve
    type: python
    source: { type: code, path: nodes/retrieve.py }
    inputs:
      question: ${inputs.question}
      top_k: 5

  - name: augment
    type: prompt
    source: { type: code, path: nodes/augment.jinja2 }
    inputs:
      question: ${inputs.question}
      context: ${retrieve.output}

  - name: chat
    type: llm
    source: { type: code, path: nodes/chat.jinja2 }
    inputs:
      deployment_name: gpt-4o
      temperature: 0
      messages: ${augment.output}
    connection: aoai_connection

  - name: eval_groundedness
    type: llm
    source: { type: code, path: nodes/eval_groundedness.jinja2 }
    inputs:
      answer: ${chat.output}
      context: ${retrieve.output}
      deployment_name: gpt-4o-mini
    connection: aoai_connection
```

### Run + evaluation

```bash
pf flow test --flow ./my-flow --inputs question="Como exportar relatório"

# Bulk eval
pf run create --flow ./my-flow --data ./data.jsonl --column-mapping question='${data.question}'
pf run show-metrics --name <run-id>
```

## Azure AI Agent Service

Server-side agent orchestration (alternative ao Assistants API legacy).

```python
from azure.ai.projects import AIProjectClient
from azure.identity import DefaultAzureCredential

project = AIProjectClient.from_connection_string(
    credential=DefaultAzureCredential(),
    conn_str="<project-conn-string>"
)

agent = project.agents.create_agent(
    model="gpt-4o",
    name="OrderAssistant",
    instructions="Você é um assistente de pedidos. Responda em pt-BR.",
    tools=[{"type": "code_interpreter"}, {"type": "file_search"}]
)

thread = project.agents.create_thread()
project.agents.create_message(thread_id=thread.id, role="user", content="Liste pedidos atrasados")

run = project.agents.create_and_process_run(thread_id=thread.id, agent_id=agent.id)
messages = project.agents.list_messages(thread_id=thread.id)
```

## Content Safety

Always integrate antes de chamar modelo + nas respostas:

```python
from azure.ai.contentsafety import ContentSafetyClient
from azure.ai.contentsafety.models import AnalyzeTextOptions

cs = ContentSafetyClient(endpoint=CS_URL, credential=DefaultAzureCredential())
result = cs.analyze_text(AnalyzeTextOptions(text=user_input))

if max(
    result.hate_result.severity,
    result.violence_result.severity,
    result.self_harm_result.severity,
    result.sexual_result.severity,
) > 2:  # 0=safe, 6=high
    raise ContentRejected()
```

## Foundry Agent Lifecycle (hosted agents)

Hosted agents do Foundry seguem o ciclo `create → deploy → invoke → observe → trace`. Diferença vs Agent Service inline (acima): hosted é containerizado, escalável, com agent.yaml versionado em git.

### Estrutura `.foundry/` no source folder do agent

```
my-agent/
├── .foundry/                       # state local Foundry-specific (gitignored seleções)
│   ├── agent.yaml                  # version, model, instructions, tools
│   ├── deployment.yaml             # endpoint/container config
│   └── eval-runs/                  # cache de runs locais
├── src/
│   ├── main.py                     # entry-point (Microsoft Agent Framework / LangGraph / custom)
│   └── requirements.txt
├── tests/
│   ├── eval_dataset.jsonl          # ground-truth pra eval
│   └── conftest.py
└── Dockerfile
```

### Create — novo agent hospedado

Opções de framework:
- **Microsoft Agent Framework** (Python/C#) — sucessor do AutoGen, recomendado pra novos agents
- **LangGraph** (Python) — quando time tem expertise LangChain
- **Custom** — qualquer framework que exponha endpoints `/responses` ou `/invocations`

```bash
# Scaffold via CLI Foundry
foundry agent create --name credit-validator \
  --framework microsoft-agent-framework \
  --language python \
  --protocol invocations \
  --output ./agents/credit-validator
```

`.foundry/agent.yaml` minimal:
```yaml
name: credit-validator
version: 0.1.0
model:
  deployment: gpt-4o
  temperature: 0.0
instructions: |
  Você é um validador de credit limit. Retorne JSON conforme schema.
tools:
  - type: code_interpreter
  - type: file_search
    file_ids: ["asst-acme-policies"]
```

### Deploy

```bash
# 1. Build container image
docker build -t acmeacr.azurecr.io/credit-validator:0.1.0 ./agents/credit-validator

# 2. Push pra Azure Container Registry
az acr login --name acmeacr
docker push acmeacr.azurecr.io/credit-validator:0.1.0

# 3. Create/update hosted agent deployment no Foundry
foundry agent deploy --name credit-validator \
  --image acmeacr.azurecr.io/credit-validator:0.1.0 \
  --project /subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.MachineLearningServices/workspaces/<foundry-project>
```

> **ACR + Foundry**: Foundry project precisa de Managed Identity com role `AcrPull` no ACR pra puxar imagens. Configure via `azure-rbac-patterns` skill.

### Invoke (test/chat)

```python
from azure.ai.projects import AIProjectClient
from azure.identity import DefaultAzureCredential

project = AIProjectClient.from_connection_string(
    credential=DefaultAzureCredential(),
    conn_str="<project-conn-string>"
)

# Hosted agent — invoke by name
response = project.agents.invoke(
    agent_name="credit-validator",
    input={"messages": [{"role": "user", "content": "Validate creditLimit=500"}]}
)
print(response.output)
```

### Observe — eval continuous

Run eval batch contra dataset existente:

```bash
foundry eval run \
  --agent credit-validator \
  --dataset ./tests/eval_dataset.jsonl \
  --evaluators groundedness,relevance,fluency,coherence,retrieval \
  --output ./evals/run-2026-05-20.json
```

Output inclui scores por linha + summary (mean, median, p95) por evaluator.

### Trace — distributed tracing

Foundry emite spans OpenTelemetry pra App Insights (configurado no project). Query KQL pra correlate eval result ↔ specific response:

```kql
customEvents
| where name == "gen_ai.response"
| where customDimensions.agent_name == "credit-validator"
| where customDimensions.run_id == "<eval-run-id>"
| project timestamp, customDimensions.input, customDimensions.output, customDimensions.eval_score
```

Veja `appinsights-instrumentation-patterns` skill pra setup de OpenTelemetry distro.

## RBAC pra Foundry projects

Foundry expõe roles próprios (além dos Cognitive Services / OpenAI standards):

| Role | Pra quem |
|------|----------|
| **Azure AI Developer** | Devs que criam/deployam agents, runs eval, edita prompts |
| **Azure AI User** | Consumidores read-only (invoke agent, ver runs) |
| **Cognitive Services Contributor** | Gerencia resource Foundry no Azure portal (deploy model, change SKU) |
| **AcrPull** | Managed Identity do Foundry project (pra puxar agent containers do ACR) |
| **Cognitive Services OpenAI User** | Apps externos que consomem modelos OpenAI deployados no Foundry |
| **Search Index Data Contributor** | Quando agent usa AI Search como tool (file_search com índice próprio) |

Bicep — assign Azure AI Developer pra time:

```bicep
resource roleAssign 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: foundryProject
  name: guid(foundryProject.id, devTeamGroup.id, '64702f94-c441-49e6-a78b-ef80e0188fee')
  properties: {
    principalId: devTeamGroup.id  // Entra ID group
    principalType: 'Group'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '64702f94-c441-49e6-a78b-ef80e0188fee')  // Azure AI Developer
  }
}
```

> Ver `azure-rbac-patterns` skill pra patterns gerais de role assignment.

## Eval patterns canônicos

| Evaluator | O que mede | Output |
|-----------|------------|--------|
| **Groundedness** | Resposta está fundamentada no context recuperado (RAG)? | 1-5 (5 = totalmente grounded) |
| **Relevance** | Resposta endereça a pergunta? | 1-5 |
| **Coherence** | Resposta é gramaticalmente bem-formada e lógica? | 1-5 |
| **Fluency** | Resposta é fluente em PT-BR (ou idioma alvo)? | 1-5 |
| **Retrieval** | Context recuperado contém info relevante? | 1-5 |
| **Custom (LLM-as-judge)** | Avaliação domain-specific (ex: "validate JSON schema match") | Custom |

### Eval dataset schema (JSONL)

```jsonl
{"question": "Validate creditLimit=500", "context": "...", "expected": {"valid": true, "adjustedCreditLimit": 500}}
{"question": "Validate creditLimit=-1", "context": "...", "expected": {"error": "Credit limit cannot be negative"}}
```

### CI/CD com eval gate

```yaml
# .github/workflows/foundry-agent.yml
- name: Run eval
  run: foundry eval run --agent ${{ env.AGENT }} --dataset ./tests/eval.jsonl --output eval.json
- name: Gate
  run: |
    avg_groundedness=$(jq '.summary.groundedness.mean' eval.json)
    if (( $(echo "$avg_groundedness < 4.0" | bc -l) )); then
      echo "Groundedness too low: $avg_groundedness"
      exit 1
    fi
```

Integração com test gate do plugin: quando `pp-test-engineer` valida task `task.type=foundry`, esse pattern eval-as-gate é o equivalente do "coverage threshold" usual de testes de código.

## Anti-Patterns

- Prompt flow sem eval node (deploy sem métricas)
- Eval dataset overlap com training data (métricas inválidas)
- Sem content safety check (input + output)
- Modelos com deployment region diferente do AI Search → latência
- Hub compartilhado entre clientes diferentes (cross-tenant leak)
- Hardcoded model deployment names em código (use env vars)
- Sem retry/throttle handling em chamadas a modelos
- Hosted agent sem container versioning (tag `:latest` em vez de `:0.1.0`) → impossível rollback
- ACR sem RBAC AcrPull → deploy falha silenciosamente
- Eval continuous desabilitado em prod → regressão silenciosa
- Foundry project público em prod (use private endpoint quando dados sensíveis)

## Refs

- [Microsoft Foundry overview](https://learn.microsoft.com/azure/ai-foundry/)
- [Microsoft Agent Framework](https://github.com/microsoft/agent-framework)
- Skill correlata: `azure-rbac-patterns` (RBAC pra Foundry projects)
- Skill correlata: `appinsights-instrumentation-patterns` (trace de agents)
- Skill correlata: `azure-ai-search-patterns` (AI Search como tool em agent)
- Delta de [microsoft/azure-skills/skills/microsoft-foundry](https://github.com/microsoft/azure-skills/tree/main/skills/microsoft-foundry) (MIT)
