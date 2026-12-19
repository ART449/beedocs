# 🐝 BeeDocs

<!-- © 2026 iArtLabs / Javier Arturo Torres Casillas -->

**Tu propio Notion.** Páginas en Markdown, editor de bloques en el navegador, tabla tipo base de datos, grafo de enlaces, búsqueda, recibos y una IA local. Todo en tu máquina. Cero dependencias: solo Node 20+.

Gratis para uso personal.

## Qué trae

- Páginas en Markdown con frontmatter en `datos/paginas/*.md` (las editas en VS Code y las versionas en Git/Gitea).
- Editor de bloques: texto, títulos, listas, tareas, cita, tabla editable, código, separador y bloque `colmena-ui` (tarjetas, checklist, estado, tabla de datos, triage).
- Menú `/`, atajos markdown y arrastrar para reordenar.
- Propiedades por página: categoría, estado, dueño, fecha y las que agregues.
- Vista tabla con filtro y orden.
- Enlaces `[[slug]]`, retroenlaces y grafo.
- Búsqueda BM25.
- Recibos encadenados con sha256. Cada cambio deja recibo. El recibo manda, no la nota.
- IA local que contesta con tus páginas vía Ollama.
- Aviso opcional al bus INBEEBOX.
- Token opcional para escribir.

## Arranque en 1 minuto

Necesitas Node 20 o más nuevo: https://nodejs.org

**Linux / macOS / Termux**

```bash
./instalar.sh
./arrancar.sh
```

**Windows**

Doble clic en `instalar.bat` y luego en `arrancar.bat`.

Abre http://127.0.0.1:3880

La primera vez se siembran páginas de ejemplo. No se instala nada fuera de la carpeta del repo.

## Instalar sin Node (ejecutables y APK)

Los binarios no van en git: se arman con `empaque/construir.sh` (Linux/macOS) o `empaque\construir.bat` (Windows) y salen en `dist/`.

| Sistema | Archivo | Cómo se usa |
|---|---|---|
| Windows x64 | `beedocs-win-x64.exe` | Doble clic. Si SmartScreen avisa: "Más información → Ejecutar de todas formas" (no está firmado). |
| Linux x64 | `beedocs-linux-x64` | `chmod +x beedocs-linux-x64 && ./beedocs-linux-x64` |
| macOS Intel | `beedocs-macos-x64` | `chmod +x beedocs-macos-x64 && ./beedocs-macos-x64`. **Va sin firmar**: Gatekeeper pedirá permiso (clic derecho → Abrir, o Ajustes → Privacidad y seguridad → "Abrir de todos modos"; o `xattr -d com.apple.quarantine <archivo>`). |
| macOS Apple Silicon | `beedocs-macos-arm64` | Igual, pero además el arm64 exige firma ad-hoc: `codesign --sign - beedocs-macos-arm64` (una vez, en el Mac). |
| Android | `BeeDocs-android.apk` | Copia la APK al celular y ábrela (permite "instalar apps desconocidas"). Es un visor: en ⋮ → Servidor pon la dirección de un BeeDocs corriendo (por defecto `http://127.0.0.1:3880`; la de Necua por Tailscale, `http://100.x.y.z:3880`). |

Al arrancar, el ejecutable abre el navegador solo (apágalo con `BEEDOCS_NO_NAVEGADOR=1`). Tus datos quedan en la carpeta **`BeeDocs-datos`** junto al ejecutable (o donde diga `BEEDOCS_DATOS`). Las demás variables funcionan igual.

Armar tú mismo: `empaque/construir.sh escritorio` (usa `npx @yao-pkg/pkg` solo como herramienta de build, no es dependencia) y `empaque/construir.sh android` (necesita JDK 17+, Android SDK con `platforms/android-35` y `gradle` 8.11+). En Windows, pon `BEEDOCS_BUILD=D:\BeeDocs-build` antes para que cachés y temporales no caigan en C:.

## Variables

| Variable | Default | Para qué |
|---|---|---|
| `BEEDOCS_PUERTO` | `3880` | Puerto |
| `BEEDOCS_HOST` | `127.0.0.1` | Interfaz. Solo local por default |
| `BEEDOCS_DATOS` | `./datos` | Carpeta de datos |
| `BEEDOCS_TOKEN` | vacío | Si lo pones, escribir pide token |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama para la IA |
| `BEEDOCS_MODELO` | `qwen2.5:7b` | Modelo de Ollama |
| `INBEEBOX_URL` | vacío | Si lo pones, avisa cambios al bus |
| `INBEEBOX_CANAL` | `ops` | Canal del aviso |
| `INBEEBOX_SENDER` | `BEEDOCS` | Quién firma el aviso |
| `INBEEBOX_KEY` | vacío | Llave (header `X-Agent-Key`) |

## Estructura

```
beedocs/
├── server.js        servidor HTTP (Node, sin dependencias)
├── lib/             almacén de páginas, búsqueda BM25, recibos
├── public/          interfaz: editor de bloques, widgets colmena-ui
├── paginas/         páginas de ejemplo (se siembran la primera vez)
├── tests/           pruebas
├── datos/           TUS datos (no se suben a Git)
├── instalar.sh / instalar.bat
├── arrancar.sh / arrancar.bat
├── MANUAL.md  MANIFIESTO.md  NOTICE.md
└── LICENSE  COMMERCIAL.md  PROMESA.md
```

## Guía

- Cómo se usa: [MANUAL.md](MANUAL.md)
- Por qué existe: [MANIFIESTO.md](MANIFIESTO.md)
- De dónde salió cada pieza: [NOTICE.md](NOTICE.md)

## Licencia

Gratis para uso personal, homelab y escuelas. Licencia: PolyForm Noncommercial 1.0.0.

- Texto legal: [LICENSE](LICENSE)
- Uso comercial, gobierno y ONG: [COMMERCIAL.md](COMMERCIAL.md)
- Lo que prometemos: [PROMESA.md](PROMESA.md)

© 2026 iArtLabs / Javier Arturo Torres Casillas
