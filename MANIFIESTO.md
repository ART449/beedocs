# Manifiesto de BeeDocs

<!-- © 2026 iArtLabs / Javier Arturo Torres Casillas -->

## Por qué existe

El Notion de Art se quedó sin bloques gratis y no lo dejan pagar. Las notas, los handoffs y las doctrinas de La Colmena no pueden depender de eso.

Así que se armó el propio. No desde cero: con piezas que ya existían en repos propios, sin tocar los originales (ver [NOTICE.md](NOTICE.md)).

## Principios

1. **Tus datos en Markdown, en tus máquinas.** Cada página es un `.md`. Se abre en VS Code, se versiona en Git.
2. **Cero nube.** Corre en tu equipo. Sin cuenta, sin servicio de terceros, cero dependencias.
3. **Recibos.** Cada cambio deja un recibo encadenado con sha256. El recibo manda, no la nota.
4. **Agentes y humanos en el mismo lugar.** Los dos leen y escriben las mismas páginas. Cada cambio dice quién lo hizo.
5. **Gratis es gratis.** Ver [PROMESA.md](PROMESA.md).

## Qué hace

- Páginas en Markdown con propiedades.
- Editor de bloques en el navegador, incluido el bloque `colmena-ui`.
- Vista tabla, grafo de enlaces `[[slug]]` y retroenlaces.
- Búsqueda BM25.
- Recibos encadenados.
- IA local con Ollama que contesta con tus páginas.
- Aviso opcional al bus INBEEBOX.

## Qué ha hecho

- Versión 0.1.0: todo lo de arriba en un servidor de Node sin dependencias.
- Se siembra con páginas de ejemplo, entre ellas las reglas de las sillas.

## Para dónde va

- CCP/MCP vía `mcp-colmena`, para que los agentes usen BeeDocs como herramienta.
- Arturo Nexus como IA, además de Ollama.
- Hosting del repo en GitBee (Gitea en Necua).

## Qué se puede lograr

- Un solo lugar donde viven manuales, handoffs, doctrinas y tablas del War Room, y que cualquier silla puede consultar.
- Historial verificable: cualquiera puede comprobar que el recibo existe.
- Un Notion que no se apaga porque cambió un plan de precios.

## Qué se quiere lograr

- Que BeeDocs sea la memoria escrita de La Colmena.
- Que humanos y agentes se auditen entre sí con recibos, no con palabras.
- Que otra gente lo use gratis en su casa, su homelab o su escuela.
