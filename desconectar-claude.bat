@echo off
rem (c) 2026 iArtLabs / Javier Arturo Torres Casillas
rem Quita la direccion publica y desvincula a Claude.
cd /d "%~dp0"
node mcp-remoto.js cerrar
pause
