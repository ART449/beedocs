'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearIndice, buscar, tokens } = require('../lib/buscar');

const paginas = [
  { slug: 'receta', titulo: 'Receta de mole', cuerpo: 'El mole poblano lleva chile, chocolate y especias. Mole mole.' },
  { slug: 'cluster', titulo: 'Cluster War Room', cuerpo: 'Notas del cluster: Victus, Necua y kalimac conectados por red.' },
  { slug: 'musica', titulo: 'Canción nueva', cuerpo: 'La canción lleva un beat de hip-hop y una melodía.' },
  { slug: 'otro', titulo: 'Otro', cuerpo: 'nada que ver con lo demás, solo relleno de texto para largo ' + 'palabra '.repeat(30) },
];
const indice = crearIndice(paginas);

test('BM25 pone primero el doc más relevante', () => {
  const r = buscar(indice, 'mole');
  assert.equal(r[0].slug, 'receta');
  assert.ok(r[0].score > 0);
  assert.equal(buscar(indice, 'victus necua')[0].slug, 'cluster');
});

test('ignora acentos y mayúsculas en ambos lados', () => {
  assert.equal(buscar(indice, 'CANCION')[0].slug, 'musica');
  assert.equal(buscar(indice, 'canción')[0].slug, 'musica');
  assert.equal(buscar(indice, 'melodia')[0].slug, 'musica');
});

test('consulta vacía o solo stopwords da []', () => {
  assert.deepEqual(buscar(indice, ''), []);
  assert.deepEqual(buscar(indice, '   '), []);
  assert.deepEqual(buscar(indice, null), []);
  assert.deepEqual(buscar(indice, 'de la que el'), []);
});

test('sin coincidencias da []', () => {
  assert.deepEqual(buscar(indice, 'zzzxyz'), []);
});

test('respeta el límite', () => {
  assert.equal(buscar(indice, 'palabra mole cluster cancion', 2).length, 2);
});

test('fragmento rodea la coincidencia', () => {
  const r = buscar(indice, 'chocolate')[0];
  assert.match(r.fragmento, /chocolate/);
  const r2 = buscar(indice, 'receta')[0]; // solo coincide en el título
  assert.equal(typeof r2.fragmento, 'string');
  assert.ok(r2.fragmento.length > 0);
});

test('fragmento con coincidencia lejana lleva elipsis y cuerpo largo se recorta', () => {
  const largo = crearIndice([{ slug: 'l', titulo: 'L', cuerpo: 'x '.repeat(200) + 'tesoro escondido ' + 'y '.repeat(200) }]);
  const r = buscar(largo, 'tesoro')[0];
  assert.ok(r.fragmento.startsWith('…'));
  assert.match(r.fragmento, /tesoro/);
  assert.ok(r.fragmento.length < 200);
});

test('índice vacío no truena', () => {
  assert.deepEqual(buscar(crearIndice([]), 'algo'), []);
});

test('tokens: minúsculas, sin acentos, sin stopwords ni 1 letra', () => {
  assert.deepEqual(tokens('El Árbol y la Ñ a b'), ['arbol']);
  assert.deepEqual(tokens(null), []);
});
