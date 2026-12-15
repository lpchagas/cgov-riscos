# ==============================================================================
# VERIFICAR-MAQUINA.PS1 — "O que falta neste computador para a homologação?"
# ==============================================================================
# Este script SÓ LÊ informações: não instala nada, não altera nada, não envia
# nada para fora. Ele faz perguntas ao Windows e à rede e mostra as respostas.
#
# Para que serve: antes de instalar, descobrir (1) se você pode instalar
# programas, (2) se o computador alcança os sites de que precisamos (npm, GitHub
# e nodejs.org) e (3) o que já está instalado. O resultado diz qual caminho do
# guia seguir (Caminho A ou Caminho B).
#
# Como rodar (no PowerShell, na pasta onde o arquivo está):
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\verificar-maquina.ps1
# O trecho "-ExecutionPolicy Bypass" vale SÓ para esta execução. Ele não muda
# nenhuma configuração do computador. Sem ele, o Windows costuma recusar scripts.
#
# Compatível com o PowerShell 5.1, que já vem no Windows 10 e 11.
# ==============================================================================

$ErrorActionPreference = 'Continue'

# Contadores para o resumo final.
$script:falhas = 0
$script:avisos = 0

# Escreve uma linha colorida: [OK] verde, [AVISO] amarelo, [FALHA] vermelho.
function Mostrar([string]$estado, [string]$nome, [string]$mensagem) {
    $cor = 'Green'
    if ($estado -eq 'AVISO') { $cor = 'Yellow'; $script:avisos++ }
    if ($estado -eq 'FALHA') { $cor = 'Red'; $script:falhas++ }
    Write-Host ("[{0}] {1}: {2}" -f $estado, $nome, $mensagem) -ForegroundColor $cor
}

# Lê a versão de um programa (ex.: "v24.24.0" vira 24.24.0). Devolve $null se o
# programa não existe ou não respondeu.
function LerVersao([string]$comando, [string]$argumento) {
    $achou = Get-Command $comando -ErrorAction SilentlyContinue
    if (-not $achou) { return $null }
    try {
        $saida = & $comando $argumento 2>&1 | Out-String
        if ($saida -match '(\d+)\.(\d+)\.(\d+)') { return [version]("{0}.{1}.{2}" -f $Matches[1], $Matches[2], $Matches[3]) }
    } catch { }
    return $null
}

# Tenta abrir um endereço da internet e diz se funcionou. Usa as credenciais do
# Windows no proxy da instituição, que é o que o navegador (Edge) também faz.
function TestarSite([string]$nome, [string]$url) {
    try {
        [System.Net.WebRequest]::DefaultWebProxy.Credentials = [System.Net.CredentialCache]::DefaultNetworkCredentials
    } catch { }
    try {
        $resposta = Invoke-WebRequest -Uri $url -UseBasicParsing -Method Head -TimeoutSec 20 -ErrorAction Stop
        Mostrar 'OK' $nome ("responde (código {0})" -f $resposta.StatusCode)
    } catch {
        $codigo = $null
        if ($_.Exception.Response) { $codigo = [int]$_.Exception.Response.StatusCode }
        if ($codigo -ge 300 -and $codigo -lt 500) {
            # 3xx e 4xx significam que o site RESPONDEU (só não gostou do pedido): a rede está livre.
            Mostrar 'OK' $nome ("responde (código {0})" -f $codigo)
        } else {
            Mostrar 'FALHA' $nome ("não alcançado: " + $_.Exception.Message)
        }
    }
}

Write-Host ""
Write-Host "=== Verificação do computador para a homologação do RADAR ===" -ForegroundColor Cyan
Write-Host ("Data e hora: {0}" -f (Get-Date -Format 'dd/MM/yyyy HH:mm'))
Write-Host ("Computador: {0}   Usuário: {1}" -f $env:COMPUTERNAME, $env:USERNAME)
Write-Host ""

# ------------------------------------------------------------------------------
# 1. Windows
# ------------------------------------------------------------------------------
Write-Host "--- 1. Windows ---" -ForegroundColor Cyan
try {
    $sistema = (Get-CimInstance Win32_OperatingSystem -ErrorAction Stop)
    Mostrar 'OK' 'Windows' ("{0} (versão {1})" -f $sistema.Caption, $sistema.Version)
} catch {
    Mostrar 'AVISO' 'Windows' 'não consegui ler a versão (isso não impede nada).'
}

# ------------------------------------------------------------------------------
# 2. Você pode instalar programas?
# ------------------------------------------------------------------------------
# "S-1-5-32-544" é o código fixo do grupo "Administradores" do Windows. Se o seu
# usuário aparece nesse grupo, o Windows vai pedir só um "Sim" ao instalar.
# Atenção: a janela atual pode não estar "elevada" (aberta como administrador);
# o que importa aqui é pertencer ao grupo.
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "--- 2. Permissão para instalar programas ---" -ForegroundColor Cyan
$grupos = (whoami /groups) 2>&1 | Out-String
if ($grupos -match 'S-1-5-32-544') {
    Mostrar 'OK' 'Administrador' 'seu usuário está no grupo Administradores: pode seguir o CAMINHO A (instaladores).'
} else {
    Mostrar 'AVISO' 'Administrador' 'seu usuário NÃO está no grupo Administradores: siga o CAMINHO B (programas portáteis) ou peça a instalação à CGTI.'
}

# ------------------------------------------------------------------------------
# 3. O que já está instalado
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "--- 3. Programas já instalados ---" -ForegroundColor Cyan
$node = LerVersao 'node' '--version'
if ($null -eq $node) {
    Mostrar 'AVISO' 'Node.js' 'não encontrado (será instalado no guia).'
} elseif ($node.Major -ge 22) {
    Mostrar 'OK' 'Node.js' ("versão {0} (o projeto pede 22 ou mais; recomendada 24)" -f $node)
} else {
    Mostrar 'FALHA' 'Node.js' ("versão {0} é antiga: o projeto pede 22 ou mais." -f $node)
}

$npm = LerVersao 'npm.cmd' '--version'
if ($null -eq $npm) { Mostrar 'AVISO' 'npm' 'não encontrado (vem junto com o Node.js).' }
else { Mostrar 'OK' 'npm' ("versão {0}" -f $npm) }

$git = LerVersao 'git' '--version'
if ($null -eq $git) { Mostrar 'AVISO' 'Git' 'não encontrado (opcional: sem ele, baixe o projeto em ZIP).' }
else { Mostrar 'OK' 'Git' ("versão {0}" -f $git) }

# ------------------------------------------------------------------------------
# 4. A rede alcança o que precisamos?
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "--- 4. Acesso à internet (pode levar até 1 minuto) ---" -ForegroundColor Cyan
TestarSite 'npm (pacotes do projeto)' 'https://registry.npmjs.org/vue'
TestarSite 'GitHub (código do projeto)' 'https://github.com/lpchagas/cgov-riscos'
TestarSite 'nodejs.org (instalador do Node)' 'https://nodejs.org/dist/latest-v24.x/'

# ------------------------------------------------------------------------------
# 5. A porta 5173 está livre?
# ------------------------------------------------------------------------------
# O servidor de demonstração do projeto usa a porta 5173. Se outro programa já
# estiver nela, o roteiro abriria o programa errado.
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "--- 5. Porta 5173 ---" -ForegroundColor Cyan
$ocupada = $null
try { $ocupada = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction Stop } catch { }
if ($ocupada) { Mostrar 'FALHA' 'Porta 5173' 'já está em uso por outro programa. Feche-o ou reinicie o computador.' }
else { Mostrar 'OK' 'Porta 5173' 'livre.' }

# ------------------------------------------------------------------------------
# 6. Onde está esta pasta?
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "--- 6. Pasta do projeto ---" -ForegroundColor Cyan
$pasta = (Get-Location).Path
if ($pasta -match 'OneDrive|Google Drive|Meu Drive|My Drive') {
    Mostrar 'AVISO' 'Pasta' "está dentro de uma pasta sincronizada na nuvem ($pasta). Isso deixa o npm muito lento e pode quebrar. Use C:\radar."
} elseif ($pasta.Length -gt 60) {
    Mostrar 'AVISO' 'Pasta' "caminho muito longo ($pasta). Prefira C:\radar."
} else {
    Mostrar 'OK' 'Pasta' $pasta
}

# ------------------------------------------------------------------------------
# Resumo
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "=== Resumo ===" -ForegroundColor Cyan
Write-Host ("Falhas: {0}   Avisos: {1}" -f $script:falhas, $script:avisos)
Write-Host "Tire uma foto ou copie este texto e leve para o Claude: ele diz qual caminho do guia seguir."
if ($script:falhas -gt 0) { exit 1 } else { exit 0 }
