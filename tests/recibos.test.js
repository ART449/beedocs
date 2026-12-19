'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Recibos, sha } = require('../lib/recibos');

const nuevo = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-rec-'));
  return { r: new Recibos(path.join(dir, 'r.jsonl')), archivo: path.join(dir, 'r.jsonl') };
};

test('cadena vacía verifica ok', () => {
  const { r } = nuevo();
  assert.deepEqual(r.verificar(), { ok: true, total: 0, roto_en: null });
});

test('emitir encadena n, previo y hash', () => {
  const { r } = nuevo();
  const a = r.emitir({ accion: 'crear', slug: 'a', quien: 'art', contenido: 'uno' });
  const b = r.emitir({ accion: 'editar', slug: 'a', quien: 'art', contenido: 'dos' });
  const c = r.emitir({ accion: 'borrar', slug: 'a', quien: 'art', contenido: null });
  assert.equal(a.n, 1); assert.equal(a.previo, null);
  assert.equal(b.previo, a.hash);
  assert.equal(c.previo, b.hash);
  assert.equal(a.hash_contenido, sha('uno'));
  assert.equal(c.hash_contenido, null);
  assert.deepEqual(r.verificar(), { ok: true, total: 3, roto_en: null });
});

test('quien por defecto y recortado a 60', () => {
  const { r } = nuevo();
  assert.equal(r.emitir({ accion: 'x', slug: 's' }).quien, 'anonimo');
  assert.equal(r.emitir({ accion: 'x', slug: 's', quien: 'q'.repeat(100) }).quien.length, 60);
});

test('alterar una línea rompe la verificación en el recibo correcto', () => {
  const { r, archivo } = nuevo();
  for (let i = 0; i < 5; i++) r.emitir({ accion: 'editar', slug: 's' + i, quien: 'art', contenido: 'c' + i });
  const lineas = fs.readFileSync(archivo, 'utf8').split('\n').filter(Boolean);
  const obj = JSON.parse(lineas[2]);
  obj.slug = 'falsificado';
  lineas[2] = JSON.stringify(obj);
  fs.writeFileSync(archivo, lineas.join('\n') + '\n');
  assert.deepEqual(r.verificar(), { ok: false, total: 5, roto_en: 3 });
});

test('borrar un recibo del medio rompe la cadena en el siguiente', () => {
  const { r, archivo } = nuevo();
  for (let i = 0; i < 4; i++) r.emitir({ accion: 'editar', slug: 's', contenido: 'c' + i });
  const lineas = fs.readFileSync(archivo, 'utf8').split('\n').filter(Boolean);
  lineas.splice(1, 1); // quita el recibo #2
  fs.writeFileSync(archivo, lineas.join('\n') + '\n');
  const v = r.verificar();
  assert.equal(v.ok, false);
  assert.equal(v.roto_en, 3);
});

test('dePagina filtra por slug, más reciente primero', () => {
  const { r } = nuevo();
  r.emitir({ accion: 'crear', slug: 'a', contenido: '1' });
  r.emitir({ accion: 'crear', slug: 'b', contenido: '2' });
  r.emitir({ accion: 'editar', slug: 'a', contenido: '3' });
  const a = r.dePagina('a');
  assert.deepEqual(a.map(x => x.n), [3, 1]);
  assert.deepEqual(r.dePagina('nada'), []);
});

test('reabrir el archivo continúa la cadena', () => {
  const { r, archivo } = nuevo();
  r.emitir({ accion: 'crear', slug: 'a', contenido: '1' });
  const r2 = new Recibos(archivo);
  const x = r2.emitir({ accion: 'editar', slug: 'a', contenido: '2' });
  assert.equal(x.n, 2);
  assert.equal(r2.verificar().ok, true);
});
