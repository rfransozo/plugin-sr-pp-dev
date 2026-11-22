# PreToolUse hook: warn quando arquivo de domínio é tocado por Edit/Write/MultiEdit.
# Filosofia: pp-orchestrator só delega — specialists criam/editam arquivos do domínio deles.
# O hook não bloqueia (não há como saber qual agent está chamando), mas emite warning
# nomeando o specialist correto, para reforçar a disciplina de delegação.

$ErrorActionPreference = 'SilentlyContinue'

$p = $env:CLAUDE_FILE_PATH
if (-not $p) { exit 0 }

# Normaliza separadores para regex (aceita \ e /)
$np = $p -replace '\\', '/'

# Whitelist do orchestrator/work-tracker — silencioso, allow imediato.
# Cobre tanto paths novos (_LLM/...) quanto legacy (raiz) durante período de migração.
# Specs (spec-driven, owned by pp-orchestrator) também entram aqui — orchestrator escreve em P9.5
# e edita status (draft/approved/implemented/deprecated) no Execution Loop. Specialists executores
# NÃO devem editar specs (disciplinado via skill `pp-spec-authoring`, agent files e CLAUDE.md).
$orchestratorAllowed = @(
    '/(_LLM/)?intake/[^/]+\.md$',
    '/(_LLM/)?context/project\.md$',
    '/(_LLM/)?context/[^/]+\.md$',
    '/(_LLM/)?reports/\d{4}-\d{2}-\d{2}\.md$',
    '/(_LLM/)?specs/SPEC-\d+-.+\.md$',
    '/_LLM/tracker-logs/\d{4}-\d{2}-\d{2}\.md$',   # so no projeto; o fallback global cai na regra de contexts/ abaixo
    '/\.claude/plugin-sr-pp-dev/contexts/',
    '/(_LLM/)?(context/)?proposed-skill-updates/[^/]+\.md$',
    '\.claude/plugins?/.+',
    '\.claude-plugin/.+',
    '/CLAUDE\.md$',
    '^[^/]*\.gitignore$',
    '/\.gitignore$',
    '^[^/]*\.no-llm-migrate$',
    '/\.no-llm-migrate$'
)
foreach ($rx in $orchestratorAllowed) {
    if ($np -match $rx) { exit 0 }
}

# Matriz de file ownership: regex → @{specialist; domain}
# Ordem importa: regras mais específicas primeiro.
$matrix = @(
    @{ rx = '/(_LLM/)?decisions/ADR-\d+-.+\.md$';                                    sp = 'pp-architect';              dm = 'ADR (Architecture Decision Record)' }
    @{ rx = '/(__tests__|tests?|Tests?)/.+\.(cs|tsx?|spec\.ts|test\.ts|py)$';        sp = 'pp-test-engineer';          dm = 'Tests (FakeXrmEasy / Jest / Pytest)' }
    @{ rx = 'playwright\.config\.(ts|js|mjs|cjs)$|/e2e/';                              sp = 'pp-test-engineer';          dm = 'E2E tests (Playwright)' }
    @{ rx = '\.pa\.yaml$|\.fx\.yaml$|/CanvasApps/|/Apps/Source/';                     sp = 'power-apps-engineer';       dm = 'Canvas Apps (.pa.yaml; .fx.yaml legado)' }
    @{ rx = '/FormXml/|RibbonDiff|/SystemForms/|/Forms/[^/]+\.xml$|/SavedQueries/';   sp = 'power-apps-engineer';       dm = 'Model-Driven (Forms / Ribbon / Views)' }
    @{ rx = '/SiteMap/|sitemap\.xml$';                                                 sp = 'power-apps-engineer';       dm = 'Model-Driven SiteMap' }
    @{ rx = '/PowerPages/|/web-templates/|/web-pages/|/page-templates/.+\.html$|/web-files/|/web-roles/|/table-permissions/|/site-settings/|/site-markers/|portal\.json$'; sp = 'power-pages-engineer'; dm = 'Power Pages (Liquid / Web Templates / Web Roles / Table Permissions / Site Settings)' }
    @{ rx = 'power\.config\.json$|/code-apps/.+\.tsx?$';                                sp = 'power-apps-engineer';       dm = 'Power Apps Code Apps (code-first TS/React)' }
    @{ rx = 'ControlManifest\.Input\.xml$|\.pcfproj$|/pcf[^/]*/.+\.tsx?$|/PCF[^/]*/'; sp = 'pcf-engineer';              dm = 'PCF (Power Apps Component Framework)' }
    @{ rx = '\.(dax|tmdl|bim|pbip|pbit|pbir|pbism)$|TabularEditor|\.Report/(definition/|StaticResources/|report\.json$|\.platform$)|\.SemanticModel/(definition/|diagramLayout\.json$|\.platform$)'; sp = 'powerbi-dax-engineer'; dm = 'Power BI (PBIP: modelo TMDL + relatorio PBIR) / DAX' }
    @{ rx = '\.kql$|/KQL/|kusto';                                                     sp = 'fabric-engineer';           dm = 'KQL (Fabric Real-Time Intelligence / ADX)' }
    @{ rx = '\.ipynb$|/Notebooks/.+\.(py|sql)$|/Lakehouse/|onelake|direct-?lake';     sp = 'fabric-engineer';           dm = 'Fabric (Notebooks / Lakehouse / OneLake)' }
    @{ rx = 'apiDefinition\.swagger\.json$|apiProperties\.json$|/CustomConnector';     sp = 'azure-integration-engineer'; dm = 'Custom Connector (apiDefinition / Swagger)' }
    @{ rx = '\.bicep(param)?$|/infra/|/iac/|azuredeploy.*\.json$|template\.json$';    sp = 'azure-integration-engineer'; dm = 'IaC (Bicep / ARM)' }
    @{ rx = '/functions?/|host\.json$|local\.settings\.json$|function\.json$';        sp = 'azure-integration-engineer'; dm = 'Azure Functions (host / function.json)' }
    @{ rx = '/(LogicApp|workflows)/.*workflow\.json$|/connections\.json$';            sp = 'azure-logic-apps-expert';   dm = 'Logic Apps Standard (WDL workflow.json)' }
    @{ rx = '/Workflows/[^/]+\.json$|\.flow\.json$';                                  sp = 'power-automate-engineer';   dm = 'Power Automate Cloud Flow (definition JSON)' }
    @{ rx = '\.PowerAutomateDesktop\.xml$|/Desktop Flows/|\.padfx$';                  sp = 'power-automate-engineer';   dm = 'Power Automate Desktop' }
    @{ rx = '\.osts(\.ts)?$';                                                          sp = 'm365-integration-engineer'; dm = 'Office Scripts' }
    @{ rx = '/declarativeAgent|/copilotAgent|instructions\.txt$|\.botcomposer';       sp = 'copilot-engineer';          dm = 'Copilot Studio / Declarative Agent' }
    @{ rx = '/teams[^/]*/manifest\.json$|teamsapp\.ya?ml$|/appPackage/';              sp = 'm365-integration-engineer'; dm = 'Teams App / M365 Manifest' }
    @{ rx = '/cards/[^/]+\.json$|adaptive-?card';                                      sp = 'm365-integration-engineer'; dm = 'Adaptive Cards' }
    @{ rx = '/sharepoint/solution/|/spfx|package-solution\.json$|\.pnp\.xml$|provisioning.*\.xml$|gulpfile\.(js|ts)$|serve\.json$'; sp = 'sharepoint-engineer'; dm = 'SharePoint / SPFx / PnP' }
    @{ rx = '/(Plugins|CustomActions|CustomApis|CustomWorkflowActivities|Workflows)/.+\.cs$|FakeXrmEasy'; sp = 'dataverse-plugin-engineer'; dm = 'Dataverse plugin / CWA / Custom API (C#)' }
    @{ rx = '/Entities/[^/]+/(Forms|Views|Charts|Saved)';                              sp = 'power-apps-engineer';       dm = 'Dataverse entity assets (model-driven)' }
    @{ rx = '/(solutions?)/.+\.xml$|^Solution\.xml$|/Other/Solution\.xml$|/Other/Customizations\.xml$|customizations\.xml$|\[Content_Types\]\.xml$|^Version\.xml$|Settings\.xml$'; sp = 'pp-alm-engineer'; dm = 'Solution (managed/unmanaged) / ALM artifacts' }
    @{ rx = '/(azure-pipelines|pipelines|release)[^/]*\.ya?ml$|^\.github/workflows/[^/]+\.ya?ml$|/build/[^/]+\.ya?ml$'; sp = 'pp-alm-engineer'; dm = 'CI/CD Pipelines (ADO YAML / GH Actions)' }
    @{ rx = 'dlp[^/]*\.json$|dlp-policy';                                              sp = 'pp-alm-engineer';           dm = 'DLP Policy' }
    @{ rx = '\.ps1$';                                                                  sp = 'pp-alm-engineer';           dm = 'PowerShell (assumindo deploy/PAC; se for outro contexto, ignore)' }
    @{ rx = '\.cs$';                                                                   sp = 'dataverse-plugin-engineer'; dm = 'C# (provavelmente Dataverse plugin/CustomAPI; se for Azure Function → azure-integration-engineer)' }
    @{ rx = '\.py$';                                                                   sp = 'azure-integration-engineer'; dm = 'Python (azure-integration-engineer / dataverse-plugin-engineer / fabric-engineer / azure-ai-engineer conforme contexto)' }
    @{ rx = '\.tsx?$';                                                                  sp = 'pcf-engineer';              dm = 'TypeScript (provavelmente PCF; se for SPFx → sharepoint-engineer; se for Teams app → m365-integration-engineer)' }
    @{ rx = '\.json$';                                                                  sp = $null;                       dm = 'JSON genérico — classifique pelo path/contexto antes de editar e delegue ao specialist correto da matriz' }
)

foreach ($entry in $matrix) {
    if ($np -match $entry.rx) {
        $leaf = Split-Path $p -Leaf
        if ($entry.sp) {
            $msg = '[pp-delegation] Arquivo de dominio: ' + $leaf + ' -> owner: ' + $entry.sp + ' (' + $entry.dm + '). ' +
                   'Se voce e o orchestrator (ou outro agent nao-owner), DELEGUE via Task tool ao ' + $entry.sp + '. ' +
                   'Se voce JA e o ' + $entry.sp + ', ignore este aviso.'
        } else {
            $msg = '[pp-delegation] Arquivo possivelmente de dominio: ' + $leaf + ' (' + $entry.dm + '). ' +
                   'Se voce e o orchestrator, identifique o owner pelo path/contexto e DELEGUE via Task tool. ' +
                   'Se voce e um specialist editando arquivo do seu dominio, ignore.'
        }
        Write-Warning $msg
        break
    }
}

exit 0
