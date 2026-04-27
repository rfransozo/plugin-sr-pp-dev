---
name: azure-ai-foundry-patterns
description: Azure AI Foundry — projects, model catalog, prompt flow, evaluations, Agent Service, content safety filters, deployment endpoints.
origin: Plugin Sr PP Dev
---

# Azure AI Foundry Patterns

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

## Anti-Patterns

- Prompt flow sem eval node (deploy sem métricas)
- Eval dataset overlap com training data (métricas inválidas)
- Sem content safety check (input + output)
- Modelos com deployment region diferente do AI Search → latência
- Hub compartilhado entre clientes diferentes (cross-tenant leak)
- Hardcoded model deployment names em código (use env vars)
- Sem retry/throttle handling em chamadas a modelos
