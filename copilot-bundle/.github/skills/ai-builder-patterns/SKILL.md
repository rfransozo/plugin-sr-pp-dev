---
name: ai-builder-patterns
description: AI no maker layer do Power Platform — AI Prompts (funções built-in AIClassify/AIExtract/AISummarize/AIReply/AITranslate/AISentiment em Power Fx e Flow, Prompt Builder para custom) e AI Builder custom models (form processing, classification, prediction, NER, sentiment, image). Credits/capacity compartilhados e a transição para Copilot Credits (credits do AI Builder retirados em 01/nov/2026), integração com Canvas/Flow/MDA, considerações pt-BR, e quando subir para Microsoft Foundry ou Copilot Studio.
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

**AI Prompts e AI Builder consomem a mesma capacity.** Orçar um sem contar o outro é o erro clássico — a conta estoura no meio do mês.

| Consumo | Custo aproximado |
|---|---|
| Built-in function (`AIClassify`, `AISummarize`…) | 1-5 credits por chamada, varia por função |
| Custom prompt (Prompt Builder) | 5-20 credits por chamada, conforme tokens in/out |
| Form Processing | ~3 credits por página |
| Prediction | ~1 credit por linha |
| Sentiment | ~1 credit por texto |
| Treino de modelo custom | 1000+ credits, one-time |

Monitor: Power Platform admin → Resources → Capacity.

> **Modelo de licenciamento em transição.** Os add-ons de capacity do AI Builder estão sendo descontinuados e a cobrança converge para **Copilot Credits**. Confirme o modelo vigente no licensing guide antes de fechar orçamento — não cite número de capacity de memória em proposta. Ver `pp-licensing-cost-patterns`.

## AI Prompts — o caminho leve

Funções built-in chamáveis em **Power Fx** (Canvas, Custom Pages) e **Power Automate**, sem treinar nada. Rodam sobre GPT (Azure OpenAI por baixo).

| Função | Uso |
|---|---|
| `AIClassify(text, categories)` | Categorizar texto em uma de N classes |
| `AIExtract(text, schema)` | Extrair entidades estruturadas |
| `AISummarize(text)` | Resumo |
| `AIReply(text)` | Gerar resposta |
| `AITranslate(text, targetLang)` | Tradução |
| `AISentiment(text)` | Sentiment |

**Custom prompt** (maker portal → AI hub → Prompts) para o que os built-ins não cobrem: instruction + input variables + output estruturado.

**Prompts antes de modelo custom.** Classificação, extração e resumo hoje resolvem com prompt e zero treino — modelo custom só se justifica quando há dado rotulado e o prompt não atinge a precisão necessária.

Limites: input ~4000 tokens, output ~1000, latência típica 2-8s.

### pt-BR

- Built-ins funcionam em pt-BR mas são otimizados em inglês — **valide o output**, não assuma
- Custom prompt: instruction em pt-BR **e** forçar o output em pt-BR explicitamente
- `AITranslate`: sempre explicitar `targetLang` (`"pt-br"` / `"en-us"`)

## AI Builder vs Microsoft Foundry vs Copilot Studio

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
- **Quando escalar para `azure-ai-engineer`**: se precisar de modelo customizado fora do catálogo AI Builder, fine-tuning, ou orquestração via Microsoft Foundry/OpenAI — aí vira `task.type` `foundry`/`openai` (ver `microsoft-foundry-patterns`).

## Anti-Patterns

- Re-treinar modelo em prod com poucos exemplos (~5 docs) → low confidence
- Não monitorar credits (esgota mid-month)
- Predict em loop dentro de Apply to each (1 credit por iteração)
- Form Processor com 100+ fields (limit tool — split em múltiplos models)
- Sem fallback para confidence baixa (aceita predição garbage)
- Training data desbalanceada (90% classe A, 10% classe B → modelo viciado)
- **Treinar modelo custom para o que um AI Prompt resolve** — semanas de rotulagem para ganhar pouco
- AI Prompt em loop sem cache (o custo explode do mesmo jeito que `Predict` em `Apply to each`)
- Custom prompt sem validação do output (o LLM responde fora do schema e ninguém percebe)
- Sem fallback quando o serviço de AI está indisponível
- Concorrência alta (>10 chamadas/s) sem throttle → 429
- `AIClassify` com mais de ~20 categorias (use custom prompt com output estruturado)
- Confiar em output de built-in como se tivesse confidence score — não tem
