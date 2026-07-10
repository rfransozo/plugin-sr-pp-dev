---
name: figma-to-powerapps-patterns
description: "Handoff design→Power Apps pós-deprecation do Express Design (Figma-to-App / Image-to-App deprecados out/2025) — o que funciona hoje: Figma Dev Mode MCP → Code App (React/TS), design tokens → Fluent/Modern theme, Plan Designer/Generative Pages, community \"Power Apps for Figma\" plugin. Quando Figma-first vale vs quando Copilot NL ganha. Figma MCP documentado como opt-in (não bundled)."
---

> Derivado de `skills/figma-to-powerapps-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Figma → Power Apps Patterns

Design-to-app **handoff**, não uma disciplina de engenharia separada: a engenharia pós-import (Canvas / Code App / MDA) é do `power-apps-engineer`. Esta skill cobre **o que realmente funciona depois da deprecation do caminho ingênuo "Figma to App"**.

## ⚠️ Deprecation — não use "Figma to App" / "Image to App"

A Microsoft **descontinuou** os entry points **Figma to App** e **Image to App** (Express Design) do Power Apps Canvas a partir de **21/out/2025** (MC1172509):

- Depois dessa data **não dá pra criar apps novos** por esses botões ("Start from Figma design" sumiu do maker portal).
- Apps **existentes** criados por eles seguem suportados.
- **Não recomende** nem escreva fluxo que dependa desse import — está morto pra greenfield.

## Caminho durável (recomendado): Figma Dev Mode MCP → Code App

O path que sobrevive e é **agêntico** — encaixa direto no harness Copilot/Claude Code:

1. Designer entrega o frame no Figma com **Dev Mode** + variables/components/tokens organizados.
2. O **Figma Dev Mode MCP** expõe o design context (layout, variables, component metadata) pro agente de código.
3. O agente gera **Power Apps Code App** (React/TS via Vite + `@microsoft/power-apps` SDK) a partir do design — ver `power-apps-code-apps-patterns` (data binding, `power.config.json`, `npx power-apps`, Managed Environment).

Por que Code App (e não Canvas): o Dev Mode MCP produz **código** (React/HTML/CSS), que casa com o alvo Code App; Canvas (`.fx.yaml`) não é o output natural de um design-to-code MCP.

### Figma MCP — opt-in (NÃO bundled no plugin)

Segue a política de MCPs user-specific do plugin (SharePoint/SQL/M365 Remote também são opt-in). **`.mcp.json` do plugin não muda** — o operador adiciona por demanda quando tem Figma:

**Desktop server** (local) — exige o **app desktop do Figma** aberto em Dev Mode, "Enable desktop MCP server" ligado, e **seat Dev/Full** (pago). Endpoint `http://127.0.0.1:3845/mcp` (o `/sse` antigo ainda funciona em alguns casos):

```jsonc
// Claude Code — .mcp.json (mcpServers)   |   VS Code — .vscode/mcp.json (servers)
{ "figma": { "type": "http", "url": "http://127.0.0.1:3845/mcp" } }
```

**Remote server** (recomendado pela Figma, feature set mais amplo) — hospedado, **OAuth**. URL + fluxo em [Figma — remote server installation](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/).

> **Caveat de harness (honesto)**: o remote (OAuth) tende a conectar melhor no **VS Code** (OAuth de MCP maduro) do que no **Claude Code**, que tem limitação conhecida de OAuth/DCR pra MCP remoto (RFC 7591) — **o mesmo motivo do rollback do Fabric Core MCP e Foundry MCP do bundle na v1.9.1** (`anthropics/claude-code#2527`). No Claude Code, prefira o **desktop server** local; no VS Code, o remote é ok. Bundlar o Figma MCP por default quebraria sessões de quem não tem Figma aberto/licenciado.

## Alternativas oficiais (sem MCP)

- **Generative Pages** (Model-Driven Apps) — geração Copilot-driven de páginas; alternativa oficial apontada na deprecation.
- **Plan Designer com image attachments** — anexa screenshot/mockup como **referência** (não import 1:1) pro Copilot montar o plano/app.
- **"Power Apps for Figma"** (community plugin) + **UI Kit** — tooling de **terceiros** (não Microsoft-suportado); útil pra manter design system alinhado com controles Power Apps, mas trate como best-effort.

## Design tokens → theme

Figma **variables** (cores, spacing, typography) → **theme** do Power Apps:

- **Modern controls / Fluent**: mapeie os tokens pro theme JSON (Modern theming) em vez de hardcode por controle.
- Canvas clássico: `Set(varTheme, {...})` com as cores dos tokens; evite valores mágicos espalhados.
- Mantenha o token como **fonte** — regerar o theme quando o design muda, não editar à mão.

## Caveats

- **Geração automática produz estrutura bagunçada** — YAML/DOM sem naming canônico, aninhamento excessivo. Sempre passe pelo naming de `wireframing-patterns` (`Frm_/Lbl_/Btn_/Gal_`) e refatore.
- **Acessibilidade e responsivo não vêm de graça** do design — valide tab order, contraste, `AccessibleLabel`, breakpoints (ver `accessibility-patterns`).
- **Fidelidade ≠ funcionalidade** — o MCP traz o visual; data binding, delegation, error handling são engenharia (specialist).

## Quando usar / quando NÃO

| Cenário | Recomendação |
|---------|--------------|
| App **Code App** (React) com design system maduro no Figma | ✅ Figma Dev Mode MCP → Code App |
| Canvas app **simples** / CRUD rápido | ❌ Figma-first é overhead — Copilot NL (describe-to-build) ganha |
| Cliente **trouxe wireframe** (PPT/PDF/screenshot), não Figma estruturado | → `wireframing-patterns` (converter pra naming), não esta skill |
| Precisa de "Figma to App" import 1:1 | ❌ Deprecado (out/2025) — não existe caminho suportado |

## Referências

- Deprecation "Image to App & Figma to App" (MC1172509) — **oficial**: [Important changes (deprecations) — Power Platform | Microsoft Learn](https://learn.microsoft.com/en-us/power-platform/important-changes-coming). O texto do MC1172509 em si vive no Microsoft 365 Message Center (admin, não-público); *mirror* do texto: https://blog.tophhie.cloud/m365-message-center/message/mc1172509/
- Figma Dev Mode MCP — desktop: https://developers.figma.com/docs/figma-mcp-server/local-server-installation/ · remote: https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/ · guia: https://help.figma.com/hc/en-us/articles/32132100833559-Guide-to-the-Figma-MCP-server
- Power Apps for Figma (community) + UI Kit: https://www.figma.com/community/file/1110934196623232680/microsoft-power-apps-create-apps-from-figma-ui-kit-preview
- Skills relacionadas: `power-apps-code-apps-patterns` (Code App/React target), `wireframing-patterns` (wireframe→naming), `accessibility-patterns`.
- Rollback de MCP remoto OAuth no Claude Code (contexto do caveat): `anthropics/claude-code#2527` (v1.9.1 do plugin).
