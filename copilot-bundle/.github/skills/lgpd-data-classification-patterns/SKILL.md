---
name: lgpd-data-classification-patterns
description: LGPD (Lei Geral de Proteção de Dados — Brasil) — classificação de dados (PII/PSI/sensível), bases legais, retenção, anonimização, right to be forgotten em Dataverse, data residency Azure Brazil South, DSR workflow.
---

> Derivado de `skills/lgpd-data-classification-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# LGPD Data Classification Patterns

## Tipos de dados pessoais (LGPD)

| Categoria | Definição | Exemplos |
|-----------|-----------|----------|
| **Dado pessoal** | Identifica ou torna identificável pessoa natural | Nome, email, telefone, CPF, IP |
| **Dado sensível** | Sobre origem, religião, opinião política, saúde, vida sexual, biometria | Saúde, biometria facial, orientação |
| **Dado de criança/adolescente** | < 18 anos (criança = <12) | Requer consentimento explícito do responsável |
| **Dado anonimizado** | Não permite identificação direta nem indireta | Não é dado pessoal (não sujeito a LGPD) |
| **Dado pseudonimizado** | Re-identificável com chave separada | Continua sendo dado pessoal |

## Bases legais (Art. 7º LGPD)

| Base | Quando |
|------|--------|
| Consentimento | Explícito, específico, revogável |
| Cumprimento de obrigação legal/regulatória | Lei requer |
| Execução de contrato | Necessário p/ contrato com titular |
| Exercício regular de direitos em processo | Litígio |
| Proteção da vida | Emergência |
| Tutela da saúde | Profissional de saúde |
| Legítimo interesse | Hipóteses específicas, sem violar direitos |
| Proteção do crédito | Cadastro positivo etc. |

**Documente** a base legal de cada coleta. Em Dataverse: campo `acme_legal_basis` na entidade `acme_consent`.

## Classification em Dataverse

### Campo metadata

Ao criar coluna em entidade que carrega PII:
```
Logical name: emailaddress1
Display name: Email
**Description: PII - Email address**
```

Habilitar Field Security Profile para colunas sensíveis (saúde, biometria).

### Solution-aware tags

Tags em rows: `acme_pii_level` (None / PII / Sensitive).

### Tabela de inventário

Mantenha `./docs/data-inventory.md` por cliente:

```markdown
| Tabela | Coluna | Tipo | Base legal | Retenção | Owner |
|--------|--------|------|-----------|----------|-------|
| account | name | PII | Contrato | 5 anos pós-encerramento | Vendas |
| contact | birthdate | Sensível (idade) | Consentimento | até revogação | RH |
| contact | medical_condition | Sensível (saúde) | Tutela saúde | 20 anos (CFM) | Clínica |
```

## Retenção

LGPD não fixa prazos — definidos por:
- Lei específica (CFM 20 anos para prontuários, fiscal 5 anos, trabalhista 30 anos)
- Política da empresa (com base legal definida)

Implementação:
- Coluna `acme_created_at` + scheduled flow que delete records past retention
- Audit log da deletion (compliance evidence)

## Anonymization vs Pseudonymization

**Anonymization** (irreversible):
- Substituir CPF por hash sem chave guardada
- Generalizar idade ("30-40")
- k-anonymity (cada record indistinguível de k-1 outros)

**Pseudonymization** (reversible):
- Substituir CPF por UUID + tabela mapping em outro sistema
- Útil para analytics + ainda re-identificável quando necessário (auditoria)

## Right to be forgotten (Art. 18)

Workflow:
1. Titular submete request (form em Power Pages, email, ouvidoria)
2. Identificar base legal — se contrato ativo, recusa parcial é permitida
3. Identificar dados em todos sistemas (Dataverse, SP, Storage, AI Search)
4. Hard delete + audit log
5. Notificar titular (resposta em até 15 dias)

```csharp
// Plugin: hard-delete cascade
public class DeletePersonalData : IPlugin {
    // 1. Find all records related to the contact
    // 2. Delete from related entities
    // 3. Soft-delete or hard-delete contact
    // 4. Log to acme_dsr_audit (date, requester, scope)
}
```

## Data Residency

| Service | Region BR |
|---------|-----------|
| Dataverse | Brazil South (geo: BR) |
| Azure | Brazil South + Brazil Southeast (DR) |
| Microsoft 365 | Brazil (data residency commitment) |
| AI Search, OpenAI, Cognitive | Brazil South onde disponível |

Configurar PP environments + Azure resources em região BR. Para serviços globais (Graph, Teams), tenant region já define.

## DSR (Data Subject Rights) workflow

Power Pages portal:
1. Form de request: nome + CPF + tipo (Acesso, Correção, Exclusão, Portabilidade, Anonimização, Oposição)
2. Trigger Power Automate flow
3. Cria registro em `acme_dsr_request` (Dataverse)
4. Notifica DPO + assigna a responsável
5. Workflow estado: New → InAnalysis → InExecution → Completed
6. SLA: 15 dias (Art. 19)

## Anti-Patterns

- Sem documentação de base legal por coleta
- "Aceito termos" generic em vez de consentimento específico/granular
- Dados sensíveis sem Field Security Profile
- Sem campo de consentimento revocação
- Retention indefinido (storage cresce + risco compliance)
- Anonymization fake (UUID guardado em tabela acessível)
- DSR processado fora de SLA (multa LGPD)
- Backup contendo PII sem política de retenção
