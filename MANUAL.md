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

Para escuchar en Tailscale y además local en la misma máquina: `BEEDOCS_HOST=<tu IP de Tailscale>` y `BEEDOCS_HOST_EXTRA=127.0.0.1`.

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


## 17. IA: escoger modelo (local o nube)

Vista **🐝 Preguntar a la IA**, arriba:

1. **Proveedor**: Ollama (local), Gemini, OpenAI compatible (sirve para DeepSeek, OpenRouter, Groq, LM Studio: cambias `base_url`) o Anthropic.
2. **Llave** (solo nube): pégala y dale **Guardar**. Se guarda en `datos/ia-llaves.json` (permisos 0600) y no se vuelve a enseñar: el campo dice "guardada". Si prefieres, usa las variables `GEMINI_API_KEY`, `OPENAI_API_KEY` o `ANTHROPIC_API_KEY` (mandan sobre el archivo).
3. **Modelo**: la lista sale en vivo del proveedor (botón ↻). En la nube no hay modelo por default: escoges uno y **Guardar**.

Siempre ves una de estas dos leyendas:

- **Ojo:** la IA en la nube suele ser más rápida y puede ser más eficiente, pero tus páginas salen a Internet hacia el proveedor que escojas (Gemini, OpenAI, Anthropic, DeepSeek…).
- **IA local:** tus datos se quedan en tu máquina. No sale nada a Internet ni a ninguna empresa externa — ni siquiera a iArtLabs.

Es cierto en el código: con Ollama la única llamada es a `OLLAMA_URL`. Si la nube falla (sin llave, 401, cuota, red) ves el error tal cual; BeeDocs **no** se cambia solo a otro proveedor.

## 18. Agente (como la IA de Notion)

En la vista IA elige **Agente (puede editar páginas y hablar a INBEEBOX)**. Le pides cosas y actúa con herramientas, máximo 6 pasos por mensaje:

`buscar`, `leer_pagina`, `listar_paginas`, `crear_pagina`, `editar_pagina`, `agregar_a_pagina`, `enlaces`, `proponer_comando` y, si `INBEEBOX_URL` está puesto, `inbeebox_canales`, `inbeebox_leer`, `inbeebox_enviar` (así le encarga trabajo a Memo, BeeCode y las demás sillas).

- **No puede borrar páginas.** Borrar lo haces tú a mano.
- **No corre comandos.** Puede proponer uno; sale un botón **Correr en terminal** y solo corre si le das clic.
- Cada paso se ve como mini recibo plegable. Todo lo que escribe deja recibo con `quien: ia:<proveedor>/<modelo>`.
- Funciona con cualquier modelo, hasta un qwen 7B: el protocolo es JSON en texto.

La mascota **CyberBee × OctoHype** vive junto al chat y se mueve con lo que hace la IA: trabaja, revisa, celebra, avisa error o espera tu clic.

## 19. Terminal

Vista **⌨ Terminal**. Ejecuta comandos con salida en vivo (no es una TTY completa: nada interactivo tipo `vim`).

- **Apagada por default.** Se prende arrancando con `BEEDOCS_TERMINAL=1`.
- Si BeeDocs escucha fuera de `127.0.0.1`/`localhost`, además exige `BEEDOCS_TOKEN`.
- Cada comando deja recibo (`terminal`: comando, carpeta, código de salida, quién).
- Timeout de 10 min (`BEEDOCS_TERMINAL_TIMEOUT`, en segundos). Guarda máximo 1 MB de salida por proceso.
- ↑ ↓ recorren el historial. **Matar** termina el proceso.

## 20. Agenda: calendario, BZZ y tareas programadas

Vista **📅 Agenda**. Ves el mes (‹ Hoy ›) y abajo la semana. Arriba dice la zona horaria del servidor (las horas son las del servidor).

- Salen las páginas que tengan la propiedad `fecha` (`YYYY-MM-DD` o `YYYY-MM-DDTHH:MM`). Clic y se abren.
- **Clic en un día** para programar: título, día, hora y tipo:
  - **📝 Nota**: solo se ve en el calendario.
  - **⏰ Recordatorio**: a la hora sale un aviso en BeeDocs (el globito rojo junto a "Agenda") y, si hay INBEEBOX, también al bus.
  - **🐝 BZZ**: manda al bus INBEEBOX (`POST /channels/<canal>/messages`, firmado con `INBEEBOX_SENDER` y `X-Agent-Key`). Plantillas: **BZZ** (despertar) y **bzZzZzZZ** (quiet: déjenme respirar), o texto libre. Canal default `ops`.
  - **🤖 Tarea de IA**: a la hora corre el agente con tu prompt y apunta el resultado en la página **agenda-bitacora** (con recibo).
- Repetir: una vez, diario, días de semana (L–V), semanal (escoges el día) o mensual (escoges el día; si el mes es corto cae al último).
- **Arrastra** una página o un evento a otro día para moverlo (la hora se queda). Deja recibo.
- Clic en un evento: lo editas, lo borras o le das **Probar ahorita**.

El servidor revisa cada 30 s. Si estuvo apagado, al arrancar corre **una vez** lo que se venció en las últimas 24 h (marcado "tarde") y lo más viejo solo lo marca "perdido": no hay ráfagas. Sin `INBEEBOX_URL`, un BZZ falla con el error guardado en el evento (lo ves en el aviso), no en silencio. Cada disparo deja recibo `agenda` con el resultado o el error.

El agente también programa: "mañana a las 9 despierta a la Colmena" usa su herramienta `programar`. No puede borrar eventos.
