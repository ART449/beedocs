# Manual de BeeDocs

<!-- © 2026 iArtLabs / Javier Arturo Torres Casillas -->

## 1. Arrancar

Linux/macOS/Termux: `./instalar.sh` y luego `./arrancar.sh`.
Windows: doble clic en `instalar.bat` y luego `arrancar.bat`.
Abre http://127.0.0.1:3880

## 2. Crear una página

1. Botón **＋** junto a "Páginas" en la barra lateral.
2. Escribe el título y elige un icono (el cuadrito junto al título).
3. Escribe abajo. Se guarda solo.

## 3. Menú "/"

En un párrafo vacío escribe `/`. Sale el menú de bloques. Muévete con ↑ ↓, Enter elige, Esc cierra.

Bloques: Texto, Título 1/2/3, Lista, Lista numerada, Tarea, Cita, Tabla, Código, Bloque Colmena, Separador.

## 4. Atajos

Escribe esto al inicio de un párrafo vacío (con el espacio):

| Escribes | Sale |
|---|---|
| `# ` | Título 1 |
| `## ` | Título 2 |
| `### ` | Título 3 |
| `- ` | Lista |
| `1. ` | Lista numerada |
| `[] ` | Tarea |
| `> ` | Cita |

Para reordenar, arrastra el bloque.

## 5. Tablas

Bloque **Tabla** desde `/`. Las celdas se editan directo. En el archivo `.md` queda como tabla Markdown normal.

## 6. Bloque Colmena

Bloque **Bloque Colmena** desde `/`. Escribe JSON y se dibuja. Tipos: `card`, `checklist`, `status_panel`, `logs_panel`, `data_table`, `cognitive_triage`, `text`.

Ejemplo:

```json
{"component":{"type":"status_panel","title":"Estado del cluster","items":[
  {"label":"INBEEBOX","status":"done","detail":"bus arriba"},
  {"label":"GitBee","status":"warning","detail":"revisar Necua"}
]}}
```

En el archivo `.md` es un bloque con la etiqueta `colmena-ui`. Si el JSON está mal, el bloque muestra el error.

## 7. Propiedades

Debajo del título: categoría, estado, dueño y fecha. Con **＋ Agregar propiedad** creas otras (ej. `prioridad`). Van en el frontmatter del `.md`.

## 8. Vista tabla

**▦ Vista tabla** en la barra lateral: todas las páginas como base de datos. Filtras por categoría y por texto.

## 9. Enlaces y grafo

Escribe `[[slug]]` para enlazar a otra página. Al final de cada página salen los retroenlaces. **◎ Grafo** muestra cómo se conectan.

## 10. Búsqueda

Cuadro de arriba, o Ctrl+K.

## 11. Recibos

**🧾 Recibos**: cada cambio (crear, editar, borrar) deja un recibo con fecha, quién, hash del contenido y hash del recibo anterior. La pantalla indica si la cadena está íntegra. Antes de decir que algo no se hizo, checa el recibo.

## 12. IA local

**🐝 Preguntar a la IA**. Necesita Ollama corriendo (`OLLAMA_URL`, modelo `BEEDOCS_MODELO`). Contesta con tus páginas. Si Ollama no está, no contesta.

## 13. Token

Para que solo quien tenga el token pueda escribir, arranca con `BEEDOCS_TOKEN`:

```bash
BEEDOCS_TOKEN=mi-token ./arrancar.sh
```

En Windows: `set BEEDOCS_TOKEN=mi-token` antes de `arrancar.bat`. El navegador te lo pide al guardar. Si abres BeeDocs a la red (`BEEDOCS_HOST=0.0.0.0`), usa token.

## 14. Editar en VS Code

Tus páginas están en `datos/paginas/*.md`. Ábrelas en VS Code. El formato:

```
---
titulo: Mi página
icono: 📄
categoria: general
estado: activa
---
Texto en Markdown.
```

El nombre del archivo es el slug (minúsculas con guiones).

## 15. Respaldar con git a GitBee

`datos/` está en `.gitignore` del repo de código. Para respaldar tus páginas, haz un repo aparte dentro de `datos/`:

```bash
cd datos
git init
git add .
git commit -m "respaldo"
git remote add origin <URL de tu repo en GitBee>
git push -u origin HEAD
```

Que el repo sea privado.

## 16. Instalar sin Node: ejecutables y APK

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

