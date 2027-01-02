#!/usr/bin/env node
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs by iArtLabs — tu propio Notion: páginas en Markdown, bloques, tablas,
// vista de base de datos, búsqueda, enlaces entre páginas, recibos y IA local.
// Cero dependencias: solo Node 20+.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Almacen, slugify, esSlugValido, enlacesDe } = require('./lib/store');
const { crearIndice, buscar } = require('./lib/buscar');
const { Recibos } = require('./lib/recibos');
const { IA } = require('./lib/ia');
const { correrAgente } = require('./lib/agente');
const { Terminal, candado: candadoTerminal, esLocal } = require('./lib/terminal');
const { Agenda, ocurrencias, parsearCuando, aCuando } = require('./lib/agenda');
const { completar: completarFijas, FIJAS, categoriaPorNombre } = require('./lib/propiedades');
const { Laboratorio } = require('./lib/laboratorio');
const { tomarCandado } = require('./lib/candado');
const { Emparejador, direccionPublica } = require('./lib/emparejar');
const { vieneDeAqui, modoDeAcceso, puedeEscribir, AVISO_401 } = require('./lib/permiso');
const { genealogia } = require('./lib/genealogia');

const VERSION = '0.5.0';
const RAIZ = __dirname;
// Empaquetado (pkg): los assets viven en el snapshot (solo lectura) y los datos
// van en "BeeDocs-datos" junto al ejecutable, que sí es escribible.
const EMPAQUETADO = Boolean(process.pkg);
const DATOS_DEFECTO = EMPAQUETADO ? path.join(path.dirname(process.execPath), 'BeeDocs-datos') : path.join(RAIZ, 'datos');
const DATOS = path.resolve(process.env.BEEDOCS_DATOS || DATOS_DEFECTO);
const PUERTO = Number(process.env.BEEDOCS_PUERTO || 3880);
const HOST = process.env.BEEDOCS_HOST || '127.0.0.1';
const TOKEN = process.env.BEEDOCS_TOKEN || '';
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODELO = process.env.BEEDOCS_MODELO || 'qwen2.5:7b';
const INBEEBOX_URL = (process.env.INBEEBOX_URL || '').replace(/\/$/, '');
const INBEEBOX_CANAL = process.env.INBEEBOX_CANAL || 'ops';
const INBEEBOX_SENDER = process.env.INBEEBOX_SENDER || 'BEEDOCS';
const INBEEBOX_KEY = process.env.INBEEBOX_KEY || '';
const TERMINAL_ACTIVA = process.env.BEEDOCS_TERMINAL === '1';
const TERMINAL_TIMEOUT_S = Number(process.env.BEEDOCS_TERMINAL_TIMEOUT) > 0 ? Number(process.env.BEEDOCS_TERMINAL_TIMEOUT) : 600;

fs.mkdirSync(path.join(DATOS, 'paginas'), { recursive: true });
// Una sola instancia por carpeta de datos. Va antes de cualquier escritura (el arranque ya escribe recibos).
try {
  tomarCandado(DATOS, {
    alPerder: d => {
      console.error(`✋ Otro BeeDocs (PID ${d.pid || '?'}) tomó ${DATOS}. Me cierro para no dañar los recibos.`);
      process.exit(1);
    },
  });
} catch (e) {
  if (e.code !== 'BEEDOCS_OCUPADO' || require.main !== module) throw e;
  console.error(`✋ BeeDocs no arranca: ${e.message}.`);
  console.error('   Usa el que ya está abierto o ciérralo primero. Para otra instancia aparte, pon BEEDOCS_DATOS=<otra carpeta>.');
  process.exit(1);
}
const almacen = new Almacen(path.join(DATOS, 'paginas'));
const recibos = new Recibos(path.join(DATOS, 'recibos.jsonl'));
const ia = new IA({ datos: DATOS, ollamaUrl: OLLAMA_URL, modeloOllama: MODELO });
const emparejador = new Emparejador(path.join(DATOS, 'dispositivos.json'));
let indice = crearIndice(almacen.listar());
const reindexar = () => { indice = crearIndice(almacen.listar()); };

// Configuración local de esta instalación (datos/config.json, nunca al repo). Hoy: el dueño.
const ARCHIVO_CONFIG = path.join(DATOS, 'config.json');
function leerConfig() { try { return JSON.parse(fs.readFileSync(ARCHIVO_CONFIG, 'utf8')) || {}; } catch { return {}; } }
function guardarConfig(c) { fs.writeFileSync(ARCHIVO_CONFIG + '.tmp', JSON.stringify(c, null, 2)); fs.renameSync(ARCHIVO_CONFIG + '.tmp', ARCHIVO_CONFIG); }
const duenoActual = () => String(process.env.BEEDOCS_DUENO || leerConfig().dueno || '').trim().slice(0, 60);

// Own apps shown in a tab: datos/config.json -> "pestanas": [{ "nombre", "icono", "url" }]. Empty by default.
function pestanas() {
  const l = leerConfig().pestanas;
  return (Array.isArray(l) ? l : []).slice(0, 12).flatMap(p => {
    try {
      const u = new URL(String(p.url)), nombre = String(p.nombre || '').trim().slice(0, 40);
      return nombre && ['http:', 'https:'].includes(u.protocol) && !u.username ? [{ nombre, icono: String(p.icono || '▣').slice(0, 8), url: u.href }] : [];
    } catch { return []; }
  });
}

// Primera vez: copia las páginas de ejemplo. La versión pública siembra SOLO paginas/;
// el paquete de La Colmena (paginas-colmena/) entra si BEEDOCS_PAQUETE=colmena.
const PAQUETES = String(process.env.BEEDOCS_PAQUETE || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
(function sembrar() {
  if (almacen.listar().length) return;
  const carpetas = [path.join(RAIZ, 'paginas'), ...PAQUETES.map(p => path.join(RAIZ, 'paginas-' + p.replace(/[^a-z0-9-]/g, '')))];
  for (const ejemplos of carpetas.filter(c => fs.existsSync(c))) {
    for (const f of fs.readdirSync(ejemplos).filter(x => x.endsWith('.md'))) {
      if (fs.existsSync(path.join(DATOS, 'paginas', f))) continue;
      fs.copyFileSync(path.join(ejemplos, f), path.join(DATOS, 'paginas', f));
      recibos.emitir({ accion: 'sembrar', slug: f.slice(0, -3), quien: 'instalador', contenido: fs.readFileSync(path.join(ejemplos, f), 'utf8') });
    }
  }
  reindexar();
})();

// Propiedades fijas (categoría, estado, dueño, fecha): llena SOLO lo que falte, nunca pisa.
// Respalda el archivo original en datos/respaldos/propiedades-<fecha>/ y deja recibo por página.
// También repara archivos con CRLF/BOM o con un frontmatter doble pegado al cuerpo.
function completarPropiedades({ quien = 'beedocs:propiedades', dueno = duenoActual() } = {}) {
  const sello = new Date().toISOString().replace(/[:.]/g, '-');
  const respaldo = path.join(DATOS, 'respaldos', 'propiedades-' + sello);
  const out = { revisadas: 0, completadas: [], reparadas: [], sin_dueno: [], sin_fecha: [], respaldo: null };
  for (const p of almacen.listar()) {
    out.revisadas++;
    const crudo = almacen.crudo(p.slug);
    const { valores, origen } = completarFijas(p, { dueno, fechaArchivo: crudo?.mtime });
    const nuevas = Object.fromEntries(Object.entries(valores).filter(([k]) => origen[k] !== 'pagina'));
    if (origen.dueno === 'falta') out.sin_dueno.push(p.slug);
    if (origen.fecha === 'falta') out.sin_fecha.push(p.slug);
    // "alias": el valor ya se ve, pero se escribe con su nombre fijo para que la tabla y el filtro lo usen.
    const escribir = Object.keys(nuevas).length > 0 || crudo?.reparar;
    if (!escribir) continue;
    fs.mkdirSync(respaldo, { recursive: true }); out.respaldo = respaldo;
    fs.writeFileSync(path.join(respaldo, p.slug + '.md'), crudo.texto);
    const { pagina, texto } = almacen.guardar({ slug: p.slug, ...nuevas }, { tocar: false });
    recibos.emitir({ accion: 'completar', slug: pagina.slug, quien, contenido: texto, detalle: { llenadas: Object.keys(nuevas), reparada: Boolean(crudo?.reparar) } });
    if (Object.keys(nuevas).length) out.completadas.push({ slug: p.slug, llenadas: nuevas });
    if (crudo?.reparar) out.reparadas.push(p.slug);
  }
  if (out.completadas.length || out.reparadas.length) reindexar();
  return out;
}

if (process.env.BEEDOCS_COMPLETAR !== '0') {
  try {
    const r = completarPropiedades({ quien: 'arranque' });
    if (r.completadas.length || r.reparadas.length) console.log(`   propiedades: ${r.completadas.length} páginas completadas, ${r.reparadas.length} reparadas · respaldo en ${r.respaldo}`);
  } catch (e) { console.log(`   (no pude completar propiedades: ${e.message})`); }
}

const laboratorio = new Laboratorio({ dirs: [path.join(RAIZ, 'herramientas'), path.join(DATOS, 'herramientas')], raiz: RAIZ, datos: DATOS });

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.gif': 'image/gif', '.png': 'image/png' };

function enviar(res, status, cuerpo, tipo = 'application/json; charset=utf-8') {
  const datos = typeof cuerpo === 'string' || Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo);
  res.writeHead(status, { 'Content-Type': tipo, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(datos);
}

function leerCuerpo(req, max = 2 * 1024 * 1024) {
  return new Promise((ok, mal) => {
    let n = 0; const partes = [];
    req.on('data', c => { n += c.length; if (n > max) { mal(Object.assign(new Error('cuerpo muy grande'), { status: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => {
      const t = Buffer.concat(partes).toString('utf8');
      if (!t) return ok({});
      try { ok(JSON.parse(t)); } catch { mal(Object.assign(new Error('JSON inválido'), { status: 400 })); }
    });
    req.on('error', mal);
  });
}

// Dónde escucha BeeDocs y, según eso, quién puede escribir (lib/permiso.js).
const HOSTS = [HOST, ...String(process.env.BEEDOCS_HOST_EXTRA || '').split(',').map(x => x.trim()).filter(Boolean)];
const ACCESO = modoDeAcceso({ token: TOKEN, hosts: HOSTS, sinToken: process.env.BEEDOCS_SIN_TOKEN === '1' });

function autorizado(req) {
  const h = req.headers['authorization'] || '';
  const t = req.headers['x-beedocs-token'] || (h.startsWith('Bearer ') ? h.slice(7) : '');
  return puedeEscribir({ modo: ACCESO, token: TOKEN, dado: t, emparejado: Boolean(t) && emparejador.valido(t), deAqui: vieneDeAqui(req) });
}
const sinPermiso = () => ({ error: AVISO_401[ACCESO] || AVISO_401.token, acceso: ACCESO });

function resumen(p) {
  const { cuerpo, ...meta } = p;
  return { ...meta, palabras: String(cuerpo || '').split(/\s+/).filter(Boolean).length };
}

function retroenlaces(slug) {
  return almacen.listar().filter(p => p.slug !== slug && enlacesDe(p.cuerpo).includes(slug)).map(p => ({ slug: p.slug, titulo: p.titulo, icono: p.icono }));
}

async function avisarInbeebox(texto) {
  if (!INBEEBOX_URL) return { enviado: false, motivo: 'INBEEBOX_URL no configurado' };
  try {
    const r = await fetch(`${INBEEBOX_URL}/channels/${encodeURIComponent(INBEEBOX_CANAL)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(INBEEBOX_KEY ? { 'X-Agent-Key': INBEEBOX_KEY } : {}) },
      body: JSON.stringify({ sender: INBEEBOX_SENDER, content: texto.slice(0, 10000) }),
      signal: AbortSignal.timeout(4000),
    });
    return { enviado: r.ok, status: r.status };
  } catch (e) {
    return { enviado: false, motivo: e.message };
  }
}

// abierta = slug de la página que la persona tiene en pantalla (la abeja flotante lo manda):
// va primero y completa, para que «esta página» o «aquí» signifiquen algo.
const esSlug = x => typeof x === 'string' && /^[a-z0-9-]{1,200}$/.test(x);
async function preguntarIA(pregunta, abierta) {
  const vista = esSlug(abierta) ? almacen.leer(abierta) : null;
  const hits = buscar(indice, pregunta, 4).filter(h => !vista || h.slug !== vista.slug);
  const trozos = hits.map(h => {
    const p = almacen.leer(h.slug);
    return `### ${p.titulo} (/${p.slug})\n${String(p.cuerpo).slice(0, 2500)}`;
  });
  if (vista) trozos.unshift(`### PÁGINA ABIERTA: ${vista.titulo} (/${vista.slug})\n${String(vista.cuerpo).slice(0, 6000)}`);
  const contexto = trozos.join('\n\n');
  const sistema = 'Eres la IA de BeeDocs (iArtLabs). Contestas en español, directo, usando SOLO las páginas que te paso. Si no está en las páginas, dilo. Cita las páginas como [[slug]].'
    + (vista ? ' La PÁGINA ABIERTA es la que la persona está viendo ahora: «esta página», «aquí» o «esto» se refieren a ella.' : '');
  const r = await ia.chat({ sistema, mensajes: [{ role: 'user', content: `Páginas:\n${contexto || '(ninguna coincide)'}\n\nPregunta: ${pregunta}` }] });
  return { respuesta: r.texto, proveedor: r.proveedor, modelo: r.modelo, nube: ia.esNube(r), fuentes: [...(vista ? [vista.slug] : []), ...hits.map(h => h.slug)], pagina: vista ? vista.slug : null };
}

// ---------- INBEEBOX (bus de la Colmena)
async function inbeebox(metodo, ruta, cuerpo) {
  if (!INBEEBOX_URL) throw new Error('INBEEBOX_URL no está configurado');
  let r;
  try {
    r = await fetch(`${INBEEBOX_URL}${ruta}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...(INBEEBOX_KEY ? { 'X-Agent-Key': INBEEBOX_KEY } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    throw new Error(`INBEEBOX no contestó (${e.cause?.code || e.message})`);
  }
  const t = await r.text();
  let j = t; try { j = JSON.parse(t); } catch { /* texto */ }
  if (!r.ok) throw new Error(`INBEEBOX respondió ${r.status}: ${String(typeof j === 'string' ? j : JSON.stringify(j)).slice(0, 200)}`);
  return j;
}

const CANAL_RE = /^[A-Za-z0-9_.-]{1,60}$/;
async function enviarInbeebox({ canal, texto, menciones, quien, accion = 'inbeebox' }) {
  if (typeof canal !== 'string' || !CANAL_RE.test(canal)) throw new Error('canal inválido');
  if (typeof texto !== 'string' || !texto.trim()) throw new Error('falta el texto');
  const mentions = Array.isArray(menciones) ? menciones.filter(m => typeof m === 'string').slice(0, 20) : [];
  const r = await inbeebox('POST', `/channels/${encodeURIComponent(canal)}/messages`, { sender: INBEEBOX_SENDER, content: texto.slice(0, 10000), mentions });
  const recibo = recibos.emitir({ accion, slug: null, quien, contenido: texto, detalle: { canal, menciones: mentions, sender: INBEEBOX_SENDER } });
  return { enviado: true, canal, recibo: recibo.n, inbeebox: r };
}

// ---------- Herramientas del agente (lógica del servidor directa, sin HTTP a sí mismo)
// NO hay herramienta de borrar: borrar lo hace solo el dueño a mano.
function herramientasAgente(quien) {
  const texto = (v, n) => { if (typeof v !== 'string' || !v.trim()) throw new Error(`falta ${n}`); return v; };
  const leerOError = slug => {
    if (!esSlugValido(slug)) throw new Error('slug inválido');
    const p = almacen.leer(slug);
    if (!p) throw new Error(`no existe la página ${slug}`);
    return p;
  };
  const h = {
    buscar: { args: '{q}', desc: 'busca en todas las páginas (BM25)', fn: ({ q }, c) => {
      const r = buscar(indice, texto(q, 'q'), 8); r.forEach(x => c.fuentes.add(x.slug));
      return r.map(x => ({ slug: x.slug, titulo: x.titulo, fragmento: x.fragmento }));
    } },
    leer_pagina: { args: '{slug}', desc: 'lee una página completa', fn: ({ slug }, c) => {
      const p = leerOError(slug); c.fuentes.add(slug);
      const { cuerpo, ...meta } = p; return { ...meta, cuerpo: String(cuerpo).slice(0, 6000) };
    } },
    listar_paginas: { args: '{categoria?}', desc: 'lista páginas (slug, título, categoría)', fn: ({ categoria }) =>
      almacen.listar().filter(p => !categoria || p.categoria === categoria).slice(0, 100).map(p => ({ slug: p.slug, titulo: p.titulo, categoria: p.categoria || '' })) },
    crear_pagina: { args: '{titulo, cuerpo, categoria?}', desc: 'crea una página nueva en Markdown', fn: async ({ titulo, cuerpo, categoria }, c) => {
      texto(titulo, 'titulo');
      let slug = slugify(titulo);
      if (almacen.existe(slug)) slug = `${slug.slice(0, 70)}-${Date.now().toString(36).slice(-5)}`;
      const p = await guardarPagina(quien, slug, { ...propiedadesNuevas({ titulo, categoria: typeof categoria === 'string' ? categoria : '' }, slug), titulo, cuerpo: typeof cuerpo === 'string' ? cuerpo : '', icono: '🐝' }, 'crear');
      c.fuentes.add(p.slug); return { slug: p.slug, titulo: p.titulo, recibo: p.recibo.n };
    } },
    editar_pagina: { args: '{slug, cuerpo?, titulo?, propiedades?}', desc: 'cambia cuerpo/título/propiedades de una página que ya existe', fn: async ({ slug, cuerpo, titulo, propiedades }, c) => {
      const previo = leerOError(slug);
      const props = propiedades && typeof propiedades === 'object' && !Array.isArray(propiedades) ? propiedades : {};
      const p = await guardarPagina(quien, slug, { ...props, titulo: typeof titulo === 'string' && titulo ? titulo : previo.titulo, ...(typeof cuerpo === 'string' ? { cuerpo } : {}) }, 'editar');
      c.fuentes.add(slug); return { slug, titulo: p.titulo, recibo: p.recibo.n };
    } },
    agregar_a_pagina: { args: '{slug, texto}', desc: 'agrega texto al final de una página', fn: async ({ slug, texto: t }, c) => {
      const previo = leerOError(slug); texto(t, 'texto');
      const p = await guardarPagina(quien, slug, { cuerpo: `${String(previo.cuerpo).replace(/\s+$/, '')}\n\n${t}`.replace(/^\n+/, '') }, 'editar');
      c.fuentes.add(slug); return { slug, recibo: p.recibo.n };
    } },
    enlaces: { args: '{slug}', desc: 'enlaces [[ ]] que salen y que entran a la página', fn: ({ slug }) => {
      const p = leerOError(slug); return { salientes: enlacesDe(p.cuerpo), entrantes: retroenlaces(slug).map(x => x.slug) };
    } },
    proponer_comando: { args: '{comando, por_que}', desc: 'PROPONE un comando para la terminal; NO lo corre, el dueño decide con un clic', fn: ({ comando, por_que }, c) => {
      texto(comando, 'comando');
      c.propuestas.push({ comando: comando.slice(0, 2000), por_que: String(por_que || '').slice(0, 500) });
      return { propuesto: true, nota: 'El dueño lo verá como botón "Correr en terminal".' };
    } },
  };
  const ahora = new Date(agenda.reloj());
  h.programar = { args: '{titulo, cuando, tipo, canal?, contenido, repetir?}', desc: `programa en la agenda. cuando = "YYYY-MM-DDTHH:MM" hora del servidor (ahora es ${aCuando(ahora.getTime())}, zona ${ZONA}). tipo: bzz (despertar Colmena: contenido "BZZ"; quiet: "bzZzZzZZ"), ia (contenido = prompt), recordatorio o nota. repetir: una|diario|habiles|semanal|mensual. NO puedes borrar eventos`, fn: ({ titulo, cuando, tipo, canal, contenido, repetir }) => {
    const ev = agenda.crear({ titulo, cuando, tipo, ...(canal ? { canal } : {}), ...(contenido !== undefined ? { contenido } : {}), ...(repetir ? { repetir } : {}) }, quien);
    recibos.emitir({ accion: 'agenda-crear', slug: null, quien, contenido: JSON.stringify(ev), detalle: { id: ev.id, titulo: ev.titulo, tipo: ev.tipo, cuando: ev.cuando, repetir: ev.repetir.tipo } });
    return { id: ev.id, titulo: ev.titulo, tipo: ev.tipo, cuando: ev.cuando, repetir: ev.repetir.tipo, proximo: ev.proximo ? aCuando(ev.proximo) : null };
  } };
  if (INBEEBOX_URL) {
    h.inbeebox_canales = { args: '{}', desc: 'lista los canales del bus INBEEBOX', fn: () => inbeebox('GET', '/channels') };
    h.inbeebox_leer = { args: '{canal, limite?}', desc: 'lee mensajes de un canal', fn: ({ canal, limite }) => {
      if (typeof canal !== 'string' || !CANAL_RE.test(canal)) throw new Error('canal inválido');
      const n = Math.min(Math.max(Number(limite) || 20, 1), 100);
      return inbeebox('GET', `/channels/${encodeURIComponent(canal)}/messages?limit=${n}`);
    } },
    h.inbeebox_enviar = { args: '{canal, texto, menciones?}', desc: 'manda un mensaje al bus para encargar trabajo a otras sillas (Memo, BeeCode…)', fn: ({ canal, texto: t, menciones }) =>
      enviarInbeebox({ canal, texto: t, menciones, quien }) };
  }
  return h;
}

const RUTAS = [];
const ruta = (metodo, patron, fn, escribe = false) => RUTAS.push({ metodo, patron, fn, escribe });

ruta('GET', /^\/api\/salud$/, () => {
  const c = ia.config();
  return { ok: true, version: VERSION, acceso: ACCESO, paginas: indice.n, recibos: recibos.verificar(), ia: { proveedor: c.proveedor, modelo: c.modelo, nube: ia.esNube(c), ollama: OLLAMA_URL }, inbeebox: Boolean(INBEEBOX_URL), agenda: { zona: ZONA, eventos: agenda.listar().length, avisos: agenda.avisos().length }, terminal: !candadoTerminal({ activa: TERMINAL_ACTIVA, host: HOST, token: TOKEN }), protegido: Boolean(TOKEN), dueno: duenoActual(), herramientas: laboratorio.listar().length };
});

ruta('GET', /^\/api\/paginas$/, () => almacen.listar().map(resumen));

ruta('GET', /^\/api\/paginas\/([a-z0-9-]+)$/, (req, [slug]) => {
  const p = almacen.leer(slug);
  if (!p) throw Object.assign(new Error('no existe esa página'), { status: 404 });
  return { ...p, retroenlaces: retroenlaces(slug), recibos: recibos.dePagina(slug).slice(0, 20) };
});

// Una página nueva nace con sus cuatro propiedades: lo que mande quien la crea manda;
// lo demás: categoría por su nombre, estado "borrador", dueño de esta instalación y fecha de hoy.
function propiedadesNuevas(b, slug) {
  const hoy = new Date(); const p2 = n => String(n).padStart(2, '0');
  const out = {
    categoria: b.categoria || categoriaPorNombre(b.titulo, slug),
    estado: b.estado || 'borrador',
    fecha: b.fecha || `${hoy.getFullYear()}-${p2(hoy.getMonth() + 1)}-${p2(hoy.getDate())}`,
  };
  const d = b.dueno || duenoActual();
  if (d) out.dueno = d;
  return out;
}

async function guardarPagina(quienOReq, slug, cuerpoReq, accion) {
  if (cuerpoReq.titulo !== undefined && typeof cuerpoReq.titulo !== 'string') throw Object.assign(new Error('titulo debe ser texto'), { status: 400 });
  if (cuerpoReq.cuerpo !== undefined && typeof cuerpoReq.cuerpo !== 'string') throw Object.assign(new Error('cuerpo debe ser texto'), { status: 400 });
  const quien = typeof quienOReq === 'string' ? quienOReq : String(quienOReq.headers['x-beedocs-quien'] || cuerpoReq.quien || 'anonimo');
  const props = {};
  for (const [k, v] of Object.entries(cuerpoReq)) {
    if (['slug', 'quien', 'creado', 'actualizado', 'retroenlaces', 'recibos', 'palabras'].includes(k)) continue;
    if (!/^[a-z_][a-z0-9_]{0,30}$/.test(k)) continue;
    if (v !== null && typeof v === 'object') continue;
    props[k] = v;
  }
  const { pagina, texto, nueva } = almacen.guardar({ ...props, slug });
  reindexar();
  const recibo = recibos.emitir({ accion: nueva ? 'crear' : accion, slug: pagina.slug, quien, contenido: texto });
  avisarInbeebox(`[BeeDocs] ${quien} ${nueva ? 'creó' : 'editó'} "${pagina.titulo}" (/${pagina.slug}) · recibo #${recibo.n} ${recibo.hash.slice(0, 12)}`);
  return { ...pagina, recibo };
}

ruta('POST', /^\/api\/paginas$/, async req => {
  const b = await leerCuerpo(req);
  let slug = b.slug && esSlugValido(b.slug) ? b.slug : slugify(b.titulo);
  if (almacen.existe(slug)) slug = `${slug.slice(0, 70)}-${Date.now().toString(36).slice(-5)}`;
  return guardarPagina(req, slug, { ...propiedadesNuevas(b, slug), ...b }, 'crear');
}, true);

ruta('PUT', /^\/api\/paginas\/([a-z0-9-]+)$/, async (req, [slug]) => guardarPagina(req, slug, await leerCuerpo(req), 'editar'), true);

ruta('DELETE', /^\/api\/paginas\/([a-z0-9-]+)$/, (req, [slug]) => {
  if (!almacen.borrar(slug)) throw Object.assign(new Error('no existe esa página'), { status: 404 });
  reindexar();
  const recibo = recibos.emitir({ accion: 'borrar', slug, quien: req.headers['x-beedocs-quien'] || 'anonimo', contenido: null });
  return { ok: true, recibo };
}, true);

ruta('GET', /^\/api\/buscar$/, (req, m, url) => buscar(indice, url.searchParams.get('q') || '', 20));

ruta('GET', /^\/api\/vista$/, (req, m, url) => {
  const cat = url.searchParams.get('categoria');
  const filas = almacen.listar().filter(p => !cat || p.categoria === cat).map(resumen);
  const columnas = [...new Set(filas.flatMap(f => Object.keys(f)))].filter(c => !['slug', 'palabras'].includes(c));
  const categorias = [...new Set(almacen.listar().map(p => p.categoria).filter(Boolean))].sort();
  return { columnas, filas, categorias };
});

// Propiedades fijas: cuántas faltan y botón "Completar" (pone el dueño si lo mandas).
ruta('GET', /^\/api\/propiedades$/, () => {
  const paginas = almacen.listar();
  const faltan = Object.fromEntries(FIJAS.map(f => [f, paginas.filter(p => !String(p[f] ?? '').trim()).map(p => p.slug)]));
  return { fijas: FIJAS, dueno: duenoActual(), dueno_de: process.env.BEEDOCS_DUENO ? 'BEEDOCS_DUENO' : (leerConfig().dueno ? 'datos/config.json' : null), paginas: paginas.length, faltan };
});

ruta('POST', /^\/api\/propiedades\/completar$/, async req => {
  const b = await leerCuerpo(req, 10000);
  if (b.dueno !== undefined) {
    const d = String(b.dueno || '').trim().slice(0, 60);
    if (!d) throw Object.assign(new Error('el dueño no puede ir vacío'), { status: 400 });
    if (/[\n\r]/.test(d)) throw Object.assign(new Error('dueño inválido'), { status: 400 });
    guardarConfig({ ...leerConfig(), dueno: d });
    recibos.emitir({ accion: 'config', slug: null, quien: String(req.headers['x-beedocs-quien'] || 'anonimo'), contenido: null, detalle: { dueno: d } });
  }
  return completarPropiedades({ quien: String(req.headers['x-beedocs-quien'] || 'anonimo') });
}, true);

ruta('GET', /^\/api\/pestanas$/, () => ({ pestanas: pestanas() }));

ruta('GET', /^\/api\/grafo$/, () => {
  const paginas = almacen.listar();
  const existentes = new Set(paginas.map(p => p.slug));
  return {
    nodos: paginas.map(p => ({ id: p.slug, titulo: p.titulo, icono: p.icono, categoria: p.categoria })),
    aristas: paginas.flatMap(p => enlacesDe(p.cuerpo).filter(s => existentes.has(s)).map(s => ({ de: p.slug, a: s }))),
  };
});

// Árbol genealógico: qué nació primero y de qué salió cada página. Solo lectura, sin recibo.
ruta('GET', /^\/api\/genealogia$/, () => genealogia(almacen.listar(), enlacesDe, {
  fechaArchivo: slug => almacen.crudo(slug)?.mtime || '',
}));

ruta('GET', /^\/api\/recibos$/, (req, m, url) => {
  const slug = url.searchParams.get('slug');
  return slug ? recibos.dePagina(slug) : recibos.todos().reverse().slice(0, 200);
});

ruta('GET', /^\/api\/recibos\/verificar$/, () => recibos.verificar());

ruta('POST', /^\/api\/preguntar$/, async req => {
  const b = await leerCuerpo(req, 20000);
  if (!b.pregunta || typeof b.pregunta !== 'string') throw Object.assign(new Error('falta la pregunta'), { status: 400 });
  try {
    return await preguntarIA(b.pregunta.slice(0, 2000), b.pagina);
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: e.status || 503 });
  }
}, true);

// ---------- La abeja le habla a la Colmena: un mensaje al canal de INBEEBOX, con recibo.
ruta('POST', /^\/api\/colmena\/mensaje$/, async req => {
  const b = await leerCuerpo(req, 20000);
  const texto = typeof b.texto === 'string' ? b.texto.trim() : '';
  if (!texto) throw Object.assign(new Error('falta el mensaje'), { status: 400 });
  if (!INBEEBOX_URL) throw Object.assign(new Error('INBEEBOX no está conectado. Arranca BeeDocs con INBEEBOX_URL para hablarle a la Colmena.'), { status: 409 });
  const slug = esSlug(b.pagina) && almacen.leer(b.pagina) ? b.pagina : null;
  const quien = String(req.headers['x-beedocs-quien'] || 'anonimo');
  const cuerpo = texto.slice(0, 4000) + (slug ? `\n(desde BeeDocs, viendo [[${slug}]])` : '');
  const r = await avisarInbeebox(cuerpo);
  if (!r.enviado) throw Object.assign(new Error(`INBEEBOX no recibió el mensaje (${r.motivo || 'estado ' + r.status})`), { status: 502 });
  recibos.emitir({ accion: 'colmena-mensaje', slug, quien, contenido: cuerpo, detalle: { canal: INBEEBOX_CANAL } });
  return { enviado: true, canal: INBEEBOX_CANAL };
}, true);

// ---------- IA: configuración (la llave nunca sale)
ruta('GET', /^\/api\/ia$/, () => ia.estado());

ruta('PUT', /^\/api\/ia$/, async req => {
  const b = await leerCuerpo(req, 20000);
  const c = ia.guardarConfig({ proveedor: b.proveedor, modelo: b.modelo, base_url: b.base_url, llave: b.llave });
  recibos.emitir({ accion: 'ia-config', slug: null, quien: req.headers['x-beedocs-quien'] || 'anonimo', contenido: null, detalle: { proveedor: c.proveedor, modelo: c.modelo, base_url: c.base_url, llave_nueva: Boolean(b.llave) } });
  return ia.estado();
}, true);

ruta('GET', /^\/api\/ia\/modelos$/, async (req, m, url) => {
  const proveedor = url.searchParams.get('proveedor') || ia.config().proveedor;
  return { proveedor, modelos: await ia.modelos(proveedor) };
});

async function correrAgenteIA(mensaje, historial) {
  const c = ia.config();
  const quien = `ia:${c.proveedor}/${c.modelo || 'sin-modelo'}`;
  const r = await correrAgente({ mensaje, historial, chat: x => ia.chat(x), herramientas: herramientasAgente(quien) });
  return { ...r, modelo: r.modelo || c.modelo, proveedor: r.proveedor || c.proveedor, nube: ia.esNube(c) };
}

ruta('POST', /^\/api\/agente$/, async req => {
  const b = await leerCuerpo(req, 200000);
  if (!b.mensaje || typeof b.mensaje !== 'string') throw Object.assign(new Error('falta el mensaje'), { status: 400 });
  return correrAgenteIA(b.mensaje, b.historial);
}, true);

// ---------- Terminal (APAGADA por default; BEEDOCS_TERMINAL=1 la prende)
const terminal = new Terminal({
  timeoutMs: TERMINAL_TIMEOUT_S * 1000,
  alTerminar: f => recibos.emitir({ accion: 'terminal', slug: null, quien: f.quien, contenido: f.comando, detalle: { comando: f.comando.slice(0, 2000), cwd: f.cwd, codigo: f.codigo, senal: f.senal, duracion_ms: f.duracion_ms, truncada: f.truncada } }),
});
function revisarTerminal(req) {
  const motivo = candadoTerminal({ activa: TERMINAL_ACTIVA, host: HOST, token: TOKEN, remoto: req?.socket?.remoteAddress });
  if (motivo) throw Object.assign(new Error(motivo), { status: 403 });
}

ruta('GET', /^\/api\/terminal$/, req => {
  const motivo = candadoTerminal({ activa: TERMINAL_ACTIVA, host: HOST, token: TOKEN, remoto: req.socket.remoteAddress });
  return { activa: !motivo, motivo, timeout_s: TERMINAL_TIMEOUT_S, cwd: process.cwd(), plataforma: process.platform };
});

ruta('POST', /^\/api\/terminal$/, async req => {
  revisarTerminal(req);
  const b = await leerCuerpo(req, 20000);
  return terminal.lanzar({ comando: b.comando, cwd: b.cwd || undefined, quien: String(req.headers['x-beedocs-quien'] || 'anonimo') });
}, true);

ruta('POST', /^\/api\/terminal\/([a-f0-9]{16})\/matar$/, (req, [id]) => {
  revisarTerminal(req);
  if (!terminal.matar(id)) throw Object.assign(new Error('no existe ese proceso'), { status: 404 });
  return { ok: true, id };
}, true);

// ---------- Emparejar dispositivos: el código del QR sirve una vez y se cambia por un token propio.
ruta('POST', /^\/api\/emparejar$/, () => {
  const url = direccionPublica({ publica: process.env.BEEDOCS_PUBLICA, hosts: [HOST, ...String(process.env.BEEDOCS_HOST_EXTRA || '').split(',').map(x => x.trim()).filter(Boolean)], puerto: PUERTO, esLocal });
  if (!url) throw Object.assign(new Error('Este BeeDocs solo se abre en esta computadora. Para conectar un celular tiene que estar compartido en tu red.'), { status: 409 });
  const { codigo, vence_s } = emparejador.crearCodigo();
  return { codigo, vence_s, url: `${url}/#/emparejar/${codigo}` };
}, true);

ruta('POST', /^\/api\/emparejar\/usar$/, async req => {
  const b = await leerCuerpo(req, 2000);
  const d = emparejador.usar(b.codigo, b.nombre);
  if (!d) throw Object.assign(new Error('Este código ya se usó o venció. Saca otro en tu computadora.'), { status: 410 });
  recibos.emitir({ accion: 'emparejar', slug: null, quien: d.nombre, contenido: d.id, detalle: { id: d.id, nombre: d.nombre } });
  return d;
});

ruta('GET', /^\/api\/dispositivos$/, () => ({ dispositivos: emparejador.listar() }), true);

ruta('POST', /^\/api\/dispositivos\/([a-f0-9]{12})\/quitar$/, (req, [id]) => {
  const d = emparejador.quitar(id);
  if (!d) throw Object.assign(new Error('no existe ese dispositivo'), { status: 404 });
  recibos.emitir({ accion: 'desemparejar', slug: null, quien: String(req.headers['x-beedocs-quien'] || 'anonimo'), contenido: id, detalle: d });
  return d;
}, true);

// ---------- Laboratorio: herramientas registradas que se prueban y corren aquí mismo.
ruta('GET', /^\/api\/herramientas$/, req => ({
  herramientas: laboratorio.listar(),
  terminal: candadoTerminal({ activa: TERMINAL_ACTIVA, host: HOST, token: TOKEN, remoto: req.socket.remoteAddress }) || null,
  carpeta_local: laboratorio.dirLocal,
}));

ruta('POST', /^\/api\/herramientas$/, async req => {
  revisarTerminal(req); // registrar = dejar un comando listo para correr: mismo candado que la terminal
  const h = laboratorio.registrar(await leerCuerpo(req, 20000));
  recibos.emitir({ accion: 'herramienta', slug: null, quien: String(req.headers['x-beedocs-quien'] || 'anonimo'), contenido: JSON.stringify(h), detalle: { id: h.id, nueva: h.nueva, comando: h.comando.slice(0, 500) } });
  return h;
}, true);

ruta('POST', /^\/api\/herramientas\/([a-z0-9-]+)\/(correr|probar)$/, async (req, [id, accion]) => {
  revisarTerminal(req);
  const r = laboratorio.resolver(id, accion);
  return { ...terminal.lanzar({ comando: r.comando, cwd: r.cwd, quien: `laboratorio:${id}:${accion}` }), herramienta: id, accion };
}, true);

// SSE de un proceso: stdout, stderr y fin (código de salida).
function streamTerminal(req, res, id) {
  revisarTerminal(req);
  const p = terminal.obtener(id);
  if (!p) return enviar(res, 404, { error: 'no existe ese proceso' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
  let terminado = false;
  const soltar = terminal.escuchar(id, ev => {
    res.write(`event: ${ev.tipo}\ndata: ${JSON.stringify(ev.datos)}\n\n`);
    if (ev.tipo === 'fin') { terminado = true; queueMicrotask(() => { soltar?.(); res.end(); }); }
  });
  req.on('close', () => { if (!terminado) soltar(); });
}

function servirEstatico(res, rel) {
  const base = path.join(RAIZ, 'public');
  const archivo = path.normalize(path.join(base, rel));
  if (!archivo.startsWith(base + path.sep) && archivo !== base) return enviar(res, 403, { error: 'prohibido' });
  if (!fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) return false;
  enviar(res, 200, fs.readFileSync(archivo), TIPOS[path.extname(archivo)] || 'application/octet-stream');
  return true;
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  try {
    const mt = req.method === 'GET' && url.pathname.match(/^\/api\/terminal\/([a-f0-9]{16})$/);
    if (mt) {
      if (!autorizado(req)) return enviar(res, 401, sinPermiso());
      return streamTerminal(req, res, mt[1]);
    }
    if (url.pathname.startsWith('/api/')) {
      for (const r of RUTAS) {
        const m = r.metodo === req.method && url.pathname.match(r.patron);
        if (!m) continue;
        if (r.escribe && !autorizado(req)) return enviar(res, 401, sinPermiso());
        const out = await r.fn(req, m.slice(1), url);
        return enviar(res, 200, out);
      }
      return enviar(res, 404, { error: 'ruta no encontrada' });
    }
    if (req.method !== 'GET') return enviar(res, 405, { error: 'método no permitido' });
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    if (servirEstatico(res, rel) === false) servirEstatico(res, 'index.html');
  } catch (e) {
    enviar(res, e.status || 500, { error: e.message });
  }
});

// ---------- Agenda: calendario + BZZ y tareas programadas
const ZONA = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
const BITACORA = 'agenda-bitacora';

async function ejecutarEvento(ev) {
  if (ev.tipo === 'nota') return 'nota: solo calendario';
  if (ev.tipo === 'bzz') {
    if (!INBEEBOX_URL) throw new Error('INBEEBOX_URL no está configurado: el BZZ no salió');
    const r = await enviarInbeebox({ canal: ev.canal || 'ops', texto: ev.contenido || 'BZZ', menciones: ev.menciones, quien: `agenda:${ev.id}`, accion: 'bzz' });
    return { enviado: true, canal: r.canal, recibo: r.recibo };
  }
  if (ev.tipo === 'recordatorio') {
    if (!INBEEBOX_URL) return 'aviso en la UI (INBEEBOX apagado)';
    const r = await enviarInbeebox({ canal: ev.canal || 'ops', texto: `[BeeDocs ⏰] ${ev.titulo}${ev.contenido ? ' — ' + ev.contenido : ''}`, menciones: ev.menciones, quien: `agenda:${ev.id}` });
    return { aviso_ui: true, inbeebox: true, recibo: r.recibo };
  }
  // ia: corre el agente con el prompt guardado y lo apunta en la bitácora
  const r = await correrAgenteIA(ev.contenido, []);
  const entrada = `### ${new Date(agenda.reloj()).toISOString().slice(0, 16).replace('T', ' ')} · ${ev.titulo}\n\n${r.respuesta || '(sin respuesta)'}${r.pasos.length ? `\n\nPasos: ${r.pasos.map(p => p.accion).join(' → ')}` : ''}`;
  const previa = almacen.leer(BITACORA);
  const p = await guardarPagina(`agenda:${ev.id}`, BITACORA, previa
    ? { cuerpo: `${String(previa.cuerpo).replace(/\s+$/, '')}\n\n${entrada}` }
    : { titulo: 'Bitácora de la agenda', icono: '📅', categoria: 'agenda', cuerpo: entrada }, previa ? 'editar' : 'crear');
  return { pagina: BITACORA, recibo: p.recibo.n, pasos: r.pasos.length, modelo: r.modelo };
}

const agenda = new Agenda({
  archivo: path.join(DATOS, 'agenda.json'),
  ejecutar: ev => ejecutarEvento(ev),
  alDisparar: d => recibos.emitir({ accion: 'agenda', slug: d.evento.tipo === 'ia' && d.estado !== 'error' && d.estado !== 'perdido' ? BITACORA : null, quien: `agenda:${d.evento.id}`, contenido: JSON.stringify({ resultado: d.resultado, error: d.error }), detalle: { id: d.evento.id, titulo: d.evento.titulo, tipo: d.evento.tipo, estado: d.estado, cuando: d.cuando, manual: d.manual, resultado: d.resultado, error: d.error } }),
});
servidor.on('listening', () => agenda.arrancar(30000));
servidor.on('close', () => agenda.parar());

const reciboAgenda = (req, operacion, ev) => recibos.emitir({ accion: 'agenda-' + operacion, slug: null, quien: req.headers['x-beedocs-quien'] || 'anonimo', contenido: JSON.stringify(ev), detalle: { id: ev.id, titulo: ev.titulo, tipo: ev.tipo, cuando: ev.cuando, repetir: ev.repetir?.tipo } });

ruta('GET', /^\/api\/agenda$/, (req, m, url) => {
  const hoy = new Date(agenda.reloj());
  const d = parsearCuando(url.searchParams.get('desde') || '') ?? new Date(hoy.getFullYear(), hoy.getMonth(), 1).getTime();
  const hRaw = parsearCuando(url.searchParams.get('hasta') || '');
  const h = hRaw != null ? hRaw + 86399999 : new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59).getTime();
  if (h - d > 400 * 86400000) throw Object.assign(new Error('rango muy grande (máx. 400 días)'), { status: 400 });
  const eventos = agenda.listar().map(ev => ({ ...ev, ocurrencias: ocurrencias(ev, d, h) })).filter(ev => ev.ocurrencias.length);
  const paginas = almacen.listar().filter(p => {
    const t = parsearCuando(String(p.fecha || ''));
    return t != null && t >= d && t <= h;
  }).map(p => ({ slug: p.slug, titulo: p.titulo, icono: p.icono, fecha: p.fecha, categoria: p.categoria }));
  return { zona: ZONA, ahora: aCuando(agenda.reloj()), desde: aCuando(d), hasta: aCuando(h), eventos, paginas, inbeebox: Boolean(INBEEBOX_URL) };
});

ruta('GET', /^\/api\/agenda\/avisos$/, () => ({ avisos: agenda.avisos() }));
ruta('POST', /^\/api\/agenda\/avisos\/vistos$/, () => ({ vistos: agenda.marcarVistos() }), true);

ruta('POST', /^\/api\/agenda$/, async req => {
  const b = await leerCuerpo(req, 50000);
  const ev = agenda.crear(b, req.headers['x-beedocs-quien'] || 'anonimo');
  reciboAgenda(req, 'crear', ev);
  return ev;
}, true);

ruta('PUT', /^\/api\/agenda\/([a-f0-9]{12})$/, async (req, [id]) => {
  const ev = agenda.editar(id, await leerCuerpo(req, 50000));
  reciboAgenda(req, 'editar', ev);
  return ev;
}, true);

ruta('DELETE', /^\/api\/agenda\/([a-f0-9]{12})$/, (req, [id]) => {
  const ev = agenda.borrar(id);
  reciboAgenda(req, 'borrar', ev);
  return { ok: true, id };
}, true);

ruta('POST', /^\/api\/agenda\/([a-f0-9]{12})\/probar$/, async (req, [id]) => {
  const ev = agenda.obtener(id);
  if (!ev) throw Object.assign(new Error('no existe ese evento'), { status: 404 });
  const r = await agenda.disparar(ev, { manual: true, cuando: aCuando(agenda.reloj()) });
  return { ...r, evento: agenda.obtener(id) };
}, true);

function abrirNavegador(url) {
  const { spawn } = require('node:child_process');
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* sin navegador: no pasa nada */ }
}

// Compartido en la red y sin BEEDOCS_TOKEN ya no impide arrancar: se entra por QR. Desde esta
// máquina se escribe directo; cualquier otro dispositivo se conecta antes en «Conectar celular».
// BEEDOCS_SIN_TOKEN=1 lo deja abierto a quien llegue (bajo tu propio riesgo).
const AVISO_ACCESO = {
  local: 'solo esta computadora',
  token: 'con token (BEEDOCS_TOKEN) o dispositivo conectado por QR',
  qr: 'por QR: aquí escribes directo; los demás dispositivos se conectan en «Conectar celular»',
  abierto: 'ABIERTO: cualquiera que llegue puede escribir (BEEDOCS_SIN_TOKEN=1)',
};

if (require.main === module) {
  servidor.listen(PUERTO, HOST, () => {
    console.log(`🐝 BeeDocs ${VERSION} en http://${HOST}:${PUERTO}`);
    console.log(`   datos: ${DATOS}`);
    const c = ia.config();
    console.log(`   IA: ${c.proveedor} (${c.modelo || 'sin modelo'})${ia.esNube(c) ? ' · NUBE: tus páginas salen a Internet' : ' · local'} · INBEEBOX: ${INBEEBOX_URL || 'apagado'} · token: ${TOKEN ? 'sí' : 'no'}`);
    console.log(`   quién escribe: ${AVISO_ACCESO[ACCESO]}`);
    const mt = candadoTerminal({ activa: TERMINAL_ACTIVA, host: HOST, token: TOKEN });
    console.log(`   terminal: ${mt ? 'apagada/bloqueada' : 'PRENDIDA'}`);
    if (EMPAQUETADO && process.env.BEEDOCS_NO_NAVEGADOR !== '1') abrirNavegador(`http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PUERTO}`);
  });
  // BEEDOCS_HOST_EXTRA: direcciones extra (separadas por coma) con el mismo servidor,
  // p.ej. HOST = IP de Tailscale y EXTRA = 127.0.0.1 para seguir entrando local en la misma máquina.
  for (const extra of String(process.env.BEEDOCS_HOST_EXTRA || '').split(',').map(s => s.trim()).filter(h => h && h !== HOST)) {
    const otro = http.createServer(servidor.listeners('request')[0]);
    otro.on('error', e => console.log(`   (no pude escuchar también en ${extra}:${PUERTO}: ${e.code || e.message})`));
    otro.listen(PUERTO, extra, () => console.log(`   también en http://${extra}:${PUERTO}`));
  }
}

module.exports = { servidor, almacen, recibos, ia, terminal, agenda, laboratorio, completarPropiedades, ACCESO };
