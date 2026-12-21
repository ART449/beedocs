#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
# BeeDocs con la TERMINAL y el LABORATORIO prendidos. Cada comando deja recibo.
# Desde otra máquina hace falta BEEDOCS_TOKEN.
cd "$(dirname "$0")"
echo "BeeDocs con terminal en http://127.0.0.1:${BEEDOCS_PUERTO:-3880}  (Ctrl+C para parar)"
BEEDOCS_TERMINAL=1 exec node server.js
