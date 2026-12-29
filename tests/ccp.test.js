'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verificar, actualizar, huella } = require('../ccp.js');

function proyecto() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-ccp-'));
  fs.mkdirSync(path.join(d, '.ccp')); fs.mkdirSync(path.join(d, 'carpeta'));
  fs.writeFileSync(path.join(d, 'a.js'), 'uno\n'); fs.writeFileSync(path.join(d, 'b.js'), 'dos\n');
  const entradas = [
    { id: 'a.js', ruta: 'a.js', tipo: 'archivo', sha256: huella(path.join(d, 'a.js')), bytes: 4, autor: 'X', fecha: '2026-01-01T00:00:00+00:00' },
    { id: 'b.js', ruta: 'b.js', tipo: 'archivo', sha256: huella(path.join(d, 'b.js')), bytes: 4, autor: 'X', fecha: '2026-01-01T00:00:00+00:00' },
    { id: 'carpeta', ruta: 'carpeta', tipo: 'carpeta', autor: 'X' },
  ];
  fs.writeFileSync(path.join(d, '.ccp', 'indice.json'), JSON.stringify({ version: 1, entradas }, null, 2));
  return d;
}

test('verificar: todo verde, luego cacha el archivo cambiado y el que falta', () => {
  const d = proyecto();
  assert.deepEqual(verificar(d).map(x => x.estado), ['verde', 'verde', 'verde']);
  fs.writeFileSync(path.join(d, 'a.js'), 'uno cambiado\n');
  fs.rmSync(path.join(d, 'b.js'));
  const r = verificar(d);
  assert.equal(r[0].estado, 'cambio'); assert.equal(r[0].sha256, huella(path.join(d, 'a.js')));
  assert.equal(r[1].estado, 'falta');
  assert.equal(r[2].estado, 'verde');
});

test('actualizar: solo toca lo que cambió, firma y deja el mapa verde otra vez', () => {
  const d = proyecto();
  fs.writeFileSync(path.join(d, 'a.js'), 'uno cambiado\n');
  assert.deepEqual(actualizar(d, 'CLAUDE', new Date('2026-12-29T11:00:00.000Z')), ['a.js']);
  const e = JSON.parse(fs.readFileSync(path.join(d, '.ccp', 'indice.json'), 'utf8')).entradas;
  assert.deepEqual([e[0].autor, e[0].fecha, e[0].bytes], ['CLAUDE', '2026-12-29T11:00:00+00:00', 13]);
  assert.deepEqual([e[1].autor, e[1].fecha], ['X', '2026-01-01T00:00:00+00:00']);
  assert.deepEqual(verificar(d).map(x => x.estado), ['verde', 'verde', 'verde']);
  assert.deepEqual(actualizar(d, 'CLAUDE'), []);
});

test('el CCP de este repo existe y su índice coincide con el disco', () => {
  const raiz = path.join(__dirname, '..');
  for (const f of ['ccp.json', 'indice.json', 'diccionario.json', 'convencion.json']) assert.ok(fs.existsSync(path.join(raiz, '.ccp', f)), f);
  const mal = verificar(raiz).filter(x => x.estado !== 'verde').map(x => `${x.id} (${x.estado})`);
  assert.deepEqual(mal, [], 'el índice del CCP quedó viejo; si el cambio es tuyo corre: node ccp.js actualizar');
});
