@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js 20 o mas nuevo. Instalalo desde https://nodejs.org
  pause
  exit /b 1
)
if not exist datos\paginas mkdir datos\paginas
echo BeeDocs en http://127.0.0.1:3880  (cierra esta ventana para parar)
start "" http://127.0.0.1:3880
node server.js
pause
