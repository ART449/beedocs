'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Propiedades fijas: lector con CRLF/BOM/frontmatter doble, alias de Notion, deducción,
// pasada de arranque con respaldo y recibo, botón Completar con dueño y páginas nuevas.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsear, Almacen } = require('../lib/store');
const { completar, categoriaPorNombre, aFecha, propsDelCuerpo } = require('../lib/propiedades');

// Datos de una instalación "vieja": antes de cargar el servidor.
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-props-'));
const PAG = path.join(DATOS, 'paginas');
fs.mkdirSync(PAG, { recursive: true });
const PAGINAS = {
  // Semilla copiada en Windows: CRLF + BOM. Antes salía TODO vacío (hasta el título).
  'inicio.md': '\uFEFF---\r\ntitulo: Inicio\r\nicono: 🐝\r\ncategoria: guia\r\nestado: activa\r\n---\r\n\r\n# Bienvenido a BeeDocs\r\n',
  // Guardada por la versión vieja sobre un archivo CRLF: frontmatter doble pegado al cuerpo.
  'manual-rapido.md': '---\ntitulo: manual-rapido\nactualizado: 2026-12-20T10:00:00.000Z\n---\n\n---\r\ntitulo: Manual rápido\r\ncategoria: guia\r\nestado: activa\r\n---\r\n\r\n# Manual rápido\r\n',
  // Migrada de Notion con propiedades en el cuerpo, sin frontmatter.
  'brief-comercial.md': '# Brief comercial\n\nStatus: En curso\nOwner: Art\nCreated: December 3, 2026 6:22 PM\n\nTexto del brief.\n',
  // Migrada con alias en el frontmatter.
  'dashboard-principal.md': '---\ntitulo: Dashboard principal\nStatus: Activo\nCategory: tablero\n---\n\n# Dashboard\n',
  // Migrada sin nada: todo se deduce.
  'catalogo-html-63.md': '---\ntitulo: Catálogo HTML #63\n---\n\nlista\n',
  'fuga-entre-bares.md': '---\ntitulo: Fuga entre bares\nestado: idea\n---\n\nhistoria\n',
};
for (const [f, t] of Object.entries(PAGINAS)) fs.writeFileSync(path.join(PAG, f), t);
process.env.BEEDOCS_DATOS = DATOS;
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
delete process.env.BEEDOCS_TOKEN; delete process.env.INBEEBOX_URL; delete process.env.BEEDOCS_DUENO; delete process.env.BEEDOCS_COMPLETAR;
const { servidor, almacen, recibos } = require('../server');

let base;
test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); }));
const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'prueba' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};

test('parsear aguanta CRLF y BOM', () => {
  const r = parsear(PAGINAS['inicio.md']);
  assert.deepEqual(r.meta, { titulo: 'Inicio', icono: '🐝', categoria: 'guia', estado: 'activa' });
  assert.equal(r.cuerpo, '# Bienvenido a BeeDocs\n');
  assert.equal(r.reparada, true);
  assert.equal(parsear('---\ntitulo: X\n---\n\nhola').reparada, false);
});

test('parsear rescata el frontmatter doble y su título real', () => {
  const r = parsear(PAGINAS['manual-rapido.md']);
  assert.equal(r.meta.titulo, 'Manual rápido');
  assert.equal(r.meta.categoria, 'guia');
  assert.equal(r.meta.actualizado, '2026-12-20T10:00:00.000Z');
  assert.equal(r.cuerpo, '# Manual rápido\n');
  assert.equal(r.reparada, true);
});

test('alias y propiedades estilo Notion en el cuerpo', () => {
  assert.deepEqual(propsDelCuerpo(PAGINAS['brief-comercial.md']), { estado: 'En curso', dueno: 'Art', fecha: 'December 3, 2026 6:22 PM' });
  assert.equal(aFecha('December 3, 2026 6:22 PM'), '2026-12-03');
  assert.equal(aFecha('21/12/2026'), '2026-12-21');
  assert.equal(aFecha('2026-12-21T09:30:00Z'), '2026-12-21T09:30');
  assert.equal(aFecha('mañana'), null);
});

test('categoría por nombre', () => {
  assert.equal(categoriaPorNombre('Brief comercial'), 'comercial');
  assert.equal(categoriaPorNombre('Dashboard principal'), 'tablero');
  assert.equal(categoriaPorNombre('Catálogo HTML #63'), 'catalogo');
  assert.equal(categoriaPorNombre('Fuga entre bares'), 'creativo');
  assert.equal(categoriaPorNombre('Manual rápido'), 'guia');
  assert.equal(categoriaPorNombre('Cosa rara', 'cosa-rara'), 'general');
});

test('completar nunca pisa lo que ya está', () => {
  const r = completar({ titulo: 'Fuga entre bares', estado: 'idea', creado: '2026-12-01T00:00:00Z' }, { dueno: 'Art' });
  assert.deepEqual(r.valores, { estado: 'idea', categoria: 'creativo', fecha: '2026-12-01', dueno: 'Art' });
  assert.equal(r.origen.estado, 'pagina');
  assert.equal(completar({ titulo: 'x' }, {}).origen.dueno, 'falta');
});

test('al arrancar: llena categoría, estado y fecha; repara; respalda; deja recibo; no inventa dueño', () => {
  for (const slug of Object.keys(PAGINAS).map(f => f.slice(0, -3))) {
    const p = almacen.leer(slug);
    for (const k of ['categoria', 'estado', 'fecha']) assert.ok(String(p[k] || '').trim(), `${slug}.${k} vacío`);
    assert.match(p.fecha, /^\d{4}-\d{2}-\d{2}/);
  }
  assert.equal(almacen.leer('inicio').titulo, 'Inicio');
  assert.equal(almacen.leer('inicio').estado, 'activa', 'no pisa');
  assert.equal(almacen.leer('fuga-entre-bares').estado, 'idea', 'no pisa');
  assert.equal(almacen.leer('fuga-entre-bares').categoria, 'creativo');
  assert.equal(almacen.leer('catalogo-html-63').estado, 'por revisar');
  assert.equal(almacen.leer('dashboard-principal').estado, 'Activo', 'alias Status');
  assert.equal(almacen.leer('dashboard-principal').categoria, 'tablero', 'alias Category');
  const brief = almacen.leer('brief-comercial');
  assert.equal(brief.titulo, 'Brief comercial', 'título del # cuando no hay frontmatter');
  assert.equal(brief.dueno, 'Art'); assert.equal(brief.estado, 'En curso'); assert.equal(brief.fecha, '2026-12-03');
  assert.equal(almacen.leer('catalogo-html-63').dueno, undefined, 'sin dueño configurado no se inventa');
  // Ya no queda CRLF ni frontmatter doble en disco.
  const crudo = fs.readFileSync(path.join(PAG, 'manual-rapido.md'), 'utf8');
  assert.equal((crudo.match(/^---$/gm) || []).length, 2);
  assert.ok(!crudo.includes('\r'));
  assert.ok(!fs.readFileSync(path.join(PAG, 'inicio.md'), 'utf8').includes('\r'));
  // Respaldo del original tal cual.
  const resp = fs.readdirSync(path.join(DATOS, 'respaldos'));
  assert.equal(resp.length, 1);
  assert.equal(fs.readFileSync(path.join(DATOS, 'respaldos', resp[0], 'inicio.md'), 'utf8'), PAGINAS['inicio.md']);
  const comp = recibos.todos().filter(r => r.accion === 'completar');
  assert.equal(comp.length, 6);
  assert.equal(recibos.verificar().ok, true);
});

test('GET /api/propiedades dice qué falta; Completar con dueño lo llena y lo guarda', async () => {
  let r = await api('GET', '/api/propiedades');
  assert.equal(r.json.dueno, '');
  assert.equal(r.json.faltan.dueno.length, 5, 'todas menos brief-comercial');
  assert.deepEqual(r.json.faltan.categoria, []);
  assert.equal((await api('POST', '/api/propiedades/completar', { dueno: '' })).status, 400);
  r = await api('POST', '/api/propiedades/completar', { dueno: 'Art' });
  assert.equal(r.status, 200);
  assert.equal(r.json.completadas.length, 5);
  assert.equal(JSON.parse(fs.readFileSync(path.join(DATOS, 'config.json'), 'utf8')).dueno, 'Art');
  r = await api('GET', '/api/propiedades');
  assert.deepEqual(Object.values(r.json.faltan).flat(), []);
  assert.equal(r.json.dueno, 'Art'); assert.equal(r.json.dueno_de, 'datos/config.json');
  // Segunda vez no hay nada que hacer.
  r = await api('POST', '/api/propiedades/completar', {});
  assert.equal(r.json.completadas.length, 0); assert.equal(r.json.reparadas.length, 0);
  // "actualizado" no se movió por completar.
  assert.equal(almacen.leer('manual-rapido').actualizado, '2026-12-20T10:00:00.000Z');
});

test('una página nueva nace con las cuatro propiedades', async () => {
  const r = await api('POST', '/api/paginas', { titulo: 'Propuesta para la florería', cuerpo: 'x' });
  assert.equal(r.status, 200);
  assert.equal(r.json.categoria, 'comercial');
  assert.equal(r.json.estado, 'borrador');
  assert.equal(r.json.dueno, 'Art');
  assert.match(r.json.fecha, /^\d{4}-\d{2}-\d{2}$/);
  const m = await api('POST', '/api/paginas', { titulo: 'Con lo mío', categoria: 'ideas', estado: 'lista', dueno: 'Felipe', fecha: '2027-01-02', cuerpo: '' });
  assert.deepEqual([m.json.categoria, m.json.estado, m.json.dueno, m.json.fecha], ['ideas', 'lista', 'Felipe', '2027-01-02']);
});

test('la vista tabla y el filtro ven las categorías completadas', async () => {
  const r = await api('GET', '/api/vista');
  for (const c of ['comercial', 'creativo', 'guia', 'tablero', 'catalogo']) assert.ok(r.json.categorias.includes(c), c);
  for (const f of r.json.filas) for (const k of ['categoria', 'estado', 'dueno', 'fecha']) assert.ok(String(f[k] || '').trim(), `${f.slug}.${k}`);
});

test('Almacen.guardar con tocar=false conserva "actualizado"', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-alm-'));
  const a = new Almacen(dir);
  a.guardar({ slug: 'x', titulo: 'X', cuerpo: 'y' });
  const antes = a.leer('x').actualizado;
  a.guardar({ slug: 'x', estado: 'lista' }, { tocar: false });
  assert.equal(a.leer('x').actualizado, antes);
  assert.equal(a.leer('x').estado, 'lista');
});
