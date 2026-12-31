#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
# Prende la entrada remota (solo lectura), la publica con Tailscale Funnel y da el código de vinculación.
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Falta Node.js 20 o más nuevo: https://nodejs.org"; exit 1; }
echo "Esto le da a tu Claude una dirección pública de SOLO LECTURA a todo tu BeeDocs."
read -r -p "Escribe SI para abrirla: " r
[ "$r" = "SI" ] || { echo "No abrí nada."; exit 0; }
node mcp-remoto.js & puerta=$!
trap 'kill $puerta 2>/dev/null || true' EXIT
sleep 2
kill -0 $puerta 2>/dev/null || exit 1
node mcp-remoto.js abrir
node mcp-remoto.js vincular
echo "Ctrl+C apaga la entrada. Para quitar también la dirección pública: node mcp-remoto.js cerrar"
wait $puerta
