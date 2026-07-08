---
name: copilot-studio-patterns
description: Copilot Studio — autonomous agents (gen2), agent flows, multi-agent/connected agents, classic bots (topics), generative AI, knowledge sources, plugins, MCP integration, deployment, ALM.
---

> Derivado de `skills/copilot-studio-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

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

## MCP Integration

```json
{
  "mcpServers": {
    "acme-knowledge": {
      "command": "node",
      "args": ["./mcp-servers/acme-kb/index.js"],
      "env": { "DV_URL": "https://acme.crm2.dynamics.com" }
    }
  }
}
```

Bridge MCP server expõe tools/resources do Dataverse/SP/external para o agent.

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
