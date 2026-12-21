// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — terminal: ejecutor de comandos con salida en vivo (no es una TTY).
// APAGADA por default (BEEDOCS_TERMINAL=1 la prende). Fuera de localhost exige token.
'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');

const MAX_SALIDA = 1024 * 1024; // 1 MB en memoria por proceso
const HOSTS_LOCALES = new Set(['127.0.0.1', 'localhost', '::1']);

const esLocal = dir => HOSTS_LOCALES.has(String(dir)) || /^(::ffff:)?127\./.test(String(dir));

// Devuelve null si se puede usar, o el motivo (para un 403).
// remoto = dirección de quien pide (req.socket.remoteAddress). Si viene de la misma máquina
// basta con que esté prendida; si viene de otra máquina exige BEEDOCS_TOKEN (y el token ya se
// revisó en la petición). Sin remoto se juzga por la dirección donde escucha el servidor.
function candado({ activa, host, token, remoto }) {
  if (!activa) return 'La terminal está APAGADA. Para prenderla abre arrancar-terminal.bat (Windows) o ./arrancar-terminal.sh, o arranca BeeDocs con BEEDOCS_TERMINAL=1.';
  if (remoto !== undefined) {
    if (esLocal(remoto) || token) return null;
    return `Pides la terminal desde otra máquina (${remoto}): exige además BEEDOCS_TOKEN. Ponlo y reinicia, o úsala desde la misma máquina (127.0.0.1).`;
  }
  if (!esLocal(host) && !token) return `BeeDocs escucha en ${host} (no es local): la terminal exige además BEEDOCS_TOKEN. Ponlo y reinicia.`;
  return null;
}

class Terminal {
  // alTerminar({ id, comando, cwd, codigo, senal, quien, duracion_ms, truncada })
  constructor({ timeoutMs = 600000, alTerminar = () => {} } = {}) {
    this.timeoutMs = timeoutMs;
    this.alTerminar = alTerminar;
    this.procesos = new Map();
  }

  lanzar({ comando, cwd, quien }) {
    if (typeof comando !== 'string' || !comando.trim()) throw Object.assign(new Error('falta el comando'), { status: 400 });
    if (comando.length > 8000) throw Object.assign(new Error('comando muy largo'), { status: 400 });
    const dir = cwd || process.cwd();
    if (typeof dir !== 'string' || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw Object.assign(new Error(`cwd no existe: ${dir}`), { status: 400 });
    const win = process.platform === 'win32';
    const [shell, args] = win ? [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${comando}"`]]
      : [fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', ['-c', comando]];
    const id = crypto.randomBytes(8).toString('hex');
    const hijo = spawn(shell, args, { cwd: dir, detached: !win, windowsVerbatimArguments: win, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    const p = { id, comando, cwd: dir, quien, hijo, eventos: [], bytes: 0, truncada: false, fin: null, oyentes: new Set(), inicio: Date.now() };
    this.procesos.set(id, p);

    const emitir = (tipo, datos) => {
      const ev = { tipo, datos };
      if (tipo === 'stdout' || tipo === 'stderr') {
        if (p.truncada) return;
        p.bytes += Buffer.byteLength(datos);
        if (p.bytes > MAX_SALIDA) {
          p.truncada = true;
          ev.tipo = 'stderr'; ev.datos = '\n[BeeDocs: salida truncada a 1 MB; el proceso sigue corriendo]\n';
        }
      }
      p.eventos.push(ev);
      for (const o of p.oyentes) o(ev);
    };
    hijo.stdout.setEncoding('utf8'); hijo.stderr.setEncoding('utf8');
    hijo.stdout.on('data', d => emitir('stdout', d));
    hijo.stderr.on('data', d => emitir('stderr', d));
    const reloj = setTimeout(() => { emitir('stderr', `\n[BeeDocs: timeout de ${Math.round(this.timeoutMs / 1000)} s, lo mato]\n`); this.matar(id); }, this.timeoutMs);
    reloj.unref?.();
    let cerrado = false;
    const cerrar = (codigo, senal, error) => {
      if (cerrado) return; cerrado = true;
      clearTimeout(reloj);
      if (error) emitir('stderr', `[BeeDocs: no se pudo lanzar: ${error.message}]\n`);
      p.fin = { codigo: codigo ?? null, senal: senal ?? null, duracion_ms: Date.now() - p.inicio };
      emitir('fin', p.fin);
      try { this.alTerminar({ id, comando, cwd: dir, quien, ...p.fin, truncada: p.truncada }); } catch { /* el recibo no tumba la terminal */ }
      // Se queda en memoria 10 min para que la UI pueda leerlo, luego se suelta.
      setTimeout(() => this.procesos.delete(id), 600000).unref?.();
    };
    hijo.on('error', e => cerrar(null, null, e));
    hijo.on('close', (codigo, senal) => cerrar(codigo, senal));
    return { id, comando, cwd: dir };
  }

  obtener(id) { return this.procesos.get(id) || null; }

  // Suscribe: manda lo que ya pasó y lo que venga. Devuelve función para soltar.
  escuchar(id, fn) {
    const p = this.obtener(id);
    if (!p) return null;
    for (const ev of p.eventos) fn(ev);
    if (p.fin) return () => {};
    p.oyentes.add(fn);
    return () => p.oyentes.delete(fn);
  }

  matar(id) {
    const p = this.obtener(id);
    if (!p) return false;
    if (p.fin) return true;
    const pid = p.hijo.pid;
    if (process.platform === 'win32') {
      try { spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => {}); } catch { /* nada */ }
    } else {
      try { process.kill(-pid, 'SIGTERM'); } catch { try { p.hijo.kill('SIGTERM'); } catch { /* ya murió */ } }
      setTimeout(() => { if (!p.fin) { try { process.kill(-pid, 'SIGKILL'); } catch { /* ya murió */ } } }, 2000).unref?.();
    }
    return true;
  }

  matarTodos() { for (const id of this.procesos.keys()) this.matar(id); }
}

module.exports = { Terminal, candado, esLocal, MAX_SALIDA };
