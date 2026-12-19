'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { aBloques, aMarkdown } = require('../public/bloques.js');

const estable = md => {
  const una = aMarkdown(aBloques(md));
  const dos = aMarkdown(aBloques(una));
  assert.equal(dos, una, 'aMarkdown(aBloques(x)) no es estable');
  return una;
};
const tipos = md => aBloques(md).map(b => b.tipo);

test('encabezados 1-3', () => {
  const md = '# Uno\n\n## Dos\n\n### Tres\n';
  assert.deepEqual(aBloques(md), [{ tipo: 'h1', texto: 'Uno' }, { tipo: 'h2', texto: 'Dos' }, { tipo: 'h3', texto: 'Tres' }]);
  assert.equal(estable(md), md);
});

test('párrafo multilínea se conserva como un bloque', () => {
  const md = 'línea uno\nlínea dos\nlínea tres\n';
  const b = aBloques(md);
  assert.equal(b.length, 1);
  assert.equal(b[0].texto, 'línea uno\nlínea dos\nlínea tres');
  assert.equal(estable(md), md);
});

test('dos párrafos separados por línea vacía', () => {
  const md = 'uno\n\ndos\n';
  assert.deepEqual(tipos(md), ['parrafo', 'parrafo']);
  assert.equal(estable(md), md);
});

test('viñetas y numeradas', () => {
  const md = '- a\n- b\n\n1. uno\n1. dos\n';
  assert.deepEqual(tipos(md), ['vineta', 'vineta', 'numero', 'numero']);
  estable(md);
  assert.deepEqual(tipos('1. a\n2) b\n3. c'), ['numero', 'numero', 'numero']);
});

test('tareas [ ] y [x]', () => {
  const md = '- [ ] pendiente\n- [x] hecha\n- [X] hecha 2\n';
  const b = aBloques(md);
  assert.deepEqual(b.map(x => [x.tipo, x.hecha, x.texto]), [['tarea', false, 'pendiente'], ['tarea', true, 'hecha'], ['tarea', true, 'hecha 2']]);
  const out = estable(md);
  assert.match(out, /- \[ \] pendiente\n- \[x\] hecha\n- \[x\] hecha 2/);
});

test('cita y separador', () => {
  const md = '> una cita\n\n---\n\ndespués\n';
  assert.deepEqual(tipos(md), ['cita', 'separador', 'parrafo']);
  assert.equal(estable(md), md);
});

test('bloque de código con lenguaje y con líneas vacías/markdown dentro', () => {
  const md = '```js\nconst a = 1;\n\n# no soy título\n- ni viñeta\n```\n';
  const b = aBloques(md);
  assert.equal(b.length, 1);
  assert.deepEqual(b[0], { tipo: 'codigo', lang: 'js', texto: 'const a = 1;\n\n# no soy título\n- ni viñeta' });
  assert.equal(estable(md), md);
});

test('bloque de código sin lenguaje', () => {
  const md = '```\nhola\n```\n';
  assert.deepEqual(aBloques(md)[0], { tipo: 'codigo', lang: '', texto: 'hola' });
  assert.equal(estable(md), md);
});

test('bloque colmena-ui con JSON', () => {
  const json = '{\n  "tipo": "contador",\n  "valor": 3\n}';
  const md = '```colmena-ui\n' + json + '\n```\n';
  const b = aBloques(md);
  assert.deepEqual(b, [{ tipo: 'widget', texto: json }]);
  assert.deepEqual(JSON.parse(b[0].texto), { tipo: 'contador', valor: 3 });
  assert.equal(estable(md), md);
});

test('tabla con fila separadora y celdas con \\| escapado', () => {
  const md = '| Col A | Col B |\n| --- | --- |\n| a \\| b | c |\n| x | y |\n';
  const b = aBloques(md);
  assert.equal(b.length, 1);
  assert.equal(b[0].tipo, 'tabla');
  assert.deepEqual(b[0].filas, [['Col A', 'Col B'], ['a | b', 'c'], ['x', 'y']]);
  assert.equal(estable(md), md);
});

test('tabla con separadores alineados y filas cortas se rellenan', () => {
  const b = aBloques('| a | b | c |\n|:---|---:|:---:|\n| 1 |\n');
  assert.deepEqual(b[0].filas, [['a', 'b', 'c'], ['1', '', '']]);
});

test('tabla: aMarkdown escapa | y aplana saltos de línea', () => {
  const md = aMarkdown([{ tipo: 'tabla', filas: [['h1', 'h2'], ['a|b', 'x\ny']] }]);
  assert.equal(md, '| h1 | h2 |\n| --- | --- |\n| a\\|b | x y |\n');
  assert.deepEqual(aBloques(md)[0].filas, [['h1', 'h2'], ['a|b', 'x y']]);
});

test('documento mixto es estable y conserva el orden', () => {
  const md = [
    '# Título', '', 'Intro con\ndos líneas.', '', '## Lista', '', '- uno', '- dos', '', '1. a', '1. b', '',
    '- [ ] t1', '- [x] t2', '', '> cita', '', '---', '', '```py', 'print(1)', '```', '',
    '```colmena-ui', '{"a":1}', '```', '', '| a | b |', '| --- | --- |', '| 1 \\| 2 | 3 |', '', 'fin', '',
  ].join('\n');
  const una = estable(md);
  assert.deepEqual(aBloques(una), aBloques(md));
});

test('CRLF y entrada vacía', () => {
  assert.deepEqual(aBloques('# A\r\n\r\ntexto\r\n').map(b => b.tipo), ['h1', 'parrafo']);
  assert.deepEqual(aBloques(''), []);
  assert.deepEqual(aBloques(null), []);
  assert.equal(aMarkdown([]), '\n');
});
