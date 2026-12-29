'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { vieneDeAqui, modoDeAcceso, puedeEscribir } = require('../lib/permiso');

test('modoDeAcceso: local, token, qr y abierto', () => {
  assert.equal(modoDeAcceso({ token: '', hosts: ['127.0.0.1'] }), 'local');
  assert.equal(modoDeAcceso({ token: '', hosts: ['localhost', '::1'] }), 'local');
  assert.equal(modoDeAcceso({ token: 'x', hosts: ['127.0.0.1'] }), 'token');
  assert.equal(modoDeAcceso({ token: 'x', hosts: ['0.0.0.0'], sinToken: true }), 'token');
  assert.equal(modoDeAcceso({ token: '', hosts: ['0.0.0.0'] }), 'qr');
  assert.equal(modoDeAcceso({ token: '', hosts: ['127.0.0.1', '100.64.0.5'] }), 'qr');
  assert.equal(modoDeAcceso({ token: '', hosts: ['0.0.0.0'], sinToken: true }), 'abierto');
});

test('vieneDeAqui: solo loopback y sin cabeceras de reenvío', () => {
  const req = (remoto, headers = {}) => ({ socket: { remoteAddress: remoto }, headers });
  assert.equal(vieneDeAqui(req('127.0.0.1')), true);
  assert.equal(vieneDeAqui(req('::1')), true);
  assert.equal(vieneDeAqui(req('::ffff:127.0.0.1')), true);
  assert.equal(vieneDeAqui(req('100.64.0.9')), false);
  assert.equal(vieneDeAqui(req('192.168.1.20')), false);
  assert.equal(vieneDeAqui(req('127.0.0.1', { 'x-forwarded-for': '100.64.0.9' })), false, 'detrás de un proxy todo llega local');
  assert.equal(vieneDeAqui(req('127.0.0.1', { forwarded: 'for=100.64.0.9' })), false);
  assert.equal(vieneDeAqui(req('127.0.0.1', { 'x-real-ip': '100.64.0.9' })), false);
  assert.equal(vieneDeAqui(req(undefined)), false);
  assert.equal(vieneDeAqui({}), false);
});

test('puedeEscribir: cada modo', () => {
  assert.equal(puedeEscribir({ modo: 'local' }), true);
  assert.equal(puedeEscribir({ modo: 'abierto' }), true);
  assert.equal(puedeEscribir({ modo: 'token', token: 's', dado: '' }), false);
  assert.equal(puedeEscribir({ modo: 'token', token: 's', dado: 'malo' }), false);
  assert.equal(puedeEscribir({ modo: 'token', token: 's', dado: 's' }), true);
  assert.equal(puedeEscribir({ modo: 'token', token: 's', dado: 'cel', emparejado: true }), true);
  assert.equal(puedeEscribir({ modo: 'token', token: 's', dado: '', deAqui: true }), false, 'con token fijo, estar aquí no basta');
  assert.equal(puedeEscribir({ modo: 'qr', deAqui: true }), true);
  assert.equal(puedeEscribir({ modo: 'qr', deAqui: false }), false);
  assert.equal(puedeEscribir({ modo: 'qr', deAqui: false, dado: 'inventado', emparejado: false }), false);
  assert.equal(puedeEscribir({ modo: 'qr', deAqui: false, dado: 'cel', emparejado: true }), true);
});

// Servidor aparte, compartido y sin token. La petición "de otra máquina" se simula con la
// cabecera de reenvío, que es como llega detrás de un proxy.
test('compartido sin token: aquí escribe, de fuera rebota, y con el QR ya entra', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-qr-'));
  const codigo = `const {servidor}=require(${JSON.stringify(path.join(__dirname, '..', 'server.js'))});servidor.listen(0,'127.0.0.1',()=>console.log('PUERTO='+servidor.address().port));`;
  const limpio = { ...process.env }; delete limpio.BEEDOCS_TOKEN; delete limpio.BEEDOCS_SIN_TOKEN; delete limpio.BEEDOCS_HOST_EXTRA;
  const hijo = spawn(process.execPath, ['-e', codigo], { env: { ...limpio, BEEDOCS_DATOS: dir, BEEDOCS_HOST: '0.0.0.0', BEEDOCS_PUBLICA: 'http://beedocs.ejemplo:3880', OLLAMA_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const puerto = await new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('el hijo no arrancó')), 8000);
      hijo.stdout.on('data', d => { const m = String(d).match(/PUERTO=(\d+)/); if (m) { clearTimeout(t); ok(m[1]); } });
      hijo.on('exit', c => mal(new Error('hijo salió ' + c)));
    });
    const b = `http://127.0.0.1:${puerto}`;
    const FUERA = { 'X-Forwarded-For': '100.64.0.9' };
    const f = async (m, p, h = {}, body) => {
      const r = await fetch(b + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: body && JSON.stringify(body) });
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    assert.equal((await f('GET', '/api/salud')).json.acceso, 'qr');
    assert.equal((await f('POST', '/api/paginas', {}, { titulo: 'Desde la compu' })).status, 200);

    const rebote = await f('POST', '/api/paginas', FUERA, { titulo: 'Desde fuera' });
    assert.equal(rebote.status, 401);
    assert.equal(rebote.json.acceso, 'qr');
    assert.match(rebote.json.error, /QR/);
    assert.equal((await f('POST', '/api/paginas', { ...FUERA, 'X-BeeDocs-Token': 'inventado' }, { titulo: 'x' })).status, 401);
    assert.equal((await f('GET', '/api/paginas', FUERA)).status, 200, 'leer sigue libre, como con token');
    assert.equal((await f('POST', '/api/emparejar', FUERA)).status, 401, 'de fuera no se saca el QR');

    const c = await f('POST', '/api/emparejar');
    assert.equal(c.status, 200);
    const d = await f('POST', '/api/emparejar/usar', FUERA, { codigo: c.json.codigo, nombre: 'Cel de prueba' });
    assert.equal(d.status, 200);
    const conQr = { ...FUERA, 'X-BeeDocs-Token': d.json.token };
    assert.equal((await f('POST', '/api/paginas', conQr, { titulo: 'Desde el cel' })).status, 200);
    assert.equal((await f('POST', `/api/dispositivos/${d.json.id}/quitar`, {}, {})).status, 200);
    assert.equal((await f('POST', '/api/paginas', conQr, { titulo: 'Ya no' })).status, 401);
  } finally { hijo.kill(); }
});
