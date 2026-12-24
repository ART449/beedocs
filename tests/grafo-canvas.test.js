// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { modelo, buscar } = require('../public/grafo-canvas');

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
