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

## Cómo está armado
- `server.js` — API y servidor estático.
- `lib/store.js` — páginas en Markdown con frontmatter.
- `lib/buscar.js` — búsqueda BM25.
- `lib/recibos.js` — recibos encadenados con sha256.
- `public/` — interfaz: editor de bloques (`app.js`), Markdown↔bloques (`bloques.js`), bloques Colmena (`widgets.js`).
- `paginas/` — páginas de ejemplo que se siembran la primera vez.
