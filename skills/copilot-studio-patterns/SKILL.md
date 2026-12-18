---
name: copilot-studio-patterns
description: Copilot Studio — autonomous agents (gen2), agent flows, multi-agent/connected agents, classic bots (topics), generative AI, knowledge sources, plugins, MCP integration, deployment, ALM.
origin: Plugin Sr PP Dev
---

# Copilot Studio Patterns

## Two paradigms

| Autonomous (gen2) | Classic (topics) |
|-------------------|------------------|
| Instruction-driven (LLM) | Topic + trigger phrase + dialog tree |
| Tools = actions disponíveis | Linear conversation |
| Knowledge sources federados | Generative answers (fallback) |
| Auto-trigger ou conversation | Trigger phrase explicit |
| Recommended para casos novos | Migrate gradually |

## Autonomous Agent — Instructions

Boas instruções têm:
- Persona ("Você é um assistente de RH")
- Idioma ("responde em pt-BR")
- Escopo ("apenas perguntas sobre políticas internas; redirecione outras")
- Comportamento crítico ("sempre confirme política antes de acionar tools")
- Tom ("formal mas acessível")
- Limitações ("nunca prometa decisões finais; encaminhe ao RH humano para casos sensíveis")

Mantenha < 8000 tokens (limit silencioso).

## Knowledge Sources

Tipos:
- SharePoint (documentos + listas)
- Public website
- File upload (PDF, DOCX)
- Dataverse table
- Custom (via plugin/MCP)

**Sempre** classifique sensitivity labels nos docs antes de adicionar como source pública. Vazamento entre tenants é o risco #1.

## Tools (autonomous)

Tipos:
- Power Automate flow
- Custom connector
- Prebuilt connector
- HTTP request
- AI Builder model
- Plugin (M365 Copilot)

Cada tool: nome descritivo, descrição clara, parameters bem documentados (LLM lê descrição pra decidir invocar).

## MCP

Três direções diferentes, que costumam ser confundidas:

### 1. O agent consome um servidor MCP

O Copilot Studio conecta a servidor **remoto**: transporte **Streamable HTTP**, endpoint HTTPS. SSE deixou de ser suportado em ago/2025, e servidor local/stdio (`command` + `args`) não tem como ser alcançado pelo serviço.

- **Wizard** (recomendado): *Tools → Add a tool → New tool → Model Context Protocol*. Pede nome, **descrição** — o orquestrador lê para decidir quando chamar, então escreva como se fosse a descrição de uma tool — **Server URL** e autenticação (`None`, `API key` ou `OAuth 2.0`).
- **Custom connector** no Power Apps apontando para o mesmo endpoint, quando precisar de controle fino.
- **Galeria**: servidores já publicados na organização (Microsoft 365, Dataverse MCP, Foundry IQ, Fabric IQ, Dynamics 365) aparecem na aba **MCP** do *Add a tool*; os first-party de M365 conectam com a identidade de quem usa.
- **DLP**: o acesso a MCP passa por conector do Power Platform, então a política de dados do ambiente o regula. Conector bloqueado = tool que não aparece.
- **Confiança**: o agent usa os nomes, descrições e schemas que o servidor publica — e o operador do servidor pode mudá-los depois. Conecte só servidor de quem você confia e revise a lista de tools periodicamente.

Segredo (API key, client secret) vai na **connection**, nunca no repo nem nas instruções do agent.

### 2. O agent vira um servidor MCP (preview)

Os canais **MCP e A2A** expõem um agent publicado para clientes MCP externos, autenticados por Entra ID. Útil quando outro agente (ou um IDE) precisa chamar o seu. Preview: não prometa SLA.

**MCP apps** (preview): um servidor pode declarar UI para uma tool, renderizada dentro da conversa. Funciona no Microsoft Copilot e no chat de preview do Copilot Studio — **não** no Teams nem no web chat. Conectar o servidor não cria app: a tool precisa declarar o recurso de UI.

### 3. Você opera o Copilot Studio por MCP

O pacote `@microsoft/copilot-studio-mcp` (bundled neste plugin como servidor `copilot-studio`) leva o ciclo de vida inteiro para o cliente: autoria de rascunho, avaliação, publicação, diagnóstico de workflow, consumo de créditos. É ferramenta de **desenvolvimento**, não algo que o agent em produção usa. Quem opera é o `copilot-engineer`, com as regras de aprovação do agent (publicar exige aprovação explícita; rascunho ≠ publicado ≠ executado).

## Agent flows

**Agent flow** = workflow determinístico (estilo Power Automate) invocado *dentro* de um agent autônomo, quando você quer passos previsíveis/auditáveis no meio do reasoning generativo. `task.type: agent-flow`.

- Use agent flow (vs deixar o LLM decidir) quando: ordem de passos importa, há aprovação/compliance, ou a ação tem efeito colateral crítico (write em sistema de registro).
- O agent decide *quando* chamar o flow; o flow garante *como* a sequência roda.
- Cada flow é uma tool do agent — nome + descrição claros (o LLM lê pra decidir invocar).
- Testável como contract (entra no spec/test gate — test plan documentado).

## Multi-agent / connected agents

Orquestração entre agents: um agent **orquestrador** delega sub-tarefas a **connected agents** especializados (hand-off), cada um com seu escopo de knowledge/tools.

- Use quando o domínio é largo demais pra um único agent (knowledge/instructions inchadas degradam a qualidade).
- Padrão: orquestrador roteia por intenção → child agent resolve → devolve resultado.
- Governança: cada connected agent herda/declara seu próprio auth + DLP; valide a superfície combinada.
- Anti-pattern: multi-agent prematuro (1 agent bem escopado é mais simples e barato).

## Classic Bots — Topics

Topic = trigger phrase(s) + nodes (Question, Message, Action, Variable).

Boas práticas:
- Trigger phrases distintas entre topics (evite ambiguity)
- Variables locais (do topic) > globais
- Sempre `Goto Step "End of conversation"` para fechar contexto
- Generative answers como fallback (não primário)

## Deployment

| Channel | Setup |
|---------|-------|
| Microsoft Teams | Channel → Teams + publish |
| Web chat | Embed code |
| SharePoint | Channel → SharePoint web part |
| Custom website | Direct Line API |

## Authentication

| Mode | Use |
|------|-----|
| No authentication | Bot público (sem dados sensíveis) |
| Microsoft Entra ID (user) | Bot interno com identity passthrough |
| Microsoft Entra ID (app) | Bot que age como app principal |
| Generic OAuth 2 | Identity providers externos |
| MSA | Pessoal Microsoft account |

## DLP

Topic-level DLP: assign business/non-business per topic. Cross-tier connector mixing rejeitado.

## ALM

Bots são solution-aware:
```bash
pac solution export --name AcmeBots --managed false --path tmp/
pac solution unpack --zipfile tmp/AcmeBots.zip --folder bots
# Edit ./bots/Bots/<bot>/topics/*.yaml
pac solution pack --folder bots --zipfile tmp/AcmeBots.zip
pac solution import --path tmp/AcmeBots.zip
```

## Anti-Patterns

- Instructions vagas ("Help users")
- Knowledge source pública sem sensitivity label
- Tools sem descrição clara (LLM não sabe quando usar)
- Generative answers ativado sem source filter (resposta de qualquer doc do tenant)
- Trigger phrases sobrepostas entre topics
- Variables globais vazando dados de sessão
