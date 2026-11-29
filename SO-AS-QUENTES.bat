@echo off
chcp 65001 >nul
title Só as Quentes 🔥
cd /d "%~dp0programa-pc"
where node >nul 2>nul
if errorlevel 1 goto semnode
if exist node_modules\baileys goto abrir
echo.
echo  Primeira vez: instalando o Só as Quentes (1 ou 2 minutos)...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 goto erro
:abrir
node enviar.mjs --app
pause
exit /b
:semnode
echo.
echo  Falta instalar o Node.js (só uma vez).
echo  Vou abrir o site: baixe a versao LTS, instale e abra este arquivo de novo.
start https://nodejs.org/pt
pause
exit /b
:erro
echo.
echo  Deu erro na instalacao. Confira a internet e abra este arquivo de novo.
pause
