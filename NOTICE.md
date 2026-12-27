# NOTICE — de dónde salió cada pieza

<!-- © 2026 iArtLabs / Javier Arturo Torres Casillas -->

Required Notice: © 2026 iArtLabs / Javier Arturo Torres Casillas

BeeDocs se armó con piezas que ya existían en repos propios de ART449. No se tocaron los repos originales. No copia la bóveda ni las llaves de Colmena.

| Pieza en BeeDocs | Origen (repos de ART449) | Estado |
|---|---|---|
| Páginas + búsqueda (idea) | Colmena, `apps/wiki` | Hecho |
| Renderizador de bloques, contrato `colmena-ui` | Colmena, `apps/ui-block-demo` | Hecho |
| Búsqueda BM25 | `despacho-soberano` | Hecho |
| Ledger / recibos encadenados | `colmena-control` e INBEEBOX | Hecho |
| Aviso al bus | INBEEBOX | Hecho (opcional) |
| CCP / MCP | `mcp-colmena` | Siguiente paso |
| Hosting del repo | GitBee (Gitea en Necua) | Destino de respaldo previsto |
| IA local | Ollama + Arturo Nexus | Ollama hecho; Arturo Nexus siguiente paso |

La app Android usa [zxing-android-embedded](https://github.com/journeyapps/zxing-android-embedded) y ZXing (Apache-2.0) para leer el QR.

Licencia de BeeDocs: PolyForm Noncommercial 1.0.0 (ver [LICENSE](LICENSE)).
