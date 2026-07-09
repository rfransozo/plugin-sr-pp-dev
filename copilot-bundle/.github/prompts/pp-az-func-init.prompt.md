---
description: Scaffold Azure Function (.NET 8 isolated worker) com KV references + Bicep IaC opcional.
agent: agent
argument-hint: <FunctionName>
---

# /pp-az-func-init

**Input**: ${input:args}

Cria Azure Function .NET 8 isolated worker com boilerplate seguro.

## Comportamento

1. Lê `<FunctionName>` (PascalCase)
2. Pergunta:
   - Trigger type: `HttpTrigger`, `ServiceBusTrigger`, `TimerTrigger` (default: HttpTrigger)
   - Auth level (HTTP): `Function`, `Anonymous` (default: Function)
   - Bicep IaC: yes/no (default: yes)
3. Executa:

```bash
mkdir -p $1 && cd $1

func init --worker-runtime dotnet-isolated --target-framework net8.0
func new --name $1 --template "$TRIGGER" --authlevel "$AUTH"

# local.settings.json.example — placeholder LITERAL pro dev local. Atenção:
# @Microsoft.KeyVault(...) NÃO é resolvido pelo runtime local (Core Tools) —
# só pelo Function App no Azure (App Setting + Managed Identity com acesso ao KV).
cat > local.settings.json.example <<EOF
{
  "IsEncrypted": false,
  "Values": {
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "FUNCTIONS_WORKER_RUNTIME": "dotnet-isolated",
    "ACME_API_KEY": "<preencher-local-ou-user-secrets>"
  }
}
EOF
# No Azure, setar o App Setting ACME_API_KEY como Key Vault reference:
#   @Microsoft.KeyVault(SecretUri=https://<kv>.vault.azure.net/secrets/<name>/)

# .gitignore
echo "local.settings.json" >> .gitignore
echo "bin/" >> .gitignore
echo "obj/" >> .gitignore
```

4. Se Bicep yes: gera `infra/main.bicep` com Function App + Key Vault + Managed Identity (template do skill `azure-integration-patterns`)
5. Mostra próximos passos:
   - `cp local.settings.json.example local.settings.json` + preencher
   - `func start` para teste local
   - `az deployment sub create --template-file infra/main.bicep` para infra

Skills de referência: `azure-integration-patterns`, `secrets-management-patterns`.
