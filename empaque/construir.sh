#!/usr/bin/env bash
# © 2026 iArtLabs / Javier Arturo Torres Casillas
# Empaca BeeDocs: ejecutables de escritorio (pkg) y, si hay SDK, la APK.
# Uso: empaque/construir.sh [escritorio|android|todo]   (por defecto: escritorio)
# Variables: BEEDOCS_BUILD (carpeta de cachés, default ./build), BEEDOCS_NODO (default node22)
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"
BUILD="${BEEDOCS_BUILD:-$RAIZ/build}"
NODO="${BEEDOCS_NODO:-node22}"   # node22 trae binarios base ya compilados; node20 obliga a compilar Node
export PKG_CACHE_PATH="$BUILD/pkg-cache" npm_config_cache="$BUILD/npm-cache"
mkdir -p "$PKG_CACHE_PATH" "$npm_config_cache" dist
QUE="${1:-escritorio}"

escritorio() {
  OLLAMA_URL=http://127.0.0.1:9 npm test   # sin tocar tu Ollama real
  npm install --prefix "$BUILD/herramientas" --no-save --no-package-lock --silent @yao-pkg/pkg   # solo herramienta de build
  "$BUILD/herramientas/node_modules/.bin/pkg" . -t "$NODO-linux-x64,$NODO-win-x64,$NODO-macos-x64,$NODO-macos-arm64" --no-bytecode --public --out-path dist
  echo "Listo: dist/ (macOS va sin firmar: ver MANUAL.md)"
}

android() {
  export GRADLE_USER_HOME="$BUILD/gradle-home"
  : "${ANDROID_HOME:=${ANDROID_SDK_ROOT:-}}"
  [ -n "$ANDROID_HOME" ] || { echo "Falta ANDROID_HOME (SDK con platforms/android-35 y build-tools)"; exit 1; }
  command -v gradle >/dev/null || { echo "Falta gradle 8.11+ en el PATH (y JDK 17+)"; exit 1; }
  printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties
  (cd android && gradle --no-daemon assembleDebug)
  cp android/app/build/outputs/apk/debug/app-debug.apk dist/BeeDocs-android.apk
  echo "Listo: dist/BeeDocs-android.apk"
}

case "$QUE" in
  escritorio) escritorio ;;
  android) android ;;
  todo) escritorio; android ;;
  *) echo "Uso: $0 [escritorio|android|todo]"; exit 2 ;;
esac
