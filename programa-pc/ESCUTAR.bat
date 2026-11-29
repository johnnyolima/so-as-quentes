@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Só as Quentes - Esperando videos do celular
if not exist node_modules call INSTALAR.bat
node enviar.mjs --escutar
pause
