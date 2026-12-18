---
description: Scaffold de agente Copilot Studio + opção de declarative agent (M365 Copilot) + MCP bridge opcional.
argument-hint: "<AgentName>"
---

# /pp-copilot-init

**Input**: $ARGUMENTS

Cria scaffold para agente Copilot Studio (autonomous gen2) e/ou declarative agent (M365 Copilot).

## Comportamento

1. Lê `<AgentName>` (PascalCase, sem espaços)
2. Pergunta:
   - Tipo: **Copilot Studio agent** / **Declarative agent (M365 Copilot)** / **Both**
   - Knowledge sources: SharePoint URL / Dataverse table / PDF folder / None
   - MCP bridge: yes/no (default: no)
   - Auth: Entra ID (user) / Entra ID (app) / No auth
3. Cria:

### Se Copilot Studio agent:

```
$1/
├── solution/
│   └── (export skeleton para CS bot via pac solution)
├── instructions/
│   └── instruction.txt          # pt-BR persona + escopo + tom
└── README.md
```

Instructions template (pt-BR):
```
Você é o Assistente <AgentName> da Acme.

Persona: especialista em <domínio>, formal mas acessível.
Idioma: responda sempre em português brasileiro.
Escopo: apenas perguntas sobre <escopo definido>; redirecione outras educadamente.
Comportamento crítico: sempre cite fontes quando responder de knowledge source.
Limitações: nunca prometa decisões finais; encaminhe casos sensíveis para humano.
```

### Se Declarative agent (M365 Copilot):

```
$1/
├── appPackage/
│   ├── manifest.json            # Teams app manifest 1.19+
│   ├── declarativeAgent.json    # capabilities + knowledge
│   └── color.png + outline.png
├── instructions/
│   └── instruction.txt
└── README.md
```

Validate via `npx -y @microsoft/teamsapp-cli validate manifest`.

### Se MCP bridge yes:

Adiciona `mcp-bridge/` com o skeleton de um servidor MCP **remoto** (Streamable HTTP, HTTPS) + as instruções de conexão pelo wizard do Copilot Studio. Servidor local/stdio não serve: o Copilot Studio não alcança processo na máquina de ninguém. Ver `copilot-studio-patterns` → "MCP".

4. Documenta deploy:
   - Copilot Studio: importar via maker portal ou `pac solution import`
   - Declarative agent: package + upload no Teams admin

Skills: `copilot-studio-patterns`, `m365-copilot-extensibility`.
