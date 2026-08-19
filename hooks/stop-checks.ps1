# Stop hook: checks de fim de turn (status reports, intake aviso, solution check, test failures).
# Extraido de hooks.json para .ps1 separado — variaveis intermediarias ($intake, $logDir, $failed)
# eram quebradas pela expansao de shell do runner ANTES de chegar no PowerShell, gerando erros
# "Condicao ausente na instrucao if apos 'if ('" em toda sessao Windows.

$ErrorActionPreference = 'SilentlyContinue'

# 1) Solution check — quando ha .zip ou Solution.xml exportado
if ((Test-Path '*.zip') -or (Test-Path 'src/Other/Solution.xml')) {
    if (Get-Command pac -ErrorAction SilentlyContinue) {
        pac solution check --path . 2>&1 | Select-Object -Last 10
    }
}

# 2) Intake ativa — cobre layout novo (_LLM/) E legacy durante transição (pré-migração)
$intake = Get-ChildItem './_LLM/intake/*.md', './intake/*.md' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch '-complete\.md$' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if ($intake) {
    Write-Host ('[pp-tracker] Intake ativa em ' + $intake.Name +
                ' - rode /pp-tracker-sync --final para close-out + post de resumo no card pai do tracker.')
}

# 3) Stub diario de status report — destino dinamico:
#    _LLM/reports/ se layout novo ja existe; senao reports/ se legacy populado; senao default novo.
$date = Get-Date -Format 'yyyy-MM-dd'
if (Test-Path './_LLM') {
    $reportsDir = './_LLM/reports'
} elseif (Test-Path './reports') {
    $reportsDir = './reports'
} else {
    $reportsDir = './_LLM/reports'
}
$reportPath = Join-Path $reportsDir ($date + '.md')
if ($intake -and -not (Test-Path $reportPath)) {
    if (-not (Test-Path $reportsDir)) {
        New-Item -ItemType Directory -Path $reportsDir -Force | Out-Null
    }
    $stub = @"
# Status - $date

## Demandas ativas
- $($intake.BaseName) (auto-stub gerado pelo Stop hook; preencha via /pp-status ou pp-orchestrator status report)

## Feito
- (preencher)

## Em andamento
- (preencher consultando tracker via STATUS mode)

## Bloqueios
- (preencher)

## Próximos passos
- (preencher)
"@
    Set-Content -Path $reportPath -Value $stub -Encoding UTF8
    Write-Host ('[pp-reports] Stub gerado em ' + $reportPath + ' (preencher).')
}

# 4) Test failures + TDD iteration limit
# Diretorios candidatos: Playwright (test-results/, playwright-report/) e o legado do
# Test Engine (tests/output/, deprecado abr/2026). O XPath JUnit abaixo vale para os dois.
$logDirs = @('./test-results', './playwright-report', './tests/output')
$latestRun = $logDirs |
    Where-Object { Test-Path $_ } |
    ForEach-Object { Get-ChildItem $_ -Recurse -Include 'test-results*.xml', 'junit*.xml', 'results*.xml' -ErrorAction SilentlyContinue } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if ($latestRun -and ((Get-Date) - $latestRun.LastWriteTime).TotalMinutes -lt 10) {
    try {
        [xml]$results = Get-Content $latestRun.FullName -Raw -ErrorAction Stop
        $failed = $results.SelectNodes('//testcase[failure or error]')
        if ($failed.Count -gt 0) {
            Write-Host ('[pp-test-engineer] AVISO: ' + $failed.Count + ' tests falhando em ' +
                        $latestRun.Name +
                        '. Considere modo test-first com iteracao capped (max 5) — invoke pp-test-engineer ' +
                        'com mode=test-first-green + lista de failing tests para hint estruturado ao executor.')
        }
    } catch { Write-Verbose "leitura de test status falhou (best-effort): $_" }
}

# O limite de iteracao NAO depende de existir output de teste. Antes estava aninhado
# no Test-Path do diretorio de resultados, entao so disparava em repo com Test Engine —
# ou seja, nunca em repo novo, que e exatamente onde o loop pode disparar.
if ($intake) {
    $content = Get-Content $intake.FullName -Raw
    if ($content -match 'iteration_count.*[5-9]|iteration_count.*\d{2,}') {
        Write-Warning ('[pp-test-engineer] LIMITE: task com iteration_count >= 5 detectado. ' +
                       'TDD loop deve parar e pedir intervenção humana — não invoque executor de novo automaticamente.')
    }
}

exit 0
