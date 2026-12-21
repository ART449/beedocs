@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
rem Instalador de un clic de BeeDocs. No instala nada fuera de esta carpeta.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js 20 o mas nuevo. Instalalo desde https://nodejs.org y vuelve a abrir instalar.bat
  pause
  exit /b 1
)
for /f %%v in ('node -p "process.versions.node.split(String.fromCharCode(46))[0]"') do set MAYOR=%%v
if %MAYOR% LSS 20 (
  echo Tu Node es muy viejo. Hace falta 20 o mas nuevo: https://nodejs.org
  pause
  exit /b 1
)
if not exist datos\paginas mkdir datos\paginas
echo Listo. Para arrancar abre arrancar.bat  (con terminal y laboratorio: arrancar-terminal.bat)
pause
