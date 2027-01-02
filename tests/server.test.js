'use strict';
// Variables de entorno ANTES de cargar server.js.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-srv-'));
process.env.BEEDOCS_DATOS = DATOS;
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
delete process.env.BEEDOCS_TOKEN;
delete process.env.INBEEBOX_URL;

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { servidor } = require('../server');

let base;
test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); }));

const api = async (metodo, ruta, cuerpo, headers = {}) => {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: cuerpo !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: cuerpo !== undefined ? (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) : undefined,
  });
  const texto = await r.text();
  let json = null; try { json = JSON.parse(texto); } catch { /* no json */ }
  return { status: r.status, json, texto, headers: r.headers };
};

test('GET /api/salud', async () => {
  const r = await api('GET', '/api/salud');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.protegido, false);
  assert.equal(r.json.recibos.ok, true);
});

test('POST crea, devuelve recibo y la página se lee', async () => {
  const r = await api('POST', '/api/paginas', { titulo: 'Página Uno', cuerpo: 'hola mundo', categoria: 'ideas', icono: '🐝' }, { 'X-BeeDocs-Quien': 'tester' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.slug, 'pagina-uno');
  assert.equal(r.json.recibo.accion, 'crear');
  assert.equal(r.json.recibo.quien, 'tester');
  assert.match(r.json.recibo.hash, /^[0-9a-f]{64}$/);
  const g = await api('GET', '/api/paginas/pagina-uno');
  assert.equal(g.status, 200);
  assert.equal(g.json.cuerpo, 'hola mundo');
  assert.equal(g.json.categoria, 'ideas');
  assert.equal(g.json.recibos.length, 1);
});

test('POST con título repetido no pisa la existente', async () => {
  const r = await api('POST', '/api/paginas', { titulo: 'Página Uno', cuerpo: 'otra' });
  assert.equal(r.status, 200);
  assert.notEqual(r.json.slug, 'pagina-uno');
  assert.equal((await api('GET', '/api/paginas/pagina-uno')).json.cuerpo, 'hola mundo');
  await api('DELETE', '/api/paginas/' + r.json.slug);
});

test('PUT edita, conserva creado y emite recibo editar', async () => {
  const antes = (await api('GET', '/api/paginas/pagina-uno')).json;
  await new Promise(r => setTimeout(r, 10));
  const r = await api('PUT', '/api/paginas/pagina-uno', { titulo: 'Página Uno', cuerpo: 'editado' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.recibo.accion, 'editar');
  assert.equal(r.json.cuerpo, 'editado');
  assert.equal(r.json.creado, antes.creado);
  assert.ok(r.json.actualizado > antes.actualizado);
  assert.equal(r.json.categoria, 'ideas'); // se conserva
});

test('retroenlaces cuando otra página la enlaza', async () => {
  await api('POST', '/api/paginas', { titulo: 'Enlazadora', cuerpo: 'mira [[pagina-uno]] y [[pagina-uno|esa]]' });
  const g = await api('GET', '/api/paginas/pagina-uno');
  assert.deepEqual(g.json.retroenlaces.map(x => x.slug), ['enlazadora']);
});

test('GET /api/paginas lista con palabras y sin cuerpo', async () => {
  const r = await api('GET', '/api/paginas');
  assert.equal(r.status, 200);
  const p = r.json.find(x => x.slug === 'enlazadora');
  assert.ok(p);
  assert.equal(p.cuerpo, undefined);
  assert.ok(p.palabras >= 1);
});

test('GET /api/buscar encuentra y vacío da []', async () => {
  await api('POST', '/api/paginas', { titulo: 'Zanahoria', cuerpo: 'tubérculo naranja zanahoria' });
  const r = await api('GET', '/api/buscar?q=' + encodeURIComponent('tuberculo'));
  assert.equal(r.status, 200);
  assert.equal(r.json[0].slug, 'zanahoria');
  assert.deepEqual((await api('GET', '/api/buscar?q=')).json, []);
  assert.deepEqual((await api('GET', '/api/buscar')).json, []);
});

test('GET /api/vista', async () => {
  const r = await api('GET', '/api/vista');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json.filas));
  assert.ok(r.json.columnas.includes('titulo'));
  assert.ok(!r.json.columnas.includes('slug'));
  assert.ok(r.json.categorias.includes('ideas'));
  const f = await api('GET', '/api/vista?categoria=ideas');
  assert.ok(f.json.filas.length >= 1);
  assert.ok(f.json.filas.every(x => x.categoria === 'ideas'));
});

test('GET /api/grafo trae aristas solo a páginas existentes', async () => {
  await api('POST', '/api/paginas', { titulo: 'Huérfana', cuerpo: 'a [[no-existe-nunca]]' });
  const r = await api('GET', '/api/grafo');
  assert.equal(r.status, 200);
  assert.ok(r.json.nodos.some(n => n.id === 'pagina-uno'));
  assert.ok(r.json.aristas.some(a => a.de === 'enlazadora' && a.a === 'pagina-uno'));
  assert.ok(!r.json.aristas.some(a => a.a === 'no-existe-nunca'));
});

test('GET /api/genealogia: el origen dicho manda, lo demás se sugiere y no deja recibo', async () => {
  const antes = (await api('GET', '/api/recibos')).json.length;
  await api('POST', '/api/paginas', { titulo: 'Tronco Arbol', cuerpo: 'raíz' });
  await api('POST', '/api/paginas', { titulo: 'Rama Arbol', cuerpo: 'x', viene_de: '[[tronco-arbol]]' });
  const creadas = (await api('GET', '/api/recibos')).json.length;
  const r = await api('GET', '/api/genealogia');
  assert.equal(r.status, 200);
  const rama = r.json.nodos.find(n => n.id === 'rama-arbol');
  assert.equal(rama.padre, 'tronco-arbol');
  assert.equal(rama.sugerido, false);
  assert.match(rama.nacio, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(r.json.nodos.find(n => n.id === 'tronco-arbol').hijos.includes('rama-arbol'));
  assert.equal(r.json.resumen.paginas, r.json.nodos.length);
  assert.ok(creadas > antes);
  assert.equal((await api('GET', '/api/recibos')).json.length, creadas);
});

test('DELETE borra y luego 404', async () => {
  const r = await api('DELETE', '/api/paginas/zanahoria');
  assert.equal(r.status, 200);
  assert.equal(r.json.recibo.accion, 'borrar');
  assert.equal((await api('GET', '/api/paginas/zanahoria')).status, 404);
  assert.equal((await api('DELETE', '/api/paginas/zanahoria')).status, 404);
  assert.deepEqual((await api('GET', '/api/buscar?q=zanahoria')).json, []);
});

test('recibos: verificar ok y listados', async () => {
  const v = await api('GET', '/api/recibos/verificar');
  assert.equal(v.status, 200);
  assert.equal(v.json.ok, true);
  assert.ok(v.json.total >= 5);
  const l = await api('GET', '/api/recibos?slug=pagina-uno');
  assert.ok(l.json.length >= 2);
  assert.ok(l.json.every(r => r.slug === 'pagina-uno'));
  assert.ok((await api('GET', '/api/recibos')).json.length >= 5);
});

test('slug inválido da 400 o 404', async () => {
  for (const s of ['..%2Fx', 'MAYUS', 'a%20b', '../x']) {
    const g = await api('GET', '/api/paginas/' + s);
    assert.ok([400, 404].includes(g.status), `GET ${s} => ${g.status}`);
    const p = await api('PUT', '/api/paginas/' + s, { titulo: 'x' });
    assert.ok([400, 404].includes(p.status), `PUT ${s} => ${p.status}`);
  }
  assert.ok(!fs.existsSync(path.join(DATOS, 'x.md')));
});

test('cuerpo con tipos incorrectos da 400', async () => {
  for (const mal of [{ titulo: 123 }, { titulo: ['a'] }, { titulo: { a: 1 } }, { titulo: 'ok', cuerpo: 5 }]) {
    const r = await api('POST', '/api/paginas', mal);
    assert.equal(r.status, 400, JSON.stringify(mal) + ' => ' + r.texto);
    assert.ok(r.json.error);
  }
  const r = await api('PUT', '/api/paginas/pagina-uno', { titulo: 42 });
  assert.equal(r.status, 400);
});

test('JSON inválido da 400', async () => {
  const r = await api('POST', '/api/paginas', '{no es json');
  assert.equal(r.status, 400);
});

test('propiedades con claves raras u objetos se ignoran', async () => {
  const r = await api('POST', '/api/paginas', { titulo: 'Props', 'Mala Clave': 'x', anidado: { a: 1 }, ok_prop: 'si' });
  assert.equal(r.status, 200);
  const g = (await api('GET', '/api/paginas/props')).json;
  assert.equal(g.ok_prop, 'si');
  assert.equal(g['Mala Clave'], undefined);
  assert.equal(g.anidado, undefined);
});

test('ruta API inexistente 404; método no permitido fuera de API 405', async () => {
  assert.equal((await api('GET', '/api/nada')).status, 404);
  assert.equal((await api('POST', '/otra')).status, 405);
});

test('estático: / sirve index.html y bloques.js', async () => {
  const r = await api('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const j = await api('GET', '/bloques.js');
  assert.equal(j.status, 200);
  assert.match(j.headers.get('content-type'), /javascript/);
});

// Petición cruda: fetch normaliza los `..` de la URL, así que usamos http.request con path literal.
const cruda = pathLiteral => new Promise((ok, mal) => {
  const u = new URL(base);
  const req = http.request({ host: u.hostname, port: u.port, method: 'GET', path: pathLiteral }, res => {
    const partes = []; res.on('data', c => partes.push(c));
    res.on('end', () => ok({ status: res.statusCode, texto: Buffer.concat(partes).toString('utf8') }));
  });
  req.on('error', mal); req.end();
});

test('estático: `..` no sale de public/', async () => {
  const secreto = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8').slice(0, 60);
  for (const p of ['/../server.js', '/..%2Fserver.js', '/%2e%2e/server.js', '/..%2f..%2fetc%2fpasswd', '/%2e%2e%2f%2e%2e%2fserver.js', '/public/../server.js']) {
    const r = await cruda(p);
    assert.ok(!r.texto.includes(secreto), `se filtró server.js con ${p} (status ${r.status})`);
    assert.ok(!r.texto.includes('root:'), `se filtró passwd con ${p}`);
  }
  // los datos tampoco
  const r = await cruda('/..%2Fdatos%2Frecibos.jsonl');
  assert.ok(!r.texto.includes('"hash"'));
});

test('POST /api/preguntar sin Ollama da 5xx claro y no se cuelga', async () => {
  const t0 = Date.now();
  const r = await api('POST', '/api/preguntar', { pregunta: '¿qué hay en mis páginas?' });
  assert.ok(r.status >= 500 && r.status < 600, `status ${r.status}`);
  assert.match(r.json.error, /Ollama/);
  assert.ok(Date.now() - t0 < 10000);
});

test('POST /api/colmena/mensaje sin INBEEBOX conectado da 409 claro', async () => {
  const r = await api('POST', '/api/colmena/mensaje', { texto: 'hola Colmena' });
  assert.equal(r.status, 409);
  assert.match(r.json.error, /INBEEBOX no está conectado/);
});

test('POST /api/preguntar sin pregunta da 400', async () => {
  assert.equal((await api('POST', '/api/preguntar', {})).status, 400);
  assert.equal((await api('POST', '/api/preguntar', { pregunta: 5 })).status, 400);
});

// ---- Con token: proceso aparte para que BEEDOCS_TOKEN se lea fresco.
test('con BEEDOCS_TOKEN: escribir sin token 401, con token pasa, leer libre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-tok-'));
  const codigo = `const {servidor}=require(${JSON.stringify(path.join(__dirname, '..', 'server.js'))});servidor.listen(0,'127.0.0.1',()=>console.log('PUERTO='+servidor.address().port));`;
  const hijo = spawn(process.execPath, ['-e', codigo], { env: { ...process.env, BEEDOCS_DATOS: dir, BEEDOCS_TOKEN: 's3creto', OLLAMA_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const puerto = await new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('el hijo no arrancó')), 8000);
      hijo.stdout.on('data', d => { const m = String(d).match(/PUERTO=(\d+)/); if (m) { clearTimeout(t); ok(m[1]); } });
      hijo.on('exit', c => mal(new Error('hijo salió ' + c)));
    });
    const b = `http://127.0.0.1:${puerto}`;
    const f = (m, p, h = {}, body) => fetch(b + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: body && JSON.stringify(body) });
    assert.equal((await f('POST', '/api/paginas', {}, { titulo: 'x' })).status, 401);
    assert.equal((await f('POST', '/api/paginas', { 'X-BeeDocs-Token': 'malo' }, { titulo: 'x' })).status, 401);
    const ok = await f('POST', '/api/paginas', { 'X-BeeDocs-Token': 's3creto' }, { titulo: 'con token' });
    assert.equal(ok.status, 200);
    const bearer = await f('PUT', '/api/paginas/con-token', { Authorization: 'Bearer s3creto' }, { titulo: 'con token', cuerpo: 'b' });
    assert.equal(bearer.status, 200);
    assert.equal((await f('DELETE', '/api/paginas/con-token')).status, 401);
    assert.equal((await f('POST', '/api/preguntar', {}, { pregunta: 'hola' })).status, 401);
    assert.equal((await f('GET', '/api/paginas/con-token')).status, 200);
    const salud = await (await f('GET', '/api/salud')).json();
    assert.equal(salud.protegido, true);
    assert.equal((await f('DELETE', '/api/paginas/con-token', { 'X-BeeDocs-Token': 's3creto' })).status, 200);
  } finally {
    hijo.kill();
  }
});

test('agenda sin INBEEBOX: el BZZ falla con error claro guardado en el evento', async () => {
  const c = await api('POST', '/api/agenda', { titulo: 'BZZ sin bus', tipo: 'bzz', cuando: '2030-01-01T09:00' });
  assert.equal(c.status, 200, c.texto);
  const p = await api('POST', `/api/agenda/${c.json.id}/probar`);
  assert.equal(p.status, 200);
  assert.equal(p.json.estado, 'error');
  assert.match(p.json.error, /INBEEBOX_URL no está configurado/);
  assert.equal(p.json.evento.ultimo.estado, 'error');
  const r = await api('POST', '/api/agenda', { titulo: 'Recordar', tipo: 'recordatorio', cuando: '2030-01-01T09:00' });
  const pr = await api('POST', `/api/agenda/${r.json.id}/probar`);
  assert.equal(pr.json.estado, 'ok', 'el recordatorio sin bus solo avisa en la UI');
});

test('pestañas: vacío de fábrica, y solo salen direcciones web bien escritas', async t => {
  const { mkdtempSync, writeFileSync } = require('node:fs'), { spawn } = require('node:child_process'), path = require('node:path');
  const datos = mkdtempSync(path.join(require('node:os').tmpdir(), 'bd-pest-')), puerto = 38000 + Math.floor(Math.random() * 900);
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, BEEDOCS_DATOS: datos, BEEDOCS_PUERTO: String(puerto), BEEDOCS_TOKEN: '', BEEDOCS_HOST: '127.0.0.1' }, stdio: 'ignore' });
  t.after(() => p.kill());
  const pide = async () => (await (await fetch(`http://127.0.0.1:${puerto}/api/pestanas`)).json()).pestanas;
  let v; for (let i = 0; i < 60 && !v; i++) { v = await pide().catch(() => null); if (!v) await new Promise(r => setTimeout(r, 100)); }
  require('node:assert').deepEqual(v, []);
  writeFileSync(path.join(datos, 'config.json'), JSON.stringify({ pestanas: [{ nombre: 'Ejemplo', icono: '📐', url: 'https://ejemplo.net' }, { nombre: 'Mala', url: 'javascript:alert(1)' }, { nombre: 'Con clave', url: 'https://a:b@ejemplo.net' }, { url: 'https://sin-nombre.net' }] }));
  require('node:assert').deepEqual(await pide(), [{ nombre: 'Ejemplo', icono: '📐', url: 'https://ejemplo.net/' }]);
});
