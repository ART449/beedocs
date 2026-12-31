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

## Usarlo desde la nube (claude.ai, app del celular, Claude Duet)

Lo de arriba sirve cuando la silla corre en una máquina que alcanza tu BeeDocs. Claude en la nube no la alcanza: necesita una dirección `https` pública y OAuth. Eso lo pone `mcp-remoto.js`, que **no es otro MCP**: carga este mismo `mcp.js` y le agrega la puerta.

**Solo lectura.** Salen 7 de las 15: `buscar`, `listar_paginas`, `leer_pagina`, `enlaces`, `recibos` (de una página), `verificar_recibos` y `agenda`. No salen las 6 que escriben, ni `preguntar` (gasta la IA configurada) ni `salud` (trae direcciones internas). Claude puede leer **todas** tus páginas: si hay una que no deba ver, no la tengas ahí.

### Conectar

1. BeeDocs prendido y Tailscale con MagicDNS y HTTPS activos.
2. Abre `conectar-claude.bat` (Windows) o `./conectar-claude.sh`. Te pide escribir `SI`, abre la dirección y te da un código de 10 minutos.
3. En claude.ai: **Customize → Connectors → Add custom connector** (Personalizar → Conectores), pega la dirección que salió (termina en `/mcp`) y dale Conectar.
4. En la pantalla de BeeDocs escribe el código. Listo.

Para cortar: `desconectar-claude.bat` o `node mcp-remoto.js cerrar`. `node mcp-remoto.js revocar` desvincula sin quitar la dirección.

Después de reiniciar la máquina, Tailscale recuerda la dirección pero la entrada no se prende sola: corre `node mcp-remoto.js`. No hay que volver a vincular.

### Qué queda expuesto

| Quién | Qué alcanza |
|---|---|
| Cualquiera en internet | La pantalla de autorizar. Sin un código que tú acabes de generar, no pasa nada |
| Servidores de Anthropic, sin tu autorización | Un 401 |
| Tu Claude, ya vinculado | Las 7 herramientas de lectura |

- La entrada escucha solo en `127.0.0.1`; BeeDocs, su página y su terminal **no** se publican.
- Nunca usa `BEEDOCS_TOKEN`. Lo que impide escribir es la lista cerrada de herramientas.
- El acceso dura 1 hora y se renueva solo; si nadie lo usa en 90 días, vence. En disco solo quedan huellas.
- Cada lectura queda en `datos/remoto/bitacora.jsonl`.
- Al activar HTTPS, el nombre de la máquina en Tailscale queda en un registro público de certificados.

### Variables

| Variable | Default | Para qué |
|---|---|---|
| `BEEDOCS_REMOTO_URL` | la de Tailscale | Dirección pública, si usas otro túnel |
| `BEEDOCS_REMOTO_PUERTO` | `3881` | Puerto local de la entrada |
| `BEEDOCS_REMOTO_IPS` | salida de conectores de Anthropic | Rangos permitidos, separados por coma; `todas` lo apaga |
| `BEEDOCS_REMOTO_CABECERA_IP` | `x-forwarded-for` | Con Cloudflare Tunnel: `cf-connecting-ip` |
| `BEEDOCS_REMOTO_QUIEN` | `claude-nube` | Nombre de la silla |
| `BEEDOCS_REMOTO_DATOS` | `datos/remoto` | Sesiones y bitácora (nunca al repo) |

## Pruebas

`npm test` corre `tests/mcp.test.js`. La prueba levanta un BeeDocs real y le habla al MCP por stdio. Cubre crear, leer, agregar, editar, enlaces, búsqueda, recibos firmados, el candado de borrar, la agenda (programar, leer y el candado de cancelar), los errores y el token.

`tests/mcp-remoto.test.js` prueba la entrada remota: OAuth completo, filtro de IP, lista cerrada, revocación y que no pise otra cosa publicada en Tailscale.
