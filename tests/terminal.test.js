'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Terminal: candados (apagada por default, token fuera de localhost), SSE real, matar, recibos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { candado } = require('../lib/terminal');

process.env.BEEDOCS_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-term-'));
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.BEEDOCS_TERMINAL = '1';
delete process.env.BEEDOCS_TOKEN; delete process.env.BEEDOCS_HOST; delete process.env.INBEEBOX_URL;
const { servidor, terminal } = require('../server');

let base;
test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise(ok => { terminal.matarTodos(); servidor.closeAllConnections?.(); servidor.close(ok); }));

const api = async (metodo, ruta, cuerpo, b = base) => {
  const r = await fetch(b + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'art' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};

// Lee el SSE completo y lo devuelve como lista de {evento, datos}.
async function leerSSE(url) {
  const r = await fetch(url);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/event-stream/);
  const texto = await r.text();
  return texto.split('\n\n').filter(Boolean).map(b => {
    const ev = b.match(/^event: (.*)$/m)?.[1];
    const d = b.match(/^data: (.*)$/m)?.[1];
    return { evento: ev, datos: d ? JSON.parse(d) : null };
  });
}

test('candado: apagada, host no local sin token, y bien', () => {
  assert.match(candado({ activa: false, host: '127.0.0.1', token: '' }), /APAGADA.*BEEDOCS_TERMINAL=1/);
  assert.match(candado({ activa: true, host: '0.0.0.0', token: '' }), /exige además BEEDOCS_TOKEN/);
  assert.equal(candado({ activa: true, host: '0.0.0.0', token: 't' }), null);
  assert.equal(candado({ activa: true, host: 'localhost', token: '' }), null);
});

test('SSE de un comando real: node -e "console.log(1)" y recibo con código', async () => {
  const cmd = `"${process.execPath}" -e "console.log(1); console.error('e')"`;
  const r = await api('POST', '/api/terminal', { comando: cmd });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.id, /^[a-f0-9]{16}$/);
  const evs = await leerSSE(`${base}/api/terminal/${r.json.id}`);
  assert.equal(evs.filter(e => e.evento === 'stdout').map(e => e.datos).join(''), '1\n');
  assert.equal(evs.filter(e => e.evento === 'stderr').map(e => e.datos).join(''), 'e\n');
  const fin = evs.find(e => e.evento === 'fin');
  assert.equal(fin.datos.codigo, 0);
  const rec = (await api('GET', '/api/recibos')).json.find(x => x.accion === 'terminal');
  assert.equal(rec.quien, 'art');
  assert.equal(rec.detalle.comando, cmd);
  assert.equal(rec.detalle.codigo, 0);
  assert.ok(rec.detalle.cwd);
});

test('código de salida distinto de 0 y cwd', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-cwd-'));
  const r = await api('POST', '/api/terminal', { comando: `"${process.execPath}" -e "console.log(process.cwd()); process.exit(3)"`, cwd: dir });
  const evs = await leerSSE(`${base}/api/terminal/${r.json.id}`);
  assert.equal(fs.realpathSync(evs.find(e => e.evento === 'stdout').datos.trim()), fs.realpathSync(dir));
  assert.equal(evs.find(e => e.evento === 'fin').datos.codigo, 3);
  assert.equal((await api('POST', '/api/terminal', { comando: 'ls', cwd: '/no/existe/jamás' })).status, 400);
  assert.equal((await api('POST', '/api/terminal', { comando: '  ' })).status, 400);
});

test('matar un proceso largo', async () => {
  const r = await api('POST', '/api/terminal', { comando: `"${process.execPath}" -e "console.log('vivo'); setTimeout(()=>{}, 60000)"` });
  const pend = leerSSE(`${base}/api/terminal/${r.json.id}`);
  await new Promise(ok => setTimeout(ok, 400));
  const t0 = Date.now();
  const m = await api('POST', `/api/terminal/${r.json.id}/matar`);
  assert.equal(m.status, 200);
  const evs = await pend;
  const fin = evs.find(e => e.evento === 'fin');
  assert.ok(fin.datos.codigo !== 0 || fin.datos.senal, JSON.stringify(fin.datos));
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(evs.some(e => e.evento === 'stdout' && e.datos.includes('vivo')));
  assert.equal((await api('POST', '/api/terminal/0000000000000000/matar')).status, 404);
});

test('GET /api/terminal dice si está prendida', async () => {
  const r = await api('GET', '/api/terminal');
  assert.equal(r.json.activa, true);
  assert.equal((await api('GET', '/api/salud')).json.terminal, true);
});

// Servidores aparte para leer las variables frescas.
async function hijo(env) {
  const codigo = `const {servidor}=require(${JSON.stringify(path.join(__dirname, '..', 'server.js'))});servidor.listen(0,'127.0.0.1',()=>console.log('PUERTO='+servidor.address().port));`;
  const limpio = { ...process.env }; delete limpio.BEEDOCS_TERMINAL; delete limpio.BEEDOCS_HOST; delete limpio.BEEDOCS_TOKEN;
  const h = spawn(process.execPath, ['-e', codigo], { env: { ...limpio, BEEDOCS_DATOS: fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-th-')), ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  const puerto = await new Promise((ok, mal) => {
    const t = setTimeout(() => mal(new Error('el hijo no arrancó')), 8000);
    h.stdout.on('data', d => { const m = String(d).match(/PUERTO=(\d+)/); if (m) { clearTimeout(t); ok(m[1]); } });
    h.on('exit', c => mal(new Error('hijo salió ' + c)));
  });
  return { h, b: `http://127.0.0.1:${puerto}` };
}

test('403 sin BEEDOCS_TERMINAL (apagada por default)', async () => {
  const { h, b } = await hijo({});
  try {
    const r = await api('POST', '/api/terminal', { comando: 'echo hola' }, b);
    assert.equal(r.status, 403);
    assert.match(r.json.error, /APAGADA/);
    assert.equal((await api('GET', '/api/terminal', null, b)).json.activa, false);
  } finally { h.kill(); }
});

test('host no local sin token: desde la misma máquina SÍ corre; desde otra, el candado pide token', async () => {
  // Antes se bloqueaba también desde 127.0.0.1 (caso Victus: HOST = IP de Tailscale + EXTRA 127.0.0.1).
  const { h, b } = await hijo({ BEEDOCS_TERMINAL: '1', BEEDOCS_HOST: '0.0.0.0' });
  try {
    const r = await api('POST', '/api/terminal', { comando: `"${process.execPath}" -e "console.log(5)"` }, b);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const s = await fetch(`${b}/api/terminal/${r.json.id}`);
    assert.match(await s.text(), /data: "5\\n"/);
    assert.equal((await api('GET', '/api/terminal', null, b)).json.activa, true);
  } finally { h.kill(); }
  assert.match(candado({ activa: true, host: '0.0.0.0', token: '', remoto: '100.64.0.7' }), /otra máquina.*BEEDOCS_TOKEN/);
  assert.equal(candado({ activa: true, host: '0.0.0.0', token: '', remoto: '::ffff:127.0.0.1' }), null);
  assert.equal(candado({ activa: true, host: '0.0.0.0', token: 'tk', remoto: '100.64.0.7' }), null);
  assert.match(candado({ activa: false, host: '127.0.0.1', token: 'tk', remoto: '127.0.0.1' }), /APAGADA.*arrancar-terminal/);
});

test('compartido sin token ya arranca: entra por QR; con BEEDOCS_SIN_TOKEN=1 queda abierto', async () => {
  const correr = env => new Promise(ok => {
    const limpio = { ...process.env }; delete limpio.BEEDOCS_TOKEN; delete limpio.BEEDOCS_HOST_EXTRA; delete limpio.BEEDOCS_SIN_TOKEN;
    const h = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...limpio, BEEDOCS_DATOS: fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-tk-')), BEEDOCS_PUERTO: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    h.stdout.on('data', d => { out += d; if (/quién escribe: .*\n/.test(out)) { h.kill(); } });
    h.stderr.on('data', d => { out += d; });
    h.on('exit', codigo => ok({ codigo, out }));
  });
  const a = await correr({ BEEDOCS_HOST: '0.0.0.0' });
  assert.notEqual(a.codigo, 1); assert.match(a.out, /quién escribe: por QR/);
  const c = await correr({ BEEDOCS_HOST: '127.0.0.1', BEEDOCS_HOST_EXTRA: '0.0.0.0' });
  assert.match(c.out, /quién escribe: por QR/, 'el EXTRA abierto también cuenta');
  const d = await correr({ BEEDOCS_HOST: '127.0.0.1' });
  assert.match(d.out, /quién escribe: solo esta computadora/);
  const e = await correr({ BEEDOCS_HOST: '0.0.0.0', BEEDOCS_SIN_TOKEN: '1' });
  assert.match(e.out, /quién escribe: ABIERTO/);
  const f = await correr({ BEEDOCS_HOST: '0.0.0.0', BEEDOCS_TOKEN: 'un-token' });
  assert.match(f.out, /quién escribe: con token/);
});

test('host no local CON token: sin token 401, con token corre', async () => {
  const { h, b } = await hijo({ BEEDOCS_TERMINAL: '1', BEEDOCS_HOST: '0.0.0.0', BEEDOCS_TOKEN: 'tk' });
  try {
    assert.equal((await api('POST', '/api/terminal', { comando: 'echo hola' }, b)).status, 401);
    const r = await fetch(b + '/api/terminal', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Token': 'tk' }, body: JSON.stringify({ comando: `"${process.execPath}" -e "console.log(7)"` }) });
    const { id } = await r.json();
    assert.equal((await fetch(`${b}/api/terminal/${id}`)).status, 401, 'el stream también pide token');
    const s = await fetch(`${b}/api/terminal/${id}`, { headers: { 'X-BeeDocs-Token': 'tk' } });
    assert.match(await s.text(), /data: "7\\n"/);
  } finally { h.kill(); }
});
