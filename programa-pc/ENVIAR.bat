@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Só as Quentes - Enviar figurinha
if not exist node_modules call INSTALAR.bat
node enviar.mjs %*
pause
