// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { genealogia, aDia, origenDeclarado } = require('../lib/genealogia');
const { enlacesDe } = require('../lib/store');

const HOY = new Date('2026-12-29T12:00:00Z');
const arbol = (paginas, extra = {}) => genealogia(paginas, enlacesDe, { hoy: HOY, ...extra });
const nodo = (a, id) => a.nodos.find(n => n.id === id);

test('aDia: solo acepta fechas de verdad', () => {
  assert.equal(aDia('2026-04-03'), '2026-04-03');
  assert.equal(aDia('2026-04-03T10:20:30.000Z'), '2026-04-03');
  assert.equal(aDia('2026-02-30'), '');
  assert.equal(aDia('ayer'), '');
  assert.equal(aDia(undefined), '');
  assert.equal(aDia(new Date('2026-05-01T00:00:00Z')), '2026-05-01');
});

test('origenDeclarado: slug suelto o entre corchetes', () => {
  assert.equal(origenDeclarado('ByFlow'), 'byflow');
  assert.equal(origenDeclarado('[[colmena]]'), 'colmena');
  assert.equal(origenDeclarado('[[colmena|La Colmena]]'), 'colmena');
  assert.equal(origenDeclarado(''), '');
});

test('nace el día más viejo entre fecha y creado (la migrada conserva su día original)', () => {
  const a = arbol([
    { slug: 'migrada', fecha: '2026-04-03', creado: '2026-12-19T08:00:00Z' },
    { slug: 'con-vencimiento', fecha: '2027-03-01', creado: '2026-06-10T08:00:00Z' },
  ]);
  assert.deepEqual([nodo(a, 'migrada').nacio, nodo(a, 'migrada').fuente], ['2026-04-03', 'fecha']);
  assert.deepEqual([nodo(a, 'con-vencimiento').nacio, nodo(a, 'con-vencimiento').fuente], ['2026-06-10', 'creado']);
});

test('sin fecha propia usa la del archivo y la marca aproximada; sin ninguna, queda sin fecha', () => {
  const a = arbol([{ slug: 'vieja' }, { slug: 'nada' }], { fechaArchivo: s => (s === 'vieja' ? '2026-05-05T01:02:03Z' : '') });
  assert.deepEqual([nodo(a, 'vieja').nacio, nodo(a, 'vieja').aprox, nodo(a, 'vieja').fuente], ['2026-05-05', true, 'archivo']);
  assert.equal(nodo(a, 'nada').nacio, '');
  assert.equal(a.resumen.aproximadas, 1);
  assert.equal(a.resumen.sinFecha, 1);
});

test('el origen dicho a mano manda sobre lo sugerido y no sale como sugerido', () => {
  const a = arbol([
    { slug: 'empresa', creado: '2026-01-01' },
    { slug: 'karaoke', creado: '2026-02-01', cuerpo: 'nace en [[empresa]]' },
    { slug: 'bus', creado: '2026-05-01', viene_de: '[[karaoke]]', cuerpo: 'ver [[empresa]]' },
  ]);
  assert.deepEqual([nodo(a, 'bus').padre, nodo(a, 'bus').sugerido], ['karaoke', false]);
  assert.deepEqual([nodo(a, 'karaoke').padre, nodo(a, 'karaoke').sugerido], ['empresa', true]);
  assert.equal(a.resumen.dichos, 1);
  assert.equal(a.resumen.sugeridos, 1);
});

test('sugerido: la más reciente nacida antes que la página enlaza; si no, la que la enlaza', () => {
  const a = arbol([
    { slug: 'uno', creado: '2026-01-01', cuerpo: 'indice: [[dos]] [[tres]] [[cuatro]]' },
    { slug: 'dos', creado: '2026-02-01' },
    { slug: 'tres', creado: '2026-03-01', cuerpo: 'sale de [[dos]] y de [[uno]]' },
    { slug: 'cuatro', creado: '2026-04-01' },
  ]);
  assert.equal(nodo(a, 'dos').padre, 'uno');      // nadie más viejo que ella enlaza; la enlaza uno
  assert.equal(nodo(a, 'tres').padre, 'dos');     // enlaza a dos y a uno: gana la más reciente
  assert.equal(nodo(a, 'cuatro').padre, 'uno');   // solo la enlaza el índice
  assert.equal(nodo(a, 'uno').padre, null);
  assert.deepEqual(a.familias, ['uno']);
});

test('una página nunca sale de una más nueva por sugerencia', () => {
  const a = arbol([
    { slug: 'vieja', creado: '2026-01-01', cuerpo: '[[nueva]]' },
    { slug: 'nueva', creado: '2026-06-01', cuerpo: '[[vieja]]' },
  ]);
  assert.equal(nodo(a, 'vieja').padre, null);
  assert.equal(nodo(a, 'nueva').padre, 'vieja');
});

test('mismo día: va primero la más citada (el tronco), aunque su slug vaya después', () => {
  const a = arbol([
    { slug: 'aaa', creado: '2026-12-19', cuerpo: '[[tronco]]' },
    { slug: 'bbb', creado: '2026-12-19', cuerpo: '[[tronco]] [[aaa]]' },
    { slug: 'tronco', creado: '2026-12-19' },
  ]);
  assert.equal(nodo(a, 'tronco').padre, null);
  assert.equal(nodo(a, 'aaa').padre, 'tronco');
  assert.equal(nodo(a, 'bbb').padre, 'aaa');
  assert.deepEqual(a.familias, ['tronco']);
});

test('mismo día y mismas citas: el orden por slug evita ciclos', () => {
  const a = arbol([
    { slug: 'b', creado: '2026-12-19', cuerpo: '[[a]]' },
    { slug: 'a', creado: '2026-12-19', cuerpo: '[[b]]' },
  ]);
  assert.equal(nodo(a, 'a').padre, null);
  assert.equal(nodo(a, 'b').padre, 'a');
});

test('viene_de que no existe o que apunta a sí misma: aviso y se sugiere lo normal', () => {
  const a = arbol([
    { slug: 'raiz', creado: '2026-01-01' },
    { slug: 'x', creado: '2026-02-01', viene_de: 'fantasma', cuerpo: '[[raiz]]' },
    { slug: 'y', creado: '2026-03-01', viene_de: 'y' },
  ]);
  assert.equal(nodo(a, 'x').padre, 'raiz');
  assert.equal(nodo(a, 'y').padre, null);
  assert.equal(a.avisos.length, 2);
});

test('ciclo dicho a mano: se corta y queda aviso, sin colgarse', () => {
  const a = arbol([
    { slug: 'a', creado: '2026-01-01', viene_de: 'b' },
    { slug: 'b', creado: '2026-02-01', viene_de: 'a' },
    { slug: 'c', creado: '2026-03-01', viene_de: 'b' },
  ]);
  const raices = a.nodos.filter(n => !n.padre).map(n => n.id);
  assert.equal(raices.length, 1);
  assert.ok(a.avisos.some(x => /ciclo/.test(x.aviso)));
  assert.equal(a.nodos.reduce((s, n) => s + n.hijos.length, 0), 2);
});

test('niveles, descendientes, familias y sueltas', () => {
  const a = arbol([
    { slug: 'r', creado: '2026-01-01' },
    { slug: 'h1', creado: '2026-02-01', viene_de: 'r' },
    { slug: 'h2', creado: '2026-03-01', viene_de: 'r' },
    { slug: 'n1', creado: '2026-04-01', viene_de: 'h1' },
    { slug: 'sola', creado: '2026-05-01' },
  ]);
  assert.deepEqual([nodo(a, 'r').nivel, nodo(a, 'h1').nivel, nodo(a, 'n1').nivel], [0, 1, 2]);
  assert.equal(nodo(a, 'r').descendientes, 3);
  assert.deepEqual(nodo(a, 'r').hijos, ['h1', 'h2']);
  assert.deepEqual(a.familias, ['r']);
  assert.deepEqual(a.sueltas, ['sola']);
  assert.deepEqual([a.resumen.paginas, a.resumen.familias, a.resumen.sueltas], [5, 1, 1]);
});

test('resumen: lo primero que nació y cuántos días van', () => {
  const a = arbol([
    { slug: 'segunda', titulo: 'Segunda', creado: '2026-06-01' },
    { slug: 'primera', titulo: 'Primera', icono: '🐝', creado: '2026-12-19', fecha: '2026-04-03' },
  ]);
  assert.deepEqual(a.resumen.primera, { id: 'primera', titulo: 'Primera', icono: '🐝', nacio: '2026-04-03', aprox: false });
  assert.equal(a.resumen.diasConstruyendo, 270);
  assert.equal(a.resumen.ultima.nacio, '2026-06-01');
});

test('nace el día más viejo de cualquier propiedad fecha_* (la mudanza trae fecha_notion)', () => {
  const a = arbol([
    { slug: 'de-notion', fecha: '2026-12-19', creado: '2026-12-21T19:06:40Z', fecha_notion: '2026-10-02T13:12:47.791Z', actualizado: '2026-01-01T00:00:00Z' },
    { slug: 'de-drive', fecha: '2026-12-19', creado: '2026-12-21', fecha_drive: '2026-12-07' },
  ]);
  assert.deepEqual([nodo(a, 'de-notion').nacio, nodo(a, 'de-notion').fuente], ['2026-10-02', 'fecha_notion']);
  assert.deepEqual([nodo(a, 'de-drive').nacio, nodo(a, 'de-drive').fuente], ['2026-12-07', 'fecha_drive']);
});

test('heredado: notion_padre cuelga la página de su padre de la mudanza; viene_de le gana', () => {
  const a = arbol([
    { slug: 'tablero', creado: '2026-05-01' },
    { slug: 'hija', creado: '2026-04-01', notion_padre: 'tablero', cuerpo: '[[otra]]' },
    { slug: 'otra', creado: '2026-03-01' },
    { slug: 'movida', creado: '2026-06-01', notion_padre: 'tablero', viene_de: 'otra' },
    { slug: 'huerfana', creado: '2026-07-01', notion_padre: 'no-se-mudo', cuerpo: '[[otra]]' },
    { slug: 'origen-ajeno', creado: '2026-08-01', origen: 'notion' },
  ]);
  assert.deepEqual([nodo(a, 'hija').padre, nodo(a, 'hija').tipo, nodo(a, 'hija').sugerido], ['tablero', 'heredado', false]);
  assert.deepEqual([nodo(a, 'movida').padre, nodo(a, 'movida').tipo], ['otra', 'dicho']);
  assert.deepEqual([nodo(a, 'huerfana').padre, nodo(a, 'huerfana').tipo], ['otra', 'sugerido']);
  assert.equal(nodo(a, 'origen-ajeno').padre, null);
  assert.deepEqual(a.avisos, []);
  assert.deepEqual([a.resumen.dichos, a.resumen.heredados, a.resumen.sugeridos], [1, 1, 1]);
});

test('sin páginas no truena', () => {
  const a = arbol([]);
  assert.deepEqual(a.nodos, []);
  assert.equal(a.resumen.primera, null);
  assert.equal(a.resumen.diasConstruyendo, 0);
});

test('el enlace a sí misma y a páginas que no existen se ignora', () => {
  const a = arbol([
    { slug: 'a', creado: '2026-01-01', cuerpo: '[[a]] [[no-existe]]' },
  ]);
  assert.equal(nodo(a, 'a').padre, null);
  assert.deepEqual(a.sueltas, ['a']);
});
