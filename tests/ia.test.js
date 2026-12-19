'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Proveedores de IA contra servidores falsos locales. Nada de red real.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { IA, alternar, esHostLocal } = require('../lib/ia');
const F = require('./falsos');

const LLAVE_G = 'AIza-falsa-gemini-123456';
const LLAVE_O = 'sk-falsa-openai-abcdef';
const LLAVE_A = 'sk-ant-falsa-xyz987';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-ia-'));

let ollama, gemini, openai, anthropic, base, servidor, DATOS;
test.before(async () => {
  [ollama, gemini, openai, anthropic] = await Promise.all([
    F.falsoOllama(() => 'hola desde ollama'), F.falsoGemini(LLAVE_G, () => 'hola desde gemini'),
    F.falsoOpenAI(LLAVE_O, () => 'hola desde openai'), F.falsoAnthropic(LLAVE_A, () => 'hola desde anthropic'),
  ]);
  DATOS = tmp();
  process.env.BEEDOCS_DATOS = DATOS;
  process.env.OLLAMA_URL = ollama.url;
  process.env.BEEDOCS_GEMINI_BASE = gemini.url;
  process.env.BEEDOCS_ANTHROPIC_BASE = anthropic.url;
  delete process.env.BEEDOCS_TOKEN; delete process.env.INBEEBOX_URL;
  delete process.env.GEMINI_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  ({ servidor } = require('../server'));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(async () => {
  await new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); });
  await Promise.all([ollama, gemini, openai, anthropic].map(s => s.cerrar()));
});

const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'tester' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const texto = await r.text();
  let json = null; try { json = JSON.parse(texto); } catch { /* */ }
  return { status: r.status, json, texto };
};

const nueva = (env = {}) => new IA({ datos: tmp(), ollamaUrl: ollama.url, modeloOllama: 'qwen2.5:7b', env: { BEEDOCS_GEMINI_BASE: gemini.url, BEEDOCS_ANTHROPIC_BASE: anthropic.url, ...env }, timeoutMs: 5000 });

test('alternar junta roles repetidos y arranca con user', () => {
  assert.deepEqual(alternar([{ role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }, { role: 'user', content: 'c' }]),
    [{ role: 'user', content: '(inicio)' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'b\n\nc' }]);
});

test('esHostLocal', () => {
  assert.equal(esHostLocal('http://127.0.0.1:1234/v1'), true);
  assert.equal(esHostLocal('http://localhost/v1'), true);
  assert.equal(esHostLocal('https://api.deepseek.com/v1'), false);
});

test('defaults: ollama con BEEDOCS_MODELO; nubes sin modelo', () => {
  const ia = nueva();
  assert.deepEqual(ia.config(), { proveedor: 'ollama', modelo: 'qwen2.5:7b', base_url: '' });
  assert.equal(ia.esNube(), false);
  const c = ia.guardarConfig({ proveedor: 'gemini' });
  assert.equal(c.modelo, '');
  assert.equal(ia.esNube(c), true);
});

test('ollama: lista viva y chat', async () => {
  const ia = nueva();
  assert.deepEqual(await ia.modelos('ollama'), ['llama3:8b', 'qwen2.5:7b']);
  const r = await ia.chat({ sistema: 's', mensajes: [{ role: 'user', content: 'q' }] });
  assert.equal(r.texto, 'hola desde ollama');
});

test('gemini: header x-goog-api-key, filtra generateContent, chat', async () => {
  const ia = nueva();
  ia.guardarConfig({ proveedor: 'gemini', modelo: 'gemini-falso-pro', llave: LLAVE_G });
  assert.deepEqual(await ia.modelos('gemini'), ['gemini-falso-pro']);
  const r = await ia.chat({ sistema: 'sis', mensajes: [{ role: 'user', content: 'q' }] });
  assert.equal(r.texto, 'hola desde gemini');
  const ll = gemini.llamadas.find(l => l.url.includes(':generateContent'));
  assert.equal(ll.url, '/v1beta/models/gemini-falso-pro:generateContent');
  assert.equal(ll.cuerpo.systemInstruction.parts[0].text, 'sis');
});

test('openai compatible: base_url configurable, Bearer', async () => {
  const ia = nueva();
  ia.guardarConfig({ proveedor: 'openai', modelo: 'falso-chat-1', base_url: openai.url + '/v1/', llave: LLAVE_O });
  assert.equal(ia.config().base_url, openai.url + '/v1');
  assert.equal(ia.esNube(), false, '127.0.0.1 cuenta como local (LM Studio)');
  assert.deepEqual(await ia.modelos('openai'), ['falso-chat-1', 'falso-chat-2']);
  const r = await ia.chat({ sistema: 's', mensajes: [{ role: 'user', content: 'q' }] });
  assert.equal(r.texto, 'hola desde openai');
  assert.equal(openai.llamadas.at(-1).cuerpo.messages[0].role, 'system');
});

test('anthropic: x-api-key + anthropic-version, system aparte', async () => {
  const ia = nueva({ ANTHROPIC_API_KEY: LLAVE_A });
  ia.guardarConfig({ proveedor: 'anthropic', modelo: 'falso-anthropic-1' });
  assert.deepEqual(await ia.modelos('anthropic'), ['falso-anthropic-1']);
  const r = await ia.chat({ sistema: 'sis', mensajes: [{ role: 'user', content: 'q' }] });
  assert.equal(r.texto, 'hola desde anthropic');
  assert.equal(anthropic.llamadas.at(-1).cuerpo.system, 'sis');
  assert.equal(ia.mapaLlaves().anthropic, true, 'la variable de entorno cuenta como llave');
});

test('errores claros y SIN fallback: sin llave, sin modelo, 401, red caída', async () => {
  const ia = nueva();
  ia.guardarConfig({ proveedor: 'gemini', modelo: 'gemini-falso-pro' });
  await assert.rejects(ia.chat({ sistema: 's', mensajes: [{ role: 'user', content: 'q' }] }), /No hay llave para Gemini.*GEMINI_API_KEY/);
  await assert.rejects(ia.modelos('gemini'), /No hay llave/);
  ia.guardarConfig({ proveedor: 'gemini', modelo: '', llave: 'llave-mala' });
  await assert.rejects(ia.chat({ sistema: 's', mensajes: [] }), /Escoge un modelo/);
  ia.guardarConfig({ proveedor: 'gemini', modelo: 'gemini-falso-pro' });
  await assert.rejects(ia.chat({ sistema: 's', mensajes: [{ role: 'user', content: 'q' }] }), e => /Gemini respondió 401.*Revisa la llave/.test(e.message) && e.status === 502);
  const antes = ollama.llamadas.length;
  const caida = new IA({ datos: tmp(), ollamaUrl: ollama.url, modeloOllama: 'x', env: { BEEDOCS_ANTHROPIC_BASE: 'http://127.0.0.1:9', ANTHROPIC_API_KEY: 'k' }, timeoutMs: 3000 });
  caida.guardarConfig({ proveedor: 'anthropic', modelo: 'm' });
  await assert.rejects(caida.chat({ sistema: 's', mensajes: [{ role: 'user', content: 'q' }] }), /Anthropic no contestó \(red/);
  assert.equal(ollama.llamadas.length, antes, 'no hubo fallback silencioso a Ollama');
});

test('validaciones de PUT', () => {
  const ia = nueva();
  assert.throws(() => ia.guardarConfig({ proveedor: 'skynet' }), /proveedor inválido/);
  assert.throws(() => ia.guardarConfig({ proveedor: 'openai', base_url: 'file:///etc/passwd' }), /base_url/);
  assert.throws(() => ia.guardarConfig({ proveedor: 'gemini', llave: 'con espacio' }), /llave inválida/);
  assert.throws(() => ia.guardarConfig({ proveedor: 'ollama', llave: 'x' }), /ollama no usa llave/);
});

test('llaves en ia-llaves.json con permisos 0600', { skip: process.platform === 'win32' }, () => {
  const ia = nueva();
  ia.guardarConfig({ proveedor: 'openai', llave: LLAVE_O });
  const modo = fs.statSync(ia.archivoLlaves).mode & 0o777;
  assert.equal(modo, 0o600);
  assert.ok(!fs.readFileSync(ia.archivoConfig, 'utf8').includes(LLAVE_O), 'ia.json no lleva la llave');
});

// ---------- Rutas
test('GET /api/ia: local por default, mapa de llaves sin llaves', async () => {
  const r = await api('GET', '/api/ia');
  assert.equal(r.status, 200);
  assert.equal(r.json.proveedor, 'ollama');
  assert.equal(r.json.ruta, 'local');
  assert.deepEqual(r.json.llaves, { gemini: false, openai: false, anthropic: false });
});

test('PUT /api/ia guarda la llave; NUNCA sale en GET, PUT, salud, recibos ni ia.json', async () => {
  const p = await api('PUT', '/api/ia', { proveedor: 'gemini', modelo: 'gemini-falso-pro', llave: LLAVE_G });
  assert.equal(p.status, 200, p.texto);
  assert.equal(p.json.nube, true);
  assert.equal(p.json.llaves.gemini, true);
  const g = await api('GET', '/api/ia');
  const s = await api('GET', '/api/salud');
  const rec = await api('GET', '/api/recibos');
  for (const t of [p.texto, g.texto, s.texto, rec.texto, fs.readFileSync(path.join(DATOS, 'ia.json'), 'utf8'), fs.readFileSync(path.join(DATOS, 'recibos.jsonl'), 'utf8')]) {
    assert.ok(!t.includes(LLAVE_G), 'la llave se filtró');
    assert.ok(!t.includes(LLAVE_G.slice(0, 8)), 'ni un pedazo');
  }
  const cfg = rec.json.find(x => x.accion === 'ia-config');
  assert.deepEqual([cfg.detalle.proveedor, cfg.detalle.modelo, cfg.detalle.llave_nueva], ['gemini', 'gemini-falso-pro', true]);
  assert.equal(s.json.ia.proveedor, 'gemini');
  assert.equal(s.json.ia.modelo, 'gemini-falso-pro');
  assert.equal(s.json.ia.nube, true);
});

test('GET /api/ia/modelos lista viva y error claro sin llave', async () => {
  const r = await api('GET', '/api/ia/modelos?proveedor=gemini');
  assert.deepEqual(r.json.modelos, ['gemini-falso-pro']);
  const sin = await api('GET', '/api/ia/modelos?proveedor=anthropic');
  assert.equal(sin.status, 400);
  assert.match(sin.json.error, /No hay llave para Anthropic/);
});

test('POST /api/preguntar con nube lleva nube:true y proveedor', async () => {
  const r = await api('POST', '/api/preguntar', { pregunta: 'hola' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.respuesta, 'hola desde gemini');
  assert.equal(r.json.nube, true);
  assert.equal(r.json.proveedor, 'gemini');
  await api('PUT', '/api/ia', { proveedor: 'ollama', modelo: 'qwen2.5:7b' });
  const l = await api('POST', '/api/preguntar', { pregunta: 'hola' });
  assert.equal(l.json.nube, false);
});
