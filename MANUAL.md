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

Para reordenar, arrastra el bloque. En el celular, usa **Subir** y **Bajar** (sección 23).

## 5. Tablas

Bloque **Tabla** desde `/`. Las celdas se editan directo. En el archivo `.md` queda como tabla Markdown normal.

## 6. Bloque Colmena

Bloque **Bloque Colmena** desde `/`. Escribe JSON y se dibuja. Tipos: `card`, `checklist`, `status_panel`, `logs_panel`, `data_table`, `cognitive_triage`, `text`.

Ejemplo:

```json
{"component":{"type":"status_panel","title":"Estado del cluster","items":[
  {"label":"INBEEBOX","status":"done","detail":"bus arriba"},
  {"label":"Respaldo","status":"warning","detail":"revisar servidor"}
]}}
```

En el archivo `.md` es un bloque con la etiqueta `colmena-ui`. Si el JSON está mal, el bloque muestra el error.

## 7. Propiedades

Debajo del título: **categoría, estado, dueño y fecha**. Con **＋ Agregar propiedad** creas otras (ej. `prioridad`). Van en el frontmatter del `.md`. Una propiedad vacía se ve con borde amarillo.

Se llenan solas:

- **Página nueva:** categoría por su nombre (ej. "Brief…" → `comercial`), estado `borrador`, dueño de esta instalación y fecha de hoy. Lo que tú pongas manda.
- **Al arrancar:** BeeDocs revisa todas las páginas y llena SOLO lo que falte (nunca pisa un valor). Categoría por el nombre de la página (`comercial`, `tablero`, `catalogo`, `guia`, `doctrina`, `handoff`, `agenda`, `creativo` o `general`), estado `por revisar`, fecha de creación del archivo. Antes de tocar un archivo lo copia tal cual a `datos/respaldos/propiedades-<fecha>/` y deja recibo `completar`. Se apaga con `BEEDOCS_COMPLETAR=0`.
- **Páginas migradas (Notion y otras):** reconoce `Status`, `Category`, `Owner`, `Created`, `Fecha de creación`, `Responsable`, etc., en el frontmatter o como líneas `Clave: valor` debajo del `# Título`, y las guarda con su nombre fijo.
- **Dueño:** nunca se inventa. En **▦ Vista tabla → Completar propiedades** te lo pregunta una vez, lo guarda en `datos/config.json` y lo pone en las páginas que no lo tengan. También vale `BEEDOCS_DUENO=Art`.

También repara archivos con saltos de línea de Windows (CRLF), BOM o un frontmatter doble (pasaba cuando una versión vieja no leía el CRLF: salían vacías hasta las propiedades que sí estaban).

## 8. Vista tabla

**▦ Vista tabla** en la barra lateral: todas las páginas como base de datos. Filtras por categoría y por texto. Arriba dice cuántas propiedades faltan y trae el botón **Completar propiedades**.

## 9. Enlaces y grafo

Escribe `[[slug]]` para enlazar a otra página. Al final de cada página salen los retroenlaces. **◎ Grafo** muestra cómo se conectan: arrastra una página para mover su racimo, pasa el cursor para ver sus vecinas y usa **Pantalla completa** para verlo en grande (Esc para salir). El botón **🌳 Árbol de tiempo** acomoda ese mismo mapa por fechas (sección 24).

## 10. Búsqueda

Cuadro de arriba, o Ctrl+K.

## 11. Recibos

**🧾 Recibos**: cada cambio (crear, editar, borrar) deja un recibo con fecha, quién, hash del contenido y hash del recibo anterior. La pantalla indica si la cadena está íntegra. Antes de decir que algo no se hizo, checa el recibo.

**Una sola instancia por carpeta de datos.** Si ya hay un BeeDocs usando `datos/`, el segundo no arranca y te dice el PID del primero: dos escribiendo a la vez rompen la cadena. El candado es `datos/instancia.<n>.lock`; si BeeDocs se cerró a la fuerza, el siguiente arranque lo reemplaza solo. Para tener otra instancia aparte usa `BEEDOCS_DATOS=<otra carpeta>`.

## 12. IA local

**🐝 Preguntar a la IA**. Necesita Ollama corriendo (`OLLAMA_URL`, modelo `BEEDOCS_MODELO`). Contesta con tus páginas. Si Ollama no está, no contesta.

## 13. Token

En el menú, **🔑 Poner token** lo guarda en ese dispositivo sin esperar a que te lo pida. Si está mal, te lo dice y lo vuelve a pedir.

Para que solo quien tenga el token pueda escribir, arranca con `BEEDOCS_TOKEN`:

```bash
BEEDOCS_TOKEN=mi-token ./arrancar.sh
```

En Windows: `set BEEDOCS_TOKEN=mi-token` antes de `arrancar.bat`. El navegador te lo pide al guardar.

**Si BeeDocs escucha fuera de tu máquina** (`BEEDOCS_HOST` o `BEEDOCS_HOST_EXTRA` que no sea `127.0.0.1`/`localhost`, por ejemplo `0.0.0.0` o tu IP de Tailscale), **ya no hace falta token: se entra por QR**.

- Desde la computadora donde corre BeeDocs escribes directo, sin que te pida nada.
- Cualquier otro dispositivo (celular, otra compu) puede leer, pero para escribir se conecta una vez: en la computadora abre **Conectar celular** y escanea el código. El código solo se saca desde esa computadora.
- Si pones `BEEDOCS_TOKEN`, todo sigue como antes: escribe quien traiga el token o un dispositivo conectado por QR.
- Si de verdad lo quieres abierto a quien llegue (red de laboratorio aislada), `BEEDOCS_SIN_TOKEN=1`, bajo tu riesgo.
- La terminal no cambia: desde otra máquina sigue pidiendo `BEEDOCS_TOKEN`.

Al arrancar, BeeDocs dice en qué modo quedó en la línea `quién escribe:`. Si lo pones detrás de un proxy (por ejemplo `tailscale serve`), las peticiones que el proxy reenvía cuentan como de fuera.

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
| Android | `BeeDocs-android.apk` | Copia la APK al celular y ábrela (permite "instalar apps desconocidas"). Es un visor: en **Menú → Cambiar servidor** (o Atrás desde la primera página) pon la dirección de un BeeDocs corriendo (por defecto `http://127.0.0.1:3880`; para otra máquina de tu red, usa su dirección). |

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

La cabina separa el estado del proceso de su salida. **Ajustar líneas** alterna el plegado; **Ir al final** vuelve a la última salida si estabas consultando líneas anteriores. **Limpiar salida** solo limpia la vista, no cancela comandos ni borra recibos. **Detener ejecución** conserva el control de interrupción. Si el flujo se corta sin cierre, BeeDocs no lo presenta como un éxito. La apariencia no cambia los requisitos para habilitar la terminal.

Vista **⌨ Terminal**. Ejecuta comandos con salida en vivo (no es una TTY completa: nada interactivo tipo `vim`).

- **Apagada por default.** Se prende con **`arrancar-terminal.bat`** (Windows) o **`./arrancar-terminal.sh`**, o arrancando con `BEEDOCS_TERMINAL=1`.
- Desde la misma máquina (`127.0.0.1`) basta con que esté prendida, aunque BeeDocs escuche también en Tailscale. Desde otra máquina exige `BEEDOCS_TOKEN`. (Antes se bloqueaba también en la misma máquina si `BEEDOCS_HOST` era la IP de Tailscale.)
- Cada comando deja recibo (`terminal`: comando, carpeta, código de salida, quién).
- Timeout de 10 min (`BEEDOCS_TERMINAL_TIMEOUT`, en segundos). Guarda máximo 1 MB de salida por proceso.
- ↑ ↓ recorren el historial. **Detener ejecución** termina el proceso.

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

## 21. Laboratorio: probar y agregar herramientas

BeeDocs es el laboratorio donde se prueba todo lo que vamos construyendo. Vista **🧪 Laboratorio**.

- Cada herramienta es una **carpeta con un `herramienta.json`**. Las que trae BeeDocs viven en `herramientas/` (genéricas, van en el repo). **Las tuyas en `datos/herramientas/<id>/`** (nunca al repo). Si una tuya se llama igual que una de BeeDocs, gana la tuya.
- **▶ Correr** y **✓ Probar** las mandan a la Terminal: necesita la terminal prendida (`arrancar-terminal.bat`), cada corrida deja recibo `terminal` con `quien: laboratorio:<id>:<acción>`.
- **＋ Registrar herramienta** escribe el `herramienta.json` por ti (pide la terminal prendida, deja recibo `herramienta`).
- Si un `herramienta.json` está mal, la tarjeta sale en rojo con el motivo y no corre.

Formato (`herramientas/_plantilla/herramienta.json` es la plantilla):

```json
{
  "nombre": "Pit Stop",
  "descripcion": "Releva al agente cansado por uno nuevo.",
  "icono": "🛠",
  "comando": "python3 pits.py probe",
  "comando_windows": "python pits.py probe",
  "probar": "python3 pits.py --probar",
  "cwd": "herramienta",
  "pagina": "pit-stop",
  "etiquetas": ["agentes"]
}
```

| Campo | Qué es |
|---|---|
| `nombre`, `comando` | Obligatorios |
| `probar` | Comando del botón ✓ Probar (opcional) |
| `comando_windows`, `probar_windows` | Versión para Windows si cambia |
| `cwd` | `raiz` (carpeta de BeeDocs, default), `datos`, `herramienta` (su carpeta) o ruta completa |
| `pagina` | Slug de la página de BeeDocs con su manual |

En los comandos puedes usar `{raiz}`, `{datos}` y `{herramienta}`.

Trae dos de ejemplo: **Pruebas de BeeDocs** (`node --test`) y **Verificar recibos**. En los ejecutables (pkg) las herramientas de BeeDocs no corren porque viven dentro del ejecutable; las tuyas sí.

## 22. Versión pública y paquete Colmena

- Una instalación nueva siembra solo `paginas/`: Inicio, Ejemplo de bloques, Manual rápido, Guía para agentes y Laboratorio. Nada de nadie.
- `BEEDOCS_PAQUETE=colmena` agrega `paginas-colmena/` (Reglas de las sillas de La Colmena) la primera vez.
- Tus páginas, recibos, agenda, llaves, config y herramientas viven en `datos/`, que no sube al repo (`.gitignore`).

## 23. En el celular

Con pantalla chica BeeDocs cambia de forma. Tus páginas son las mismas.

**Barra de abajo** (con el cel de lado, a la izquierda):

| Botón | Qué hace |
|---|---|
| ☰ Menú | Buscador, vistas, tus páginas y el token. Se cierra con ✕ o con Atrás |
| 🔍 Buscar | Abre el menú listo para escribir |
| ＋ Nueva | Página nueva |
| 📅 Agenda | El mes. Con globito rojo si hay avisos |
| IA | Preguntarle a tus páginas. Ahí vive la mascota |

**Editar:** toca un bloque y sale su barra, pegada al teclado:

| Botón | Qué hace |
|---|---|
| ＋ Bloque | Pone un bloque nuevo abajo |
| Aa Tipo | Cambia el tipo sin perder el texto |
| ↑ Subir, ↓ Bajar | Mueve el bloque |
| 🗑 Borrar | Lo quita. Tienes 8 segundos para **Deshacer** |
| ✓ Listo | Termina y regresa la barra de abajo |

- **Propiedades:** van plegadas en un renglón debajo del título. Tócalo para abrirlas.
- **Vista tabla y Recibos:** cada fila sale como tarjeta. Ordena con **Ordenar por**.
- **Agenda:** los puntos dicen qué días tienen algo. Toca un día y abajo sale su lista con **＋ Programar este día**. Para mover un evento, ábrelo y cambia el día.
- **IA:** Enter hace un renglón nuevo; se manda con **Mandar**.
- **Terminal:** la salida llena la pantalla y la caja del comando queda siempre abajo. **↑** trae el comando anterior.
- **Árbol de tiempo:** se entra desde el Grafo. Desliza hacia los lados para avanzar en el tiempo y hacia abajo para ver más páginas.
- **Grafo:** buscar y colores arriba, botones abajo. Toca una página para prender sus vecinas y luego **Abrir página**. Arrástrala para mover su racimo; pellizca para acercar.

BeeDocs solo guarda cuando cambias algo. Leer una página ya no deja recibo.

## 24. Árbol de tiempo

En **◎ Grafo** toca **🌳 Árbol de tiempo**. Es el mismo mapa, acomodado como árbol genealógico: qué nació primero, qué salió de ahí y qué se le fue colgando. **◎ Ver como red** regresa al grafo.

- El tiempo corre de izquierda a derecha, con los meses arriba. Cada página va en su renglón, debajo de la que le dio origen.
- Arriba, en palabras: qué fue lo primero que nació, cuánto tiempo llevas construyendo y cuántas familias y páginas sueltas hay.
- El globito con número (▾ 15) abre o cierra todo lo que salió de esa página. **Abrir todo** y **Cerrar todo** lo hacen de un jalón. Con más de 80 páginas arranca con cada familia abierta solo en su primer piso.
- Toca una página para abrirla.

**Cuándo nació una página.** Se toma el día más viejo entre `creado` y toda propiedad que empiece con `fecha` (`fecha`, `fecha_notion`, `fecha_drive`…). Así una página migrada conserva su día de verdad aunque `creado` sea el de la mudanza. Si no trae ninguna, se usa la fecha del archivo y sale marcada como aproximada (≈, punto hueco).

**De qué salió.** Hay tres fuentes, en este orden:

1. **Lo que tú dices.** Agrégale a la página la propiedad `viene_de` con el slug de la página de la que salió (también vale `[[slug]]`). Eso manda y sale con línea firme.
2. **Lo heredado de la mudanza.** Si la página trae `padre` o una propiedad que termine en `_padre` (`notion_padre`), cuelga de esa página, como colgaba donde vivía antes. Línea delgada.
3. **Lo sugerido por los enlaces.** Si no hay nada de lo anterior: la página más reciente, nacida antes, que ella misma enlaza; y si no enlaza a ninguna más vieja, la más reciente que la enlaza a ella. Línea punteada.

Una sugerencia nunca cuelga una página de otra más nueva. El mismo día (una mudanza trae cientos) va primero la más citada. Para corregir lo heredado o lo sugerido, pon `viene_de`.

La propiedad `origen` no se usa aquí: en las páginas migradas ya dice de dónde vinieron (`notion`, `drive`).

Las **páginas sueltas** (no salieron de otra ni dieron otra) van juntas al final. Si un `viene_de` apunta a una página que no existe, a sí misma o cierra un ciclo, sale un aviso en rojo debajo del árbol y esa página se trata como si no lo tuviera.

Ver el árbol es lectura: no deja recibo.

## 25. La abeja: chat flotante

La abeja de la esquina es el chat de la Colmena. Tócala en cualquier vista y se abre un chat flotante; ✕ o Esc lo cierran. En el celular sale como hoja desde abajo.

- **Ve tu página.** Arriba dice «Viendo: …». Lo que preguntes se contesta con esa página primero y completa, más las otras que coincidan. Por eso entiende «esto», «aquí» o «esta página».
- **Contesta con la misma IA** que «Preguntar a la IA» (la que tengas escogida, local o nube) y te dice de qué páginas salió la respuesta.
- **Le habla a la Colmena.** Si BeeDocs arrancó con `INBEEBOX_URL`, aparece la opción «A la Colmena»: tu mensaje sale al canal de `INBEEBOX_CANAL` (por default `ops`), dice qué página veías y deja recibo. Sin INBEEBOX conectado esa opción no aparece.
- En la vista «Preguntar a la IA» la abeja se queda de mascota junto al chat grande: ahí no abre el flotante.

Para escribirle a la Colmena necesitas poder escribir en BeeDocs (misma regla que guardar una página).
