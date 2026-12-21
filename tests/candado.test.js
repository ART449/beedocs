// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { tomarCandado, VENCE_MS } = require('../lib/candado');
const { Recibos } = require('../lib/recibos');

// exFAT redondea la hora de los archivos a 2 s: margen holgado.
const VENCIDO = VENCE_MS + 10000;
const candados = dir => fs.readdirSync(dir).filter(f => f.endsWith('.lock'));
const RAIZ = path.join(__dirname, '..');
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-cand-'));
const pidMuerto = () => spawnSync(process.execPath, ['-e', '']).pid;
const ponerCandado = (dir, datos, haceMs = 0, n = 1) => {
  const f = path.join(dir, `instancia.${n}.lock`);
  fs.writeFileSync(f, typeof datos === 'string' ? datos : JSON.stringify(datos));
  const t = new Date(Date.now() - haceMs);
  fs.utimesSync(f, t, t);
  return f;
};

test('la segunda toma falla con un error claro y soltar libera', () => {
  const dir = carpeta();
  const c = tomarCandado(dir);
  assert.throws(() => tomarCandado(dir), e => e.code === 'BEEDOCS_OCUPADO' && e.message.includes(String(process.pid)));
  c.soltar();
  c.soltar();
  tomarCandado(dir).soltar();
  assert.equal(candados(dir).length, 1, 'no se acumulan');
});

test('un candado de un proceso muerto no estorba', () => {
  const dir = carpeta();
  ponerCandado(dir, { id: 'viejo', pid: pidMuerto(), equipo: os.hostname() });
  tomarCandado(dir).soltar();
  assert.deepEqual(candados(dir), ['instancia.2.lock']);
});

test('proceso vivo con candado fresco bloquea; vencido (PID reusado tras reiniciar) no', () => {
  const dir = carpeta();
  const vivo = { id: 'x', pid: process.ppid, equipo: os.hostname() };
  ponerCandado(dir, vivo);
  assert.throws(() => tomarCandado(dir), { code: 'BEEDOCS_OCUPADO' });
  ponerCandado(dir, vivo, VENCIDO);
  tomarCandado(dir, { espera: 50 }).soltar();
});

test('de otro equipo solo cuenta el latido, no el PID', () => {
  const dir = carpeta();
  const otro = { id: 'x', pid: pidMuerto(), equipo: 'otra-maquina' };
  ponerCandado(dir, otro);
  assert.throws(() => tomarCandado(dir), { code: 'BEEDOCS_OCUPADO' });
  ponerCandado(dir, otro, VENCIDO);
  tomarCandado(dir, { espera: 50 }).soltar();
});

test('candado ilegible: recién creado bloquea, viejo se reemplaza', () => {
  const dir = carpeta();
  ponerCandado(dir, '');
  assert.throws(() => tomarCandado(dir), { code: 'BEEDOCS_OCUPADO' });
  ponerCandado(dir, '', VENCIDO);
  tomarCandado(dir, { espera: 50 }).soltar();
});

test('candado vencido pero su dueño vuelve a latir (equipo que despierta): no se lo quita', () => {
  const dir = carpeta();
  const f = ponerCandado(dir, { id: 'x', pid: process.ppid, equipo: os.hostname() }, VENCIDO);
  const h = spawn(process.execPath, ['-e', 'setTimeout(()=>{const t=new Date();require("fs").utimesSync(process.argv[1],t,t)},300)', f]);
  try { assert.throws(() => tomarCandado(dir, { espera: 3000 }), { code: 'BEEDOCS_OCUPADO' }); } finally { h.kill(); }
});

test('mismo PID que no es mío (contenedor reiniciado): espera un latido y lo reemplaza', () => {
  const dir = carpeta();
  ponerCandado(dir, { id: 'x', pid: process.pid, equipo: os.hostname() });
  tomarCandado(dir, { espera: 50 }).soltar();
});

test('el latido refresca el archivo, lo repone si falta y avisa si otro lo tomó', () => {
  const dir = carpeta();
  let perdido = 0;
  const c = tomarCandado(dir, { alPerder: () => { perdido++; } });
  const viejo = new Date(Date.now() - 60000);
  fs.utimesSync(c.archivo, viejo, viejo);
  c.latir();
  assert.ok(Date.now() - fs.statSync(c.archivo).mtimeMs < 10000);
  fs.unlinkSync(c.archivo);
  c.latir();
  assert.ok(fs.existsSync(c.archivo));
  assert.equal(perdido, 0);
  const otro = ponerCandado(dir, { id: 'otro', pid: process.ppid, equipo: os.hostname() }, 0, 2);
  c.latir();
  assert.equal(perdido, 1);
  c.soltar();
  assert.equal(JSON.parse(fs.readFileSync(otro, 'utf8')).id, 'otro', 'soltar no toca el candado de otro');
});

// El error de borrar y recrear el mismo nombre: dos arranques veían el mismo candado viejo y los dos entraban.
test('muchos arranques a la vez sobre un candado abandonado: gana exactamente uno', async () => {
  const codigo = `const { tomarCandado } = require(${JSON.stringify(path.join(RAIZ, 'lib', 'candado.js'))});
    while (Date.now() < +process.argv[1]);
    try { tomarCandado(process.argv[2]); console.log('TOMO'); setTimeout(() => {}, 1500); } catch (e) { console.log(e.code || e.message); }`;
  const muerto = pidMuerto();
  for (let ronda = 0; ronda < 4; ronda++) {
    const dir = carpeta();
    ponerCandado(dir, { id: 'viejo', pid: muerto, equipo: os.hostname() });
    const t = String(Date.now() + 500);
    const r = await Promise.all(Array.from({ length: 4 }, () => new Promise(ok => {
      const h = spawn(process.execPath, ['-e', codigo, t, dir]); let s = '';
      h.stdout.on('data', d => { s += d; }); h.on('close', () => ok(s.trim()));
    })));
    assert.deepEqual(r.sort(), ['BEEDOCS_OCUPADO', 'BEEDOCS_OCUPADO', 'BEEDOCS_OCUPADO', 'TOMO']);
  }
});

// El caso del 21-dic-2026: dos server.js a la vez sobre los mismos datos.
function arrancar(dir) {
  const hijo = spawn(process.execPath, ['server.js'], {
    cwd: RAIZ, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BEEDOCS_DATOS: dir, BEEDOCS_PUERTO: '0', BEEDOCS_HOST: '127.0.0.1', BEEDOCS_HOST_EXTRA: '', BEEDOCS_DUENO: '', OLLAMA_URL: 'http://127.0.0.1:9' },
  });
  let texto = '';
  const fin = new Promise((ok, mal) => {
    const t = setTimeout(() => mal(new Error('sin respuesta: ' + texto)), 30000);
    const ver = d => { texto += d; if (/🐝 BeeDocs/.test(texto)) { clearTimeout(t); ok({ hijo, vivo: true }); } };
    hijo.stdout.on('data', ver); hijo.stderr.on('data', ver);
    hijo.on('close', codigo => { clearTimeout(t); ok({ hijo, vivo: false, codigo, texto }); });
  });
  return { hijo, fin };
}

test('dos servidores a la vez: uno vive, el otro se va sin escribir y la cadena queda íntegra', async () => {
  const dir = carpeta();
  fs.mkdirSync(path.join(dir, 'paginas'));
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(dir, 'paginas', `p-${i}.md`), `---\ntitulo: P ${i}\n---\n\ncuerpo ${i}\n`);
  const par = [arrancar(dir), arrancar(dir)];
  try {
    const r = await Promise.all(par.map(p => p.fin));
    assert.equal(r.filter(x => x.vivo).length, 1);
    const otro = r.find(x => !x.vivo);
    assert.equal(otro.codigo, 1);
    assert.match(otro.texto, /ya hay un BeeDocs/i);
    const recibos = new Recibos(path.join(dir, 'recibos.jsonl'));
    assert.equal(recibos.verificar().ok, true);
    assert.equal(recibos.todos().filter(x => x.accion === 'completar').length, 40);
    // Matado a la fuerza (sin soltar): el siguiente arranca sin borrar nada a mano.
    const vivo = r.find(x => x.vivo).hijo;
    await new Promise(ok => { vivo.on('close', ok); vivo.kill('SIGKILL'); });
    const tercero = arrancar(dir); par.push(tercero);
    assert.equal((await tercero.fin).vivo, true);
  } finally { for (const p of par) p.hijo.kill('SIGKILL'); }
});
