// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — laboratorio: registro de herramientas que se prueban y corren desde BeeDocs.
// Cada herramienta es una carpeta con un herramienta.json. Dos lugares:
//   herramientas/        las que trae BeeDocs (van en el repo, genéricas)
//   datos/herramientas/  las tuyas, de esta máquina (nunca al repo)
// Si una tuya se llama igual que una de BeeDocs, gana la tuya.
// Correrlas pasa por la terminal: mismos candados (apagada por default) y mismo recibo.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const CAMPOS_TEXTO = ['nombre', 'descripcion', 'icono', 'comando', 'probar', 'comando_windows', 'probar_windows', 'cwd', 'pagina'];

function validar(m, id) {
  const errores = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['herramienta.json no es un objeto'];
  for (const c of CAMPOS_TEXTO) if (m[c] !== undefined && typeof m[c] !== 'string') errores.push(`${c} debe ser texto`);
  if (!m.nombre || !String(m.nombre).trim()) errores.push('falta "nombre"');
  if (!m.comando || !String(m.comando).trim()) errores.push('falta "comando"');
  if (m.comando && m.comando.length > 4000) errores.push('"comando" muy largo');
  if (m.etiquetas !== undefined && (!Array.isArray(m.etiquetas) || m.etiquetas.some(e => typeof e !== 'string'))) errores.push('"etiquetas" debe ser lista de textos');
  if (!ID_RE.test(id)) errores.push(`el nombre de la carpeta "${id}" debe ir en minúsculas, números y guiones`);
  return errores;
}

class Laboratorio {
  constructor({ dirs, raiz, datos }) {
    this.dirs = dirs; // [repo, local] — el último gana
    this.raiz = raiz;
    this.datos = datos;
  }

  get dirLocal() { return this.dirs[this.dirs.length - 1]; }

  // Todas, incluidas las que tienen errores (para que se vea por qué no corren).
  listar() {
    const porId = new Map();
    this.dirs.forEach((dir, i) => {
      if (!fs.existsSync(dir)) return;
      for (const id of fs.readdirSync(dir).sort()) {
        const carpeta = path.join(dir, id);
        const archivo = path.join(carpeta, 'herramienta.json');
        if (id.startsWith('_') || !fs.existsSync(archivo)) continue;
        let m = null; let errores = [];
        try { m = JSON.parse(fs.readFileSync(archivo, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { errores = [`herramienta.json no se pudo leer: ${e.message}`]; }
        if (m) errores = validar(m, id);
        porId.set(id, { id, origen: i === this.dirs.length - 1 && this.dirs.length > 1 ? 'local' : 'beedocs', carpeta, ...(m || {}), errores });
      }
    });
    return [...porId.values()].map(h => ({
      id: h.id, origen: h.origen, nombre: h.nombre || h.id, descripcion: h.descripcion || '', icono: h.icono || '🧪',
      comando: h.comando || '', probar: h.probar || '', cwd: h.cwd || 'raiz', pagina: h.pagina || '', etiquetas: h.etiquetas || [],
      lista: h.errores.length === 0, errores: h.errores,
    }));
  }

  // Comando y carpeta listos para la terminal. accion: 'correr' | 'probar'.
  resolver(id, accion = 'correr', plataforma = process.platform) {
    const h = this.listar().find(x => x.id === id);
    if (!h) throw Object.assign(new Error('no existe esa herramienta'), { status: 404 });
    if (!h.lista) throw Object.assign(new Error(`la herramienta tiene errores: ${h.errores.join('; ')}`), { status: 400 });
    const crudo = this._crudo(id);
    const win = plataforma === 'win32';
    let comando = accion === 'probar'
      ? (win && crudo.probar_windows) || crudo.probar
      : (win && crudo.comando_windows) || crudo.comando;
    if (!comando) throw Object.assign(new Error(accion === 'probar' ? 'esta herramienta no trae comando de prueba ("probar")' : 'falta el comando'), { status: 400 });
    const carpeta = this._carpeta(id);
    const sust = { raiz: this.raiz, datos: this.datos, herramienta: carpeta };
    comando = comando.replace(/\{(raiz|datos|herramienta)\}/g, (_, k) => sust[k]);
    const c = crudo.cwd || 'raiz';
    const cwd = sust[c] || (path.isAbsolute(c) ? c : path.join(carpeta, c));
    return { id, accion, comando, cwd, nombre: h.nombre };
  }

  // Alta desde la interfaz: escribe datos/herramientas/<id>/herramienta.json.
  registrar(m) {
    const id = String(m.id || '').trim();
    const limpio = Object.fromEntries(CAMPOS_TEXTO.filter(c => typeof m[c] === 'string' && m[c].trim()).map(c => [c, m[c].trim()]));
    if (Array.isArray(m.etiquetas)) limpio.etiquetas = m.etiquetas.filter(e => typeof e === 'string').map(e => e.trim()).filter(Boolean).slice(0, 10);
    const errores = validar(limpio, id);
    if (errores.length) throw Object.assign(new Error(errores.join('; ')), { status: 400 });
    const carpeta = path.join(this.dirLocal, id);
    fs.mkdirSync(carpeta, { recursive: true });
    const archivo = path.join(carpeta, 'herramienta.json');
    const nueva = !fs.existsSync(archivo);
    fs.writeFileSync(archivo + '.tmp', JSON.stringify(limpio, null, 2) + '\n');
    fs.renameSync(archivo + '.tmp', archivo);
    return { id, nueva, archivo, ...limpio };
  }

  _carpeta(id) {
    for (const dir of [...this.dirs].reverse()) {
      const c = path.join(dir, id);
      if (fs.existsSync(path.join(c, 'herramienta.json'))) return c;
    }
    return null;
  }

  _crudo(id) {
    return JSON.parse(fs.readFileSync(path.join(this._carpeta(id), 'herramienta.json'), 'utf8').replace(/^\uFEFF/, ''));
  }
}

module.exports = { Laboratorio, validar };
