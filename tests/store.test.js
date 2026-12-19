'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Almacen, slugify, esSlugValido, parsear, serializar, enlacesDe } = require('../lib/store');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-store-'));
const dormir = ms => new Promise(r => setTimeout(r, ms));

test('slugify quita acentos y símbolos', () => {
  assert.equal(slugify('Canción Ñandú Épica!'), 'cancion-nandu-epica');
  assert.equal(slugify('  Hola   Mundo  '), 'hola-mundo');
});

test('slugify vacío da un slug válido de respaldo', () => {
  for (const v of ['', null, undefined, '!!!', '   ']) {
    const s = slugify(v);
    assert.match(s, /^pagina-/);
    assert.ok(esSlugValido(s), `inválido: ${s}`);
  }
});

test('slugify recorta a 80 y sigue siendo válido', () => {
  const s = slugify('a'.repeat(200));
  assert.equal(s.length, 80);
  assert.ok(esSlugValido(s));
});

test('esSlugValido rechaza peligrosos', () => {
  for (const v of ['../x', 'Mayus', 'a/b', '', '-x', 'a b', 'x'.repeat(81), null, 42, '..', 'a.md', 'a\0b']) {
    assert.equal(esSlugValido(v), false, `debió rechazar ${JSON.stringify(v)}`);
  }
  for (const v of ['a', 'hola-mundo', '0abc', 'x'.repeat(80)]) assert.equal(esSlugValido(v), true, v);
});

test('parsear/serializar ida y vuelta con valores difíciles', () => {
  const meta = {
    titulo: 'Título: con dos puntos',
    nota: 'dice "hola" y # hash',
    multi: 'línea 1\nlínea 2',
    espacios: '  con espacios  ',
    url: 'http://x.com:80/a',
    simple: 'normal',
    comillas: '"entre comillas"',
    barra: 'a\\b "c"',
  };
  const cuerpo = '# Hola\n\nTexto con --- y : cosas\n\n---\n\nfin\n';
  const txt = serializar(meta, cuerpo);
  const r = parsear(txt);
  assert.deepEqual(r.meta, meta);
  assert.equal(r.cuerpo, cuerpo);
});

test('serializar omite vacíos/null y normaliza CRLF en el cuerpo', () => {
  const txt = serializar({ a: 'x', b: '', c: null, d: undefined }, 'l1\r\nl2');
  const r = parsear(txt);
  assert.deepEqual(r.meta, { a: 'x' });
  assert.equal(r.cuerpo, 'l1\nl2');
});

test('parsear sin frontmatter devuelve todo como cuerpo', () => {
  const r = parsear('solo texto\nmás');
  assert.deepEqual(r.meta, {});
  assert.equal(r.cuerpo, 'solo texto\nmás');
});

test('parsear con meta vacía', () => {
  const r = parsear(serializar({}, 'hola'));
  assert.deepEqual(r.meta, {});
  assert.equal(r.cuerpo, 'hola');
});

test('Almacen.guardar crea, conserva creado y actualiza actualizado', async () => {
  const a = new Almacen(tmp());
  const g1 = a.guardar({ titulo: 'Mi Página', cuerpo: 'uno' });
  assert.equal(g1.nueva, true);
  assert.equal(g1.pagina.slug, 'mi-pagina');
  const creado = g1.pagina.creado;
  await dormir(15);
  const g2 = a.guardar({ slug: 'mi-pagina', titulo: 'Mi Página', cuerpo: 'dos' });
  assert.equal(g2.nueva, false);
  assert.equal(g2.pagina.creado, creado);
  assert.ok(g2.pagina.actualizado > g1.pagina.actualizado);
  assert.equal(g2.pagina.cuerpo, 'dos');
});

test('guardar sin cuerpo/titulo conserva los previos', () => {
  const a = new Almacen(tmp());
  a.guardar({ slug: 'p', titulo: 'T', cuerpo: 'cuerpo original' });
  const g = a.guardar({ slug: 'p', icono: '🐝' });
  assert.equal(g.pagina.titulo, 'T');
  assert.equal(g.pagina.cuerpo, 'cuerpo original');
  assert.equal(g.pagina.icono, '🐝');
});

test('guardar propiedades extra y se conservan entre guardados', () => {
  const a = new Almacen(tmp());
  a.guardar({ titulo: 'X', cuerpo: '', categoria: 'ideas', icono: '💡', estado: 'abierto: sí' });
  const p = a.leer('x');
  assert.equal(p.categoria, 'ideas');
  assert.equal(p.icono, '💡');
  assert.equal(p.estado, 'abierto: sí');
  a.guardar({ slug: 'x', titulo: 'X', cuerpo: 'nuevo' });
  assert.equal(a.leer('x').categoria, 'ideas');
});

test('leer inexistente da null; slug inválido lanza con status 400', () => {
  const a = new Almacen(tmp());
  assert.equal(a.leer('no-hay'), null);
  assert.throws(() => a.leer('../x'), e => e.status === 400);
  assert.throws(() => a.guardar({ slug: '../x', titulo: 't' }), e => e.status === 400);
  assert.equal(a.existe('../x'), false);
});

test('borrar elimina y devuelve false si no existe', () => {
  const a = new Almacen(tmp());
  a.guardar({ titulo: 'Borrame', cuerpo: 'x' });
  assert.equal(a.existe('borrame'), true);
  assert.equal(a.borrar('borrame'), true);
  assert.equal(a.existe('borrame'), false);
  assert.equal(a.borrar('borrame'), false);
});

test('listar ordena por actualizado descendente', async () => {
  const a = new Almacen(tmp());
  a.guardar({ titulo: 'A' }); await dormir(10);
  a.guardar({ titulo: 'B' }); await dormir(10);
  a.guardar({ titulo: 'C' }); await dormir(10);
  a.guardar({ slug: 'a', titulo: 'A', cuerpo: 'tocada' });
  assert.deepEqual(a.listar().map(p => p.slug), ['a', 'c', 'b']);
});

test('guardar no deja archivos .tmp y listar los ignora', () => {
  const dir = tmp();
  const a = new Almacen(dir);
  a.guardar({ titulo: 'Z' });
  assert.deepEqual(fs.readdirSync(dir), ['z.md']);
});

test('título con ida y vuelta por archivo (dos puntos y comillas)', () => {
  const a = new Almacen(tmp());
  a.guardar({ slug: 't', titulo: 'Plan: "Q1" # listo', cuerpo: 'x' });
  assert.equal(a.leer('t').titulo, 'Plan: "Q1" # listo');
});

test('enlacesDe soporta [[slug]] y [[slug|texto]] sin duplicados', () => {
  const r = enlacesDe('ver [[uno]] y [[dos|El Dos]] otra vez [[uno]] y [[Mal Slug]] [[x_y]]');
  assert.deepEqual(r.sort(), ['dos', 'uno']);
  assert.deepEqual(enlacesDe(''), []);
  assert.deepEqual(enlacesDe(null), []);
});
