@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
rem Prende la entrada remota (solo lectura), la publica con Tailscale Funnel y da el codigo de vinculacion.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js 20 o mas nuevo. Instalalo desde https://nodejs.org
  pause
  exit /b 1
)
echo Esto le da a tu Claude una direccion publica de SOLO LECTURA a todo tu BeeDocs.
set "R="
set /p R=Escribe SI para abrirla: 
if /i not "%R%"=="SI" (
  echo No abri nada.
  pause
  exit /b 0
)
start "BeeDocs para Claude - no cierres esta ventana" cmd /k node mcp-remoto.js
timeout /t 3 /nobreak >nul
node mcp-remoto.js abrir
if errorlevel 1 (
  pause
  exit /b 1
)
node mcp-remoto.js vincular
pause
