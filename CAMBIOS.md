# Sin publicar · Claude en la nube puede leer tu BeeDocs
© 2026 iArtLabs / Javier Arturo Torres Casillas

- `mcp-remoto.js` le pone entrada remota al MCP que ya existía, para usarlo como conector propio
  en claude.ai, la app del celular o Claude Duet. Solo lectura: 7 de las 15 herramientas.
- Viene apagada. Se abre con `conectar-claude` y se cierra con `desconectar-claude`; nadie entra
  sin un código de un solo uso que sale en tu máquina. BeeDocs y su terminal no se publican.
- Detalle y qué queda expuesto: `MCP.md`, «Usarlo desde la nube».

# Sin publicar · el CCP ya prueba lo que dice
© 2026 iArtLabs / Javier Arturo Torres Casillas

- Antes el mapa solo sabía si un archivo había cambiado. Ahora cada entrada puede traer su
  prueba: qué afirma y qué archivo de `tests/` lo demuestra.
- `node ccp.js probar` corre esas pruebas de verdad y deja recibo en `.ccp/recibos.jsonl`:
  qué se corrió, con qué salió, cuántas pasaron y quién la corrió.
- Una silla no se califica sola: lo que prueba su propio autor queda en amarillo; pasa a verde
  cuando lo confirma otra silla. Si cambias el archivo, el recibo viejo deja de valer.
- La prueba no es un comando libre (el mapa viaja entre máquinas), y el libro de recibos solo
  crece: si alguien lo edita, `node ccp.js verificar` lo dice.
- Ocho entradas ya traen prueba: permisos, QR, terminal, API, MCP, abeja y árbol de tiempo.

# Sin publicar · CCP prendido en este repo
© 2026 iArtLabs / Javier Arturo Torres Casillas

- El repo ya trae su CCP en `.ccp/`: el mapa de dónde está cada cosa, con huella, para que
  cualquier silla arranque alineada y audite en vez de suponer. `AGENTS.md` lo engancha.
- `node ccp.js verificar` da un recibo por entrada; `node ccp.js actualizar` pone al día la
  huella de lo que cambiaste. Mismo formato que el MCP de CCP.

# Sin publicar · la abeja es el chat flotante
© 2026 iArtLabs / Javier Arturo Torres Casillas

- La abeja ya no solo muestra estados: un clic en ella abre un chat flotante en cualquier vista.
- Ve la página que tienes abierta. «¿Qué dice aquí?» o «resume esto» se contestan con esa
  página primero y completa, y con lo demás que coincida.
- Si BeeDocs está conectado a INBEEBOX, el mismo chat manda tu mensaje a la Colmena
  (canal de `INBEEBOX_CANAL`), diciendo qué página veías, y deja recibo.
- En el celular se abre como hoja desde abajo. Esc o ✕ lo cierran.

# Sin publicar · entrar por QR, sin token
© 2026 iArtLabs / Javier Arturo Torres Casillas

- Compartido en tu red y sin `BEEDOCS_TOKEN`, BeeDocs ya arranca. Antes se negaba, y había que
  inventar un token a mano aunque el QR ya conectara los dispositivos.
- Desde la computadora donde corre se escribe directo. Los demás dispositivos leen, y para
  escribir se conectan una vez con el QR de «Conectar celular», que solo se saca desde esa computadora.
- Con `BEEDOCS_TOKEN` nada cambia. `BEEDOCS_SIN_TOKEN=1` sigue dejándolo abierto a quien llegue.
- La terminal desde otra máquina sigue pidiendo token.
- Al arrancar dice el modo en la línea `quién escribe:`; `/api/salud` lo trae en `acceso`.

# Sin publicar · árbol de tiempo
© 2026 iArtLabs / Javier Arturo Torres Casillas

- **🌳 Árbol de tiempo** (desde ◎ Grafo): el mismo mapa acomodado como árbol genealógico. El tiempo
  corre de izquierda a derecha y cada página cuelga de la que le dio origen.
- Arriba dice, en palabras, qué fue lo primero que nació y cuánto tiempo llevas construyendo.
- El origen lo dices tú con la propiedad `viene_de`. Si no, se hereda de la mudanza (`notion_padre`)
  o se sugiere con los enlaces, y sale marcado. Nace el día más viejo entre `creado` y las
  propiedades `fecha*`; las fechas que salen del archivo van marcadas como aproximadas.
- Ramas que se abren y cierran, páginas sueltas aparte, y funciona en el celular. Solo lectura: no
  deja recibo. `GET /api/genealogia`. Detalle en MANUAL.md, sección 24.

# Sin publicar · grafo vivo y celular
© 2026 iArtLabs / Javier Arturo Torres Casillas

- Física propia (sin dependencias): las páginas enlazadas se jalan y arrastrar una mueve su racimo.
  Se detiene sola al acomodarse y respeta «reducir movimiento» del sistema.
- Líneas visibles a cualquier zoom y tamaño según el número de enlaces.
- Al pasar el cursor o elegir una página se prenden sus vecinas y se atenúa el resto.
- El mapa ocupa toda la zona de trabajo, con controles flotantes y pantalla completa (Esc para salir).
- Celular: barra de abajo, menú en hoja, barra para editar bloques, agenda por día y
  tablas en tarjetas. Terminal y grafo llenan la pantalla. Detalle en MANUAL.md, sección 23.
- La app de Android trae su código listo, sin APK armada: quita la barra de título que
  tapaba los encabezados.

# BeeDocs 0.5.0
© 2026 iArtLabs / Javier Arturo Torres Casillas

- Conectar celular con QR: en la computadora abre `conectar-celular.bat` (o "📱 Conectar celular"),
  en la app toca "Escanear código" y listo. Nadie teclea direcciones ni tokens.
- El código sirve una vez y vence en 5 minutos. Cada dispositivo recibe su propio token y se quita
  por separado; en disco solo quedan huellas (`datos/dispositivos.json`).
- La dirección del QR sale de `BEEDOCS_PUBLICA`, o de la IP donde escucha BeeDocs.
- App Android 0.5.0: bienvenida con lector de QR.

# BeeDocs 0.4.0 · candidato
© 2026 iArtLabs / Javier Arturo Torres Casillas

- Grafo: canvas con categorías visuales (no carpetas nuevas), enlaces reales,
  búsqueda y centrado, arrastre, rueda, pellizco y apertura táctil/teclado.
- Navegar al grafo no emite un recibo por una página sin editar.
- Terminal: cabina Colmena con una lectura más clara de sesiones, salida y controles.
  Conserva los permisos y la configuración existentes; no enciende la terminal.
- Se conserva CyberBee × OctoHype. El APK y la tienda no forman parte de esta versión.
- Base comprobada: `f1660b7`. Verificar en una copia aislada antes de actualizar
  la instancia activa. No arranques dos instancias sobre la misma carpeta de datos.
