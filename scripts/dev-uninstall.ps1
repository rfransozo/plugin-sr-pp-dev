#Requires -Version 5.1
<#
.SYNOPSIS
    Remove a junction criada por dev-install.ps1.

.PARAMETER Source
    Pasta raiz do plugin (usada apenas para ler o `name` do manifest).
    Default: pasta-pai do diretório do script.

.NOTES
    Apenas remove o link — não toca no source. Para restaurar a cópia normal,
    rode no Claude Code:
        /plugin marketplace add "<Source>"
        /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev
#>
[CmdletBinding()]
param(
    [string]$Source
)

$ErrorActionPreference = 'Stop'

if (-not $Source) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $PSCommandPath }
    if (-not $scriptDir) { $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition }
    $Source = (Resolve-Path (Join-Path $scriptDir '..')).Path
}

function Write-Info($msg) { Write-Host "[pp-dev-unlink] $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "[pp-dev-unlink] $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "[pp-dev-unlink] $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "[pp-dev-unlink] $msg" -ForegroundColor Red }

$Source = (Resolve-Path $Source).Path
$pluginManifest = Join-Path $Source '.claude-plugin\plugin.json'

if (-not (Test-Path $pluginManifest)) {
    Write-Err "Não encontrei .claude-plugin/plugin.json em '$Source'."
    exit 1
}

$pluginName = (Get-Content $pluginManifest -Raw | ConvertFrom-Json).name
$cacheRoot = Join-Path $env:USERPROFILE '.claude\plugins\cache'

if (-not (Test-Path $cacheRoot)) {
    Write-Info "Cache do Claude Code não existe; nada a fazer."
    exit 0
}

$cached = Get-ChildItem -Path $cacheRoot -Directory -Recurse -Filter $pluginName -ErrorAction SilentlyContinue |
          Select-Object -First 1

if (-not $cached) {
    Write-Info "Pasta '$pluginName' não encontrada em $cacheRoot. Nada a fazer."
    exit 0
}

$target = $cached.FullName
$item = Get-Item -LiteralPath $target -Force
$isReparsePoint = ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0

if (-not $isReparsePoint) {
    Write-Warn2 "'$target' não é uma junction — é uma pasta normal."
    Write-Warn2 "Não vou tocar nela. Para reinstalar do zero use: /plugin uninstall $pluginName"
    exit 0
}

Remove-Item -LiteralPath $target -Force
Write-Ok "Junction removida: $target"
Write-Info "Para restaurar a cópia, no Claude Code:"
Write-Info "  /plugin marketplace add `"$Source`""
Write-Info "  /plugin install plugin-sr-pp-dev@plugin-sr-pp-dev"
exit 0
