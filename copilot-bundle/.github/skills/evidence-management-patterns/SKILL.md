---
name: evidence-management-patterns
description: "Gestão de evidências em workflow apps — tabela Evidencia com tipos (print/arquivo/codigo-externo/numero-chamado/comentario), storage strategy (Dataverse File column vs SharePoint Document Library), preview rendering em Canvas, audit log de mudanças, bulk attach via Power Automate. Cobre pattern crítico \"código gerado em sistema externo (SAP/Silk/MES)\"."
---

> Derivado de `skills/evidence-management-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Evidence Management Patterns

## Quando usar

- Workflow exige evidências de conclusão por etapa (print, arquivo, código)
- Cadastros que dependem de input de sistemas externos (SAP, Silk, MES) — evidência = confirmação de cadastro feito lá
- Audit/compliance: rastrear quem anexou o quê e quando
- Bulk attach: anexar 10+ evidências de uma vez (típico em fim de etapa)
- Preview rendering pra usuário validar evidência antes de submit

## Data model — tabela `Evidencia`

```
Evidencia
- EvidenciaId (PK)
- EtapaInstanciaId (FK → EtapaInstancia)
- CadastroId (FK → Cadastro)  ← denormalized pra queries diretas
- Tipo (option: Print | Arquivo | CodigoExterno | NumeroChamado | Comentario | URLExterna)
- Titulo (string, mandatory)
- Conteudo (texto livre — usado em Comentario / CodigoExterno)
- ArquivoAnexo (File column Dataverse — usado em Print / Arquivo, até 32MB)
- ArquivoURL (string — link pra Document Library quando arquivo grande / colaboração)
- SistemaExterno (option: SAP | Silk | MES | Outro | NA)  ← obrigatório se Tipo = CodigoExterno
- CodigoRetornado (string)  ← código emitido pelo sistema externo (ex: número SAP)
- NumeroChamado (string)  ← ID do ticket interno quando aplicável
- CreatedBy (lookup → SystemUser, system)
- CreatedOn (datetime, system)
- DeletedFlag (bool, default false)  ← soft delete pra preservar audit
- Observacao (text)
```

## Storage strategy — File column vs SharePoint Document Library

| Critério | Dataverse File column | SharePoint Document Library |
|----------|----------------------|----------------------------|
| **Tamanho** | ≤ 32MB por arquivo | até 250GB (limit técnico) |
| **Custo storage** | Conta no Dataverse capacity (File capacity — bem mais barata que Database; ver `pp-licensing-cost-patterns`) | Conta no storage do SharePoint (ver `pp-licensing-cost-patterns`) |
| **Performance** | Dataverse-native; query rápida | Requer SP REST/Graph (latência maior) |
| **Versioning** | Sem versioning nativo (precisa CRUD próprio) | Versioning automático (major/minor) |
| **Collaboration** | Não — single-tenant Dataverse | Sim — co-authoring, share links |
| **Audit OOB** | Sim via Audit table | Sim via Audit Log SP |
| **Backup/restore** | Dataverse backup (point-in-time) | SP retention policy |
| **Use case** | Evidências pequenas (prints, PDFs <5MB), audit-critical, transacional | Arquivos grandes, documentos com colaboração ativa, preservação longa |

**Recomendação default**:
- Prints (PNG/JPG screenshots) → File column (típicos ≤5MB)
- PDFs de evidência (relatórios SAP exportados) → File column se ≤32MB
- Arquivos CAD/desenhos técnicos / vídeos → SharePoint Library (>32MB ou colaboração)

**Pattern híbrido**: tabela `Evidencia` tem AMBOS campos (`ArquivoAnexo` Dataverse + `ArquivoURL` SP). Lógica: se ArquivoAnexo preenchido → exibe inline; se ArquivoURL preenchido → exibe como link. Suporta migração futura sem schema change.

## Preview rendering em Canvas (Power Apps)

Component `Cmp_EvidenciaCard` (custom component):

```powerfx
// Input properties:
// - EvidenciaItem (Record): registro da evidência selecionada

// Container vertical:
Switch(
    EvidenciaItem.Tipo,
    Print, 
        // Image control
        Set(varImagemB64, EvidenciaItem.ArquivoAnexo);
        Image1.Image = varImagemB64;
        Image1.Visible = true;
        Label1.Visible = false,
    
    Arquivo, 
        // Attachment download
        Label1.Text = "📎 " & EvidenciaItem.Titulo;
        Label1.OnSelect = Launch(EvidenciaItem.ArquivoURL),
    
    CodigoExterno, 
        // Highlighted code
        Label1.Text = "🔢 " & EvidenciaItem.SistemaExterno & ": " & EvidenciaItem.CodigoRetornado;
        Label1.Color = ColorValue("#0078D4");
        Label1.Font = Font.'Courier New',
    
    NumeroChamado, 
        Label1.Text = "🎫 Chamado #" & EvidenciaItem.NumeroChamado;
        Label1.OnSelect = Launch(EvidenciaItem.ArquivoURL),
    
    Comentario, 
        Label1.Text = EvidenciaItem.Conteudo;
        Label1.Mode = TextMode.MultiLine,
    
    URLExterna, 
        Label1.Text = "🔗 " & EvidenciaItem.Titulo;
        Label1.OnSelect = Launch(EvidenciaItem.ArquivoURL),
    
    // default
    Label1.Text = "❓ Evidência tipo desconhecido"
)
```

**Naming convention** (Canvas):
- `Cmp_EvidenciaCard` — component reutilizável
- `Gal_Evidencias` — gallery listando evidências da etapa
- `Btn_AnexarEvidencia` — botão pra abrir form de upload
- `Frm_NovaEvidencia` — form de criação

## Bulk attach via Power Automate

Flow `EvidenciaBulkAttach` — trigger: **Manual** (PowerApps button) ou **HTTP** (custom connector):

```
Input: 
- cadastroId (string)
- etapaInstanciaId (string)
- evidencias (array of objects: [{ tipo, titulo, arquivo_base64?, codigo?, ... }])

For each evidencia in evidencias:
  1. Create row: Evidencia
     - cadastroId
     - etapaInstanciaId
     - tipo
     - titulo
     - (arquivo_base64 → convert + populate ArquivoAnexo)
       OR (codigo_externo → SistemaExterno + CodigoRetornado)
       OR (comentario → Conteudo)
       OR ...
  
  2. Create row: LogAcao
     - tipoAcao = EvidenciaAnexada
     - entidade = "Evidencia"
     - entidadeId = newly created
     - observacao = "Bulk attach: " & evidencia.titulo

Return: array of created EvidenciaIds
```

**Limit**: process em batch de 50 por flow run pra evitar timeout (default 4min Flow Free, 30min Premium).

## Pattern crítico: "código gerado em sistema externo"

Quando a etapa exige confirmação de cadastro em SAP/Silk/MES (caso típico cadastro produtos: EF-DMR, Centros de Custo, Recursos, Listas Técnicas no SAP):

### Workflow

1. Usuário executa cadastro no sistema externo (manual, SAP GUI)
2. Sistema externo retorna **código** (ex: número de material SAP)
3. No app Power Apps, usuário cria nova `Evidencia`:
   - Tipo = `CodigoExterno`
   - SistemaExterno = `SAP`
   - CodigoRetornado = `<numero retornado>`
   - Titulo = "Cadastro SAP — EF-DMR"
   - **Anexar print** opcional como segunda evidência (Tipo = Print)
4. Sistema valida formato do código (regex configurável por SistemaExterno)
5. Aprovador da próxima etapa vê evidência + pode validar diretamente em SAP via lookup do código

### Validação formato

Tabela `SistemaExternoConfig`:

```
- SistemaId (PK)
- Nome (string)
- CodigoRegex (string — regex pra validar formato)
- LookupURLTemplate (string — URL template ex: "https://sap.acme.com/material/{0}")
- Ativo (bool)
```

Em form de criação de Evidencia, quando SistemaExterno = SAP:
- Buscar config: Filter(SistemaExternoConfig, Nome = "SAP")
- Validar CodigoRetornado contra Regex
- Renderizar link Launch(Substitute(LookupURLTemplate, "{0}", CodigoRetornado))

## Audit trail de evidências

Plugin Dataverse Post-Create / Post-Update / Pre-Delete em `Evidencia`:

```csharp
// Post-Create
public void Execute(IServiceProvider sp) {
    // ... cria LogAcao tipo = EvidenciaAnexada
    // observacao = $"Anexada {evidencia.tipo} '{evidencia.titulo}' em etapa {etapa.nome}"
}

// Pre-Delete (soft delete pattern)
public void Execute(IServiceProvider sp) {
    // CANCELAR delete real — fazer update DeletedFlag=true
    throw new InvalidPluginExecutionException("Use soft delete: set DeletedFlag=true");
    // OU implementar logic alternativa
}
```

**Recomendação**: usar **soft delete** (`DeletedFlag = true`) em vez de hard delete. Evidências removidas devem aparecer no audit log com motivo.

## Anti-patterns

- **Anexo direto em Notes (`annotation` entity)** — sem tipologia, sem audit estruturado, sem validação. Use tabela dedicada.
- **File column sem size validation** — usuário tenta upload de 100MB → erro tardio (após upload). Validar em Canvas onSelect antes de submit.
- **CodigoExterno sem validação de formato** — usuário cola valor errado, descobre na próxima etapa. Validar inline.
- **Sem audit de delete** — evidência some sem rastro. Use soft delete + LogAcao.
- **Bulk attach sequencial 1-a-1** — flow lento em volumes altos. Use parallel branch (max 50 concorrentes).
- **Sem renderização inline pra prints** — usuário tem que download pra ver. Image control resolve isso.
- **Storage só Dataverse com arquivos grandes** — capacity esgota cedo. Use SP Library pra >5MB.

## Refs

- Skill correlata: `workflow-orchestration-patterns` (EtapaInstancia + Evidencia relationship)
- Skill correlata: `dataverse-patterns` (File column setup, plugin registration)
- Skill correlata: `sharepoint-patterns` (Document Library config + permissions)
- Skill correlata: `canvas-apps-patterns` (gallery + component patterns)
- Skill correlata: `power-automate-patterns` (bulk attach flow)
- Agent correlato: `power-apps-engineer` (UI de upload + preview)
- Agent correlato: `dataverse-plugin-engineer` (audit plugins)
- Command correlato: `/pp-workflow-init` (cria tabela Evidencia base)
