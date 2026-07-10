---
name: wireframing-patterns
description: "Wireframing pra Power Apps Canvas — conversion de wireframes existentes (PPT/PDF/screenshots de cliente) pra Canvas naming/structure, ASCII art e mermaid representations no PRD, validação com stakeholders, comparação de tools (Excalidraw/Figma/PPT/papel). MCP Figma documentado como opcional não-bundled. Primary use-case: cliente trouxe wireframes — converter pra naming canônico (Frm_/Lbl_/Btn_/Gal_)."
---

> Derivado de `skills/wireframing-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Wireframing Patterns

## Quando usar

- Semana 1 — wireframes como entregável (validação com usuários-chave)
- **Primary**: cliente trouxe wireframes existentes (PPT, PDF, screenshots) — converter pra Canvas naming/structure
- **Secondary**: criar wireframes do zero quando cliente não tem baseline
- Mapping wireframe → Canvas Apps control hierarchy
- Documentar wireframe no PRD sem dependência de tool externo (ASCII art / mermaid)
- Validation checklist com stakeholders (legibilidade, fluxo lógico, accessibility)

## Tools comparison

| Tool | Pros | Cons | Quando usar |
|------|------|------|-------------|
| **Excalidraw** | Free, fast, collaborative (excalidraw.com), exporta PNG/SVG | Estilo desenhado-à-mão (não-corporativo); sem componentes Microsoft | Sketches rápidos, brainstorm em sessão |
| **PowerPoint** | Familiar, todos têm, shapes Microsoft | Não responsive; difícil manter consistência | Mockups formais pra stakeholders, screenshots em manuais |
| **Figma** | Componentes reusáveis, prototype interativo, plugin ecosystem | Requer conta paid pra colaboração avançada; curva de aprendizado | Projetos design-heavy, design system formal |
| **Pen-and-paper** | Zero setup, criativo | Não-versionável, hard share | Brainstorm 1-on-1, sessão inicial |
| **Power Apps Studio direto** | Wireframe = produto final, zero throwaway | Cliente não pode tocar (sem licença); ciclo de feedback lento | Equipes pequenas com cliente técnico |

**Recomendação default pra projetos PP**: Excalidraw (sessão inicial) + PowerPoint (formal stakeholder review) + Power Apps Studio (refinamento final). Figma se cliente é design-heavy.

> **Esta skill** = cliente **trouxe** um wireframe (PPT/PDF/screenshot) → converter pra naming canônico. Para o fluxo **Figma-first → app** (design system no Figma → Code App via Dev Mode MCP, design tokens → theme; e por que "Figma to App" foi deprecado em out/2025), ver `figma-to-powerapps-patterns`.

## Primary use-case — converter wireframe existente

Quando cliente traz wireframes em PPT/PDF/screenshots:

### Step 1 — Extração de campos

Pra cada tela no material do cliente:

```markdown
## Tela: <nome>

**Origem**: <PPT slide N> / <PDF page N>

**Campos identificados** (com type estimado):
- Descrição (text, multiline?)
- SKU (text, single line, com validação?)
- Depósitos (lookup, multi-select?)
- EF-DMR (text, com mask?)
- Produto similar (lookup → Produto)
- Evidências de conclusão (attachment, multiple?)
- Data de início (date)

**Botões**:
- SALVAR (primary action)

**Layout estimado**: Form vertical, 1-coluna, header com título + close, scroll vertical
```

### Step 2 — Naming convention Power Apps Canvas

Mapping pra controls canônicos:

| Wireframe element | Canvas control | Nome sugerido |
|-------------------|----------------|---------------|
| Form container | Form (`Form` control) | `Frm_CadastroProduto` |
| Label de campo | Label | `Lbl_<Campo>` (ex: `Lbl_SKU`) |
| Input texto | TextInput | `Txt_<Campo>` (ex: `Txt_SKU`) |
| Input texto multiline | TextInput.Mode=MultiLine | `Txa_<Campo>` (ex: `Txa_Descricao`) |
| Dropdown / lookup | Combobox / Dropdown | `Cbo_<Campo>` (ex: `Cbo_Deposito`) |
| Date picker | DatePicker | `Dpk_<Campo>` (ex: `Dpk_DataInicio`) |
| Checkbox | Checkbox | `Chk_<Campo>` |
| Radio | Radio | `Rdo_<Campo>` |
| Toggle | Toggle | `Tgl_<Campo>` |
| Botão action | Button | `Btn_<Action>` (ex: `Btn_Salvar`, `Btn_Cancelar`) |
| Botão icon-only | Icon | `Icn_<Purpose>` (ex: `Icn_Voltar`) |
| Gallery (lista) | Gallery | `Gal_<Entity>` (ex: `Gal_Cadastros`) |
| Container layout | Container / VerticalContainer | `Ctn_<Purpose>` (ex: `Ctn_Header`) |
| Modal/popup | Container com Visible bool | `Mdl_<Purpose>` (ex: `Mdl_Confirmacao`) |
| Card (gallery item) | Container (children of Gallery) | `Cdt_<Entity>` (ex: `Cdt_CadastroItem`) |
| Screen | Screen | `Scr_<Purpose>` (ex: `Scr_Home`, `Scr_NovoCadastro`) |
| Section header | Label heading | `Lbl_Header_<Section>` |
| Image | Image | `Img_<Purpose>` |
| BPF step | BPF stage | (auto naming em MDA) |

**Regra geral**: 3 letras prefixo + underscore + PascalCase descritivo. Consistência > criatividade.

### Step 3 — Validação com stakeholders

Checklist após conversion:

- [ ] Cada campo do wireframe original mapeado pra Canvas control
- [ ] Naming convention aplicada em 100% dos controls
- [ ] Layout responsive (App.Width formula) considerado
- [ ] Estados visuais documentados (default, hover, disabled, error)
- [ ] Validação de input definida (mandatory fields, regex SKU)
- [ ] Navegação entre telas mapeada (mermaid abaixo)
- [ ] Accessibility (WCAG 2.1 AA): contraste, tab order, alt text, screen reader labels

### Step 4 — Aprovação formal

Compartilhar com stakeholders versão "wireframe formal" (PowerPoint ou Excalidraw) com:
- Cada tela
- Controls nomeados visíveis
- Anotações explicativas
- Navegação entre telas

Sign-off antes de Semana 2 (desenvolvimento).

## ASCII art wireframe — pra incluir no PRD

Quando quer documentar wireframe inline no markdown (sem dependência tool externo):

```
┌──────────────────────────────────────────────────────────┐
│  ◀  Novo Cadastro de Produto                        ✕   │  ← Header (Ctn_Header)
├──────────────────────────────────────────────────────────┤
│                                                          │
│  SKU *           [____________________________]          │  ← Lbl_SKU + Txt_SKU
│                                                          │
│  Descrição *     [____________________________]          │
│                  [____________________________]          │  ← Txa_Descricao (multiline)
│                  [____________________________]          │
│                                                          │
│  Produto similar [Selecione...                    ▼]    │  ← Cbo_ProdutoSimilar
│                                                          │
│  Prioridade *    ( ) Baixa  (●) Média  ( ) Alta         │  ← Rdo_Prioridade
│                                                          │
│  Data início     [__/__/____ 📅]                         │  ← Dpk_DataInicio
│                                                          │
│  Prazo (dias)    [_____]                                 │  ← Txt_PrazoDias (number)
│                                                          │
│  Evidências     ┌──────────────────────────────┐         │
│                 │ 📎 Anexar arquivo            │         │  ← Btn_AnexarEvidencia
│                 └──────────────────────────────┘         │
│                                                          │
│  Observações    [____________________________]          │
│                 [____________________________]          │
│                                                          │
├──────────────────────────────────────────────────────────┤
│              [Cancelar]              [Salvar]            │  ← Btn_Cancelar | Btn_Salvar
└──────────────────────────────────────────────────────────┘
```

**Convenções ASCII art**:
- `*` = campo obrigatório
- `[ ]` = input
- `( )` = radio off / `(●)` = radio on
- `▼` = dropdown
- `📅` = date picker
- `📎` = attachment

## Mermaid — navegação entre telas

```mermaid
flowchart LR
    Home[Scr_Home<br/>cards atividades + dashboard] -->|Btn_NovoCadastro| Novo[Scr_NovoCadastro]
    Home -->|click card| Detalhes[Scr_DetalheCadastro]
    Novo -->|Btn_Salvar| Detalhes
    Detalhes -->|Btn_ExecutarEtapa| Etapa[Scr_TrabalhoEtapa]
    Etapa -->|Btn_Concluir| Detalhes
    Etapa -->|Btn_Devolver| ModalDevol[Mdl_DevolucaoMotivo]
    ModalDevol -->|Confirmar| Detalhes
    Detalhes -->|Btn_Historico| Historico[Scr_Historico]
    Detalhes -->|Btn_Aprovar/Rejeitar| Aprov[Scr_Aprovacao]
    Home -->|menu| Dash[Scr_Dashboard]
```

## Validation checklist com stakeholders

| Critério | Check |
|----------|-------|
| **Legibilidade** | Stakeholder não-técnico entende a tela em 30 segundos? |
| **Fluxo lógico** | Sequência de ações faz sentido pra papel do usuário? |
| **Campos completos** | Todos os dados necessários estão lá (RFP funcional 5.1-5.6)? |
| **Accessibility WCAG 2.1 AA** | Contraste ≥ 4.5:1 / tab order lógico / labels presentes / sem cor-só-conveys-info |
| **Responsive** | Funciona em mobile (Power Apps Mobile) E desktop? |
| **Estados visuais** | Default / loading / error / empty state definidos? |
| **Navigation back** | Usuário sabe voltar à tela anterior? |
| **Error messages** | Claras + acionáveis (não "Error 500") |

## MCP Figma — opcional não-bundled

Pra projetos Figma-heavy, adicionar **manualmente** em `~/.mcp.json` ou `.mcp.json` local do projeto:

```json
{
  "mcpServers": {
    "figma": {
      "command": "npx",
      "args": ["-y", "figma-developer-mcp@latest"],
      "env": {
        "FIGMA_PERSONAL_ACCESS_TOKEN": "${FIGMA_TOKEN}"
      }
    }
  }
}
```

**Setup**:
1. Criar Figma Personal Access Token: https://figma.com/settings → Personal access tokens
2. Definir env var: `FIGMA_TOKEN=fig_pat_xxxxx`
3. Reabrir Claude Code

**Capabilities** (uma vez bundled):
- Ler design existente (frames, components, text)
- Extrair design tokens (colors, typography, spacing)
- Comentar em frames específicos
- Listar/buscar files

**Por que NÃO é bundled**:
- Maioria dos projetos PP não usa Figma — usa Excalidraw/PPT/Studio direto
- Adicionar Figma MCP bundled exigiria token setup pra todos os usuários (incluindo os que não usam Figma)
- Mesma policy de SharePoint MCP, SQL MCP, M365 Remote MCPs (ver README)

## Anti-patterns

- **Naming inconsistente** — `Form1`, `txtName`, `BtnSubmit` misturados. Define convention e aplica 100%.
- **Wireframes "pixel-perfect"** em Semana 1 — fica preso em detalhes UI sem validar fluxo
- **Skip validação stakeholder** — implementa em Semana 2 algo que cliente rejeita em Semana 4
- **Sem mapping pra Canvas controls** — wireframe bonito, mas dev não sabe como implementar
- **Ignorar accessibility** — re-trabalho na fase final pra atender WCAG
- **Wireframe sem error states** — UX pobre em falhas reais
- **Reusar versão antiga sem update** — cliente mudou processo, wireframe desatualizado

## Refs

- Skill correlata: `canvas-apps-patterns` (implementação Canvas pós-wireframe)
- Skill correlata: `accessibility-patterns` (WCAG 2.1 AA checks)
- Skill correlata: `process-modeling-patterns` (fluxo entre telas)
- Skill correlata: `end-user-documentation-patterns` (screenshots em manual reuse os wireframes finais)
- Agent correlato: `power-apps-engineer` (consome wireframes pra implementar)
- Agent correlato: `pp-orchestrator` (P5/P6 do intake — entregável wireframes)
