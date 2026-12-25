// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { modelo, fisica, buscar } = require('../public/grafo-canvas');

function fixture(cantidad) {
  const nodos = Array.from({ length: cantidad }, (_,i) => ({
    id: 'ejemplo-'+i, titulo: i===0||i===1?'Sesión':'Ejemplo '+i,
    categoria: i===4?'':i%2?'Segunda':'Primera',
  }));
  const aristas = nodos.slice(1).map((n,i)=>({de:n.id,a:nodos[i].id}));
  aristas.push({de:'ejemplo-0',a:'fantasma'});
  return { nodos, aristas };
}

test('5 páginas: categorías solo visuales, vínculos reales y títulos iguales',()=>{
  const entrada=fixture(5), antes=JSON.stringify(entrada), g=modelo(entrada);
  assert.equal(JSON.stringify(entrada),antes);
  assert.equal(g.paginas.length,5);
  assert.equal(g.grupos.length,3);
  assert.equal(g.enlaces.length,4);
  assert.equal(g.enlaces[0].de.id,'ejemplo-1');
  assert.equal(g.enlaces[0].a.id,'ejemplo-0');
  assert.deepEqual(buscar(g,'sesion').map(p=>p.id),['ejemplo-0','ejemplo-1']);
  assert.deepEqual(buscar(g,'sesión segunda').map(p=>p.id),['ejemplo-1']);
  assert.deepEqual(buscar(g,'fantasma'),[]);
});

test('1,001 páginas: coordenadas finitas, sin colisiones, orden estable y búsqueda',()=>{
  const entrada=fixture(1001), g=modelo(entrada);
  const rev=modelo({nodos:[...entrada.nodos].reverse(),aristas:[...entrada.aristas].reverse()});
  assert.equal(g.paginas.length,1001);
  assert.equal(g.enlaces.length,1000);
  assert.equal(new Set(g.paginas.map(p=>[p.x,p.y].join(','))).size,1001);
  for(const p of g.paginas){
    assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
    assert.equal(p.x,rev.mapa.get(p.id).x);
    assert.equal(p.y,rev.mapa.get(p.id).y);
  }
  assert.equal(buscar(g,'ejemplo-1000')[0].id,'ejemplo-1000');
});

test('aristas propias y slugs repetidos no convierten grupos en páginas',()=>{
  const g=modelo({nodos:[{id:'x',categoria:'x'},{id:'x',categoria:'Y'}],aristas:[{de:'x',a:'x'},{de:'x',a:'grupo'}]});
  assert.equal(g.paginas.length,1);
  assert.equal(g.grupos.length,1);
  assert.equal(g.enlaces.length,1);
  assert.equal(g.mapa.get('x').grado,0);
  assert.deepEqual(modelo().paginas,[]);
});

function red(n) {
  // Un centro con 20 enlaces, una cadena y páginas sueltas.
  const nodos = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, categoria: 'c' + i % 4 }));
  const aristas = [];
  for (let i = 1; i <= 20; i++) aristas.push({ de: 'p0', a: 'p' + i });
  for (let i = 21; i < n * .75; i++) aristas.push({ de: 'p' + i, a: 'p' + (i - 1) });
  return { nodos, aristas };
}

test('física: enlazadas más cerca que el resto, sin encimarse, y se detiene', () => {
  const g = modelo(red(361)), s = fisica(g);
  s.asentar(600);
  assert.equal(s.activa(), false);
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(g.paginas.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  const enlace = g.enlaces.reduce((t, e) => t + d(e.de, e.a), 0) / g.enlaces.length;
  let suma = 0, pares = 0, encimadas = 0;
  g.paginas.forEach((a, i) => g.paginas.slice(i + 1).forEach(b => { const x = d(a, b); suma += x; pares++; if (x < a.radio + b.radio) encimadas++; }));
  assert.ok(enlace < suma / pares / 3, `enlace ${enlace} contra promedio ${suma / pares}`);
  assert.equal(encimadas, 0);
});

test('física: mismo resultado con la entrada en otro orden', () => {
  const e = red(200), a = modelo(e), b = modelo({ nodos: [...e.nodos].reverse(), aristas: [...e.aristas].reverse() });
  fisica(a).asentar(100); fisica(b).asentar(100);
  for (const p of a.paginas) { assert.equal(p.x, b.mapa.get(p.id).x); assert.equal(p.y, b.mapa.get(p.id).y); }
});

test('física: arrastrar una página jala a sus vecinas', () => {
  const g = modelo(red(200)), s = fisica(g), centro = g.mapa.get('p0'), vecina = g.mapa.get('p5');
  s.asentar(600);
  const x = vecina.x;
  Object.assign(s, { fijo: s.indice(centro), fx: centro.x + 600, fy: centro.y, meta: .3 });
  for (let i = 0; i < 80; i++) s.paso();
  assert.equal(centro.x, s.fx);
  assert.ok(vecina.x - x > 250, `se movió ${vecina.x - x}`);
});

test('física: aguanta bóveda vacía, una página y coordenadas iguales', () => {
  fisica(modelo()).asentar(10);
  const uno = modelo({ nodos: [{ id: 'a' }] }); fisica(uno).asentar(400); assert.ok(Number.isFinite(uno.paginas[0].x));
  const g = modelo(red(60)); g.paginas.forEach(p => { p.x = p.y = 0; });
  fisica(g).asentar(400);
  assert.equal(new Set(g.paginas.map(p => p.x + ',' + p.y)).size, 60);
});

test('el tamaño crece con los enlaces', () => {
  const g = modelo(red(60));
  assert.equal(g.paginas[0].id, 'p0');
  assert.ok(g.mapa.get('p0').radio > 2 * g.mapa.get('p59').radio);
});
