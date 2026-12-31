'use strict';
// BeeDocs real + entrada remota, con datos inventados. El "túnel" se imita con x-forwarded-for.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-remoto-'));
process.env.BEEDOCS_DATOS = DATOS;
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.BEEDOCS_TOKEN = 'token-de-prueba';
delete process.env.INBEEBOX_URL;
delete process.env.BEEDOCS_REMOTO_IPS;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { servidor, recibos } = require('../server');

const PUBLICA = 'https://beedocs.ejemplo.test';
const RETORNO = 'https://claude.ai/api/mcp/auth_callback';
const ANTHROPIC = '160.79.104.10';
let R, puerta, base, beedocs;

const pedir = (ruta, { ip = ANTHROPIC, headers = {}, ...o } = {}) => fetch(base + ruta, { redirect: 'manual', ...o, headers: { ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers } });
const forma = (ruta, campos, o) => pedir(ruta, { method: 'POST', body: new URLSearchParams(campos), ...o });
const rpc = (token, method, params, o = {}) => pedir('/mcp', { method: 'POST', ...o, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...o.headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
const usar = async (token, name, args = {}) => (await (await rpc(token, 'tools/call', { name, arguments: args })).json());

function pkce() { const verificador = crypto.randomBytes(32).toString('base64url'); return { verificador, reto: crypto.createHash('sha256').update(verificador).digest('base64url') }; }
const parametros = (reto, extra) => ({ client_id: 'claude', redirect_uri: RETORNO, response_type: 'code', code_challenge: reto, code_challenge_method: 'S256', state: 'e"<x>', resource: `${PUBLICA}/mcp`, ...extra });
async function autorizar(reto, codigo = R.vincular()) { return forma('/authorize', { ...parametros(reto), codigo }, { ip: '203.0.113.5' }); }
async function conectar() {
  const { verificador, reto } = pkce();
  const code = new URL((await autorizar(reto)).headers.get('location')).searchParams.get('code');
  const campos = { grant_type: 'authorization_code', client_id: 'claude', code, code_verifier: verificador, redirect_uri: RETORNO };
  return { campos, t: await (await forma('/token', campos)).json() };
}
const refrescar = refresh_token => forma('/token', { grant_type: 'refresh_token', client_id: 'claude', refresh_token });

test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  beedocs = `http://127.0.0.1:${servidor.address().port}`;
  process.env.BEEDOCS_URL = beedocs;
  R = require('../mcp-remoto');
  puerta = R.crearPuerta({ url: PUBLICA });
  await new Promise(ok => puerta.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${puerta.address().port}`;
  const alta = b => fetch(`${beedocs}/api/paginas`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Token': 'token-de-prueba' }, body: JSON.stringify(b) });
  await alta({ titulo: 'Receta de prueba', cuerpo: 'Tacos inventados. Ver [[larga]].' });
  await alta({ titulo: 'Larga', slug: 'larga', cuerpo: 'x'.repeat(200000) });
  recibos.emitir({ accion: 'terminal', slug: null, quien: 'art', contenido: 'x', detalle: { comando: 'comando-secreto' } });
});
test.after(() => { for (const s of [puerta, servidor]) { s.closeAllConnections?.(); s.close(); } });

test('sin token: 401 que apunta a la metadata, y la metadata cuadra', async () => {
  const r = await rpc(null, 'initialize', {});
  assert.equal(r.status, 401);
  const meta = /resource_metadata="([^"]+)"/.exec(r.headers.get('www-authenticate'))[1];
  const rec = await (await pedir(new URL(meta).pathname)).json();
  assert.equal(rec.resource, `${PUBLICA}/mcp`);
  assert.deepEqual(rec.authorization_servers, [PUBLICA]);
  const as = await (await pedir('/.well-known/oauth-authorization-server')).json();
  assert.equal(as.issuer, PUBLICA);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.equal((await rpc('inventado', 'initialize', {})).status, 401);
});

test('solo entra Anthropic; la pantalla de autorizar es lo único abierto', async () => {
  for (const ip of ['203.0.113.5', '160.79.112.1', '', 'basura', `${ANTHROPIC}, 203.0.113.5`]) {
    for (const ruta of ['/mcp', '/token', '/register', '/.well-known/oauth-authorization-server']) assert.equal((await pedir(ruta, { ip, method: 'POST' })).status, 403, `${ip} ${ruta}`);
  }
  assert.notEqual((await pedir('/mcp', { ip: '153.61.216.9' })).status, 403);
});

test('registro: solo con el regreso oficial de claude.ai', async () => {
  const reg = uris => pedir('/register', { method: 'POST', body: JSON.stringify({ redirect_uris: uris }) });
  const ok = await reg([RETORNO]);
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).token_endpoint_auth_method, 'none');
  for (const mala of ['https://malo.test/cb', RETORNO + '/x', 'https://claude.ai.malo.test/api/mcp/auth_callback']) assert.equal((await reg([mala])).status, 400);
});

test('autorizar: sin vinculación nadie pasa; con código sí, una sola vez', async () => {
  const { reto } = pkce();
  const ver = () => pedir('/authorize?' + new URLSearchParams(parametros(reto)), { ip: '203.0.113.5' });
  assert.equal((await ver()).status, 403);
  assert.equal((await autorizar(reto, 'AAAA-AAAA')).status, 403);
  const codigo = R.vincular();
  const p = await ver();
  assert.equal(p.status, 200);
  assert.ok(!(await p.text()).includes('e"<x>'), 'el state va escapado');
  const r = await autorizar(reto, codigo.toLowerCase());
  assert.equal(r.status, 302);
  const d = new URL(r.headers.get('location'));
  assert.equal(d.origin + d.pathname, RETORNO);
  assert.equal(d.searchParams.get('state'), 'e"<x>');
  assert.equal((await autorizar(reto, codigo)).status, 403, 'el código ya se gastó');
});

test('autorizar: rechaza regreso ajeno, sin PKCE y otro recurso, sin redirigir', async () => {
  R.vincular();
  const { reto } = pkce();
  for (const malo of [{ redirect_uri: 'https://malo.test/' }, { code_challenge_method: 'plain' }, { code_challenge: '' }, { resource: 'https://otro.test/mcp' }, { client_id: 'otro' }]) {
    const r = await pedir('/authorize?' + new URLSearchParams(parametros(reto, malo)));
    assert.equal(r.status, 400); assert.equal(r.headers.get('location'), null);
  }
});

test('cinco códigos malos cierran la vinculación', async () => {
  const bueno = R.vincular(), { reto } = pkce();
  for (let i = 0; i < 5; i++) assert.equal((await autorizar(reto, 'AAAA-AAAA')).status, 403);
  assert.equal((await autorizar(reto, bueno)).status, 403);
});

test('código de vinculación vencido no sirve', async () => {
  const c = R.vincular(), { reto } = pkce();
  const v = JSON.parse(fs.readFileSync(R.F_VINCULO, 'utf8'));
  fs.writeFileSync(R.F_VINCULO, JSON.stringify({ ...v, vence: Date.now() - 1 }));
  assert.equal((await autorizar(reto, c)).status, 403);
});

test('canje: PKCE obligatorio y un solo uso', async () => {
  const { reto } = pkce();
  const code = new URL((await autorizar(reto)).headers.get('location')).searchParams.get('code');
  const campos = { grant_type: 'authorization_code', client_id: 'claude', code, redirect_uri: RETORNO };
  assert.equal((await forma('/token', { ...campos, code_verifier: 'malo' })).status, 400);
  const { campos: usados, t } = await conectar();
  assert.ok(t.access_token && t.refresh_token);
  assert.equal((await forma('/token', usados)).status, 400, 'no se canjea dos veces');
  const disco = fs.readFileSync(R.F_SESIONES, 'utf8');
  assert.ok(!disco.includes(t.access_token) && !disco.includes(t.refresh_token), 'en disco solo huellas');
});

test('herramientas: solo las 7 de lectura, y leen de verdad', async () => {
  const { t: { access_token: tk } } = await conectar();
  const ini = await (await rpc(tk, 'initialize', { protocolVersion: '2025-11-25', capabilities: {} })).json();
  assert.equal(ini.result.serverInfo.name, 'beedocs');
  const lista = (await (await rpc(tk, 'tools/list', {})).json()).result.tools;
  assert.deepEqual(lista.map(x => x.name).sort(), ['agenda', 'buscar', 'enlaces', 'leer_pagina', 'listar_paginas', 'recibos', 'verificar_recibos']);
  assert.ok(lista.every(x => x.annotations.readOnlyHint === true && x.run === undefined));
  assert.match((await usar(tk, 'buscar', { q: 'tacos' })).result.content[0].text, /receta-de-prueba/);
  assert.match((await usar(tk, 'leer_pagina', { slug: 'receta-de-prueba' })).result.content[0].text, /Tacos inventados/);
  assert.match((await usar(tk, 'enlaces', { slug: 'larga' })).result.content[0].text, /receta-de-prueba/);
  const larga = (await usar(tk, 'leer_pagina', { slug: 'larga' })).result.content[0].text;
  assert.ok(larga.length < 145000); assert.match(larga, /cortado/);
  assert.match(fs.readFileSync(R.F_BITACORA, 'utf8'), /"nombre":"leer_pagina","args":\{"slug":"receta-de-prueba"\}/);
});

test('escribir, borrar, gastar IA o ver la terminal: no se puede', async () => {
  const { t: { access_token: tk } } = await conectar();
  const antes = recibos.todos().length;
  const intentos = { crear_pagina: { titulo: 'intruso' }, editar_pagina: { slug: 'larga', cuerpo: 'x' }, agregar_a_pagina: { slug: 'larga', texto: 'x' }, borrar_pagina: { slug: 'larga', confirmar: 'BORRAR larga' }, programar: { titulo: 'x', cuando: '2030-01-01T09:00', tipo: 'nota' }, cancelar_programado: { id: 'a'.repeat(12), confirmar: `CANCELAR ${'a'.repeat(12)}` }, preguntar: { pregunta: 'x' }, salud: {}, toString: {}, __proto__x: {} };
  for (const [n, a] of Object.entries(intentos)) assert.equal((await usar(tk, n, a)).error.code, -32602, n);
  assert.equal(recibos.todos().length, antes);
  assert.equal((await usar(tk, 'recibos', {})).result.isError, true, 'la lista global trae comandos de terminal');
  assert.ok(!(await usar(tk, 'recibos', { slug: 'larga' })).result.content[0].text.includes('comando-secreto'));
  for (const slug of ['..', '../ia', 'a/b', 'A', 5, null]) assert.equal((await usar(tk, 'leer_pagina', { slug })).result.isError, true);
});

test('transporte: 405 en GET, 202 en notificación, 400 en basura, 413 en exceso, origen ajeno 403', async () => {
  const { t: { access_token: tk } } = await conectar();
  const H = { Authorization: `Bearer ${tk}` };
  assert.equal((await pedir('/mcp', { headers: H })).status, 405);
  const post = (body, h) => pedir('/mcp', { method: 'POST', headers: { ...H, ...h }, body });
  assert.equal((await post(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))).status, 202);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('[]')).status, 400);
  assert.equal((await post('x'.repeat(1100000))).status, 413);
  assert.equal((await post('{}', { Origin: 'https://malo.test' })).status, 403);
});

test('refresco: rota, da un minuto de gracia y corta todo si reusan uno viejo', async () => {
  const { t } = await conectar();
  const t2 = await (await refrescar(t.refresh_token)).json();
  assert.notEqual(t2.refresh_token, t.refresh_token);
  const t3 = await (await refrescar(t.refresh_token)).json();
  assert.ok(t3.access_token, 'dentro de la gracia');
  const s = JSON.parse(fs.readFileSync(R.F_SESIONES, 'utf8'));
  for (const f of Object.values(s)) if (f.previo) f.previo.vence = Date.now() - 1;
  fs.writeFileSync(R.F_SESIONES, JSON.stringify(s));
  const viejo = await refrescar(t.refresh_token);
  assert.equal(viejo.status, 400); assert.equal((await viejo.json()).error, 'invalid_grant');
  assert.equal((await rpc(t3.access_token, 'ping', {})).status, 401, 'se cortó la sesión entera');
});

test('acceso vencido da 401; revocar corta al instante', async () => {
  const { t } = await conectar();
  assert.equal((await rpc(t.access_token, 'ping', {})).status, 200);
  const correr = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'mcp-remoto.js'), ...a], { encoding: 'utf8', env: process.env });
  assert.match(correr('estado').stdout, /vinculados: [1-9]/);
  assert.equal(correr('revocar').status, 0);
  assert.equal((await rpc(t.access_token, 'ping', {})).status, 401);
  assert.equal((await refrescar(t.refresh_token)).status, 400);
  const { t: otro } = await conectar();
  const s = JSON.parse(fs.readFileSync(R.F_SESIONES, 'utf8'));
  for (const f of Object.values(s)) for (const a of f.accesos) a.vence = Date.now() - 1;
  fs.writeFileSync(R.F_SESIONES, JSON.stringify(s));
  assert.equal((await rpc(otro.access_token, 'ping', {})).status, 401);
  assert.ok((await (await refrescar(otro.refresh_token)).json()).access_token);
});

test('Tailscale: abre si 443 está libre, no pisa lo ajeno y cierra solo lo suyo', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-falso-'));
  const est = path.join(dir, 'serve.json'), log = path.join(dir, 'log');
  fs.writeFileSync(path.join(dir, 'tailscale'), `#!/bin/sh\necho "$@" >> ${log}\ncase "$1" in status) echo '{"Self":{"DNSName":"maquina.red-inventada.ts.net."}}';; serve) cat ${est};; esac\n`, { mode: 0o755 });
  const correr = c => spawnSync(process.execPath, [path.join(__dirname, '..', 'mcp-remoto.js'), c], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  const web = p => JSON.stringify({ TCP: { 443: { HTTPS: true } }, Web: { 'maquina.red-inventada.ts.net:443': { Handlers: { '/': { Proxy: p } } } } });
  const llamadas = () => fs.readFileSync(log, 'utf8').split('\n').filter(l => l.startsWith('funnel'));
  fs.writeFileSync(est, web('http://127.0.0.1:9999'));
  assert.equal(correr('abrir').status, 1);
  correr('cerrar');
  assert.deepEqual(llamadas(), [], 'lo ajeno no se toca');
  fs.writeFileSync(est, '{}');
  const a = correr('abrir');
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /https:\/\/maquina\.red-inventada\.ts\.net\/mcp/);
  fs.writeFileSync(est, web('http://127.0.0.1:3881'));
  assert.equal(correr('cerrar').status, 0);
  assert.deepEqual(llamadas(), ['funnel --bg --https=443 http://127.0.0.1:3881', 'funnel --https=443 off']);
});

test('BeeDocs apagado: aviso claro y sin direcciones internas', async () => {
  const { t: { access_token: tk } } = await conectar();
  servidor.closeAllConnections?.(); await new Promise(ok => servidor.close(ok));
  const r = (await usar(tk, 'buscar', { q: 'tacos' })).result;
  assert.equal(r.isError, true);
  assert.ok(!/127\.0\.0\.1/.test(r.content[0].text), r.content[0].text);
});
