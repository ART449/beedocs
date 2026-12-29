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

// ── Prueba por entrada: no basta con que el archivo no haya cambiado; lo que afirma tiene que ser cierto ──
const { probar, estadoPruebas, pruebaInvalida, leerRecibos, cadenaRota, RECIBOS } = require('../ccp.js');

function proyectoConPrueba(cuerpoPrueba = "require('node:test')('suma', () => require('node:assert').equal(require('../a.js')(2, 3), 5));\n") {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-ccp-prueba-'));
  fs.mkdirSync(path.join(d, '.ccp')); fs.mkdirSync(path.join(d, 'tests'));
  fs.writeFileSync(path.join(d, 'a.js'), 'module.exports = (x, y) => x + y;\n');
  fs.writeFileSync(path.join(d, 'tests', 'a.test.js'), cuerpoPrueba);
  const entradas = [
    { id: 'a.js', ruta: 'a.js', tipo: 'archivo', sha256: huella(path.join(d, 'a.js')), autor: 'AUTORA', prueba: { afirma: 'suma dos números', corre: 'tests/a.test.js' } },
    { id: 'tests', ruta: 'tests', tipo: 'carpeta', autor: 'AUTORA' },
  ];
  fs.writeFileSync(path.join(d, '.ccp', 'indice.json'), JSON.stringify({ version: 1, entradas }, null, 2));
  return d;
}

test('probar: corre la prueba de verdad, deja recibo y distingue si la probó su autor u otra silla', () => {
  const d = proyectoConPrueba();
  assert.deepEqual(estadoPruebas(d).map(x => x.estado), ['sin-correr', 'sin-prueba']);

  const [sola] = probar(d, { quien: 'AUTORA' });
  assert.deepEqual([sola.veredicto, sola.sale, sola.pasan, sola.fallan, sola.independiente], ['VERIFIED', 0, 1, 0, false]);
  assert.equal(sola.comando, 'node --test tests/a.test.js');
  assert.equal(sola.sha256_archivo, huella(path.join(d, 'a.js')));
  assert.equal(estadoPruebas(d)[0].estado, 'probada-sola', 'una silla no se califica sola');

  const [otra] = probar(d, { quien: 'REVISORA' });
  assert.equal(otra.independiente, true);
  assert.deepEqual(estadoPruebas(d)[0], { id: 'a.js', estado: 'probada', quien: 'REVISORA' });
  assert.equal(probar(d, { quien: 'anonimo', registrar: false })[0].independiente, false, 'sin nombre no cuenta como otra silla');
  assert.equal(probar(d, { quien: ' autora ', registrar: false })[0].independiente, false, 'cambiar mayúsculas no la vuelve otra silla');
  assert.equal(probar(d, { quien: 'revisora', registrar: false })[0].quien, 'REVISORA');

  const libro = leerRecibos(d);
  assert.deepEqual(libro.map(r => [r.n, r.quien]), [[1, 'AUTORA'], [2, 'REVISORA']], 'en seco no escribe');
  assert.equal(libro[1].anterior, libro[0].yo);
  assert.equal(cadenaRota(d), 0);
});

test('probar: si el código deja de hacer lo que dice, sale CONTRADICTED; y el recibo viejo deja de valer', () => {
  const d = proyectoConPrueba();
  probar(d, { quien: 'REVISORA' });
  assert.equal(estadoPruebas(d)[0].estado, 'probada');

  fs.writeFileSync(path.join(d, 'a.js'), 'module.exports = (x, y) => x - y;\n');
  assert.equal(estadoPruebas(d)[0].estado, 'vieja', 'cambió el archivo: lo probado ya no es esto');
  const [r] = probar(d, { quien: 'REVISORA' });
  assert.deepEqual([r.veredicto, r.fallan > 0, r.sale !== 0], ['CONTRADICTED', true, true]);
  assert.deepEqual(estadoPruebas(d)[0], { id: 'a.js', estado: 'contradicha', quien: 'REVISORA' });
});

test('probar: una prueba que no corre nada no prueba nada, y la que no existe es EVIDENCE_MISSING', () => {
  const vacia = proyectoConPrueba('// sin pruebas\n');
  assert.equal(probar(vacia, { quien: 'REVISORA', registrar: false })[0].veredicto, 'CONTRADICTED');
  // Así nombra node el archivo vacío en Windows: con la diagonal invertida y doblada.
  const tap = '# Subtest: tests\\\\a.test.js\nok 1 - tests\\\\a.test.js\n';
  assert.equal([...tap.matchAll(/^\s*# Subtest: (.+)$/gm)].filter(m => !m[1].trim().replace(/[\\/]+/g, '/').endsWith('tests/a.test.js')).length, 0);
  const d = proyectoConPrueba();
  fs.rmSync(path.join(d, 'tests', 'a.test.js'));
  const [r] = probar(d, { quien: 'REVISORA', registrar: false });
  assert.deepEqual([r.veredicto, r.motivo], ['EVIDENCE_MISSING', 'no existe tests/a.test.js']);
});

test('la prueba no es un comando libre: un índice que llega de otra máquina no puede correr lo que quiera', () => {
  assert.equal(pruebaInvalida({ afirma: 'x', corre: 'tests/a.test.js' }), null);
  for (const corre of ['../fuera.test.js', 'tests/../../x.test.js', '/etc/passwd', 'tests/a.test.js; rm -rf .', 'tests/sub/a.test.js', 'a.js', 'tests\\a.test.js', ['node', '-e', '1'], undefined]) {
    assert.ok(pruebaInvalida({ afirma: 'x', corre }), `debió rechazar ${JSON.stringify(corre)}`);
  }
  assert.ok(pruebaInvalida({ corre: 'tests/a.test.js' }), 'sin «afirma» no hay qué probar');
  const d = proyectoConPrueba();
  const ruta = path.join(d, '.ccp', 'indice.json');
  const indice = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  indice.entradas[0].prueba.corre = '../../malo.test.js';
  fs.writeFileSync(ruta, JSON.stringify(indice));
  const [r] = probar(d, { quien: 'REVISORA', registrar: false });
  assert.deepEqual([r.veredicto, r.comando], ['INVALID', undefined], 'ni siquiera lo intenta');
});

test('el libro de recibos solo crece: si alguien edita o quita uno, se nota', () => {
  const d = proyectoConPrueba();
  probar(d, { quien: 'AUTORA' }); probar(d, { quien: 'REVISORA' }); probar(d, { quien: 'REVISORA' });
  const p = path.join(d, RECIBOS);
  const lineas = fs.readFileSync(p, 'utf8').trim().split('\n');
  fs.writeFileSync(p, lineas.map((l, i) => i === 0 ? l.replace('"AUTORA"', '"REVISORA"') : l).join('\n') + '\n');
  assert.equal(cadenaRota(d), 1, 'cambiar quién firmó rompe la cadena');
  fs.writeFileSync(p, [lineas[0], lineas[2]].join('\n') + '\n');
  assert.equal(cadenaRota(d), 3, 'quitar el de en medio también');
});

test('las pruebas del CCP de este repo están bien formadas y apuntan a archivos que existen', () => {
  const raiz = path.join(__dirname, '..');
  const con = JSON.parse(fs.readFileSync(path.join(raiz, '.ccp', 'indice.json'), 'utf8')).entradas.filter(e => e.prueba);
  assert.ok(con.length >= 8, 'las piezas con candado traen su prueba');
  for (const e of con) {
    assert.equal(pruebaInvalida(e.prueba), null, e.id);
    assert.ok(fs.existsSync(path.join(raiz, e.prueba.corre)), `${e.id}: no existe ${e.prueba.corre}`);
    assert.notEqual(e.prueba.corre, 'tests/ccp.test.js', 'esta prueba no se corre a sí misma');
  }
  assert.equal(cadenaRota(raiz), 0, 'el libro de recibos de este repo fue alterado');
});
