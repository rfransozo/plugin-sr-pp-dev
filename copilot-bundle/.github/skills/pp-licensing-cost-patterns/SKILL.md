---
name: pp-licensing-cost-patterns
description: Licenciamento e estimativa de custo de Power Platform + Azure — o que dispara licença premium (connector premium, Dataverse, RPA), break-even entre Power Apps Premium e Per App, o que consome Copilot Credits e capacity, dimensionamento de Azure (Functions, OpenAI, AI Search, Dataverse storage), e o método de montar o bloco de custo do PRD com fonte e data. Não publica tabela de preço — preço se consulta, não se memoriza.
---

> Derivado de `skills/pp-licensing-cost-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Licenciamento e Custo

## Hard rule: preço não se cita de memória

Esta skill **não publica tabela de preço**, e isso é deliberado.

Preço de Power Platform e Azure varia por **canal** (EA, CSP, MPSA, direto), **região**, **acordo** e **momento** — e muda várias vezes por ano. Um número decorado tem duas propriedades ruins: envelhece em silêncio e chega ao cliente com cara de compromisso. A versão anterior desta skill fixava preços que ficaram errados em quatro SKUs, e o `pp-architect` os copiava para o PRD.

**Toda cifra num PRD ou proposta exige:**

1. Consulta ao licensing guide vigente e à calculadora Azure **na hora**
2. **Fonte e data** registradas junto do número
3. Faixa de variação declarada (consumo Azure varia com uso real)

Fontes canônicas: [Power Platform licensing guide](https://go.microsoft.com/fwlink/?linkid=2085130) · [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/) · [Power Platform licensing FAQ](https://learn.microsoft.com/en-us/power-platform/admin/powerapps-flow-licensing-faq).

## Nomes corretos dos SKUs

Nome errado é o erro que mais rápido derruba a credibilidade de uma proposta.

| Nome atual | Era chamado de | Nota |
|---|---|---|
| **Power Apps Premium** | Power Apps per user / Per User Plan | Renomeado; capacidades idênticas |
| **Power Apps per app** | Per App Plan | **End of sale em 02/jan/2026** — ver nuance de canal abaixo |
| **Power Automate Premium** | Per User Plan | |
| **Power Automate Process** | Per Process Plan | RPA unattended, licencia o processo, não o usuário |
| **Copilot Credits** | messages (Copilot Studio) | Moeda unificada desde **01/set/2025** |

### Per app: a recomendação depende do canal

A skill anterior recomendava migrar para Per App como otimização geral. Isso deixou de ser verdade de forma uniforme:

| Canal | Situação |
|---|---|
| EA existente | Continua usando e **renovando** — sem ruptura |
| CSP | Reintroduzido em **abr/2026** |
| MPSA | Não é mais ofertado; acordo vigente vale até expirar |
| Cliente novo fora de EA/CSP | Não disponível |

**Confirme o canal do cliente antes de recomendar.** Sugerir um SKU que ele não pode comprar é pior que não sugerir nada.

## O que dispara licença premium

É a pergunta que mais muda o custo de um projeto, e ela é estrutural — não depende de preço:

- **Connector premium** (incl. HTTP, SQL, Salesforce, custom connector) → todo usuário do app precisa de licença premium
- **Dataverse** como armazenamento → idem
- **RPA** (desktop flow) → attended ou unattended, com SKUs diferentes
- **Portal externo** → Power Pages tem licenciamento próprio, por site e por tipo de usuário

Corolário prático: **um único custom connector num app de 500 usuários redefine o orçamento inteiro.** Documente isso no PRD antes de a arquitetura fechar, não depois — ver `custom-connector-patterns`.

## Break-even: Premium vs per app

A lógica é estável mesmo quando os preços mudam:

```
custo_premium   = n_usuarios × preço_premium
custo_per_app   = n_usuarios × n_apps_por_usuario × preço_per_app   (respeitando o teto do SKU)
```

- Usuário que toca **um ou dois** apps tende a sair mais barato em per app
- Usuário que toca **muitos** apps, ou que também usa Power Automate premium, tende a sair mais barato em Premium
- **Pay-as-you-go** ganha em uso sazonal ou imprevisível, e exige subscription Azure

Rode a conta com os preços do dia e do canal do cliente. O ponto de virada muda quando os preços mudam.

## Capacity e consumo

O que **consome** (independe de preço):

| Recurso | Consome |
|---|---|
| AI Prompts, AI Builder, agents do Copilot Studio | **Copilot Credits** |
| Dataverse | capacity de Database, File e Log — cobradas separadamente, com preços por GB **diferentes entre si** |
| Power Automate | limites de requests por dia, que variam por SKU — ver `power-automate-patterns` |
| Azure OpenAI | tokens de input e output, com preços distintos por modelo |
| AI Search | tier (storage + unidades de busca) |

> **AI Builder em transição.** Os add-ons de capacity saíram de venda em 01/nov/2025 (contratos existentes valem até expirar) e os credits do AI Builder são **retirados em 01/nov/2026**, substituídos por Copilot Credits. Cliente novo já compra Copilot Credits. Não orce em "AI Builder credits" para projeto que entra em produção depois dessa data.

## Otimizações que valem independente de preço

**Power Apps** — connector standard no lugar de premium quando a função permite; pay-as-you-go para uso sazonal; app em ambiente **Dataverse for Teams**, executado dentro do Teams, cobre-se pelo direito incluído no Microsoft 365 — **mas só nesse cenário**: canvas app comum embedado no Teams não muda nada, e app com connector premium ou Dataverse completo continua exigindo licença premium. Confundir os dois subestima o custo no PRD.

**Power Automate** — flow nativo M365 (standard) em vez de premium quando dá; child flows compartilhados; evitar ação premium dentro de loop.

**Azure OpenAI** — modelo menor para tarefa simples (classificar, extrair) reserva o modelo grande para o que precisa; cache de resposta recorrente; **streaming não muda o total de tokens**, só a percepção de latência.

**AI / Copilot Credits** — prompt em vez de treinar modelo custom quando a precisão permite; nunca chamar AI dentro de `Apply to each` sem cache ou batch.

**AI Search** — tier menor em PoC; reduzir dimensão do embedding quando a qualidade permite.

**Functions** — Consumption para tráfego em pico; Premium só para always-on com latência crítica; ajustar memória em vez de aceitar o default.

**Dataverse** — File capacity é bem mais barata que Database: anexo grande vai para File ou SharePoint, não para coluna de texto. Ver `evidence-management-patterns`.

## O bloco de custo do PRD

O template vive em `pp-architect` (é ele quem monta o PRD) — **não duplicado aqui**, porque duplicar foi exatamente o bug anterior: existiam três cópias da mesma tabela com totais divergentes.

O que a skill exige do bloco:

- Uma linha por componente, com **quantidade e unidade** explícitas
- Preço unitário **com fonte e data de consulta**
- Premissas listadas (usuários ativos, volume, retenção)
- Faixa de variação
- Conversão para BRL **com a cotação e a data**, quando pedida

## Anti-Patterns

- **Citar preço de memória** — em PRD, proposta ou conversa. É o erro que originou esta reescrita
- Recomendar SKU sem confirmar o **canal** do cliente
- Publicar a mesma tabela de custo em mais de um arquivo — elas divergem, e ninguém percebe qual está certa
- Orçar AI Builder credits para produção após 01/nov/2026
- Contar Copilot Credits de um consumidor só, quando AI Prompts, AI Builder e agents dividem a mesma capacity
- Esquecer que **um** connector premium licencia **todos** os usuários do app
- Cotação BRL fixa no documento, sem data
- Estimar Azure sem faixa de variação — consumo real diverge de premissa
- Tratar capacity de Dataverse como um número só (Database, File e Log têm preços distintos)

## Referência

- Azure, em profundidade: `azure-cost-patterns`
- Limites de request por SKU de Power Automate: `power-automate-patterns`
- Impacto de connector premium: `custom-connector-patterns`
- Consumo de AI: `ai-builder-patterns`
- Storage de anexo: `evidence-management-patterns`
- Consumidor do bloco de custo: `pp-architect`
