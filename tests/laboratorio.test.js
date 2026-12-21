'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Laboratorio: listar herramientas (de BeeDocs y tuyas), registrar, correr y probar por la terminal.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { Laboratorio, validar } = require('../lib/laboratorio');

const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-lab-'));
// Una herramienta tuya rota, para ver que se lista con su error.
fs.mkdirSync(path.join(DATOS, 'herramientas', 'rota'), { recursive: true });
fs.writeFileSync(path.join(DATOS, 'herramientas', 'rota', 'herramienta.json'), '{"nombre": "Rota"}');
process.env.BEEDOCS_DATOS = DATOS;
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.BEEDOCS_TERMINAL = '1';
delete process.env.BEEDOCS_TOKEN; delete process.env.BEEDOCS_HOST; delete process.env.INBEEBOX_URL;
const { servidor, terminal, recibos } = require('../server');

let base;
test.before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise(ok => { terminal.matarTodos(); servidor.closeAllConnections?.(); servidor.close(ok); }));
const api = async (metodo, ruta, cuerpo) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'prueba' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const salida = async id => {
  const t = await (await fetch(`${base}/api/terminal/${id}`)).text();
  const evs = t.split('\n\n').filter(Boolean).map(b => ({ ev: b.match(/^event: (.*)$/m)?.[1], d: JSON.parse(b.match(/^data: (.*)$/m)?.[1] || 'null') }));
  return { texto: evs.filter(e => e.ev === 'stdout' || e.ev === 'stderr').map(e => e.d).join(''), fin: evs.find(e => e.ev === 'fin')?.d };
};

test('validar exige nombre, comando y carpeta válida', () => {
  assert.deepEqual(validar({ nombre: 'X', comando: 'echo' }, 'x'), []);
  assert.match(validar({ nombre: 'X' }, 'x').join(), /comando/);
  assert.match(validar({ nombre: 'X', comando: 'a' }, 'Mal Nombre').join(), /minúsculas/);
  assert.match(validar({ nombre: 'X', comando: 'a', etiquetas: 'no' }, 'x').join(), /etiquetas/);
});

test('GET /api/herramientas lista las de BeeDocs y las tuyas (con su error)', async () => {
  const r = await api('GET', '/api/herramientas');
  assert.equal(r.status, 200);
  const ids = r.json.herramientas.map(h => h.id);
  assert.ok(ids.includes('pruebas-beedocs')); assert.ok(ids.includes('verificar-recibos'));
  assert.ok(!ids.includes('_plantilla'), 'la plantilla no se lista');
  const rota = r.json.herramientas.find(h => h.id === 'rota');
  assert.equal(rota.lista, false); assert.equal(rota.origen, 'local'); assert.match(rota.errores.join(), /comando/);
  assert.equal(r.json.terminal, null, 'terminal prendida y local');
});

test('probar "verificar-recibos" corre de verdad y deja recibo', async () => {
  const r = await api('POST', '/api/herramientas/verificar-recibos/probar');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const s = await salida(r.json.id);
  assert.match(s.texto, /Recibos: 2 · cadena ÍNTEGRA/);
  assert.equal(s.fin.codigo, 0);
  const rec = recibos.todos().reverse().find(x => x.accion === 'terminal');
  assert.match(rec.quien, /^laboratorio:verificar-recibos:probar$/);
});

test('correr "verificar-recibos" sobre los datos reales de esta instalación', async () => {
  const r = await api('POST', '/api/herramientas/verificar-recibos/correr');
  const s = await salida(r.json.id);
  assert.match(s.texto, /cadena ÍNTEGRA/); assert.match(s.texto, /sembrar/);
  assert.equal(s.fin.codigo, 0);
});

test('registrar una herramienta tuya y correrla; gana la tuya si se llama igual', async () => {
  const cmd = `"${process.execPath}" -e "console.log('hola lab', process.cwd() === require('path').resolve(process.argv[1]))" "{datos}"`;
  let r = await api('POST', '/api/herramientas', { id: 'saludo', nombre: 'Saludo', comando: cmd, cwd: 'datos', etiquetas: ['prueba'] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nueva, true);
  assert.ok(fs.existsSync(path.join(DATOS, 'herramientas', 'saludo', 'herramienta.json')));
  r = await api('POST', '/api/herramientas/saludo/correr');
  const s = await salida(r.json.id);
  assert.equal(s.texto, 'hola lab true\n');
  assert.equal((await api('POST', '/api/herramientas/saludo/probar')).status, 400, 'no trae "probar"');
  assert.equal((await api('POST', '/api/herramientas', { id: 'Mal', nombre: 'x', comando: 'y' })).status, 400);
  assert.equal((await api('POST', '/api/herramientas/no-existe/correr')).status, 404);
  assert.equal((await api('POST', '/api/herramientas/rota/correr')).status, 400);
  await api('POST', '/api/herramientas', { id: 'pruebas-beedocs', nombre: 'Mis pruebas', comando: 'echo mias' });
  const h = (await api('GET', '/api/herramientas')).json.herramientas.filter(x => x.id === 'pruebas-beedocs');
  assert.equal(h.length, 1); assert.equal(h[0].nombre, 'Mis pruebas'); assert.equal(h[0].origen, 'local');
  assert.ok(recibos.todos().some(x => x.accion === 'herramienta' && x.detalle.id === 'saludo'));
});

test('comando_windows se usa solo en Windows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-lab2-'));
  fs.mkdirSync(path.join(dir, 'x'));
  fs.writeFileSync(path.join(dir, 'x', 'herramienta.json'), JSON.stringify({ nombre: 'X', comando: 'python3 a.py', comando_windows: 'python a.py', cwd: 'herramienta' }));
  const lab = new Laboratorio({ dirs: [dir], raiz: '/r', datos: '/d' });
  assert.equal(lab.resolver('x', 'correr', 'win32').comando, 'python a.py');
  assert.equal(lab.resolver('x', 'correr', 'linux').comando, 'python3 a.py');
  assert.equal(lab.resolver('x').cwd, path.join(dir, 'x'));
});
