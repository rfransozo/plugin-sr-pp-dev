#Requires -Version 5.1
<#
.SYNOPSIS
    Cria uma directory junction no cache do Claude Code apontando para o source
    deste plugin, para que edições/updates apareçam in-place sem reinstalar.

.PARAMETER Source
    Pasta raiz do plugin (a que contém .claude-plugin/plugin.json).
    Default: pasta-pai do diretório do script.

.PARAMETER Force
    Não pede confirmação antes de remover a pasta cacheada.

.NOTES
    Pré-requisito: no Claude Code, UMA vez:
        /plugin marketplace add "<Source>"
        /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev
    Isso popula ~/.claude/plugins/cache e enabledPlugins. Depois deste script,
    rodar /reload-plugins no Claude Code (ou reiniciar).
#>
[CmdletBinding()]
param(
    [string]$Source,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

if (-not $Source) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $PSCommandPath }
    if (-not $scriptDir) { $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition }
    $Source = (Resolve-Path (Join-Path $scriptDir '..')).Path
}

function Write-Info($msg) { Write-Host "[pp-dev-link] $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "[pp-dev-link] $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "[pp-dev-link] $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "[pp-dev-link] $msg" -ForegroundColor Red }

$Source = (Resolve-Path $Source).Path
$pluginManifest = Join-Path $Source '.claude-plugin\plugin.json'

if (-not (Test-Path $pluginManifest)) {
    Write-Err "Não encontrei .claude-plugin/plugin.json em '$Source'."
    Write-Err "Confirme que o caminho aponta para a raiz do plugin."
    exit 1
}

$manifest = Get-Content $pluginManifest -Raw | ConvertFrom-Json
$pluginName = $manifest.name
if ([string]::IsNullOrWhiteSpace($pluginName)) {
    Write-Err "Campo 'name' ausente em $pluginManifest."
    exit 1
}

$cacheRoot = Join-Path $env:USERPROFILE '.claude\plugins\cache'
if (-not (Test-Path $cacheRoot)) {
    Write-Warn2 "Cache do Claude Code não existe ainda: $cacheRoot"
    Write-Warn2 "No Claude Code (uma vez):"
    Write-Warn2 "  /plugin marketplace add `"$Source`""
    Write-Warn2 "  /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev"
    Write-Warn2 "Depois execute novamente: pp-dev-link"
    exit 1
}

$cached = Get-ChildItem -Path $cacheRoot -Directory -Recurse -Filter $pluginName -ErrorAction SilentlyContinue |
          Select-Object -First 1

if (-not $cached) {
    Write-Warn2 "Pasta '$pluginName' não encontrada em $cacheRoot."
    Write-Warn2 "No Claude Code (uma vez):"
    Write-Warn2 "  /plugin marketplace add `"$Source`""
    Write-Warn2 "  /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev"
    Write-Warn2 "Depois execute novamente: pp-dev-link"
    exit 1
}

$target = $cached.FullName
$item = Get-Item -LiteralPath $target -Force

$isReparsePoint = ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0
if ($isReparsePoint) {
    $currentTarget = $null
    try { $currentTarget = (Get-Item -LiteralPath $target -Force).Target } catch { Write-Verbose "Get-Item falhou (best-effort): $_" }
    if ($currentTarget -and ($currentTarget -ieq $Source)) {
        Write-Ok "Junction já existe e aponta para o source. Nada a fazer."
        Write-Info "Target: $target -> $Source"
        exit 0
    }
    Write-Warn2 "Junction existe mas aponta para outro lugar: $currentTarget"
}

if (-not $Force) {
    Write-Info "Vai SUBSTITUIR a pasta cacheada por uma junction."
    Write-Info "  Cache:  $target"
    Write-Info "  Source: $Source"
    $reply = Read-Host "Confirmar? [y/N]"
    if ($reply -notmatch '^(y|Y|s|S)') {
        Write-Info "Cancelado."
        exit 1
    }
}

Remove-Item -LiteralPath $target -Recurse -Force
New-Item -ItemType Junction -Path $target -Target $Source | Out-Null

Write-Ok "Junction criada: $target -> $Source"
Write-Info "No Claude Code: rode /reload-plugins (ou reinicie) para pegar a mudança."
exit 0
