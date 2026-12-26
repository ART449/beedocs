'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-emp-'));
Object.assign(process.env, { BEEDOCS_DATOS: DATOS, BEEDOCS_TOKEN: 'maestro-de-prueba', BEEDOCS_PUBLICA: 'http://beedocs.ejemplo:3880/', OLLAMA_URL: 'http://127.0.0.1:9' });
delete process.env.INBEEBOX_URL;
const test = require('node:test');
const assert = require('node:assert/strict');
const { servidor } = require('../server');
const { Emparejador, direccionPublica } = require('../lib/emparejar');
const BeeQR = require('../public/qr.js');

let base;
test.before(async () => { await new Promise(ok => servidor.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${servidor.address().port}`; });
test.after(() => new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); }));
const post = async (ruta, cuerpo, token) => {
  const r = await fetch(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-BeeDocs-Token': token } : {}) }, body: JSON.stringify(cuerpo || {}) });
  return { status: r.status, json: await r.json() };
};

test('sin token no se saca código ni se ven dispositivos', async () => {
  assert.equal((await post('/api/emparejar')).status, 401);
  assert.equal((await fetch(base + '/api/dispositivos')).status, 401);
});

test('el código se canjea una vez por un token que escribe, y se puede quitar', async () => {
  const c = await post('/api/emparejar', {}, 'maestro-de-prueba');
  assert.equal(c.json.url, `http://beedocs.ejemplo:3880/#/emparejar/${c.json.codigo}`);
  const d = await post('/api/emparejar/usar', { codigo: c.json.codigo, nombre: 'Cel de prueba' });
  assert.equal(d.status, 200);
  assert.equal((await post('/api/emparejar/usar', { codigo: c.json.codigo })).status, 410);
  assert.equal((await post('/api/paginas', { titulo: 'Desde el cel' }, d.json.token)).status, 200);
  const disco = fs.readFileSync(path.join(DATOS, 'dispositivos.json'), 'utf8') + fs.readFileSync(path.join(DATOS, 'recibos.jsonl'), 'utf8');
  assert.ok(!disco.includes(d.json.token) && !disco.includes(c.json.codigo));
  assert.equal((await post(`/api/dispositivos/${d.json.id}/quitar`, {}, 'maestro-de-prueba')).status, 200);
  assert.equal((await post('/api/paginas', { titulo: 'Ya no' }, d.json.token)).status, 401);
});

test('códigos inventados, vacíos o vencidos rebotan', async () => {
  for (const codigo of [undefined, '', 'x', 'AAAAAAAAAAAAAAAAAAAAAA']) assert.equal((await post('/api/emparejar/usar', { codigo })).status, 410);
  let t = 0;
  const e = new Emparejador(path.join(DATOS, 'otro.json'), { ahora: () => t });
  const { codigo } = e.crearCodigo(); t = 5 * 60_000;
  assert.equal(e.usar(codigo), null);
});

test('la dirección del QR prefiere la malla y es null si solo es local', () => {
  const esLocal = h => ['127.0.0.1', 'localhost', '::1'].includes(h);
  const interfaces = { a: [{ family: 'IPv4', address: '192.168.1.5' }], b: [{ family: 'IPv4', address: '100.64.0.9' }] };
  const dir = hosts => direccionPublica({ hosts, puerto: 3880, esLocal, interfaces });
  assert.equal(dir(['127.0.0.1']), null);
  assert.equal(dir(['0.0.0.0']), 'http://100.64.0.9:3880');
  assert.equal(dir(['127.0.0.1', '10.0.0.4']), 'http://10.0.0.4:3880');
});

test('el QR sale cuadrado, con sus tres esquinas, y avisa si no cabe', () => {
  const m = BeeQR.matriz('http://beedocs.ejemplo:3880/#/emparejar/AAAAAAAAAAAAAAAAAAAAAA');
  assert.ok(m.every(f => f.length === m.length));
  for (const [y, x] of [[0, 0], [0, m.length - 7], [m.length - 7, 0]]) assert.equal(m[y].slice(x, x + 7).join(''), '1111111');
  assert.throws(() => BeeQR.matriz('x'.repeat(214)), /largo/);
});
