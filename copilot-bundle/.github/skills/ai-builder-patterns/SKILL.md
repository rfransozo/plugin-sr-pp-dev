---
name: ai-builder-patterns
description: AI Builder — custom AI models (form processing, classification, prediction, NER, sentiment, image), credits/capacity, integração com Canvas/Flow/MDA, bridge com Foundry.
---

> Derivado de `skills/ai-builder-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# AI Builder Patterns

## Model types

| Type | Use case | Treina com |
|------|----------|------------|
| **Form Processing** | Extrair fields de formulários estruturados (faturas customizadas) | 5+ amostras anotadas |
| **Object Detection** | Detectar objetos em imagens (estoque, defeitos) | 15+ images por classe |
| **Image Classification** | Classificar imagens em categorias | 10+ images por classe |
| **Text Classification** | Categorizar texto (spam, urgência) | 10+ exemplos por classe |
| **Entity Extraction** | NER customizado (extrair X, Y, Z de texto livre) | 50+ exemplos |
| **Prediction** | Prever resultado binário (churn, conversão) | tabela Dataverse com 1000+ rows |
| **Sentiment Analysis** | Polaridade pré-treinada | n/a (prebuilt) |
| **Receipt / Invoice Processing** | Prebuilt para faturas/recibos | n/a (prebuilt) |
| **Business Card Reader** | Extrair contato de cartão | n/a (prebuilt) |
| **Text Recognition (OCR)** | OCR genérico | n/a (prebuilt) |

## Build process

1. Maker portal → AI Builder → New AI model → escolher type
2. Provide training data (upload images, sample docs, ou tabela Dataverse)
3. Annotate (Form Processing: clicar nos fields)
4. Train (consume credits)
5. Quick test
6. Publish (necessário para invocar em production)

## Integração

### Em Power Automate

```
[Trigger] → [AI Builder action: Process and save in Dataverse / Predict] → [next steps]
```

Action retorna structured object com fields predicted + confidence score.

### Em Canvas App

```powerfx
// Sentiment
Set(gblResult, MyAIModel.Predict({Text: txtInput.Text}));
// gblResult.Sentiment, gblResult.Confidence

// Form Processing
Set(gblExtracted, FormProcessor.Predict({Document: imgUpload.Image}));
// gblExtracted.fields[*].value, .confidence
```

### Em Model-Driven (via Custom Action / Flow)

Trigger Flow do form, Flow chama AI Builder, retorna ao form via Dataverse update.

## Credits / Capacity

AI Builder funciona via **AI Builder Credits**.

| Pack | Crédits |
|------|---------|
| Per-environment add-on | 1M crédits/mês |

Custos típicos:
- Form Processing: ~3 credits per page
- Prediction: ~1 credit per row
- Sentiment: ~1 credit per text
- Custom training: 1000+ credits one-time

Monitor: Power Platform admin → Resources → Capacity → AI Builder.

## AI Builder vs Azure AI Foundry vs Copilot Studio

| | AI Builder | Foundry | Copilot Studio |
|---|------------|---------|----------------|
| Persona | Maker low-code | Data scientist / dev | Conversational designer |
| Training | UI + click | Code + UI | Knowledge sources only |
| Inference | PA / Canvas / MDA / Custom API | REST endpoint | Bot/agent runtime |
| Custom model | ✓ (limited types) | ✓ (full ML) | ✗ (uses Foundry under the hood) |
| Cost model | Credits | Pay-per-token / managed compute | Messages |

**Bridge pattern**: AI Builder para casos comuns (form processing, sentiment); Foundry para customização avançada; Copilot Studio orquestra ambos via tools.

## Model versioning

- Cada train cria nova version
- Active version é a invocada em runtime
- Revert disponível por 90 dias

## Rota de implementação (task.type `ai-builder`)

- Owner: `power-apps-engineer` (AI Builder é consumido maker-first em Canvas/MDA/Flow).
- `task.type: ai-builder` é **opt-in** de spec/test gate (`task.flags = ["spec"]` quando complexidade incomum) — é config low-code, não code-heavy.
- **Quando escalar para `azure-ai-engineer`**: se precisar de modelo customizado fora do catálogo AI Builder, fine-tuning, ou orquestração via Azure AI Foundry/OpenAI — aí vira `task.type` `foundry`/`openai` (ver `azure-ai-foundry-patterns`).

## Anti-Patterns

- Re-treinar modelo em prod com poucos exemplos (~5 docs) → low confidence
- Não monitorar credits (esgota mid-month)
- Predict em loop dentro de Apply to each (1 credit por iteração)
- Form Processor com 100+ fields (limit tool — split em múltiplos models)
- Sem fallback para confidence baixa (aceita predição garbage)
- Training data desbalanceada (90% classe A, 10% classe B → modelo viciado)
