'use strict';
// Prueba de punta a punta: BeeDocs real en un puerto libre + mcp.js por stdio.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-mcp-'));
process.env.BEEDOCS_DATOS = DATOS;
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.BEEDOCS_TOKEN = 'token-de-prueba';
delete process.env.INBEEBOX_URL;

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { servidor } = require('../server');

let mcp, base, sig = 1;
const pendientes = new Map();

function llamar(method, params) {
  const id = sig++;
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  return new Promise((ok, mal) => {
    pendientes.set(id, ok);
    setTimeout(() => mal(new Error(`sin respuesta a ${method}`)), 5000).unref();
  });
}
const herramienta = async (name, args) => (await llamar('tools/call', { name, arguments: args })).result;

test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
  mcp = spawn(process.execPath, [path.join(__dirname, '..', 'mcp.js')], {
    env: { ...process.env, BEEDOCS_URL: base, BEEDOCS_TOKEN: 'token-de-prueba', BEEDOCS_QUIEN: 'silla-prueba' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let resto = '';
  mcp.stdout.on('data', d => {
    resto += d;
    let i;
    while ((i = resto.indexOf('\n')) >= 0) {
      const m = JSON.parse(resto.slice(0, i)); resto = resto.slice(i + 1);
      pendientes.get(m.id)?.(m); pendientes.delete(m.id);
    }
  });
});
test.after(() => { mcp.kill(); return new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); }); });

test('initialize negocia protocolo y se presenta', async () => {
  const r = await llamar('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' } });
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.equal(r.result.serverInfo.name, 'beedocs');
  assert.ok(r.result.capabilities.tools);
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const viejo = await llamar('initialize', { protocolVersion: '1999-01-01' });
  assert.equal(viejo.result.protocolVersion, '2025-06-18');
});

test('tools/list trae las 15 herramientas sin exponer código', async () => {
  const r = await llamar('tools/list', {});
  const nombres = r.result.tools.map(t => t.name).sort();
  assert.deepEqual(nombres, ['agenda', 'agregar_a_pagina', 'borrar_pagina', 'buscar', 'cancelar_programado', 'crear_pagina', 'editar_pagina', 'enlaces', 'leer_pagina', 'listar_paginas', 'preguntar', 'programar', 'recibos', 'salud', 'verificar_recibos']);
  for (const t of r.result.tools) { assert.equal(t.run, undefined); assert.equal(t.inputSchema.type, 'object'); }
});

test('crear, leer, agregar, editar, enlaces, buscar y recibos firmados', async () => {
  const a = await herramienta('crear_pagina', { titulo: 'Bitácora de prueba', cuerpo: 'Inicio. Ver [[destino-prueba]].', categoria: 'bitacora', propiedades: { dueno: 'Art' } });
  assert.ok(!a.isError, a.content[0].text);
  assert.equal(a.structuredContent.slug, 'bitacora-de-prueba');
  assert.equal(a.structuredContent.dueno, 'Art');

  const d = await herramienta('crear_pagina', { titulo: 'Destino', slug: 'destino-prueba', cuerpo: 'Aquí llegan.' });
  assert.ok(!d.isError);

  const g = await herramienta('agregar_a_pagina', { slug: 'bitacora-de-prueba', texto: '- [ ] pendiente nuevo' });
  assert.ok(!g.isError);
  const leida = await herramienta('leer_pagina', { slug: 'bitacora-de-prueba' });
  assert.match(leida.structuredContent.cuerpo, /Inicio\.[\s\S]*- \[ \] pendiente nuevo/);
  assert.equal(leida.structuredContent.categoria, 'bitacora');

  const e = await herramienta('editar_pagina', { slug: 'bitacora-de-prueba', propiedades: { estado: 'activa' } });
  assert.equal(e.structuredContent.estado, 'activa');
  assert.match(e.structuredContent.cuerpo, /pendiente nuevo/, 'editar solo propiedades no borra el cuerpo');

  const noExiste = await herramienta('editar_pagina', { slug: 'no-existe', cuerpo: 'x' });
  assert.equal(noExiste.isError, true, 'editar no crea páginas');

  const en = await herramienta('enlaces', { slug: 'destino-prueba' });
  assert.deepEqual(en.structuredContent.entrantes.map(x => x.slug), ['bitacora-de-prueba']);

  const b = await herramienta('buscar', { q: 'pendiente' });
  assert.ok(b.structuredContent.resultados.some(x => x.slug === 'bitacora-de-prueba'));

  const rec = await herramienta('recibos', { slug: 'bitacora-de-prueba' });
  assert.ok(rec.structuredContent.resultados.length >= 3);
  assert.ok(rec.structuredContent.resultados.every(x => x.quien === 'silla-prueba'));
  const v = await herramienta('verificar_recibos', {});
  assert.equal(v.structuredContent.ok, true);
});

test('borrar tiene candado', async () => {
  const sin = await herramienta('borrar_pagina', { slug: 'destino-prueba', confirmar: 'sí' });
  assert.equal(sin.isError, true);
  assert.match(sin.content[0].text, /BORRAR destino-prueba/);
  const con = await herramienta('borrar_pagina', { slug: 'destino-prueba', confirmar: 'BORRAR destino-prueba' });
  assert.ok(!con.isError);
  const ya = await herramienta('leer_pagina', { slug: 'destino-prueba' });
  assert.equal(ya.isError, true);
});

test('agenda: programar, leer y cancelar con candado (recibos firmados por la silla)', async () => {
  const p = await herramienta('programar', { titulo: 'Despertar Colmena', cuando: '2030-03-04T09:00', tipo: 'bzz', contenido: 'BZZ', repetir: 'habiles' });
  assert.ok(!p.isError, p.content[0].text);
  const id = p.structuredContent.id;
  assert.match(id, /^[a-f0-9]{12}$/);
  assert.equal(p.structuredContent.canal, 'ops');
  const mala = await herramienta('programar', { titulo: 'x', cuando: 'mañana', tipo: 'bzz' });
  assert.equal(mala.isError, true);
  const a = await herramienta('agenda', { desde: '2030-03-01', hasta: '2030-03-08' });
  const ev = a.structuredContent.eventos.find(e => e.id === id);
  assert.deepEqual(ev.ocurrencias, ['2030-03-04T09:00', '2030-03-05T09:00', '2030-03-06T09:00', '2030-03-07T09:00', '2030-03-08T09:00']);
  assert.ok(a.structuredContent.zona);
  const sin = await herramienta('cancelar_programado', { id, confirmar: 'sí' });
  assert.equal(sin.isError, true);
  assert.match(sin.content[0].text, new RegExp(`CANCELAR ${id}`));
  const con = await herramienta('cancelar_programado', { id, confirmar: `CANCELAR ${id}` });
  assert.ok(!con.isError, con.content[0].text);
  const rec = (await herramienta('recibos', {})).structuredContent.resultados;
  assert.ok(rec.some(r => r.accion === 'agenda-crear' && r.quien === 'silla-prueba'));
  assert.ok(rec.some(r => r.accion === 'agenda-borrar' && r.quien === 'silla-prueba'));
  const ya = await herramienta('agenda', { desde: '2030-03-01', hasta: '2030-03-08' });
  assert.ok(!ya.structuredContent.eventos.some(e => e.id === id));
});

test('errores claros: falta argumento, herramienta desconocida, IA apagada, método raro', async () => {
  const falta = await herramienta('buscar', {});
  assert.equal(falta.isError, true);
  const r = await llamar('tools/call', { name: 'inventada', arguments: {} });
  assert.equal(r.error.code, -32602);
  const ia = await herramienta('preguntar', { pregunta: 'hola' });
  assert.equal(ia.isError, true);
  assert.match(ia.content[0].text, /IA local/);
  const m = await llamar('cosas/raras', {});
  assert.equal(m.error.code, -32601);
});

test('sin token correcto no escribe', async () => {
  const otro = spawn(process.execPath, [path.join(__dirname, '..', 'mcp.js')], { env: { ...process.env, BEEDOCS_URL: base, BEEDOCS_TOKEN: 'malo' } });
  otro.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'crear_pagina', arguments: { titulo: 'intruso' } } }) + '\n');
  otro.stdin.end();
  let out = '';
  for await (const d of otro.stdout) out += d;
  const m = JSON.parse(out.trim());
  assert.equal(m.result.isError, true);
  assert.match(m.result.content[0].text, /token/);
});
