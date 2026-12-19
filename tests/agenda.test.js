'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Agenda: repeticiones, recuperación al arrancar (tarde/perdido), BZZ a INBEEBOX falso,
// tarea de IA con proveedor falso + bitácora, mover fecha de página con recibo. Reloj inyectable.
process.env.TZ = 'America/Mexico_City';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { Agenda, siguiente, ocurrencias, parsearCuando, aCuando } = require('../lib/agenda');
const F = require('./falsos');

const T = s => parsearCuando(s);
const sig = (ev, desde) => { const t = siguiente(ev, T(desde)); return t == null ? null : aCuando(t); };

// ---------- Repeticiones (19-dic-2026 es sábado)
test('parsearCuando valida fechas y horas', () => {
  assert.equal(aCuando(T('2026-12-19T09:30')), '2026-12-19T09:30');
  assert.equal(aCuando(T('2026-12-19')), '2026-12-19T09:00', 'sin hora: 9:00');
  for (const malo of ['2026-02-30', '2026-13-01', '2026-12-19T24:00', 'mañana', '']) assert.equal(T(malo), null, malo);
});

test('una vez: solo si está en el futuro', () => {
  const ev = { tipo: 'bzz', cuando: '2026-12-20T09:00', repetir: { tipo: 'una' } };
  assert.equal(sig(ev, '2026-12-19T10:00'), '2026-12-20T09:00');
  assert.equal(sig(ev, '2026-12-20T09:00'), null);
  assert.equal(sig({ ...ev, tipo: 'nota' }, '2026-12-19T10:00'), null, 'las notas no se disparan');
});

test('diario, hábiles, semanal y mensual', () => {
  assert.equal(sig({ tipo: 'bzz', cuando: '2026-12-19T09:00', repetir: { tipo: 'diario' } }, '2026-12-19T09:00'), '2026-12-20T09:00');
  const hab = { tipo: 'bzz', cuando: '2026-12-18T08:00', repetir: { tipo: 'habiles' } }; // viernes
  assert.equal(sig(hab, '2026-12-18T08:00'), '2026-12-21T08:00', 'salta sábado y domingo');
  const sem = { tipo: 'bzz', cuando: '2026-12-01T07:15', repetir: { tipo: 'semanal', dia: 3 } }; // miércoles
  assert.equal(sig(sem, '2026-12-19T00:00'), '2026-12-23T07:15');
  const sem2 = { tipo: 'bzz', cuando: '2026-12-19T07:15', repetir: { tipo: 'semanal' } }; // sin día: el de la fecha (sábado)
  assert.equal(sig(sem2, '2026-12-19T08:00'), '2026-12-26T07:15');
  const men = { tipo: 'ia', cuando: '2026-01-31T10:00', repetir: { tipo: 'mensual' } };
  assert.equal(sig(men, '2026-02-01T00:00'), '2026-02-28T10:00', 'día 31 cae al último del mes');
  assert.equal(sig(men, '2026-02-28T10:00'), '2026-03-31T10:00');
  assert.equal(sig({ ...men, repetir: { tipo: 'mensual', dia: 15 } }, '2026-12-19T00:00'), '2027-01-15T10:00');
});

test('ocurrencias en un rango (para el calendario)', () => {
  const ev = { tipo: 'bzz', cuando: '2026-12-01T09:00', repetir: { tipo: 'habiles' } };
  const o = ocurrencias(ev, T('2026-12-14T00:00'), T('2026-12-20T23:59'));
  assert.deepEqual(o, ['2026-12-14T09:00', '2026-12-15T09:00', '2026-12-16T09:00', '2026-12-17T09:00', '2026-12-18T09:00']);
  assert.deepEqual(ocurrencias({ tipo: 'nota', cuando: '2026-12-25T00:00' }, T('2026-12-01T00:00'), T('2026-12-31T23:59')), ['2026-12-25T00:00']);
});

test('motor con reloj inyectable: dispara a tiempo, una sola vez, y avanza', async () => {
  let ahora = T('2026-12-19T08:59');
  const corridas = [];
  const recibosAg = [];
  const ag = new Agenda({ archivo: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-')), 'agenda.json'), reloj: () => ahora, ejecutar: async ev => { corridas.push(ev.titulo); return 'ok'; }, alDisparar: d => recibosAg.push(d) });
  const ev = ag.crear({ titulo: 'despertar', tipo: 'bzz', cuando: '2026-12-19T09:00', repetir: 'diario' });
  await ag.tick(); assert.deepEqual(corridas, []);
  ahora = T('2026-12-19T09:00') + 20000;
  await ag.tick(); await ag.tick();
  assert.deepEqual(corridas, ['despertar'], 'no se repite en el mismo vencimiento');
  assert.equal(ag.obtener(ev.id).ultimo.estado, 'ok');
  assert.equal(aCuando(ag.obtener(ev.id).proximo), '2026-12-20T09:00');
  assert.equal(recibosAg[0].estado, 'ok');
  assert.equal(ag.avisos().length, 1);
  // persiste en disco
  const otra = new Agenda({ archivo: ag.archivo, reloj: () => ahora });
  assert.equal(otra.obtener(ev.id).titulo, 'despertar');
});

test('recuperación al arrancar: vencido <24 h corre UNA vez "tarde"; >24 h "perdido"; sin ráfagas', async () => {
  const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-')), 'agenda.json');
  let ahora = T('2026-12-10T08:00');
  const corridas = [];
  const a1 = new Agenda({ archivo, reloj: () => ahora });
  const diario = a1.crear({ titulo: 'diario', tipo: 'bzz', cuando: '2026-12-10T09:00', repetir: 'diario' });
  const reciente = a1.crear({ titulo: 'reciente', tipo: 'recordatorio', cuando: '2026-12-18T20:00' });
  const viejo = a1.crear({ titulo: 'viejo', tipo: 'recordatorio', cuando: '2026-12-15T12:00' });
  // "apagado" hasta el 19 a las 10:00; arranca otro proceso
  ahora = T('2026-12-19T10:00');
  const recibosAg = [];
  const a2 = new Agenda({ archivo, reloj: () => ahora, ejecutar: async ev => { corridas.push(ev.titulo); return 'ok'; }, alDisparar: d => recibosAg.push(d) });
  await a2.tick();
  assert.deepEqual(corridas.sort(), ['diario', 'reciente'], 'el diario corre una vez, no 9');
  assert.equal(a2.obtener(diario.id).ultimo.estado, 'tarde');
  assert.equal(a2.obtener(diario.id).ultimo.cuando, '2026-12-19T09:00');
  assert.equal(aCuando(a2.obtener(diario.id).proximo), '2026-12-20T09:00');
  assert.equal(a2.obtener(reciente.id).ultimo.estado, 'tarde');
  assert.equal(a2.obtener(viejo.id).ultimo.estado, 'perdido');
  assert.equal(a2.obtener(viejo.id).proximo, null);
  assert.deepEqual(recibosAg.map(r => r.estado).sort(), ['perdido', 'tarde', 'tarde']);
  await a2.tick();
  assert.equal(corridas.length, 2, 'segundo tick no repite');
});

test('error del ejecutor queda guardado en el evento', async () => {
  let ahora = T('2026-12-19T08:00');
  const ag = new Agenda({ archivo: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-')), 'agenda.json'), reloj: () => ahora, ejecutar: async () => { throw new Error('INBEEBOX_URL no está configurado'); } });
  const ev = ag.crear({ titulo: 'x', tipo: 'bzz', cuando: '2026-12-19T08:01' });
  ahora += 61000; await ag.tick();
  assert.equal(ag.obtener(ev.id).ultimo.estado, 'error');
  assert.match(ag.obtener(ev.id).ultimo.error, /INBEEBOX_URL/);
});

test('validaciones', () => {
  const ag = new Agenda({ archivo: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-')), 'agenda.json') });
  assert.throws(() => ag.crear({ titulo: '', tipo: 'bzz', cuando: '2026-12-19' }), /titulo/);
  assert.throws(() => ag.crear({ titulo: 'a', tipo: 'cron', cuando: '2026-12-19' }), /tipo inválido/);
  assert.throws(() => ag.crear({ titulo: 'a', tipo: 'bzz', cuando: 'mañana' }), /cuando/);
  assert.throws(() => ag.crear({ titulo: 'a', tipo: 'ia', cuando: '2026-12-19' }), /prompt/);
  assert.throws(() => ag.crear({ titulo: 'a', tipo: 'bzz', cuando: '2026-12-19', repetir: { tipo: 'semanal', dia: 9 } }), /semanal/);
  const b = ag.crear({ titulo: 'a', tipo: 'bzz', cuando: '2026-12-19' });
  assert.equal(b.canal, 'ops'); assert.equal(b.contenido, 'BZZ');
});

// ---------- Contra el servidor: INBEEBOX y Ollama falsos
const LLAVE = 'llave-agenda-falsa';
let inb, ollama, servidor, agenda, base, guion = [];
test.before(async () => {
  inb = await F.falsoInbeebox(LLAVE);
  ollama = await F.falsoOllama(() => guion.length ? guion.shift() : '{"respuesta":"(sin guion)"}');
  process.env.BEEDOCS_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-agenda-'));
  process.env.OLLAMA_URL = ollama.url;
  process.env.INBEEBOX_URL = inb.url;
  process.env.INBEEBOX_KEY = LLAVE;
  process.env.INBEEBOX_SENDER = 'BEEDOCS-NECUA';
  delete process.env.BEEDOCS_TOKEN; delete process.env.BEEDOCS_MODELO;
  ({ servidor, agenda } = require('../server'));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(async () => {
  await new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); });
  await inb.cerrar(); await ollama.cerrar();
});
const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'art' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json() };
};

test('BZZ programado llega al INBEEBOX falso con sender y X-Agent-Key, con recibo', async () => {
  const c = await api('POST', '/api/agenda', { titulo: 'Despertar Colmena', tipo: 'bzz', cuando: '2030-01-02T09:00', canal: 'ops', contenido: 'BZZ', menciones: ['MEMO'] });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const antes = inb.llamadas.length;
  const reloj0 = agenda.reloj;
  agenda.reloj = () => T('2030-01-02T09:00') + 5000;
  try { await agenda.tick(); } finally { agenda.reloj = reloj0; }
  const post = inb.llamadas.slice(antes).find(l => l.metodo === 'POST');
  assert.ok(post, 'llegó el BZZ');
  assert.equal(post.url, '/channels/ops/messages');
  assert.equal(post.headers['x-agent-key'], LLAVE);
  assert.deepEqual(post.cuerpo, { sender: 'BEEDOCS-NECUA', content: 'BZZ', mentions: ['MEMO'] });
  const ev = agenda.obtener(c.json.id);
  assert.equal(ev.ultimo.estado, 'ok');
  const rec = (await api('GET', '/api/recibos')).json;
  const disparo = rec.find(r => r.accion === 'agenda' && r.detalle.id === c.json.id);
  assert.equal(disparo.detalle.estado, 'ok');
  assert.ok(rec.some(r => r.accion === 'bzz' && r.detalle.canal === 'ops'));
  assert.ok(rec.some(r => r.accion === 'agenda-crear' && r.detalle.id === c.json.id && r.quien === 'art'));
});

test('quiet bzZzZzZZ con "probar" dispara ahorita y deja aviso (badge)', async () => {
  await api('POST', '/api/agenda/avisos/vistos');
  const c = await api('POST', '/api/agenda', { titulo: 'Quiet', tipo: 'bzz', cuando: '2030-01-02T23:00', contenido: 'bzZzZzZZ' });
  const p = await api('POST', `/api/agenda/${c.json.id}/probar`);
  assert.equal(p.status, 200);
  assert.equal(p.json.estado, 'ok');
  assert.equal(p.json.manual, true);
  assert.equal(inb.llamadas.at(-1).cuerpo.content, 'bzZzZzZZ');
  const av = await api('GET', '/api/agenda/avisos');
  assert.equal(av.json.avisos.length, 1);
  assert.equal(av.json.avisos[0].titulo, 'Quiet');
  assert.equal((await api('POST', '/api/agenda/avisos/vistos')).json.vistos, 1);
});

test('tarea de IA: corre el agente con proveedor falso y escribe la bitácora con recibo', async () => {
  guion.push('{"accion":"listar_paginas","args":{}}', '{"respuesta":"Resumen del día: todo en orden."}');
  const c = await api('POST', '/api/agenda', { titulo: 'Resumen diario', tipo: 'ia', cuando: '2030-01-03T20:00', repetir: 'diario', contenido: 'Hazme un resumen' });
  const p = await api('POST', `/api/agenda/${c.json.id}/probar`);
  assert.equal(p.json.estado, 'ok', JSON.stringify(p.json));
  const bit = await api('GET', '/api/paginas/agenda-bitacora');
  assert.equal(bit.status, 200);
  assert.match(bit.json.cuerpo, /Resumen diario\n\nResumen del día: todo en orden\.\n\nPasos: listar_paginas/);
  assert.equal(bit.json.recibos[0].quien, `agenda:${c.json.id}`);
  // segunda corrida agrega, no pisa
  guion.push('{"respuesta":"Segundo resumen."}');
  await api('POST', `/api/agenda/${c.json.id}/probar`);
  const bit2 = await api('GET', '/api/paginas/agenda-bitacora');
  assert.match(bit2.json.cuerpo, /todo en orden[\s\S]*Segundo resumen/);
  const msgs = ollama.llamadas.filter(l => l.url === '/api/chat').at(-1).cuerpo.messages;
  assert.equal(msgs.at(-1).content, 'Hazme un resumen');
});

test('GET /api/agenda junta eventos (con repeticiones) y páginas con fecha; zona en la respuesta', async () => {
  await api('POST', '/api/paginas', { titulo: 'Junta con Felipe', fecha: '2030-01-05T17:30', cuerpo: 'x' });
  await api('POST', '/api/paginas', { titulo: 'Sin fecha', cuerpo: 'y' });
  const r = await api('GET', '/api/agenda?desde=2030-01-01&hasta=2030-01-07');
  assert.equal(r.status, 200);
  assert.equal(r.json.zona, 'America/Mexico_City');
  assert.deepEqual(r.json.paginas.map(p => p.slug), ['junta-con-felipe']);
  const diario = r.json.eventos.find(e => e.titulo === 'Resumen diario');
  assert.deepEqual(diario.ocurrencias, ['2030-01-03T20:00', '2030-01-04T20:00', '2030-01-05T20:00', '2030-01-06T20:00', '2030-01-07T20:00']);
  assert.equal((await api('GET', '/api/agenda?desde=2030-01-01&hasta=2032-01-01')).status, 400);
});

test('arrastrar una página a otro día cambia su fecha (conserva la hora) y deja recibo', async () => {
  const r = await api('PUT', '/api/paginas/junta-con-felipe', { fecha: '2030-01-06T17:30' });
  assert.equal(r.status, 200);
  assert.equal(r.json.fecha, '2030-01-06T17:30');
  assert.equal(r.json.cuerpo, 'x', 'no toca el cuerpo');
  assert.equal(r.json.recibo.accion, 'editar');
  assert.equal(r.json.recibo.quien, 'art');
});

test('arrastrar un evento a otro día: PUT cambia cuando, recalcula y deja recibo; DELETE borra', async () => {
  const c = await api('POST', '/api/agenda', { titulo: 'Mover', tipo: 'recordatorio', cuando: '2030-02-01T10:00' });
  const e = await api('PUT', `/api/agenda/${c.json.id}`, { cuando: '2030-02-03T10:00' });
  assert.equal(e.json.cuando, '2030-02-03T10:00');
  assert.equal(aCuando(e.json.proximo), '2030-02-03T10:00');
  const rec = (await api('GET', '/api/recibos')).json;
  assert.ok(rec.some(x => x.accion === 'agenda-editar' && x.detalle.id === c.json.id && x.detalle.cuando === '2030-02-03T10:00'));
  assert.equal((await api('DELETE', `/api/agenda/${c.json.id}`)).status, 200);
  assert.equal((await api('PUT', `/api/agenda/${c.json.id}`, { titulo: 'x' })).status, 404);
  assert.ok((await api('GET', '/api/recibos')).json.some(x => x.accion === 'agenda-borrar'));
});

test('el agente programa con la herramienta programar y NO tiene cómo borrar eventos', async () => {
  guion.push('{"accion":"programar","args":{"titulo":"Despertar a la Colmena","cuando":"2030-01-10T09:00","tipo":"bzz","contenido":"BZZ"}}', '{"accion":"borrar_evento","args":{"id":"x"}}', '{"respuesta":"Programado"}');
  const r = await api('POST', '/api/agente', { mensaje: 'mañana a las 9 despierta a la Colmena' });
  assert.equal(r.status, 200);
  assert.equal(r.json.pasos[0].accion, 'programar');
  assert.match(r.json.pasos[1].resultado_resumido, /no existe/);
  const ev = agenda.listar().find(e => e.titulo === 'Despertar a la Colmena');
  assert.equal(ev.tipo, 'bzz'); assert.equal(ev.canal, 'ops');
  assert.equal(ev.quien, 'ia:ollama/qwen2.5:7b');
  const sistema = ollama.llamadas.filter(l => l.url === '/api/chat').at(-1).cuerpo.messages[0].content;
  assert.match(sistema, /- programar .*ahora es \d{4}-\d{2}-\d{2}T\d{2}:\d{2}, zona America\/Mexico_City/);
  assert.ok(!sistema.split('\n').some(l => /^- \w*(borrar|cancelar|eliminar)/.test(l)));
});
