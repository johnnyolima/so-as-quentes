@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Só as Quentes - Diagnostico
if not exist node_modules call INSTALAR.bat
set "VIDEO=%~1"
if not "%VIDEO%"=="" goto temvideo
echo  Escolha o video na janela que vai abrir...
for /f "usebackq delims=" %%F in (`powershell -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Title='Escolha o video da figurinha'; $d.Filter='Videos|*.mp4;*.mov;*.webm;*.mkv;*.avi;*.3gp|Todos os arquivos|*.*'; if($d.ShowDialog() -eq 'OK'){$d.FileName}"`) do set "VIDEO=%%F"
if "%VIDEO%"=="" goto semvideo
:temvideo
set "INICIO="
set /p "INICIO=  Comecar em qual segundo? Aperte Enter pra comecar do inicio: "
if "%INICIO%"=="" set "INICIO=0"
node enviar.mjs "%VIDEO%" --inicio %INICIO% --diagnostico
pause
exit /b
:semvideo
echo  Nenhum video escolhido.
pause
