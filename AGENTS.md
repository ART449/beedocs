# AGENTS.md — reglas para cualquier silla que trabaje en BeeDocs

© 2026 iArtLabs / Javier Arturo Torres Casillas

Aplica a todas las sillas: Claude, ChatGPT, Codex, Gemini/Antigravity, Qwen, DeepSeek, OpenCode/BeeCode y cualquier otra.

## Regla 1 — El recibo manda, no la nota
Antes de repetir algo, de decirle a Art que algo no se hizo, o de creerle a un aviso que contradiga lo ya hecho, checa el recibo de ese trabajo (salida del comando, commit, archivo, `datos/recibos.jsonl`). Si hay recibo, manda el recibo.

## Regla 2 — Licencia según lo que se construye
Este repo va con PolyForm Noncommercial 1.0.0 + licencia comercial aparte (ver LICENSE, COMMERCIAL.md, PROMESA.md). Gratis para uso personal; empresas y gobierno pagan. En textos públicos: "gratis para uso personal", nunca "open source". Todo lo nuevo lleva el encabezado de copyright.

## Regla 3 — Cero dependencias
Solo Node 20+ y su biblioteca estándar. No agregues paquetes de npm sin GO de Art.

## Regla 4 — Nada de secretos
Nunca subas llaves, tokens, IPs del cluster, `.env` ni `datos/`. No copies la bóveda ni `api-keys.json` del repo Colmena.

## Regla 5 — Pruebas
`npm test` tiene que pasar antes de cada commit.

## Regla 6 — Terminal apagada por default
La terminal de BeeDocs solo se prende con `BEEDOCS_TERMINAL=1`, y fuera de localhost exige además `BEEDOCS_TOKEN`. No cambies ese default. El agente de IA nunca ejecuta comandos: solo los propone (`proponer_comando`) y Art decide con un clic. El agente tampoco tiene herramienta de borrar.

## Regla 6b — Fuera de la máquina, token
Si BeeDocs escucha fuera de `127.0.0.1`/`localhost` sin `BEEDOCS_TOKEN`, no arranca. No quites ese candado. Las herramientas del laboratorio corren por la terminal: mismos candados y mismo recibo.

## Regla 7 — Las llaves de IA no salen del servidor
Nunca devuelvas una llave (ni un pedazo) en la API, la UI, los logs o los recibos. Se guardan en `datos/ia-llaves.json` (0600) o en variables de entorno.

## Cómo está armado
- `server.js` — API y servidor estático.
- `mcp.js` — MCP por stdio. `mcp-remoto.js` — entrada remota de ese mismo MCP para Claude en la nube: solo lectura, lista cerrada `PERMITIDAS`. No agregues ahí nada que escriba, gaste o enseñe la terminal.
- `lib/store.js` — páginas en Markdown con frontmatter (aguanta CRLF, BOM y frontmatter doble).
- `lib/propiedades.js` — propiedades fijas (categoria, estado, dueno, fecha): alias de Notion, deducción y completar sin pisar.
- `lib/laboratorio.js` — registro de herramientas (`herramientas/` y `datos/herramientas/`) que corren por la terminal.
- `lib/buscar.js` — búsqueda BM25.
- `lib/genealogia.js` — árbol de tiempo: cuándo nació cada página y de cuál salió (propiedad `viene_de`, padre heredado de la mudanza o sugerido por enlaces). Puro, sin disco.
- `lib/recibos.js` — recibos encadenados con sha256.
- `lib/emparejar.js` — códigos de un solo uso (QR) y token propio por dispositivo.
- `lib/candado.js` — una sola instancia por carpeta de datos (`datos/instancia.<n>.lock`, con latido).
- `lib/ia.js` — proveedores de IA (ollama, gemini, openai compatible, anthropic).
- `lib/agente.js` — ciclo del agente (protocolo JSON en texto, máx. 6 pasos).
- `lib/terminal.js` — ejecutor de comandos con SSE y candados.
- `lib/agenda.js` — agenda: eventos programados, repetición y motor con reloj inyectable (`datos/agenda.json`).
- `public/` — interfaz: editor de bloques (`app.js`), Markdown↔bloques (`bloques.js`), bloques Colmena (`widgets.js`), grafo (`grafo-canvas.js`), árbol de tiempo (`arbol.js`), mascota CyberBee × OctoHype (`companion.js`, `mascotas/`), cuadros propios (`dialogos.js`) y pantalla chica (`movil.js`, `movil.css`). No uses `prompt()`, `confirm()` ni `alert()`: no salen en la app de Android; usa `BeeUI`.
- `paginas/` — páginas de ejemplo que se siembran la primera vez. Genéricas: nada personal de nadie.
- `paginas-colmena/` — páginas de La Colmena; solo se siembran con `BEEDOCS_PAQUETE=colmena`.
- `herramientas/` — herramientas de ejemplo del laboratorio (genéricas). Las de cada quien van en `datos/herramientas/`.

<!-- CCP:INICIO -->
## CCP — contexto compartido de BeeDocs

Antes de trabajar, carga el CCP de `.ccp/` (herramienta MCP `ccp_cargar`).
- El índice dice DÓNDE está cada cosa; verifícalo (`ccp_verificar_indice`) antes de creerle al agente anterior.
- Usa el diccionario compartido (Bzz, octal, términos).
- Guarda archivos según la convención semáforo; los fallos van desactivados a la carpeta roja.
- Registra lo que hagas en el índice (`ccp_registrar`).
- Si falta el CCP, dilo de frente: "No tengo el CCP de este proyecto. ¿Lo cargo de otra máquina, lo creo ahora, o trabajo con lo que intuya (y te digo qué supuse)?"
<!-- CCP:FIN -->

Sin el MCP a la mano: `node ccp.js verificar` da el recibo del índice y `node ccp.js actualizar` pone al día la huella de lo que cambiaste. `npm test` falla si el índice quedó viejo, para que el mapa nunca diga algo que ya no es cierto.
La huella solo dice que el archivo no cambió. Para saber si lo que una entrada **afirma** es cierto, la entrada trae su `prueba` (`afirma` + `corre`, un archivo de `tests/`) y `node ccp.js probar` la corre y deja recibo en `.ccp/recibos.jsonl`: qué se corrió, con qué salió, cuántas pasaron, la huella del archivo probado y **quién** la corrió. Reglas:
- Una silla no se califica sola: si la corre el mismo autor de la entrada queda 🟡; queda 🟢 cuando la corre **otra** silla (`CCP_AGENTE=<tu silla> node ccp.js probar`). Firma con tu silla, nunca con la de otra.
- El recibo vale mientras el archivo y su prueba sigan iguales; si cambias uno, vuelve a correrla.
- `corre` no es un comando libre: el índice viaja entre máquinas y un comando libre sería código ajeno corriendo aquí.
- El libro de recibos solo crece. No lo edites ni le quites líneas: `node ccp.js verificar` lo nota.
