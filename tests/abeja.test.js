'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// La abeja como chat flotante: la IA recibe la página abierta y el mensaje sale a la Colmena
// con recibo. Modelo e INBEEBOX son servidores falsos locales; nada de red real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('./falsos');
const { slugDe, trozos } = require('../public/abeja-chat.js');

const LLAVE = 'llave-falsa-colmena';
let ollama, colmena, base, servidor, DATOS;
test.before(async () => {
  [ollama, colmena] = await Promise.all([F.falsoOllama(() => 'respuesta de la abeja'), F.falsoInbeebox(LLAVE)]);
  DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-abeja-'));
  Object.assign(process.env, { BEEDOCS_DATOS: DATOS, OLLAMA_URL: ollama.url, INBEEBOX_URL: colmena.url, INBEEBOX_KEY: LLAVE, INBEEBOX_CANAL: 'ops' });
  delete process.env.BEEDOCS_TOKEN; delete process.env.BEEDOCS_HOST; delete process.env.BEEDOCS_HOST_EXTRA;
  ({ servidor } = require('../server'));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(async () => {
  await new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); });
  await Promise.all([ollama.cerrar(), colmena.cerrar()]);
});
const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'prueba' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const ultimoPrompt = () => JSON.stringify(ollama.llamadas.filter(l => l.url === '/api/chat').at(-1).cuerpo);

test('slugDe y trozos: qué página ve y cómo se pintan los [[enlaces]]', () => {
  assert.equal(slugDe('#/p/mi-pagina'), 'mi-pagina');
  assert.equal(slugDe('#/p/mi-pagina/editar'), 'mi-pagina');
  assert.equal(slugDe('#/grafo'), null);
  assert.equal(slugDe(''), null);
  assert.deepEqual(trozos('ver [[byflow]] y [[colmena|La Colmena]].'), [
    { texto: 'ver ' }, { slug: 'byflow', texto: 'byflow' }, { texto: ' y ' }, { slug: 'colmena', texto: 'La Colmena' }, { texto: '.' },
  ]);
  assert.deepEqual(trozos('sin enlaces'), [{ texto: 'sin enlaces' }]);
});

test('preguntar con página abierta: el modelo la recibe primero y completa', async () => {
  await api('POST', '/api/paginas', { titulo: 'Taller del galgo', cuerpo: 'El escáner lee el puerto OBD2 con la clave ZAFIRO-77.' });
  await api('POST', '/api/paginas', { titulo: 'Otra cosa', cuerpo: 'Nada que ver con la pregunta.' });
  const r = await api('POST', '/api/preguntar', { pregunta: '¿qué dice aquí?', pagina: 'taller-del-galgo' });
  assert.equal(r.status, 200);
  assert.equal(r.json.respuesta, 'respuesta de la abeja');
  assert.equal(r.json.pagina, 'taller-del-galgo');
  assert.equal(r.json.fuentes[0], 'taller-del-galgo');
  const p = ultimoPrompt();
  assert.match(p, /PÁGINA ABIERTA: Taller del galgo/);
  assert.match(p, /ZAFIRO-77/);
  assert.match(p, /está viendo ahora/);
});

test('preguntar sin página, o con una que no existe o mal escrita: como antes, sin página abierta', async () => {
  for (const pagina of [undefined, 'no-existe', '../../etc/passwd', 42]) {
    const r = await api('POST', '/api/preguntar', { pregunta: 'hola', pagina });
    assert.equal(r.status, 200);
    assert.equal(r.json.pagina, null);
    assert.doesNotMatch(ultimoPrompt(), /PÁGINA ABIERTA/);
  }
});

test('mensaje a la Colmena: llega al canal con la llave, dice qué página veía y deja recibo', async () => {
  const antes = colmena.llamadas.length;
  const r = await api('POST', '/api/colmena/mensaje', { texto: 'Revisen el escáner', pagina: 'taller-del-galgo' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { enviado: true, canal: 'ops' });
  const ll = colmena.llamadas.slice(antes).find(l => l.metodo === 'POST');
  assert.equal(ll.url, '/channels/ops/messages');
  assert.equal(ll.headers['x-agent-key'], LLAVE);
  assert.match(ll.cuerpo.content, /^Revisen el escáner\n\(desde BeeDocs, viendo \[\[taller-del-galgo\]\]\)$/);
  const recibos = fs.readFileSync(path.join(DATOS, 'recibos.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const rec = recibos.at(-1);
  assert.equal(rec.accion, 'colmena-mensaje');
  assert.equal(rec.slug, 'taller-del-galgo');
  assert.equal(rec.quien, 'prueba');
  assert.ok(!JSON.stringify(recibos).includes(LLAVE), 'la llave nunca toca los recibos');
});

test('mensaje a la Colmena vacío da 400 y no sale nada', async () => {
  const antes = colmena.llamadas.length;
  assert.equal((await api('POST', '/api/colmena/mensaje', { texto: '   ' })).status, 400);
  assert.equal(colmena.llamadas.length, antes);
});
