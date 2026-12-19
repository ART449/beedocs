#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
cd "$(dirname "$0")"
echo "BeeDocs en http://127.0.0.1:${BEEDOCS_PUERTO:-3880}  (Ctrl+C para parar)"
exec node server.js
