#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
# Instalador de un clic de BeeDocs (Linux / macOS / Termux).
# No instala nada fuera de esta carpeta.
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Falta Node.js 20 o más nuevo. Instálalo desde https://nodejs.org y vuelve a correr ./instalar.sh"
  exit 1
fi
MAYOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$MAYOR" -lt 20 ]; then
  echo "Tienes Node $(node -v). Hace falta 20 o más nuevo: https://nodejs.org"
  exit 1
fi

mkdir -p datos/paginas

cat > arrancar.sh <<'EOF'
#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
cd "$(dirname "$0")"
echo "BeeDocs en http://127.0.0.1:${BEEDOCS_PUERTO:-3880}  (Ctrl+C para parar)"
exec node server.js
EOF
chmod +x arrancar.sh instalar.sh

echo "Listo. Node $(node -v). Para arrancar: ./arrancar.sh"
