// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — Agenda: eventos programados (BZZ al bus INBEEBOX, tareas de IA,
// recordatorios y notas) con repetición sencilla y reloj inyectable.
// Las horas son de la zona del servidor ("YYYY-MM-DDTHH:MM").
'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

const TIPOS = ['nota', 'recordatorio', 'bzz', 'ia'];
const REPETIR = ['una', 'diario', 'habiles', 'semanal', 'mensual'];
const DIA = 86400000;
const VENTANA_RECUPERAR = DIA;   // al arrancar: lo vencido en las últimas 24 h corre una vez
const GRACIA_TARDE = 90000;      // más de 90 s tarde se marca "tarde"
const CUANDO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

const err = (m, status = 400) => Object.assign(new Error(m), { status });
const dos = n => String(n).padStart(2, '0');

function parsearCuando(s) {
  const m = CUANDO_RE.exec(String(s || ''));
  if (!m) return null;
  const [, y, mo, d, h = '09', mi = '00'] = m;
  const f = new Date(+y, +mo - 1, +d, +h, +mi, 0, 0);
  if (f.getFullYear() !== +y || f.getMonth() !== +mo - 1 || f.getDate() !== +d || +h > 23 || +mi > 59) return null;
  return f.getTime();
}

const aCuando = ms => { const f = new Date(ms); return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}`; };
const diasDelMes = (y, m) => new Date(y, m + 1, 0).getDate();

// ¿El día `f` (Date a medianoche local) toca según la regla?
function tocaEseDia(ev, f, base) {
  const r = ev.repetir?.tipo || 'una';
  if (r === 'diario') return true;
  if (r === 'habiles') return f.getDay() !== 0 && f.getDay() !== 6;
  if (r === 'semanal') return f.getDay() === (Number.isInteger(ev.repetir.dia) ? ev.repetir.dia : base.getDay());
  if (r === 'mensual') {
    const quiere = Number.isInteger(ev.repetir.dia) ? ev.repetir.dia : base.getDate();
    return f.getDate() === Math.min(quiere, diasDelMes(f.getFullYear(), f.getMonth()));
  }
  return false;
}

// Siguiente ocurrencia estrictamente después de `despues` (ms), o null.
function siguiente(ev, despues) {
  const base = parsearCuando(ev.cuando);
  if (base == null || ev.tipo === 'nota') return null;
  const r = ev.repetir?.tipo || 'una';
  if (r === 'una') return base > despues ? base : null;
  const b = new Date(base);
  const desde = new Date(Math.max(base, despues));
  const dia = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
  for (let k = 0; k < 400; k++) {
    const f = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + k);
    if (!tocaEseDia(ev, f, b)) continue;
    const t = new Date(f.getFullYear(), f.getMonth(), f.getDate(), b.getHours(), b.getMinutes()).getTime();
    if (t > despues && t >= base) return t;
  }
  return null;
}

// Ocurrencias en [desde, hasta] (para pintar el calendario).
function ocurrencias(ev, desde, hasta, max = 62) {
  const out = [];
  const base = parsearCuando(ev.cuando);
  if (base == null) return out;
  if (ev.tipo === 'nota' || (ev.repetir?.tipo || 'una') === 'una') return base >= desde && base <= hasta ? [aCuando(base)] : [];
  let t = siguiente(ev, desde - 1);
  while (t != null && t <= hasta && out.length < max) { out.push(aCuando(t)); t = siguiente(ev, t); }
  return out;
}

class Agenda {
  // ejecutar(evento) -> Promise<resultado> (lanza si falla)
  // alDisparar({evento, estado, resultado, error, cuando, manual}) para recibos
  constructor({ archivo, reloj = () => Date.now(), ejecutar = async () => 'sin ejecutor', alDisparar = () => {} }) {
    this.archivo = archivo;
    this.reloj = reloj;
    this.ejecutar = ejecutar;
    this.alDisparar = alDisparar;
    this.corriendo = new Set();
    this.timer = null;
    this.datos = this.leer();
  }

  leer() {
    try {
      const d = JSON.parse(fs.readFileSync(this.archivo, 'utf8'));
      return { eventos: Array.isArray(d.eventos) ? d.eventos : [], avisos: Array.isArray(d.avisos) ? d.avisos : [] };
    } catch { return { eventos: [], avisos: [] }; }
  }

  guardar() {
    const tmp = this.archivo + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.datos, null, 2));
    fs.renameSync(tmp, this.archivo);
  }

  listar() { return this.datos.eventos; }
  obtener(id) { return this.datos.eventos.find(e => e.id === id) || null; }

  validar(b, previo = {}) {
    const ev = { ...previo };
    if (b.titulo !== undefined) { if (typeof b.titulo !== 'string' || !b.titulo.trim()) throw err('falta el titulo'); ev.titulo = b.titulo.trim().slice(0, 200); }
    if (b.tipo !== undefined) { if (!TIPOS.includes(b.tipo)) throw err(`tipo inválido; usa: ${TIPOS.join(', ')}`); ev.tipo = b.tipo; }
    if (b.cuando !== undefined) { if (parsearCuando(b.cuando) == null) throw err('cuando debe ser YYYY-MM-DD o YYYY-MM-DDTHH:MM (hora del servidor)'); ev.cuando = aCuando(parsearCuando(b.cuando)); }
    if (b.contenido !== undefined) { if (typeof b.contenido !== 'string') throw err('contenido debe ser texto'); ev.contenido = b.contenido.slice(0, 10000); }
    if (b.canal !== undefined) { if (typeof b.canal !== 'string' || !/^[A-Za-z0-9_.-]{1,60}$/.test(b.canal)) throw err('canal inválido'); ev.canal = b.canal; }
    if (b.menciones !== undefined) { if (!Array.isArray(b.menciones)) throw err('menciones debe ser lista'); ev.menciones = b.menciones.filter(x => typeof x === 'string').slice(0, 20); }
    if (b.activo !== undefined) ev.activo = Boolean(b.activo);
    if (b.repetir !== undefined) {
      const r = typeof b.repetir === 'string' ? { tipo: b.repetir } : b.repetir;
      if (!r || !REPETIR.includes(r.tipo)) throw err(`repetir inválido; usa: ${REPETIR.join(', ')}`);
      const dia = r.dia === undefined || r.dia === null || r.dia === '' ? undefined : Number(r.dia);
      if (r.tipo === 'semanal' && dia !== undefined && !(Number.isInteger(dia) && dia >= 0 && dia <= 6)) throw err('semanal: dia 0 (domingo) a 6 (sábado)');
      if (r.tipo === 'mensual' && dia !== undefined && !(Number.isInteger(dia) && dia >= 1 && dia <= 31)) throw err('mensual: dia 1 a 31');
      ev.repetir = { tipo: r.tipo, ...(dia !== undefined && ['semanal', 'mensual'].includes(r.tipo) ? { dia } : {}) };
    }
    if (!ev.titulo) throw err('falta el titulo');
    if (!ev.tipo) ev.tipo = 'nota';
    if (!ev.cuando) throw err('falta cuando');
    if (!ev.repetir) ev.repetir = { tipo: 'una' };
    if (ev.tipo === 'bzz' && !ev.canal) ev.canal = 'ops';
    if (ev.tipo === 'bzz' && !ev.contenido) ev.contenido = 'BZZ';
    if (ev.tipo === 'ia' && !(ev.contenido || '').trim()) throw err('la tarea de IA necesita contenido (el prompt)');
    if (ev.activo === undefined) ev.activo = true;
    return ev;
  }

  crear(b, quien = 'anonimo') {
    const ahora = this.reloj();
    const ev = this.validar(b);
    ev.id = crypto.randomBytes(6).toString('hex');
    ev.quien = String(quien).slice(0, 60);
    ev.creado = new Date(ahora).toISOString();
    ev.proximo = ev.activo ? siguiente(ev, ahora - 1) : null;
    ev.ultimo = null; ev.historial = [];
    this.datos.eventos.push(ev);
    this.guardar();
    return ev;
  }

  editar(id, b) {
    const i = this.datos.eventos.findIndex(e => e.id === id);
    if (i === -1) throw err('no existe ese evento', 404);
    const ev = this.validar(b, this.datos.eventos[i]);
    ev.proximo = ev.activo ? siguiente(ev, this.reloj() - 1) : null;
    this.datos.eventos[i] = ev;
    this.guardar();
    return ev;
  }

  borrar(id) {
    const i = this.datos.eventos.findIndex(e => e.id === id);
    if (i === -1) throw err('no existe ese evento', 404);
    const [ev] = this.datos.eventos.splice(i, 1);
    this.guardar();
    return ev;
  }

  async disparar(ev, { estadoBase = 'ok', cuando, manual = false } = {}) {
    if (this.corriendo.has(ev.id)) return { estado: 'ocupado' };
    this.corriendo.add(ev.id);
    const fecha = new Date(this.reloj()).toISOString();
    let estado = estadoBase, resultado = null, error = null;
    try {
      resultado = await this.ejecutar(ev);
    } catch (e) {
      estado = 'error'; error = e.message;
    } finally {
      this.corriendo.delete(ev.id);
    }
    const reg = { fecha, estado, cuando: cuando || null, manual, resultado: resumir(resultado), error };
    const actual = this.obtener(ev.id) || ev;
    actual.ultimo = reg;
    actual.historial = [reg, ...(actual.historial || [])].slice(0, 20);
    this.datos.avisos.unshift({ id: crypto.randomBytes(4).toString('hex'), evento: ev.id, titulo: ev.titulo, tipo: ev.tipo, estado, error, fecha });
    this.datos.avisos = this.datos.avisos.slice(0, 100);
    this.guardar();
    try { this.alDisparar({ evento: actual, ...reg }); } catch { /* el recibo no tumba la agenda */ }
    return reg;
  }

  marcarPerdido(ev, cuando) {
    const reg = { fecha: new Date(this.reloj()).toISOString(), estado: 'perdido', cuando, manual: false, resultado: null, error: 'el servidor estaba apagado (más de 24 h)' };
    ev.ultimo = reg;
    ev.historial = [reg, ...(ev.historial || [])].slice(0, 20);
    try { this.alDisparar({ evento: ev, ...reg }); } catch { /* nada */ }
  }

  // Revisa lo vencido. Sin ráfagas: por evento corre a lo más UNA vez y salta al siguiente futuro.
  async tick(ahora = this.reloj()) {
    const pendientes = [];
    for (const ev of this.datos.eventos) {
      if (!ev.activo || ev.proximo == null || ev.proximo > ahora || this.corriendo.has(ev.id)) continue;
      let ultima = ev.proximo;
      for (let n = siguiente(ev, ultima); n != null && n <= ahora; n = siguiente(ev, ultima)) ultima = n;
      ev.proximo = siguiente(ev, ahora);
      if (ahora - ultima > VENTANA_RECUPERAR) { this.marcarPerdido(ev, aCuando(ultima)); continue; }
      pendientes.push(this.disparar(ev, { estadoBase: ahora - ultima > GRACIA_TARDE ? 'tarde' : 'ok', cuando: aCuando(ultima) }));
    }
    this.guardar();
    return Promise.all(pendientes);
  }

  avisos() { return this.datos.avisos; }
  marcarVistos() { const n = this.datos.avisos.length; this.datos.avisos = []; this.guardar(); return n; }

  arrancar(intervaloMs = 30000) {
    if (this.timer) return;
    this.tick().catch(() => {});
    this.timer = setInterval(() => this.tick().catch(() => {}), intervaloMs);
    this.timer.unref?.();
  }
  parar() { clearInterval(this.timer); this.timer = null; }
}

function resumir(x) {
  if (x == null) return null;
  const s = typeof x === 'string' ? x : JSON.stringify(x);
  return s.length > 500 ? s.slice(0, 500) + '…' : s;
}

module.exports = { Agenda, siguiente, ocurrencias, parsearCuando, aCuando, TIPOS, REPETIR };
