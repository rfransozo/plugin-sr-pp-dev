---
name: declarative-agents-m365
description: M365 Copilot Declarative Agents schema v1.5 — character limits (name 100 / description 1000 / instructions 8000 / capabilities max 5 / conversation_starters max 4), 11 capabilities catalog (WebSearch, OneDriveAndSharePoint, GraphConnectors, MicrosoftGraph, TeamsAndOutlook, PowerPlatform, BusinessDataProcessing, WordAndExcel, CopilotForMicrosoft365, EnterpriseApplications, CustomConnectors), TypeSpec workflow, Agents Toolkit integration, deployment lifecycle.
---

> Derivado de `skills/declarative-agents-m365/SKILL.md` (harness Claude Code). origin: awesome-copilot (MIT, github/awesome-copilot)

# M365 Copilot Declarative Agents (v1.5)

> **Origem**: portado/condensado de [github/awesome-copilot — declarative-agents-microsoft365](https://github.com/github/awesome-copilot/blob/main/instructions/declarative-agents-microsoft365.instructions.md) (MIT). Conteúdo técnico preservado; foco em schema v1.5 + capabilities + workflow Agents Toolkit.

## When to Activate

- Build/review de `declarativeAgent.json` (manifest do declarative agent M365 Copilot)
- Decisão de quais `capabilities` ativar para um caso de uso
- TypeSpec ↔ JSON workflow (compilação)
- Deployment lifecycle (DEV → staging → PRD)
- Troubleshooting de schema validation failures

## Schema v1.5 Core

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.5/schema.json",
  "version": "v1.5",
  "name": "string (max 100 chars)",
  "description": "string (max 1000 chars)",
  "instructions": "string (max 8000 chars)",
  "capabilities": ["array (1-5 items)"],
  "conversation_starters": [
    { "text": "string (max 100 chars)" }
  ]
}
```

### Character limits (hard constraints — schema rejeita)

| Field | Min | Max | Required |
|-------|-----|-----|----------|
| `name` | 1 | 100 | ✅ |
| `description` | 1 | 1000 | ✅ |
| `instructions` | 1 | 8000 | ✅ |
| `capabilities` | 1 item | 5 items | ✅ |
| `conversation_starters` | 0 | 4 items | optional |
| `conversation_starters[].text` | 1 | 100 | quando presente |

> **Atenção**: `instructions` corta silenciosamente além de 8000 chars em alguns clients. Não acumule prosa — instruções concisas + organização clara.

## Capabilities catalog (v1.5)

11 capabilities disponíveis. Selecione **min 1, max 5**.

### Core knowledge

1. **`WebSearch`** — busca na internet em tempo real (precisa estar habilitado pelo tenant)
2. **`OneDriveAndSharePoint`** — file access, document search, content management
3. **`GraphConnectors`** — dados externos indexados via Graph Connectors (precisa connectors registrados)
4. **`MicrosoftGraph`** — acesso a M365 services (Mail, Calendar, Contacts, Teams chat, etc.)

### Communication & Collaboration

5. **`TeamsAndOutlook`** — Teams chat, meetings, Outlook email integration
6. **`CopilotForMicrosoft365`** — features avançadas Copilot (resume thread, summarize doc)

### Business applications

7. **`PowerPlatform`** — invoke Power Apps, Power Automate, Power BI
8. **`BusinessDataProcessing`** — análise + processamento estruturado
9. **`WordAndExcel`** — criar/editar/analisar documentos
10. **`EnterpriseApplications`** — third-party business systems via plugins
11. **`CustomConnectors`** — invoke connectors customizados

### Strategy

- **Start small** — 1-2 capabilities core (`OneDriveAndSharePoint` + `MicrosoftGraph` é o combo mais comum)
- **Increment** após user feedback — não declare 5 sem precisar
- **Performance test** combos — algumas capabilities concorrem por context window
- **Enterprise readiness** — `WebSearch` + dados sensíveis = revisar compliance (LGPD, retenção)

## TypeSpec Workflow

Modern Microsoft pattern: definir o agent em **TypeSpec** e compilar para JSON.

```typespec
import "@typespec/json-schema";
using TypeSpec.JsonSchema;

@jsonSchema("/schemas/declarative-agent/v1.5/schema.json")
namespace DeclarativeAgent;

/** Microsoft 365 Declarative Agent */
model Agent {
  $schema: "https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.5/schema.json";
  version: "v1.5";

  @maxLength(100) @minLength(1)
  name: string;

  @maxLength(1000) @minLength(1)
  description: string;

  @maxLength(8000) @minLength(1)
  instructions: string;

  @minItems(1) @maxItems(5)
  capabilities: AgentCapability[];

  @maxItems(4)
  conversation_starters?: ConversationStarter[];
}

union AgentCapability {
  "WebSearch", "OneDriveAndSharePoint", "GraphConnectors",
  "MicrosoftGraph", "TeamsAndOutlook", "PowerPlatform",
  "BusinessDataProcessing", "WordAndExcel",
  "CopilotForMicrosoft365", "EnterpriseApplications", "CustomConnectors"
}

model ConversationStarter {
  @maxLength(100) @minLength(1)
  text: string;
}
```

Compilação:

```bash
tsp compile agent.tsp --emit=@typespec/json-schema
```

**Quando usar TypeSpec vs JSON direto**:
- TypeSpec → projeto enterprise; multiple agents; CI valida schema
- JSON direto → PoC rápido, agent único

## Agents Toolkit (VS Code)

Extension ID: `teamsdevapp.ms-teams-vscode-extension` (Microsoft 365 Agents Toolkit).

Project structure típica:

```
my-agent/
├── appPackage/
│   ├── manifest.json              # Teams app
│   ├── declarativeAgent.json      # ESTE arquivo (schema v1.5)
│   ├── instructions.md            # Source para "instructions" field
│   ├── ai-plugin.json             # Se houver API plugin (skill m365-copilot-extensibility)
│   ├── color.png / outline.png    # Icons
├── env/
│   ├── .env.dev
│   ├── .env.prod                  # Configs por env (variável substituída no manifest)
└── teamsapp.yml                   # Teams Toolkit config
```

## Environment-aware manifests

Use placeholder substitution para configs por env:

**Development**:
```json
{
  "name": "${DEV_AGENT_NAME}",
  "description": "DEV: ${AGENT_DESCRIPTION}",
  "instructions": "${AGENT_INSTRUCTIONS}",
  "capabilities": ["${REQUIRED_CAPABILITIES}"]
}
```

**Production**:
```json
{
  "name": "${PROD_AGENT_NAME}",
  "description": "${AGENT_DESCRIPTION}",
  "instructions": "${AGENT_INSTRUCTIONS}",
  "capabilities": ["${PRODUCTION_CAPABILITIES}"]
}
```

Variables substituídas pelo Teams Toolkit no provision/deploy step (lendo `.env.<env>`).

## Validation antes de submit

```typescript
// Schema validation
const schema = await fetch('https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.5/schema.json');
const validator = new JSONSchema(schema);
const isValid = validator.validate(agentManifest);

// Char limit checks (rapid)
function validateLimits(m: any) {
  const errors = [];
  if (!m.name || m.name.length === 0 || m.name.length > 100) errors.push('name length 1-100');
  if (!m.description || m.description.length === 0 || m.description.length > 1000) errors.push('description length 1-1000');
  if (!m.instructions || m.instructions.length === 0 || m.instructions.length > 8000) errors.push('instructions length 1-8000');
  if (!Array.isArray(m.capabilities) || m.capabilities.length < 1 || m.capabilities.length > 5) errors.push('capabilities array 1-5');
  if (m.conversation_starters && m.conversation_starters.length > 4) errors.push('conversation_starters max 4');
  return errors;
}
```

## Agents Playground (local testing)

```bash
npm install -g @microsoft/agents-playground
agents-playground start --manifest=./appPackage/declarativeAgent.json
```

Test scenarios:
1. **Capability validation** — cada capability declarada responde quando esperado
2. **Conversation flow** — starters carregam e funcionam
3. **Error handling** — inputs inválidos
4. **Performance** — response time per capability

## Lifecycle

```
TypeSpec → JSON compilation → Local test → Schema validate
   → Staging deploy (org-wide preview) → PRD release
```

| Stage | Características |
|-------|-----------------|
| **Development** | Full debug, verbose logging, sideloaded para dev específico |
| **Staging** | Production-like, performance monitoring, app store de validação interna |
| **Production** | Optimized, minimal logging, deployed via M365 admin center ou Agent Store |

### Version management

```json
{
  "name": "MyAgent v1.2.0",
  "description": "Production agent with enhanced capabilities",
  "version": "v1.5",
  "metadata": {
    "version": "1.2.0",
    "build": "20241208.1",
    "environment": "production"
  }
}
```

> Nota: `version` é o **schema version** (sempre `v1.5` aqui). Para versão do agent, use `metadata.version` ou inclua no `name`.

## Behavior overrides (advanced)

```json
{
  "instructions": "You are a specialized financial analyst agent. Always provide disclaimers for financial advice.",
  "behavior_overrides": {
    "response_tone": "professional",
    "max_response_length": 2000,
    "citation_requirements": true
  }
}
```

## Localization

```json
{
  "name": {
    "en-US": "Financial Assistant",
    "pt-BR": "Assistente Financeiro",
    "es-ES": "Asistente Financiero"
  },
  "description": {
    "en-US": "Provides financial analysis and insights",
    "pt-BR": "Fornece análise financeira e insights"
  }
}
```

Use quando o agent é para múltiplas línguas; senão, single-string é mais simples.

## Monitoring

Métricas para coletar pós-launch:
- Response time por capability
- User engagement com conversation starters (usage rate)
- Error rates / failure patterns
- Capability utilization (qual capability é a mais usada — guia decisões de tuning)

```typescript
// Structured log per interaction
const log = {
  timestamp: new Date().toISOString(),
  agentName: "MyAgent",
  version: "1.2.0",
  userId: "user123",
  capability: "WebSearch",
  responseTime: 1250,
  success: true
};
```

Não logue user input em produção sem mascarar PII (LGPD/GDPR).

## Common issues + debug

| Issue | Causa típica | Fix |
|-------|--------------|-----|
| Schema validation error | Char limit excedido ou campo missing | Use `validateLimits()` acima antes de submit |
| Capability não responde | Tenant não habilitou (ex: WebSearch desativado) | Admin center → Copilot settings → Capabilities |
| Performance lenta | 5 capabilities + instructions de 8000 chars | Reduzir capabilities; reescrever instructions concisas |
| Deployment failure | Env config / permission | Verifique `.env.<env>` + service principal permissions |
| Capability conflict | Combinação não suportada | Documentar dependências cross-capability não é completa; testar combos |

Debug tools: TypeSpec compiler diagnostics, Agents Playground logs, Teams Toolkit output panel.

## Anti-Patterns

- `instructions` > 8000 chars (silently truncated, comportamento inconsistente)
- 5 capabilities em PoC sem necessidade (overhead)
- `conversation_starters` 100% iguais ao `description` (redundância — torne starters acionáveis: "Resumir documento X")
- TypeSpec sem CI validation (compila local, falha em pipeline)
- Hardcode environment-specific values (`name: "DEV-MyAgent"`) em vez de variable substitution
- Logs com user data sem mask (LGPD)
- Localization parcial (só `name`, sem `description`) — usuário em outra língua vê texto truncado

## Reference (deste plugin)

- `m365-copilot-extensibility` skill — overview das 3 surfaces (declarative agent / API plugin / graph connector) e MCP-based agents
- `copilot-engineer` agent — invocador típico
- `m365-integration-engineer` agent — Graph + Teams Toolkit
- `adaptive-cards-patterns` skill — para cards retornados via API plugin do agent
- `secrets-management-patterns` skill — OAuth + KeyVault em integrações
- `lgpd-data-classification-patterns` skill — PII em logs e responses
