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

const VERSION = '0.1.0';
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

fs.mkdirSync(path.join(DATOS, 'paginas'), { recursive: true });
const almacen = new Almacen(path.join(DATOS, 'paginas'));
const recibos = new Recibos(path.join(DATOS, 'recibos.jsonl'));
let indice = crearIndice(almacen.listar());
const reindexar = () => { indice = crearIndice(almacen.listar()); };

// Primera vez: copia las páginas de ejemplo.
(function sembrar() {
  if (almacen.listar().length) return;
  const ejemplos = path.join(RAIZ, 'paginas');
  if (!fs.existsSync(ejemplos)) return;
  for (const f of fs.readdirSync(ejemplos).filter(x => x.endsWith('.md'))) {
    fs.copyFileSync(path.join(ejemplos, f), path.join(DATOS, 'paginas', f));
    recibos.emitir({ accion: 'sembrar', slug: f.slice(0, -3), quien: 'instalador', contenido: fs.readFileSync(path.join(ejemplos, f), 'utf8') });
  }
  reindexar();
})();

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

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

function autorizado(req) {
  if (!TOKEN) return true;
  const h = req.headers['authorization'] || '';
  const t = req.headers['x-beedocs-token'] || (h.startsWith('Bearer ') ? h.slice(7) : '');
  return t === TOKEN;
}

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

async function preguntarIA(pregunta) {
  const hits = buscar(indice, pregunta, 4);
  const contexto = hits.map(h => {
    const p = almacen.leer(h.slug);
    return `### ${p.titulo} (/${p.slug})\n${String(p.cuerpo).slice(0, 2500)}`;
  }).join('\n\n');
  const sistema = 'Eres la IA de BeeDocs (iArtLabs). Contestas en español, directo, usando SOLO las páginas que te paso. Si no está en las páginas, dilo. Cita las páginas como [[slug]].';
  const r = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODELO, stream: false,
      messages: [{ role: 'system', content: sistema }, { role: 'user', content: `Páginas:\n${contexto || '(ninguna coincide)'}\n\nPregunta: ${pregunta}` }],
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw Object.assign(new Error(`Ollama respondió ${r.status}`), { status: 502 });
  const j = await r.json();
  return { respuesta: j.message?.content || '', modelo: MODELO, fuentes: hits.map(h => h.slug) };
}

const RUTAS = [];
const ruta = (metodo, patron, fn, escribe = false) => RUTAS.push({ metodo, patron, fn, escribe });

ruta('GET', /^\/api\/salud$/, () => ({ ok: true, version: VERSION, paginas: indice.n, recibos: recibos.verificar(), ia: { ollama: OLLAMA_URL, modelo: MODELO }, inbeebox: Boolean(INBEEBOX_URL), protegido: Boolean(TOKEN) }));

ruta('GET', /^\/api\/paginas$/, () => almacen.listar().map(resumen));

ruta('GET', /^\/api\/paginas\/([a-z0-9-]+)$/, (req, [slug]) => {
  const p = almacen.leer(slug);
  if (!p) throw Object.assign(new Error('no existe esa página'), { status: 404 });
  return { ...p, retroenlaces: retroenlaces(slug), recibos: recibos.dePagina(slug).slice(0, 20) };
});

async function guardarPagina(req, slug, cuerpoReq, accion) {
  if (cuerpoReq.titulo !== undefined && typeof cuerpoReq.titulo !== 'string') throw Object.assign(new Error('titulo debe ser texto'), { status: 400 });
  if (cuerpoReq.cuerpo !== undefined && typeof cuerpoReq.cuerpo !== 'string') throw Object.assign(new Error('cuerpo debe ser texto'), { status: 400 });
  const quien = String(req.headers['x-beedocs-quien'] || cuerpoReq.quien || 'anonimo');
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
  return guardarPagina(req, slug, b, 'crear');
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

ruta('GET', /^\/api\/grafo$/, () => {
  const paginas = almacen.listar();
  const existentes = new Set(paginas.map(p => p.slug));
  return {
    nodos: paginas.map(p => ({ id: p.slug, titulo: p.titulo, icono: p.icono, categoria: p.categoria })),
    aristas: paginas.flatMap(p => enlacesDe(p.cuerpo).filter(s => existentes.has(s)).map(s => ({ de: p.slug, a: s }))),
  };
});

ruta('GET', /^\/api\/recibos$/, (req, m, url) => {
  const slug = url.searchParams.get('slug');
  return slug ? recibos.dePagina(slug) : recibos.todos().reverse().slice(0, 200);
});

ruta('GET', /^\/api\/recibos\/verificar$/, () => recibos.verificar());

ruta('POST', /^\/api\/preguntar$/, async req => {
  const b = await leerCuerpo(req, 20000);
  if (!b.pregunta || typeof b.pregunta !== 'string') throw Object.assign(new Error('falta la pregunta'), { status: 400 });
  try {
    return await preguntarIA(b.pregunta.slice(0, 2000));
  } catch (e) {
    throw Object.assign(new Error(`La IA local no contestó (${e.message}). Revisa que Ollama esté corriendo en ${OLLAMA_URL} con el modelo ${MODELO}.`), { status: e.status || 503 });
  }
}, true);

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
    if (url.pathname.startsWith('/api/')) {
      for (const r of RUTAS) {
        const m = r.metodo === req.method && url.pathname.match(r.patron);
        if (!m) continue;
        if (r.escribe && !autorizado(req)) return enviar(res, 401, { error: 'falta el token de BeeDocs' });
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

function abrirNavegador(url) {
  const { spawn } = require('node:child_process');
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* sin navegador: no pasa nada */ }
}

if (require.main === module) {
  servidor.listen(PUERTO, HOST, () => {
    console.log(`🐝 BeeDocs ${VERSION} en http://${HOST}:${PUERTO}`);
    console.log(`   datos: ${DATOS}`);
    console.log(`   IA: ${OLLAMA_URL} (${MODELO}) · INBEEBOX: ${INBEEBOX_URL || 'apagado'} · token: ${TOKEN ? 'sí' : 'no'}`);
    if (EMPAQUETADO && process.env.BEEDOCS_NO_NAVEGADOR !== '1') abrirNavegador(`http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PUERTO}`);
  });
}

module.exports = { servidor, almacen, recibos };
