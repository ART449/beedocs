@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
rem BeeDocs con la TERMINAL y el LABORATORIO prendidos. Solo en esta maquina (127.0.0.1).
rem Cada comando deja recibo. Para entrar desde otra maquina hace falta BEEDOCS_TOKEN.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js 20 o mas nuevo. Instalalo desde https://nodejs.org
  pause
  exit /b 1
)
if not exist datos\paginas mkdir datos\paginas
set BEEDOCS_TERMINAL=1
echo BeeDocs con terminal en http://127.0.0.1:3880  (cierra esta ventana para parar)
start "" http://127.0.0.1:3880/#/laboratorio
node server.js
pause
