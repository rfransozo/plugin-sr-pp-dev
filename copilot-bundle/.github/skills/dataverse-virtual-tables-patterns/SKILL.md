---
name: dataverse-virtual-tables-patterns
description: "Dataverse Virtual Tables (virtual entities) — dados que ficam no source externo lidos on-demand; providers OData v4 e SQL built-in + custom data provider em C# (Retrieve/RetrieveMultiple/Create/Update/Delete plugins), schema mapping, paging/filter pushdown, limitações (rollups/audit/relationships) e quando usar vs import/dataflow vs Link to Fabric."
---

> Derivado de `skills/dataverse-virtual-tables-patterns/SKILL.md` (harness Claude Code). origin: Plugin Sr PP Dev

# Dataverse Virtual Tables Patterns

Virtual Table (virtual entity) expõe dados de uma fonte **externa** como se fossem uma tabela Dataverse — os registros **não são copiados**; são lidos (e opcionalmente escritos) on-demand via um data provider. Ideal quando o source é a fonte de verdade e cópia/sync não é desejável.

## Quando usar (vs alternativas)

| Cenário | Escolha |
|---------|---------|
| Source externo é a fonte de verdade; leitura on-demand; sem cópia | **Virtual Table** |
| Precisa de rollups, auditing, business rules, offline | Tabela nativa (import/dataflow) |
| Analytics/BI sobre dados Dataverse, near-real-time, zero-copy | Link to Fabric (cross-ref `fabric-patterns`) |
| Carga única ou periódica com transformação | Dataflow / migration (cross-ref `pp-migration-patterns`) |

## Providers

| Provider | Uso |
|----------|-----|
| **OData v4** (built-in) | Endpoint REST OData v4 sem código; mapeamento por config |
| **SQL** (built-in) | Azure SQL / SQL Server via connection |
| **Custom data provider (C#)** | Qualquer API; implementa plugins nas messages de Retrieve/RetrieveMultiple (e Create/Update/Delete se gravável) |

## Custom data provider (C#)

- Registre plugins nas mensagens do provider: `Retrieve` (1 registro), `RetrieveMultiple` (query + paging/filter), e — se gravável — `Create`/`Update`/`Delete`.
- Em `RetrieveMultiple`, traduza o `QueryExpression`/FetchXML em chamada à API externa; faça **pushdown** de filtro/ordenação/paging pro source (não traga tudo e filtre em memória).
- Mapeie colunas externas ↔ atributos da virtual entity (logical names) via Virtual Entity Metadata.
- Teste o provider com **FakeXrmEasy** (cross-ref `dataverse-patterns` / test gate).

## Schema mapping

- Toda virtual table precisa de uma **chave primária** estável vinda do source.
- Tipos mapeados pro modelo Dataverse (string, int, datetime, lookup limitado).
- Paging: respeite `PagingInfo` (page number/count, paging cookie) pra não estourar limites.

## Limitações (decisão de arquitetura)

- Sem rollup/calculated columns, sem auditing, sem business rules/flows on-change.
- Relationships restritas (sem N:N nativo; lookups limitados).
- Performance depende da API externa — latência e throttling do source viram latência do app.
- Offline não suportado.

## Anti-Patterns

- Trazer todos os registros e filtrar em memória (sempre pushdown de filtro/paging pro source).
- Virtual table pra dado que precisa de rollup/audit/offline (use tabela nativa).
- Ignorar throttling/timeout da API externa (degrada todo consumidor da tabela).
- Chave primária instável/derivada (quebra navegação e cache).

## Referência

- Agent owner: `dataverse-plugin-engineer` (custom data provider C# = `task.type: virtual-table`).
- Alternativa analytics: `fabric-patterns` (Link to Fabric). Migração/carga: `pp-migration-patterns`.
