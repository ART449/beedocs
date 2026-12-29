// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { disponer, duracion, fechaCorta, abiertosDeInicio, resumenEnPalabras } = require('../public/arbol');
const { genealogia } = require('../lib/genealogia');
const { enlacesDe } = require('../lib/store');

const datos = () => genealogia([
  { slug: 'empresa', titulo: 'Empresa', creado: '2026-01-10' },
  { slug: 'producto-uno', titulo: 'Producto uno', creado: '2026-03-05', viene_de: 'empresa' },
  { slug: 'producto-dos', titulo: 'Producto dos', creado: '2026-06-20', viene_de: 'empresa' },
  { slug: 'pieza', titulo: 'Pieza', creado: '2026-08-01', cuerpo: 'sale de [[producto-uno]]' },
  { slug: 'nota-suelta', titulo: 'Nota suelta', creado: '2026-04-15' },
], enlacesDe, { hoy: new Date('2026-12-29T00:00:00Z') });

test('fechaCorta y duracion en palabras', () => {
  assert.equal(fechaCorta('2026-04-03'), '3 abr 2026');
  assert.equal(fechaCorta(''), 'sin fecha');
  assert.equal(duracion('2026-04-03', '2026-12-29'), '8 meses y 26 días');
  assert.equal(duracion('2025-12-29', '2026-12-29'), '1 año');
  assert.equal(duracion('2025-11-30', '2026-12-29'), '1 año y 29 días');
  assert.equal(duracion('2026-01-31', '2026-03-01'), '1 mes y 1 día');
  assert.equal(duracion('2026-12-29', '2026-12-29'), '0 días');
  assert.equal(duracion('2027-01-01', '2026-12-29'), '0 días');
});

test('disponer: cada página en su renglón y el tiempo avanza a la derecha', () => {
  const d = datos();
  const l = disponer(d, new Set(['empresa', 'producto-uno']), { ancho: 1000, sueltasAbiertas: true });
  const f = id => l.filas.find(x => x.id === id);
  assert.deepEqual(l.filas.map(x => x.id || x.grupo), ['empresa', 'producto-uno', 'pieza', 'producto-dos', 'sueltas', 'nota-suelta']);
  assert.ok(f('empresa').x < f('producto-uno').x && f('producto-uno').x < f('producto-dos').x && f('producto-dos').x < f('pieza').x);
  const ys = l.filas.map(x => x.y);
  assert.equal(new Set(ys).size, ys.length);
  assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1]));
  assert.ok(l.alto > ys[ys.length - 1]);
  assert.ok(l.ancho >= 1000);
});

test('disponer: una línea por cada hija a la vista; la sugerida va marcada', () => {
  const l = disponer(datos(), new Set(['empresa', 'producto-uno']), { ancho: 1000 });
  assert.deepEqual(l.lineas.map(x => `${x.de}>${x.a}:${x.sugerido}`), ['empresa>producto-uno:false', 'producto-uno>pieza:true', 'empresa>producto-dos:false']);
  assert.ok(l.lineas.every(x => /^M\d+ [\d.]+V[\d.]+H\d+$/.test(x.d)));
});

test('disponer: rama cerrada esconde a sus descendientes y sueltas cerradas ocupan un renglón', () => {
  const l = disponer(datos(), new Set(), { ancho: 1000, sueltasAbiertas: false });
  assert.deepEqual(l.filas.map(x => x.id || x.grupo), ['empresa', 'sueltas']);
  assert.equal(l.lineas.length, 0);
  assert.equal(l.filas[1].cuantas, 1);
});

test('disponer: los meses cubren del primero al último y no se enciman', () => {
  const l = disponer(datos(), new Set(), { ancho: 1000 });
  assert.equal(l.meses.length, 8);
  assert.equal(l.meses[0].etiqueta, 'ene 2026');
  const conNombre = l.meses.filter(m => m.etiqueta);
  assert.ok(conNombre.every((m, i) => i === 0 || m.x - conNombre[i - 1].x >= 60));
});

test('disponer: todo el mismo día (recién instalado) no divide entre cero', () => {
  const d = genealogia([{ slug: 'a', creado: '2026-12-29' }, { slug: 'b', creado: '2026-12-29', cuerpo: '[[a]]' }], enlacesDe);
  const l = disponer(d, new Set(['a']), { ancho: 400 });
  assert.ok(l.filas.every(f => Number.isFinite(f.x) && Number.isFinite(f.y)));
  assert.equal(l.meses.length, 1);
});

test('disponer: sin páginas devuelve un lienzo vacío', () => {
  const l = disponer(genealogia([], enlacesDe), new Set(), { ancho: 500 });
  assert.deepEqual([l.filas.length, l.lineas.length, l.meses.length], [0, 0, 0]);
});

test('abiertosDeInicio: con pocas páginas abre todo; con muchas, solo el primer piso', () => {
  assert.deepEqual([...abiertosDeInicio(datos())].sort(), ['empresa', 'producto-uno']);
  const muchas = [{ slug: 'raiz', creado: '2026-01-01' }];
  for (let i = 0; i < 90; i++) muchas.push({ slug: 'p' + i, creado: '2026-02-01', viene_de: i < 3 ? 'raiz' : 'p' + (i % 3) });
  assert.deepEqual([...abiertosDeInicio(genealogia(muchas, enlacesDe))], ['raiz']);
});

test('resumenEnPalabras: números del cálculo, en singular y plural', () => {
  const t = resumenEnPalabras(datos().resumen, '2026-12-29');
  assert.match(t, /Lo primero que nació fue «Empresa», el 10 ene 2026\./);
  assert.match(t, /Llevas 11 meses y 19 días construyendo\./);
  assert.match(t, /Hay 5 páginas: 1 familia y 1 suelta\./);
  assert.match(t, /2 los dijiste tú y 1 es sugerido por los enlaces\./);
  assert.equal(resumenEnPalabras({ paginas: 0 }, '2026-12-29'), 'Todavía no hay páginas.');
});
