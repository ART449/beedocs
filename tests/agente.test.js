'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Agente que actúa: protocolo JSON, ciclo de pasos, sin borrar, INBEEBOX falso.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsearAccion, correrAgente } = require('../lib/agente');
const F = require('./falsos');

// ---------- Parser
test('parser: JSON limpio de acción y respuesta', () => {
  assert.deepEqual(parsearAccion('{"accion":"buscar","args":{"q":"licencia"}}'), { tipo: 'accion', accion: 'buscar', args: { q: 'licencia' } });
  assert.deepEqual(parsearAccion('{"respuesta":"listo"}'), { tipo: 'respuesta', respuesta: 'listo' });
});

test('parser: tolera texto alrededor y cercas ```json', () => {
  assert.equal(parsearAccion('Claro, voy:\n```json\n{"accion": "leer_pagina", "args": {"slug": "inicio"}}\n```\nya').accion, 'leer_pagina');
  assert.equal(parsearAccion('Pienso... {"respuesta": "va con {llaves} y \\"comillas\\""} fin').respuesta, 'va con {llaves} y "comillas"');
  assert.equal(parsearAccion('{roto {"accion":"listar_paginas"}').accion, 'listar_paginas');
});

test('parser: sin args da {}; basura da null', () => {
  assert.deepEqual(parsearAccion('{"accion":"listar_paginas"}').args, {});
  assert.equal(parsearAccion('nada de json aquí'), null);
  assert.equal(parsearAccion('{"otra":"cosa"}'), null);
  assert.equal(parsearAccion('[1,2]'), null);
});

test('agente: 2 intentos sin JSON → toma el texto tal cual', async () => {
  const guion = ['no sé json', 'sigo sin saber'];
  let llamadas = 0;
  const r = await correrAgente({ mensaje: 'hola', chat: async () => { llamadas++; return { texto: guion.shift(), proveedor: 'p', modelo: 'm' }; }, herramientas: {} });
  assert.equal(llamadas, 2);
  assert.equal(r.respuesta, 'sigo sin saber');
  assert.deepEqual(r.pasos, []);
});

test('agente: tope de 6 pasos', async () => {
  let n = 0;
  const r = await correrAgente({
    mensaje: 'x',
    chat: async () => ({ texto: '{"accion":"eco","args":{}}' }),
    herramientas: { eco: { args: '{}', desc: 'eco', fn: () => ++n } },
  });
  assert.equal(r.pasos.length, 6);
  assert.equal(n, 6);
  assert.match(r.respuesta, /máximo de 6/);
});

// ---------- Contra el servidor, con Ollama e INBEEBOX falsos
const LLAVE_INB = 'llave-agente-falsa';
let ollama, inb, servidor, base, guion;
test.before(async () => {
  guion = [];
  ollama = await F.falsoOllama(ll => guion.length ? guion.shift() : '{"respuesta":"(sin guion)"}');
  inb = await F.falsoInbeebox(LLAVE_INB);
  process.env.BEEDOCS_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-ag-'));
  process.env.OLLAMA_URL = ollama.url;
  process.env.INBEEBOX_URL = inb.url;
  process.env.INBEEBOX_KEY = LLAVE_INB;
  process.env.INBEEBOX_SENDER = 'BEEDOCS-PRUEBA';
  delete process.env.BEEDOCS_TOKEN; delete process.env.BEEDOCS_MODELO;
  ({ servidor } = require('../server'));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(async () => {
  await new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); });
  await ollama.cerrar(); await inb.cerrar();
});
const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json() };
};

test('ciclo de varios pasos: crea página y luego le agrega', async () => {
  guion.push(
    'Va: {"accion":"crear_pagina","args":{"titulo":"Plan Agente","cuerpo":"Primera línea","categoria":"ideas"}}',
    '```json\n{"accion":"agregar_a_pagina","args":{"slug":"plan-agente","texto":"- segundo paso"}}\n```',
    '{"respuesta":"Listo, quedó en [[plan-agente]]"}',
  );
  const r = await api('POST', '/api/agente', { mensaje: 'Crea un plan', historial: [{ rol: 'usuario', texto: 'antes' }, { rol: 'ia', texto: 'ok' }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.respuesta, 'Listo, quedó en [[plan-agente]]');
  assert.deepEqual(r.json.pasos.map(p => p.accion), ['crear_pagina', 'agregar_a_pagina']);
  assert.ok(r.json.pasos[0].resultado_resumido.includes('plan-agente'));
  assert.equal(r.json.modelo, 'qwen2.5:7b');
  assert.equal(r.json.nube, false);
  assert.ok(r.json.fuentes.includes('plan-agente'));
  const p = await api('GET', '/api/paginas/plan-agente');
  assert.equal(p.json.cuerpo, 'Primera línea\n\n- segundo paso');
  assert.equal(p.json.categoria, 'ideas');
  assert.deepEqual(p.json.recibos.map(x => [x.accion, x.quien]), [['editar', 'ia:ollama/qwen2.5:7b'], ['crear', 'ia:ollama/qwen2.5:7b']]);
  // el historial llegó al modelo
  const msgs = ollama.llamadas.find(l => l.url === '/api/chat').cuerpo.messages;
  assert.equal(msgs[1].content, 'antes');
  assert.equal(msgs[2].role, 'assistant');
});

test('no existe herramienta de borrar: ni en el prompt ni ejecutable', async () => {
  guion.push('{"accion":"borrar_pagina","args":{"slug":"plan-agente"}}', '{"respuesta":"no pude"}');
  const r = await api('POST', '/api/agente', { mensaje: 'borra plan-agente' });
  assert.equal(r.status, 200);
  assert.match(r.json.pasos[0].resultado_resumido, /no existe/);
  assert.equal((await api('GET', '/api/paginas/plan-agente')).status, 200, 'la página sigue viva');
  const sistema = ollama.llamadas.filter(l => l.url === '/api/chat').at(-1).cuerpo.messages[0].content;
  const lineasHerr = sistema.split('\n').filter(l => l.startsWith('- '));
  assert.ok(lineasHerr.length >= 8);
  assert.ok(!lineasHerr.some(l => /^- \w*(borrar|eliminar|delete)\w*/.test(l)));
});

test('INBEEBOX falso recibe inbeebox_enviar con sender y X-Agent-Key, y deja recibo', async () => {
  guion.push(
    '{"accion":"inbeebox_canales","args":{}}',
    '{"accion":"inbeebox_enviar","args":{"canal":"memo","texto":"@MEMO revisa GitBee","menciones":["MEMO"]}}',
    '{"accion":"inbeebox_leer","args":{"canal":"memo","limite":5}}',
    '{"respuesta":"Encargado a Memo"}',
  );
  const r = await api('POST', '/api/agente', { mensaje: 'encárgale a Memo GitBee' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.pasos.map(p => p.accion), ['inbeebox_canales', 'inbeebox_enviar', 'inbeebox_leer']);
  const post = inb.llamadas.find(l => l.metodo === 'POST' && l.url === '/channels/memo/messages');
  assert.ok(post, 'llegó el POST');
  assert.equal(post.headers['x-agent-key'], LLAVE_INB);
  assert.deepEqual(post.cuerpo, { sender: 'BEEDOCS-PRUEBA', content: '@MEMO revisa GitBee', mentions: ['MEMO'] });
  assert.ok(inb.llamadas.some(l => l.url === '/channels/memo/messages?limit=5'));
  const rec = (await api('GET', '/api/recibos')).json.find(x => x.accion === 'inbeebox');
  assert.equal(rec.quien, 'ia:ollama/qwen2.5:7b');
  assert.equal(rec.detalle.canal, 'memo');
});

test('proponer_comando NO ejecuta: solo lo regresa para el botón', async () => {
  guion.push('{"accion":"proponer_comando","args":{"comando":"git status","por_que":"ver cambios"}}', '{"respuesta":"Te propuse un comando"}');
  const antes = (await api('GET', '/api/recibos')).json.filter(x => x.accion === 'terminal').length;
  const r = await api('POST', '/api/agente', { mensaje: 'qué cambió en el repo' });
  assert.deepEqual(r.json.comandos_propuestos, [{ comando: 'git status', por_que: 'ver cambios' }]);
  const despues = (await api('GET', '/api/recibos')).json.filter(x => x.accion === 'terminal').length;
  assert.equal(despues, antes);
});

test('editar_pagina sobre página inexistente da error al modelo, no la crea', async () => {
  guion.push('{"accion":"editar_pagina","args":{"slug":"no-existe-x","cuerpo":"x"}}', '{"respuesta":"ok"}');
  const r = await api('POST', '/api/agente', { mensaje: 'edita' });
  assert.match(r.json.pasos[0].resultado_resumido, /no existe la página/);
  assert.equal((await api('GET', '/api/paginas/no-existe-x')).status, 404);
});

test('POST /api/agente sin mensaje da 400', async () => {
  assert.equal((await api('POST', '/api/agente', {})).status, 400);
});
