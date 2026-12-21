// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — candado de una sola instancia por carpeta de datos. Dos servidores escribiendo
// a la vez bifurcan la cadena de recibos (pasó el 21-dic-2026).
//
// Archivos numerados: instancia.<n>.lock; manda el número más alto. Para reemplazar un
// candado abandonado <n> hay que crear <n+1> en exclusiva, así que solo uno gana. El más alto
// nunca se mueve ni se borra (borrar y volver a crear el mismo nombre deja pasar a dos).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const PATRON = /^instancia\.(\d+)\.lock$/;
const LATIDO_MS = 15000;
const VENCE_MS = 120000; // sin latido por más de esto, el candado se considera abandonado
const mios = new Set();  // ids tomados por este mismo proceso

const nombre = n => `instancia.${n}.lock`;
const numeros = dir => fs.readdirSync(dir).map(f => Number(PATRON.exec(f)?.[1])).filter(Number.isSafeInteger).sort((a, b) => a - b);

function leer(archivo) {
  let mtime;
  try { mtime = fs.statSync(archivo).mtimeMs; } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  // Ilegible = lo están escribiendo o quedó a medias: decide la hora del archivo.
  try { return { mtime, datos: JSON.parse(fs.readFileSync(archivo, 'utf8')) || {} }; } catch { return { mtime, datos: {} }; }
}

function procesoVivo(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Espera síncrona: el candado se toma al cargar server.js, antes de cualquier escritura.
const dormir = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function abandonado(archivo, { datos, mtime }, espera) {
  if (datos.libre) return true;
  if (mios.has(datos.id)) return false;
  const local = datos.equipo === os.hostname() && Number.isInteger(datos.pid);
  if (local && !procesoVivo(datos.pid)) return true;
  // Mi mismo PID sin ser mío: corrida anterior de un contenedor, u otro contenedor vivo.
  const mismoPid = local && datos.pid === process.pid;
  if (!mismoPid && Date.now() - mtime <= VENCE_MS) return false;
  // Dudoso: PID reusado tras reiniciar, o un dueño vivo que viene de suspensión y aún no late.
  // Se le da un latido completo para dar señales antes de quitarle el candado.
  dormir(espera);
  return leer(archivo)?.mtime === mtime;
}

function crear(archivo, datos) {
  try {
    fs.writeFileSync(archivo, JSON.stringify(datos), { flag: 'wx' });
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  }
}

const borrar = archivo => { try { fs.unlinkSync(archivo); } catch { /* ya no está o lo limpia el siguiente */ } };

function ocupado(dir, datos = {}) {
  const quien = datos.pid ? `PID ${datos.pid}${datos.equipo ? ' en ' + datos.equipo : ''}${datos.inicio ? ', desde ' + datos.inicio : ''}` : 'otro proceso';
  return Object.assign(new Error(`ya hay un BeeDocs usando ${dir} (${quien})`), { code: 'BEEDOCS_OCUPADO' });
}

// Toma el candado o lanza BEEDOCS_OCUPADO. alPerder: otro proceso se quedó con el candado
// (p. ej. este equipo estuvo suspendido más de VENCE_MS).
function tomarCandado(dir, { alPerder = () => {}, espera = LATIDO_MS + 3000 } = {}) {
  const datos = { id: crypto.randomUUID(), pid: process.pid, equipo: os.hostname(), inicio: new Date().toISOString() };
  const tope = numeros(dir).at(-1) || 0;
  if (tope) {
    const actual = path.join(dir, nombre(tope));
    const visto = leer(actual);
    // null: lo borró quien ya tomó uno más alto.
    if (!visto || !abandonado(actual, visto, espera)) throw ocupado(dir, visto?.datos);
  }
  const n = tope + 1;
  const archivo = path.join(dir, nombre(n));
  if (!crear(archivo, datos)) throw ocupado(dir, leer(archivo)?.datos);
  // Si leí la carpeta hace mucho, puede haber ya uno más alto: ese manda.
  const todos = numeros(dir);
  if (todos.at(-1) !== n) {
    borrar(archivo);
    throw ocupado(dir, leer(path.join(dir, nombre(todos.at(-1))))?.datos);
  }
  for (const viejo of todos) if (viejo < n) borrar(path.join(dir, nombre(viejo)));
  mios.add(datos.id);

  const latir = () => {
    const alto = numeros(dir).at(-1) || 0;
    if (alto > n) { clearInterval(reloj); alPerder(leer(path.join(dir, nombre(alto)))?.datos || {}); return; }
    if (alto < n) { crear(archivo, datos); return; } // lo borraron a mano
    const ahora = new Date();
    fs.utimesSync(archivo, ahora, ahora);
  };
  const reloj = setInterval(() => {
    try { latir(); } catch (e) { console.error(`   (no pude refrescar el candado: ${e.message})`); }
  }, LATIDO_MS);
  reloj.unref();
  const soltar = () => {
    clearInterval(reloj);
    process.removeListener('exit', soltar);
    if (!mios.delete(datos.id)) return;
    // Se marca libre en vez de borrarse. 'r+' no lo revive si ya lo limpió otro.
    try { fs.writeFileSync(archivo, JSON.stringify({ ...datos, libre: true }), { flag: 'r+' }); } catch { /* vence solo */ }
  };
  process.once('exit', soltar);
  return { archivo, latir, soltar };
}

module.exports = { tomarCandado, VENCE_MS, LATIDO_MS };
