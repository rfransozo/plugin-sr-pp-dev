---
description: Scaffold RAG completo MS-stack — AI Search index com vector + Function orquestradora + cliente Power Fx exemplo.
agent: agent
argument-hint: <ProjectName>
---

# /pp-rag-init

**Input**: ${input:args}

Cria projeto RAG completo end-to-end com Microsoft stack.

## Comportamento

1. Lê `<ProjectName>` (PascalCase)
2. Pergunta:
   - Modelo de chat: `gpt-4o`, `gpt-4o-mini` (default: gpt-4o-mini)
   - Modelo de embedding: `text-embedding-3-large` (default), `3-small`
   - Region: `brazilsouth` (default)
3. Cria estrutura:

```
$1/
├── infra/
│   └── main.bicep              # AI Search + AOAI + Function App + KV
├── search/
│   ├── index-schema.json       # Index com vector field + semantic config
│   ├── skillset.json           # SplitSkill + AzureOpenAIEmbeddingSkill
│   └── indexer.json
├── functions/
│   ├── ChatRag/                # HTTP trigger orquestradora
│   │   ├── ChatRag.cs
│   │   └── chat.prompty
│   └── functions.csproj
├── canvas-sample/
│   └── README.md               # Como conectar Canvas → /api/ChatRag
├── README.md
└── .env.example
```

4. Bicep cria: AI Search S1, AOAI deployment de chat + embedding, Function App + MI + KV
5. README explica:
   - Setup AAD app
   - Deploy infra (`az deployment sub create...`)
   - Index docs (`./scripts/index-docs.ps1`)
   - Test endpoint (`curl POST /api/ChatRag -d '{"question":"..."}'`)
   - Conectar Canvas via custom connector
6. Inclui exemplo Power Fx para chamar o endpoint:

```powerfx
// Canvas
Set(gblResposta,
    AcmeRagApi.AskQuestion({question: txtPergunta.Text}).answer
);
```

Skills: `microsoft-foundry-patterns`, `azure-ai-search-patterns`, `azure-integration-patterns`, `custom-connector-patterns`.
