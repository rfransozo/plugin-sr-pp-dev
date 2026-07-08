---
name: ai-prompts-patterns
description: AI Prompts em Power Platform — AIClassify, AIExtract, AISummarize, AIReply, AITranslate, custom prompts via prompt builder. Capacity management, comparação com Azure OpenAI direto.
---

> Derivado de `skills/ai-prompts-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# AI Prompts Patterns

## What are AI Prompts

Funções built-in chamáveis em Power Fx (Canvas, Custom Pages) e Power Automate. Powered by GPT (Azure OpenAI under the hood).

## Built-in functions

| Function | Use |
|----------|-----|
| `AIClassify(text, categories)` | Categorizar texto em uma de N classes |
| `AIExtract(text, schema)` | Extrair entidades estruturadas |
| `AISummarize(text)` | Resumo |
| `AIReply(text)` | Gerar resposta |
| `AITranslate(text, targetLang)` | Tradução |
| `AISentiment(text)` | Sentiment |

### Power Fx examples

```powerfx
// Classify
Set(gblCategory, AIClassify(txtFeedback.Text, ["Bug", "Feature Request", "Question", "Praise"]).Classification);

// Extract
Set(gblExtracted, AIExtract(
    txtEmail.Text,
    [
        { Name: "OrderNumber", Type: "Text" },
        { Name: "Amount", Type: "Decimal" }
    ]
).Items);

// Summarize
Set(gblSummary, AISummarize(txtArticle.Text).Summary);

// Translate
Set(gblTranslated, AITranslate(txtPortuguese.Text, "en").Translation);
```

## Custom Prompts (Prompt Builder)

Para casos não-cobertos por built-ins:

1. Maker portal → AI hub → Prompts → New prompt
2. Definir: instruction (template) + input parameters + expected output format
3. Test no preview
4. Use em Power Fx: `MyCustomPrompt.Predict({param1: ..., param2: ...})`

Template example:
```
Você é um analista financeiro. Classifique a transação abaixo em uma categoria contábil:

Descrição: {{description}}
Valor: {{amount}}

Categorias disponíveis: Marketing, Vendas, Operações, RH, Tecnologia, Outros.

Retorne APENAS o nome da categoria, sem explicação.
```

## Capacity & limits

AI Prompts consome **AI Builder credits** (mesma capacity).

Custos aproximados:
- Built-in functions: 1-5 credits per call (varia por função)
- Custom prompts: 5-20 credits per call (depende de tokens input/output)

Monitor capacity: Admin center → Resources → Capacity.

Limites técnicos:
- Input: ~4000 tokens
- Output: ~1000 tokens
- Latency: 2-8s típico

## AI Prompts vs Azure OpenAI direto

| | AI Prompts | Azure OpenAI direto |
|---|------------|---------------------|
| Setup | Zero (built-in) | App Reg + Function + connector |
| Customization | Limitado a templates | Total |
| Cost model | Credits (PP capacity) | Pay-per-token (Azure billing) |
| Best for | Casos comuns dentro de PP | Custom models, tools, function calling |
| Latency | Higher (proxy layer) | Lower (direct) |
| Compliance | Inherited PP DLP | Need explicit configuration |

**Use AI Prompts** para automações simples dentro de Canvas/Flow.
**Use Azure OpenAI direto** para complexidade (function calling, structured outputs, assistants, vision, fine-tuning, custom RAG).

## pt-BR considerations

- Built-in functions funcionam em pt-BR mas são otimizados em en. Para texto em pt-BR, valide outputs.
- Custom prompts: escreva instruction em pt-BR + force output em pt-BR.
- AITranslate: explicit `targetLang="pt-br"` ou `"en-us"`.

## Anti-Patterns

- AI Prompts em loop sem cache (custo explode)
- Custom prompt sem validation no output (LLM responde fora do schema)
- Sem fallback se AI service indisponível (Apply to each para tudo)
- Concorrência alta (>10 AI Prompts/sec) sem throttle (429)
- Built-in `AIClassify` para casos com >20 categories (use custom prompt + structured output)
- Confiar em output sem mostrar confidence (não há nas built-ins)
