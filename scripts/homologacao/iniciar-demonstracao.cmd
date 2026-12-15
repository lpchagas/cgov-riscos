@echo off
rem ============================================================================
rem INICIAR-DEMONSTRACAO.CMD - liga o RADAR em MODO DEMONSTRACAO para a homologacao
rem ============================================================================
rem Basta dar DOIS CLIQUES neste arquivo (ou rodar no Prompt de Comando).
rem
rem O que ele faz, em ordem:
rem   1. Entra na pasta do projeto (duas pastas acima de onde este arquivo esta).
rem   2. Procura o Node.js; se nao estiver no PATH, tenta a pasta dos programas
rem      portateis (%USERPROFILE%\radar-ferramentas), usada no CAMINHO B do guia.
rem   3. Instala as dependencias do projeto, so se a pasta node_modules nao existir.
rem   4. Abre o navegador em http://localhost:5173 daqui a poucos segundos.
rem   5. Liga o servidor de desenvolvimento (npm run dev). A janela fica aberta:
rem      NAO a feche durante os testes. Para desligar, aperte Ctrl+C.
rem
rem Modo demonstracao = sem banco, sem login, so dados ficticios. Nenhum dado sai
rem deste computador.
rem ============================================================================
chcp 65001 >nul
title RADAR - demonstracao (nao feche esta janela)

rem %~dp0 = pasta deste arquivo. "\..\.." sobe duas pastas ate a raiz do projeto.
cd /d "%~dp0\..\.."
echo Pasta do projeto: %CD%
echo.

rem --- 2. Node.js: no PATH ou na pasta portatil -------------------------------
rem (Sem blocos entre parenteses: um caminho como "C:\Users\Joao (CGOV)" quebraria o bloco.)
where node >nul 2>nul
if not errorlevel 1 goto node_ok
if not exist "%USERPROFILE%\radar-ferramentas\node\node.exe" goto node_falta
set "PATH=%USERPROFILE%\radar-ferramentas\node;%PATH%"
echo Usando o Node.js portatil da pasta radar-ferramentas.
goto node_ok

:node_falta
echo [ERRO] O Node.js nao foi encontrado. Siga a Etapa 3 do guia
echo        docs\02-arquitetura-cgti\guia-maquina-homologacao-cgov.md
pause
exit /b 1

:node_ok
echo Node.js versao:
node --version
echo.

rem --- 3. Dependencias --------------------------------------------------------
rem --ignore-scripts: nao deixa o npm rodar programas de instalacao extras (o
rem Supabase CLI tentaria baixar um arquivo do GitHub). Na demonstracao nao precisa.
if not exist "node_modules" (
  echo Instalando as dependencias pela primeira vez ^(pode levar alguns minutos^)...
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [ERRO] A instalacao falhou. Veja a secao "Erros comuns" do guia.
    pause
    exit /b 1
  )
)

rem --- 4. Navegador, depois de 6 segundos (o servidor precisa ligar antes) ----
start "" /b powershell -NoProfile -Command "Start-Sleep -Seconds 6; Start-Process http://localhost:5173"

rem --- 5. Servidor ------------------------------------------------------------
rem --strictPort: se a porta 5173 estiver ocupada, para com erro em vez de trocar
rem de porta em silencio (o navegador abriria o programa errado).
echo Ligando o servidor. Quando aparecer "Local: http://localhost:5173/", esta pronto.
echo Para desligar: Ctrl+C.
echo.
call npm run dev -- --port 5173 --strictPort

echo.
echo O servidor foi desligado.
pause
