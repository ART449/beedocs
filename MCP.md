# BeeDocs MCP

© 2026 iArtLabs / Javier Arturo Torres Casillas

`mcp.js` convierte tu BeeDocs en un servidor MCP. Cualquier silla que hable MCP (Claude Code, Claude Desktop, BeeCode/OpenCode, Antigravity, Codex) puede buscar, leer y escribir tus páginas.

Cada cambio pasa por la API de BeeDocs, así que deja **recibo encadenado** firmado con el nombre de la silla, igual que si lo hubieras hecho a mano.

Cero dependencias: solo Node 20+.

## Herramientas

| Herramienta | Qué hace | Escribe |
|---|---|---|
| `buscar` | Búsqueda por texto en todas las páginas | no |
| `listar_paginas` | Tabla de páginas, filtrable por categoría | no |
| `leer_pagina` | Página completa con propiedades, retroenlaces y recibos | no |
| `crear_pagina` | Página nueva (Markdown, enlaces `[[slug]]`) | sí |
| `editar_pagina` | Cambia título, cuerpo o propiedades; lo que no mandes se queda igual | sí |
| `agregar_a_pagina` | Añade texto al final (bitácoras, pendientes) | sí |
| `borrar_pagina` | Borra con candado: `confirmar` = `BORRAR <slug>`, solo con GO de Art | sí |
| `enlaces` | A quién enlaza una página y quién la enlaza | no |
| `recibos` | Recibos de una página o los últimos 200 | no |
| `verificar_recibos` | Revisa que nadie haya alterado la cadena | no |
| `preguntar` | La IA configurada en BeeDocs (Ollama local o la nube que escogiste) contesta con tus páginas y cita de cuáles | no |
| `agenda` | Eventos programados y páginas con `fecha` entre dos días (con la zona del servidor) | no |
| `programar` | Programa un BZZ, tarea de IA, recordatorio o nota (con repetición) | sí |
| `cancelar_programado` | Borra un evento con candado: `confirmar` = `CANCELAR <id>`, solo con GO de Art | sí |
| `salud` | Estado del servidor | no |

## Variables

| Variable | Default | Para qué |
|---|---|---|
| `BEEDOCS_URL` | `http://127.0.0.1:3880` | Dónde vive tu BeeDocs (local, Necua, Tailscale) |
| `BEEDOCS_TOKEN` | vacío | Token de escritura, si el servidor tiene `BEEDOCS_TOKEN` |
| `BEEDOCS_QUIEN` | `mcp` | Nombre de la silla que firma los recibos |

## Conectarlo

BeeDocs tiene que estar prendido. El MCP solo le habla a su API.

**Claude Code:**

```bash
claude mcp add beedocs -e BEEDOCS_QUIEN=memo -- node /ruta/a/beedocs/mcp.js
```

**Claude Desktop, OpenCode/BeeCode y otros clientes con JSON:**

```json
{
  "mcpServers": {
    "beedocs": {
      "command": "node",
      "args": ["C:\\ruta\\a\\BeeDocs\\mcp.js"],
      "env": { "BEEDOCS_URL": "http://127.0.0.1:3880", "BEEDOCS_QUIEN": "memo" }
    }
  }
}
```

Dale a cada silla su propio `BEEDOCS_QUIEN`, así los recibos dicen quién hizo qué.

## Pruebas

`npm test` corre `tests/mcp.test.js`. La prueba levanta un BeeDocs real y le habla al MCP por stdio. Cubre crear, leer, agregar, editar, enlaces, búsqueda, recibos firmados, el candado de borrar, la agenda (programar, leer y el candado de cancelar), los errores y el token.
