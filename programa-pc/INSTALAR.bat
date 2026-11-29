@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Só as Quentes - Instalar
where node >/dev/null 2>nul
if errorlevel 1 (
  echo.
  echo  Falta o Node.js. Vou abrir o site: baixe a versao LTS, instale e rode este arquivo de novo.
  start https://nodejs.org/pt
  pause
  exit /b
)
echo  Instalando o Só as Quentes (pode levar 1 ou 2 minutos)...
call npm install --no-audit --no-fund
echo.
echo  Pronto! Agora use o ESCUTAR.bat (pelo celular) ou arraste um video no ENVIAR.bat.
pause
