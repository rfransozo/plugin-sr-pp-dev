---
name: cognitive-services-patterns
description: Azure Cognitive / AI Services — Vision, Speech, Language, Document Intelligence, Content Safety, integração com AI Builder.
---

> Derivado de `skills/cognitive-services-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Cognitive Services Patterns

## Vision

| Operation | Endpoint | Use |
|-----------|----------|-----|
| OCR documentos/PDFs | `DocumentIntelligenceClient.beginAnalyzeDocument(modelId="prebuilt-read")` | **Preferred** para extrair texto de imagens/PDFs (substituiu Computer Vision Read v3.2 — ver seção Document Intelligence abaixo) |
| Image Analysis 4.0 | `/computervision/imageanalysis:analyze?api-version=2024-02-01` (GA) | Caption, tags, objects, smart crop, faces, OCR de imagens simples |
| Read API legado | `/vision/v3.2/read/analyze` (deprecated) | Não usar em código novo — substituído por Document Intelligence |
| Custom Vision | dedicated portal | Treinar classifier/detector próprio |

Image Analysis 4.0 é síncrono (uma chamada). Document Intelligence Read é async (POST inicia, GET status com `operation-Location` header até `succeeded`).

## Speech

| Service | Use |
|---------|-----|
| Speech-to-Text | Transcrição (real-time + batch) |
| Text-to-Speech | Narração — escolha voz neural pt-BR (`pt-BR-FranciscaNeural`, `pt-BR-AntonioNeural`, `pt-BR-ThalitaNeural`) |
| Speech Translator | Real-time translation |
| Custom Speech | Adapt model para vocabulário/sotaque específico |

```python
import azure.cognitiveservices.speech as speechsdk

config = speechsdk.SpeechConfig(subscription=KEY, region="brazilsouth")
config.speech_synthesis_voice_name = "pt-BR-FranciscaNeural"

synth = speechsdk.SpeechSynthesizer(speech_config=config)
synth.speak_text_async("Olá, mundo").get()
```

## Language

| Service | Use |
|---------|-----|
| Sentiment Analysis | Polaridade + score positive/neutral/negative |
| Key Phrase Extraction | Tópicos principais |
| NER (Named Entity Recognition) | Pessoas, lugares, organizações |
| Summarization | Extractive / abstractive |
| Translator | 100+ idiomas (separate service) |
| Custom Text Classification | Classifier próprio |
| Custom NER | Entidades específicas do domínio |

## Document Intelligence

Prebuilt models:
- **Layout** — extrai estrutura (tabelas, parágrafos, headers)
- **Read** — OCR puro
- **Invoice** — campos comuns de fatura (totals, line items, vendor)
- **Receipt** — recibos
- **ID document** — RG, passaporte
- **Business card** — extrai nome, email, telefone
- **W-2 / 1099** — específicos US
- **Health Insurance Card** — específico US

Custom models: treine com 5+ documentos exemplo (mais = melhor).

```python
from azure.ai.documentintelligence import DocumentIntelligenceClient
from azure.core.credentials import AzureKeyCredential

client = DocumentIntelligenceClient(endpoint=DI_URL, credential=AzureKeyCredential(KEY))

with open("invoice.pdf", "rb") as f:
    poller = client.begin_analyze_document("prebuilt-invoice", body=f)
result = poller.result()

for doc in result.documents:
    fields = doc.fields
    print(f"Vendor: {fields.get('VendorName').value_string}")
    print(f"Total: {fields.get('InvoiceTotal').value_currency.amount}")
```

## Content Safety

Filtros padrão:
- Hate
- Violence
- Self-harm
- Sexual

Severity 0 (safe) → 6 (high).

Threshold recomendado para action: > 2 (medium).

Também detecta:
- Jailbreak (prompt injection)
- Protected material (copyright)
- Custom blocklists

## AI Builder bridge (Power Platform)

AI Builder usa muitos desses services como backend; oferece UX low-code:

| AI Builder feature | Cognitive Service backend |
|--------------------|--------------------------|
| Form Processing | Document Intelligence |
| Object Detection | Custom Vision |
| Text Classification | Language (Custom Text Classification) |
| Entity Extraction | Language (Custom NER) |
| Sentiment Analysis | Language (Sentiment) |
| Receipt Processing | Document Intelligence (Receipt) |

Quando usar AI Builder vs Cognitive direto:
- AI Builder: low-code, integrado em PA flow / Canvas, training UI
- Cognitive direto: full control, custom features, lower cost em scale

## Anti-Patterns

- TTS sem voz neural pt-BR (default = en-US robotic)
- OCR sync espera chamada (use polling com `operation-Location`)
- Custom Vision treinado no Free tier prod (limits + no SLA)
- Document Intelligence custom model com <5 docs training (low confidence)
- Sem content safety check em LLM input
- Cognitive Services key em texto claro (use KV reference)
