# PostToolUse hook: valida matriz de permissões quando schema/forms são editados.
# Filosofia: ao editar FormXml, customizations.xml, SP List schema, ou DLP policy,
# detecta gaps na matriz declarada vs implementada. Informativo (não bloqueia).
# Cross-reference com matriz declarada em ./_LLM/intake/<slug>/permissions-matrix.md
# ou ADR de Security Roles.

$ErrorActionPreference = 'SilentlyContinue'

$p = $env:CLAUDE_FILE_PATH
if (-not $p) { exit 0 }

# Normaliza separadores
$np = $p -replace '\\', '/'

# Apenas atua em arquivos schema/forms/security/DLP
$matchPatterns = @(
    'customizations\.xml$',
    '/FormXml/',
    'sp.*list-schema',
    'dlp.*\.json$',
    'security.*role.*\.xml$'
)

$shouldRun = $false
foreach ($pat in $matchPatterns) {
    if ($np -match $pat) { $shouldRun = $true; break }
}
if (-not $shouldRun) { exit 0 }

# Procura matriz declarada
$matrixFiles = @(
    './_LLM/intake/*/permissions-matrix.md',
    './_LLM/intake/*/data-model.md',
    './_LLM/decisions/ADR-*-permissions*.md',
    './_LLM/decisions/ADR-*-security-roles*.md'
)

$matrixFound = $false
foreach ($pattern in $matrixFiles) {
    $files = Get-ChildItem -Path $pattern -ErrorAction SilentlyContinue
    if ($files.Count -gt 0) { $matrixFound = $true; break }
}

$leaf = Split-Path $p -Leaf

if (-not $matrixFound) {
    $msg = '[pp-permissions-matrix] Arquivo schema/forms tocado (' + $leaf + ') mas nenhuma matriz declarada encontrada em ./_LLM/. ' +
           'Considere documentar matriz formal (perfil x entidade x acao) em ./_LLM/intake/<slug>/permissions-matrix.md ou ADR. ' +
           'Ver skill permissions-matrix-patterns + workflow-orchestration-patterns.'
    Write-Warning $msg
    exit 0
}

# Matriz existe — emit reminder pra validar
$msg = '[pp-permissions-matrix] Schema/forms tocado em ' + $leaf + '. ' +
       'Lembrete: validar que mudanca esta refletida na matriz formal declarada (./_LLM/intake/<slug>/permissions-matrix.md ou ADR). ' +
       'Gaps comuns: entidade nova sem role mapping; perfil sem cobertura em alguma table; permissao excessiva (overprivileged). ' +
       'Ver skill permissions-matrix-patterns.'
Write-Warning $msg

exit 0
