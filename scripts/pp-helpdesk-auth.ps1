#Requires -Version 5.1
<#
.SYNOPSIS
    Credential store local para instâncias de tracker da classe `deskpro` (helpdesk REST).

.DESCRIPTION
    Guarda a credencial do operador cifrada com DPAPI no escopo CurrentUser: o arquivo
    é inútil em outra máquina ou sob outro usuário. Uma instância por `-Ref`, o que
    permite operar várias consultorias na mesma máquina sem colisão.

    O access token NUNCA é gravado em disco (guardrail G9 de `deskpro-patterns`) — o
    modo `token` faz um exchange novo a cada chamada e escreve o token só em stdout.

.PARAMETER Mode
    setup  — grava a credencial (interativo).
    token  — devolve um access token novo em stdout. Nada mais é impresso.
    clear  — apaga a credencial desta Ref.

.PARAMETER Ref
    `credentialRef` do trackerConfig. Namespace da instância.

.EXAMPLE
    ./pp-helpdesk-auth.ps1 -Mode setup -Ref deskpro-acme

.EXAMPLE
    $token = ./pp-helpdesk-auth.ps1 -Mode token -Ref deskpro-acme `
        -BaseUrl 'https://<ref>.supabase.co' -PublishableKey $key
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('setup', 'token', 'clear')]
    [string]$Mode,

    [Parameter(Mandatory)]
    [ValidatePattern('^[a-z0-9][a-z0-9-]{1,63}$')]
    [string]$Ref,

    [string]$BaseUrl,

    [string]$PublishableKey,

    [ValidateSet('password', 'refresh-token')]
    [string]$AuthMode = 'password'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-SecretFilePath {
    param([Parameter(Mandatory)][string]$Reference)
    $dir = Join-Path $HOME '.claude/plugin-sr-pp-dev/secrets'
    if (-not (Test-Path -LiteralPath $dir)) {
        $null = New-Item -ItemType Directory -Path $dir -Force
    }
    Join-Path $dir "$Reference.cred"
}

function Get-PlainTextFromSecureString {
    param([Parameter(Mandatory)][System.Security.SecureString]$Secure)
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
    try {
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}

function Get-SecureStringFromText {
    param([Parameter(Mandatory)][string]$Value)
    $secure = New-Object System.Security.SecureString
    foreach ($ch in $Value.ToCharArray()) { $secure.AppendChar($ch) }
    $secure.MakeReadOnly()
    $secure
}

function Request-AccessToken {
    param(
        [Parameter(Mandatory)][string]$Endpoint,
        [Parameter(Mandatory)][string]$Key,
        [Parameter(Mandatory)][hashtable]$Payload,
        [Parameter(Mandatory)][string]$GrantType
    )
    $uri = "$Endpoint/auth/v1/token?grant_type=$GrantType"
    $headers = @{ apikey = $Key; 'Content-Type' = 'application/json' }
    try {
        Invoke-RestMethod -Method Post -Uri $uri -Headers $headers -Body ($Payload | ConvertTo-Json)
    }
    catch {
        # Mensagem acionável sem vazar o corpo da requisicao.
        throw "Falha no token exchange ($GrantType): $($_.Exception.Message). Se for email_provider_disabled ou 422, o password grant esta desligado nesta instancia — use -AuthMode refresh-token (branch a2 de deskpro-patterns)."
    }
}

$secretPath = Get-SecretFilePath -Reference $Ref

switch ($Mode) {

    'setup' {
        if ($AuthMode -eq 'password') {
            $cred = Get-Credential -Message "Login do helpdesk ($Ref) — use a SUA conta, nunca uma credencial de servico"
            $record = [ordered]@{
                authMode = 'password'
                email    = $cred.UserName
                secret   = ($cred.Password | ConvertFrom-SecureString)
            }
        }
        else {
            $secure = Read-Host -Prompt "refresh_token capturado da sua sessao no browser ($Ref)" -AsSecureString
            $record = [ordered]@{
                authMode = 'refresh-token'
                email    = ''
                secret   = ($secure | ConvertFrom-SecureString)
            }
        }

        $record | ConvertTo-Json | Set-Content -LiteralPath $secretPath -Encoding UTF8
        Write-Output "Credencial gravada em $secretPath (DPAPI, escopo CurrentUser)."
        Write-Output "Este arquivo nao funciona em outra maquina nem sob outro usuario. Nao versione."
    }

    'token' {
        if (-not (Test-Path -LiteralPath $secretPath)) {
            throw "Sem credencial para '$Ref'. Rode primeiro: -Mode setup -Ref $Ref"
        }
        if (-not $BaseUrl -or -not $PublishableKey) {
            throw "-BaseUrl e -PublishableKey sao obrigatorios no modo token. Ambos vem do trackerConfig da instancia, nunca hardcoded."
        }

        $record = Get-Content -LiteralPath $secretPath -Raw | ConvertFrom-Json
        $secure = ConvertTo-SecureString $record.secret   # caminho DPAPI — sem -AsPlainText
        $plain = Get-PlainTextFromSecureString -Secure $secure

        if ($record.authMode -eq 'password') {
            $response = Request-AccessToken -Endpoint $BaseUrl -Key $PublishableKey -GrantType 'password' `
                -Payload @{ email = $record.email; password = $plain }
        }
        else {
            $response = Request-AccessToken -Endpoint $BaseUrl -Key $PublishableKey -GrantType 'refresh_token' `
                -Payload @{ refresh_token = $plain }
        }

        # Rotacao: o Supabase invalida o refresh anterior ao emitir um novo. Gravamos
        # sozinhos — este modo roda sob automacao, entao pedir input aqui travaria o
        # chamador, que alias nem tem o valor novo (ele veio na resposta).
        # PSObject.Properties porque StrictMode derruba acesso a propriedade ausente.
        $newRefresh = $response.PSObject.Properties['refresh_token']
        if ($record.authMode -eq 'refresh-token' -and $newRefresh -and $newRefresh.Value -and $newRefresh.Value -ne $plain) {
            $rotatedSecure = Get-SecureStringFromText -Value $newRefresh.Value
            $record.secret = ($rotatedSecure | ConvertFrom-SecureString)
            $record | ConvertTo-Json | Set-Content -LiteralPath $secretPath -Encoding UTF8
            Write-Verbose 'refresh_token rotacionado e regravado.'
        }

        # Unica saida do modo token: o access token. Nada de expiry, user id ou refresh.
        Write-Output $response.access_token
    }

    'clear' {
        if (Test-Path -LiteralPath $secretPath) {
            Remove-Item -LiteralPath $secretPath -Force
            Write-Output "Credencial de '$Ref' removida."
        }
        else {
            Write-Output "Nada a remover para '$Ref'."
        }
    }
}
