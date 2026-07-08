---
name: azure-ai-search-patterns
description: Azure AI Search — indexers, skillsets, integrated vectorization, hybrid search, semantic ranker, RAG patterns.
---

> Derivado de `skills/azure-ai-search-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Azure AI Search Patterns

## Index design

| Field type | When |
|------------|------|
| `Edm.String` searchable | Texto pesquisável (full-text + analyzer) |
| `Edm.String` filterable | Faceted search / filter |
| `Edm.String` sortable | Ordenação |
| `Edm.Collection(Edm.String)` | Tags, multi-value |
| `Collection(Edm.Single)` + dimensions | Vector field |
| `Edm.GeographyPoint` | Geo search |

Index schema mínimo para RAG:
```json
{
  "name": "docs",
  "fields": [
    { "name": "id", "type": "Edm.String", "key": true, "filterable": true },
    { "name": "title", "type": "Edm.String", "searchable": true },
    { "name": "content", "type": "Edm.String", "searchable": true, "analyzer": "pt-br.microsoft" },
    { "name": "contentVector", "type": "Collection(Edm.Single)", "dimensions": 3072, "vectorSearchProfile": "default-profile" },
    { "name": "source", "type": "Edm.String", "filterable": true },
    { "name": "lastModified", "type": "Edm.DateTimeOffset", "sortable": true, "filterable": true }
  ],
  "vectorSearch": {
    "algorithms": [{ "name": "hnsw-default", "kind": "hnsw", "hnswParameters": { "m": 4, "efConstruction": 400 } }],
    "profiles": [{ "name": "default-profile", "algorithm": "hnsw-default", "vectorizer": "openai-vectorizer" }],
    "vectorizers": [{
      "name": "openai-vectorizer",
      "kind": "azureOpenAI",
      "azureOpenAIParameters": {
        "resourceUri": "https://aoai-acme.openai.azure.com",
        "deploymentId": "text-embedding-3-large",
        "modelName": "text-embedding-3-large"
      }
    }]
  },
  "semantic": {
    "configurations": [{
      "name": "default",
      "prioritizedFields": {
        "titleField": { "fieldName": "title" },
        "prioritizedContentFields": [{ "fieldName": "content" }]
      }
    }]
  }
}
```

## Hybrid search query (vector + keyword + semantic ranker)

```python
from azure.search.documents import SearchClient
from azure.search.documents.models import VectorizedQuery, QueryType, QueryCaptionType, QueryAnswerType

results = search_client.search(
    search_text="como exportar relatório",            # keyword
    vector_queries=[VectorizedQuery(
        vector=embed_query("como exportar relatório"),
        k_nearest_neighbors=20,
        fields="contentVector"
    )],
    query_type=QueryType.SEMANTIC,
    semantic_configuration_name="default",
    query_caption=QueryCaptionType.EXTRACTIVE,
    query_answer=QueryAnswerType.EXTRACTIVE,
    top=5,
    select=["id", "title", "content"]
)

for r in results:
    print(r["@search.reranker_score"], r["title"])
```

## Integrated vectorization (preview/GA)

Sem cliente embedding pipeline — Azure Search chama Azure OpenAI para embedding internamente.

Indexer + Skillset:

```json
{
  "name": "docs-indexer",
  "dataSourceName": "blob-docs",
  "skillsetName": "docs-skillset",
  "targetIndexName": "docs",
  "schedule": { "interval": "PT1H" },
  "fieldMappings": [...],
  "outputFieldMappings": [
    { "sourceFieldName": "/document/contentChunks/*/text", "targetFieldName": "content" },
    { "sourceFieldName": "/document/contentChunks/*/embedding", "targetFieldName": "contentVector" }
  ]
}
```

Skillset com chunking + embedding:
```json
{
  "skills": [
    {
      "@odata.type": "#Microsoft.Skills.Text.SplitSkill",
      "context": "/document",
      "textSplitMode": "pages",
      "maximumPageLength": 1000,
      "pageOverlapLength": 200,
      "inputs": [{ "name": "text", "source": "/document/content" }],
      "outputs": [{ "name": "textItems", "targetName": "contentChunks" }]
    },
    {
      "@odata.type": "#Microsoft.Skills.Text.AzureOpenAIEmbeddingSkill",
      "context": "/document/contentChunks/*",
      "resourceUri": "https://aoai-acme.openai.azure.com",
      "deploymentId": "text-embedding-3-large",
      "inputs": [{ "name": "text", "source": "/document/contentChunks/*" }],
      "outputs": [{ "name": "embedding", "targetName": "embedding" }]
    }
  ]
}
```

## RAG pattern com semantic ranker

```python
def rag_query(question: str) -> str:
    results = search_client.search(
        search_text=question,
        vector_queries=[VectorizedQuery(vector=embed_query(question), k_nearest_neighbors=20, fields="contentVector")],
        query_type=QueryType.SEMANTIC,
        semantic_configuration_name="default",
        top=5,
    )
    docs = [{"title": r["title"], "content": r["content"], "score": r["@search.reranker_score"]} for r in results]
    context = "\n\n".join([f"[{d['title']}]\n{d['content']}" for d in docs])

    prompt = f"""Você é um assistente. Responda APENAS com base no CONTEXTO. Se não souber, diga.

CONTEXTO:
{context}

PERGUNTA: {question}

RESPOSTA:"""

    response = openai_client.chat.completions.create(
        model="gpt-4o",
        messages=[{"role": "user", "content": prompt}],
        temperature=0
    )
    return response.choices[0].message.content
```

## Tier sizing

| Tier | Compute | Storage | Replicas |
|------|---------|---------|----------|
| Free | 50MB | shared | n/a |
| Basic | 2GB | dedicated | 1-3 |
| Standard S1 | 25GB | dedicated | 1-12 |
| Standard S2 | 100GB | dedicated | 1-12 |
| Standard S3 | 200GB | dedicated | 1-12 |

Replicas para HA (queries); Partitions para scale (indexing throughput).

## Anti-Patterns

- Vector-only search (sem keyword + semantic ranker) — perde contexto
- Sem analyzer pt-BR (`pt-br.microsoft` ou `pt-br.lucene`)
- Chunks > 2000 chars (perde focus em retrieval)
- Sem chunk overlap (perde info entre boundaries)
- Indexer schedule muito frequente (5min) com source grande (throttle)
- Index without `lastModified` filterable (não suporta delta indexing)
- Embedding model + chat model mismatch (text-embedding-ada-002 com gpt-4o = subóptimo)
