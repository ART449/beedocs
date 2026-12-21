#!/usr/bin/env node
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs MCP — servidor MCP por stdio (JSON-RPC 2.0, una línea por mensaje).
// Cero dependencias. Habla con un BeeDocs vivo por su API HTTP, así que cada
// cambio que haga una silla deja recibo encadenado igual que si fuera a mano.
//
// Variables:
//   BEEDOCS_URL    (default http://127.0.0.1:3880)
//   BEEDOCS_TOKEN  token de escritura, si el servidor lo pide
//   BEEDOCS_QUIEN  nombre de la silla que firma los recibos (default "mcp")
'use strict';

const URL_BASE = (process.env.BEEDOCS_URL || 'http://127.0.0.1:3880').replace(/\/+$/, '');
const TOKEN = process.env.BEEDOCS_TOKEN || '';
const QUIEN = process.env.BEEDOCS_QUIEN || 'mcp';
const VERSION = '0.2.0';
const PROTOCOLOS = ['2025-06-18', '2025-03-26', '2024-11-05'];

async function api(metodo, ruta, cuerpo) {
  const headers = { 'X-BeeDocs-Quien': QUIEN };
  if (TOKEN) headers['X-BeeDocs-Token'] = TOKEN;
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(URL_BASE + ruta, { method: metodo, headers, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined });
  } catch (e) {
    throw new Error(`No pude conectar con BeeDocs en ${URL_BASE} (${e.cause?.code || e.message}). ¿Está prendido?`);
  }
  const texto = await r.text();
  let json; try { json = JSON.parse(texto); } catch { json = { texto }; }
  if (!r.ok) throw new Error(json.error || `BeeDocs respondió ${r.status}`);
  return json;
}

const slugProp = { type: 'string', description: 'Slug de la página (minúsculas, números y guiones)' };
const propsProp = { type: 'object', description: 'Propiedades extra (categoria, estado, dueno, fecha...). Solo valores de texto, número o booleano.', additionalProperties: { type: ['string', 'number', 'boolean'] } };

const HERRAMIENTAS = [
  {
    name: 'buscar', title: 'Buscar en BeeDocs',
    description: 'Busca páginas por texto (BM25, sin acentos). Devuelve slug, título, categoría y un fragmento.',
    inputSchema: { type: 'object', properties: { q: { type: 'string', description: 'Palabras a buscar' } }, required: ['q'] },
    annotations: { readOnlyHint: true },
    run: async ({ q }) => api('GET', `/api/buscar?q=${encodeURIComponent(q)}`),
  },
  {
    name: 'listar_paginas', title: 'Listar páginas',
    description: 'Lista las páginas (tabla tipo base de datos). Filtra por categoría si la das. Sin categoría devuelve también la lista de categorías.',
    inputSchema: { type: 'object', properties: { categoria: { type: 'string' } } },
    annotations: { readOnlyHint: true },
    run: async ({ categoria }) => {
      const v = await api('GET', `/api/vista${categoria ? `?categoria=${encodeURIComponent(categoria)}` : ''}`);
      return { categorias: v.categorias, total: v.filas.length, filas: v.filas.map(f => ({ slug: f.slug, titulo: f.titulo, categoria: f.categoria, estado: f.estado, actualizado: f.actualizado })) };
    },
  },
  {
    name: 'leer_pagina', title: 'Leer página',
    description: 'Lee una página completa: propiedades, cuerpo en Markdown, retroenlaces y sus últimos recibos.',
    inputSchema: { type: 'object', properties: { slug: slugProp }, required: ['slug'] },
    annotations: { readOnlyHint: true },
    run: async ({ slug }) => api('GET', `/api/paginas/${encodeURIComponent(slug)}`),
  },
  {
    name: 'crear_pagina', title: 'Crear página',
    description: 'Crea una página nueva. El cuerpo es Markdown; enlaza otras páginas con [[slug]]. Deja recibo.',
    inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, cuerpo: { type: 'string' }, slug: slugProp, icono: { type: 'string' }, categoria: { type: 'string' }, estado: { type: 'string' }, propiedades: propsProp }, required: ['titulo'] },
    run: async ({ propiedades, ...a }) => api('POST', '/api/paginas', { ...(propiedades || {}), ...a }),
  },
  {
    name: 'editar_pagina', title: 'Editar página',
    description: 'Cambia título, cuerpo o propiedades de una página que ya existe. Lo que no mandes se queda igual. Ojo: "cuerpo" reemplaza todo el cuerpo; para añadir al final usa agregar_a_pagina. Deja recibo.',
    inputSchema: { type: 'object', properties: { slug: slugProp, titulo: { type: 'string' }, cuerpo: { type: 'string' }, propiedades: propsProp }, required: ['slug'] },
    run: async ({ slug, propiedades, ...a }) => {
      await api('GET', `/api/paginas/${encodeURIComponent(slug)}`); // que exista: editar no crea
      return api('PUT', `/api/paginas/${encodeURIComponent(slug)}`, { ...(propiedades || {}), ...a });
    },
  },
  {
    name: 'agregar_a_pagina', title: 'Agregar al final de una página',
    description: 'Añade texto Markdown al final de una página existente (bitácoras, notas, pendientes). Deja recibo.',
    inputSchema: { type: 'object', properties: { slug: slugProp, texto: { type: 'string' } }, required: ['slug', 'texto'] },
    run: async ({ slug, texto }) => {
      const p = await api('GET', `/api/paginas/${encodeURIComponent(slug)}`);
      const cuerpo = `${String(p.cuerpo || '').replace(/\s+$/, '')}\n\n${texto}\n`;
      return api('PUT', `/api/paginas/${encodeURIComponent(slug)}`, { cuerpo });
    },
  },
  {
    name: 'borrar_pagina', title: 'Borrar página',
    description: 'Borra una página. Candado: "confirmar" debe ser exactamente "BORRAR <slug>" y solo con el sí del dueño. Deja recibo.',
    inputSchema: { type: 'object', properties: { slug: slugProp, confirmar: { type: 'string', description: 'Exactamente: BORRAR <slug>' } }, required: ['slug', 'confirmar'] },
    annotations: { destructiveHint: true },
    run: async ({ slug, confirmar }) => {
      if (confirmar !== `BORRAR ${slug}`) throw new Error(`Candado: para borrar escribe exactamente "BORRAR ${slug}" (y solo con el sí del dueño).`);
      return api('DELETE', `/api/paginas/${encodeURIComponent(slug)}`);
    },
  },
  {
    name: 'enlaces', title: 'Enlaces de una página',
    description: 'Páginas a las que enlaza una página y las que la enlazan a ella (retroenlaces).',
    inputSchema: { type: 'object', properties: { slug: slugProp }, required: ['slug'] },
    annotations: { readOnlyHint: true },
    run: async ({ slug }) => {
      const g = await api('GET', '/api/grafo');
      const titulo = Object.fromEntries(g.nodos.map(n => [n.id, n.titulo]));
      if (!titulo[slug]) throw new Error('no existe esa página');
      return {
        salientes: g.aristas.filter(a => a.de === slug).map(a => ({ slug: a.a, titulo: titulo[a.a] })),
        entrantes: g.aristas.filter(a => a.a === slug).map(a => ({ slug: a.de, titulo: titulo[a.de] })),
      };
    },
  },
  {
    name: 'recibos', title: 'Recibos',
    description: 'Recibos encadenados (sha256) de los cambios: de una página si das slug, o los últimos 200.',
    inputSchema: { type: 'object', properties: { slug: slugProp } },
    annotations: { readOnlyHint: true },
    run: async ({ slug }) => api('GET', `/api/recibos${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`),
  },
  {
    name: 'verificar_recibos', title: 'Verificar cadena de recibos',
    description: 'Revisa que la cadena de recibos esté íntegra (nadie la alteró).',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => api('GET', '/api/recibos/verificar'),
  },
  {
    name: 'preguntar', title: 'Preguntarle a BeeDocs',
    description: 'Pregunta en lenguaje natural; la IA configurada en BeeDocs (Ollama local o la nube escogida) contesta usando tus páginas y dice de cuáles sacó la respuesta.',
    inputSchema: { type: 'object', properties: { pregunta: { type: 'string' } }, required: ['pregunta'] },
    annotations: { readOnlyHint: true },
    run: async ({ pregunta }) => api('POST', '/api/preguntar', { pregunta }),
  },
  {
    name: 'agenda', title: 'Ver la agenda',
    description: 'Eventos programados (BZZ, tareas de IA, recordatorios, notas) y páginas con propiedad fecha entre dos días. Fechas YYYY-MM-DD; sin fechas, el mes actual. Incluye la zona horaria del servidor.',
    inputSchema: { type: 'object', properties: { desde: { type: 'string', description: 'YYYY-MM-DD' }, hasta: { type: 'string', description: 'YYYY-MM-DD' } } },
    annotations: { readOnlyHint: true },
    run: async ({ desde, hasta }) => api('GET', `/api/agenda?${new URLSearchParams({ ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) })}`),
  },
  {
    name: 'programar', title: 'Programar en la agenda',
    description: 'Programa un evento. tipo: bzz (manda al bus INBEEBOX: "BZZ" despierta, "bzZzZzZZ" quiet), ia (corre el agente con el prompt en contenido y apunta el resultado en la página agenda-bitacora), recordatorio o nota. cuando = YYYY-MM-DDTHH:MM en hora del servidor. Deja recibo.',
    inputSchema: { type: 'object', properties: {
      titulo: { type: 'string' }, cuando: { type: 'string', description: 'YYYY-MM-DDTHH:MM (hora del servidor)' },
      tipo: { type: 'string', enum: ['bzz', 'ia', 'recordatorio', 'nota'] }, canal: { type: 'string', description: 'Canal INBEEBOX (default ops)' },
      contenido: { type: 'string', description: 'Texto del BZZ o prompt de la tarea de IA' },
      repetir: { type: 'string', enum: ['una', 'diario', 'habiles', 'semanal', 'mensual'] },
      menciones: { type: 'array', items: { type: 'string' } },
    }, required: ['titulo', 'cuando', 'tipo'] },
    run: async a => api('POST', '/api/agenda', a),
  },
  {
    name: 'cancelar_programado', title: 'Cancelar evento programado',
    description: 'Borra un evento de la agenda. Candado: "confirmar" debe ser exactamente "CANCELAR <id>" y solo con el sí del dueño. Deja recibo.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, confirmar: { type: 'string', description: 'Exactamente: CANCELAR <id>' } }, required: ['id', 'confirmar'] },
    annotations: { destructiveHint: true },
    run: async ({ id, confirmar }) => {
      if (confirmar !== `CANCELAR ${id}`) throw new Error(`Candado: para cancelar escribe exactamente "CANCELAR ${id}" (y solo con el sí del dueño).`);
      if (!/^[a-f0-9]{12}$/.test(id)) throw new Error('id inválido');
      return api('DELETE', `/api/agenda/${id}`);
    },
  },
  {
    name: 'salud', title: 'Salud de BeeDocs',
    description: 'Estado del servidor: versión, número de páginas, recibos, IA e INBEEBOX.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => api('GET', '/api/salud'),
  },
];
const PORNOMBRE = new Map(HERRAMIENTAS.map(h => [h.name, h]));

async function atender(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize': {
      const pedido = params?.protocolVersion;
      return {
        protocolVersion: PROTOCOLOS.includes(pedido) ? pedido : PROTOCOLOS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'beedocs', title: 'BeeDocs by iArtLabs', version: VERSION },
        instructions: 'BeeDocs es el Notion propio de iArtLabs. Usa buscar/leer_pagina antes de escribir. Cada cambio deja recibo firmado con BEEDOCS_QUIEN. No borres ni canceles sin GO de Art.',
      };
    }
    case 'ping': return {};
    case 'tools/list':
      return { tools: HERRAMIENTAS.map(({ run, ...h }) => h) };
    case 'tools/call': {
      const h = PORNOMBRE.get(params?.name);
      if (!h) throw Object.assign(new Error(`herramienta desconocida: ${params?.name}`), { code: -32602 });
      for (const req of h.inputSchema.required || []) {
        if (params.arguments?.[req] === undefined) return { content: [{ type: 'text', text: `Falta el argumento "${req}".` }], isError: true };
      }
      try {
        const r = await h.run(params.arguments || {});
        return { content: [{ type: 'text', text: JSON.stringify(r, null, 2) }], structuredContent: Array.isArray(r) ? { resultados: r } : r };
      } catch (e) {
        return { content: [{ type: 'text', text: e.message }], isError: true };
      }
    }
    default:
      if (id === undefined) return undefined; // notificación (p.ej. notifications/initialized)
      throw Object.assign(new Error(`método no soportado: ${method}`), { code: -32601 });
  }
}

function enviar(obj) { process.stdout.write(JSON.stringify(obj) + '\n'); }

async function procesar(linea) {
  let msg;
  try { msg = JSON.parse(linea); } catch { return enviar({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }); }
  const lote = Array.isArray(msg) ? msg : [msg];
  for (const m of lote) {
    try {
      const resultado = await atender(m);
      if (m.id !== undefined && resultado !== undefined) enviar({ jsonrpc: '2.0', id: m.id, result: resultado });
    } catch (e) {
      if (m.id !== undefined) enviar({ jsonrpc: '2.0', id: m.id, error: { code: e.code || -32603, message: e.message } });
    }
  }
}

if (require.main === module) {
  let resto = '';
  let cola = Promise.resolve();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => {
    resto += d;
    let i;
    while ((i = resto.indexOf('\n')) >= 0) {
      const linea = resto.slice(0, i).trim();
      resto = resto.slice(i + 1);
      if (linea) cola = cola.then(() => procesar(linea));
    }
  });
  process.stdin.on('end', () => cola.then(() => process.exit(0)));
}

module.exports = { HERRAMIENTAS, atender };
