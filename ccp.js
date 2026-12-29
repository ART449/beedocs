#!/usr/bin/env node
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// CCP (contexto compartido) de este repo, sin dependencias: comprueba que el mapa de .ccp/
// siga diciendo la verdad y lo pone al día cuando cambias un archivo que está en el índice.
//   node ccp.js verificar      -> recibo por entrada; sale con 1 si algo cambió o falta
//   node ccp.js actualizar     -> recalcula huella y tamaño de lo que cambió (firma: CCP_AGENTE)
//   node ccp.js probar [id]    -> CORRE la prueba de cada entrada y deja recibo en .ccp/recibos.jsonl
//   node ccp.js probar --seco  -> lo mismo, sin escribir recibo
// La huella dice que el archivo no cambió. La prueba dice que lo que la entrada afirma es cierto.
// Mismo formato que el MCP de CCP (mcp-colmena): cualquiera de los dos puede leer al otro.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const INDICE = path.join('.ccp', 'indice.json');
const RECIBOS = path.join('.ccp', 'recibos.jsonl');
// Veredictos de la compuerta de evidencia del CCP (INBEEBOX labs/ccp-evidence-gate).
const V = { OK: 'VERIFIED', NO: 'CONTRADICTED', MAL: 'INVALID', FALTA: 'EVIDENCE_MISSING' };

const sha = dato => crypto.createHash('sha256').update(dato).digest('hex');
const huella = archivo => sha(fs.readFileSync(archivo));
const leerIndice = raiz => JSON.parse(fs.readFileSync(path.join(raiz, INDICE), 'utf8'));

// -> [{ id, estado: 'verde' | 'cambio' | 'falta', sha256? }]
function verificar(raiz) {
  return leerIndice(raiz).entradas.map(e => {
    const p = path.join(raiz, e.ruta);
    if (!fs.existsSync(p)) return { id: e.id, estado: 'falta' };
    if (e.tipo !== 'archivo' || !e.sha256) return { id: e.id, estado: 'verde' };
    const h = huella(p);
    return h === e.sha256 ? { id: e.id, estado: 'verde' } : { id: e.id, estado: 'cambio', sha256: h };
  });
}

function actualizar(raiz, agente, ahora = new Date()) {
  const ruta = path.join(raiz, INDICE);
  const indice = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const fecha = ahora.toISOString().replace(/\.\d+Z$/, '+00:00');
  const cambiadas = [];
  for (const e of indice.entradas) {
    const p = path.join(raiz, e.ruta);
    if (e.tipo !== 'archivo' || !fs.existsSync(p)) continue;
    const h = huella(p);
    if (h === e.sha256) continue;
    Object.assign(e, { sha256: h, bytes: fs.statSync(p).size, autor: agente, fecha });
    cambiadas.push(e.id);
  }
  if (cambiadas.length) fs.writeFileSync(ruta, JSON.stringify(indice, null, 2) + '\n');
  return cambiadas;
}

// ── Prueba por entrada ────────────────────────────────────────────────────────────────
// Una entrada puede traer  "prueba": { "afirma": "<qué dice que es cierto>", "corre": "tests/x.test.js" }.
// A propósito NO es un comando libre: el índice viaja entre máquinas (ccp_paquete / ccp_importar) y
// un comando libre sería código ajeno corriendo aquí. Solo se corre `node --test` sobre un archivo
// de pruebas que ya vive en tests/ de este repo. -> null si está bien, o el motivo si no.
function pruebaInvalida(prueba) {
  if (!prueba || typeof prueba !== 'object' || Array.isArray(prueba)) return 'la prueba no es un objeto';
  if (typeof prueba.afirma !== 'string' || !prueba.afirma.trim()) return 'falta «afirma»: qué dice que es cierto';
  const c = prueba.corre;
  if (typeof c !== 'string' || !/^tests\/[A-Za-z0-9._-]+\.test\.js$/.test(c)) return '«corre» debe ser un archivo tests/<nombre>.test.js de este repo';
  return null;
}

function leerRecibos(raiz) {
  const p = path.join(raiz, RECIBOS);
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));
}

// El libro solo crece: cada recibo guarda la huella del anterior. -> n del primer recibo roto, o 0.
function cadenaRota(raiz) {
  let anterior = null;
  for (const r of leerRecibos(raiz)) {
    const { yo, ...resto } = r;
    if (r.anterior !== anterior || yo !== sha(JSON.stringify(resto))) return r.n || -1;
    anterior = yo;
  }
  return 0;
}

// Corre las pruebas y devuelve un recibo por entrada que trae prueba.
// opciones: { solo: id, quien: silla que prueba, registrar: escribir recibos.jsonl, ahora }
function probar(raiz, { solo = null, quien = 'anonimo', registrar = true, ahora = new Date() } = {}) {
  // «claude» y «CLAUDE» son la misma silla: si no, bastaría cambiar una letra para calificarse sola.
  const silla = t => String(t ?? '').trim().toUpperCase();
  quien = silla(quien) || 'ANONIMO';
  const previos = leerRecibos(raiz);
  let anterior = previos.length ? previos[previos.length - 1].yo : null;
  let n = previos.length;
  const recibos = [];
  for (const e of leerIndice(raiz).entradas) {
    if (!e.prueba || (solo && e.id !== solo)) continue;
    const base = { n: ++n, fecha: ahora.toISOString().replace(/\.\d+Z$/, '+00:00'), id: e.id, afirma: e.prueba.afirma ?? null,
      quien, autor: e.autor ?? null, independiente: Boolean(silla(e.autor)) && quien !== silla(e.autor) && !['ANONIMO', 'DESCONOCIDO'].includes(quien) };
    const motivo = pruebaInvalida(e.prueba);
    const archivo = path.join(raiz, e.ruta);
    const prueba = motivo ? null : path.join(raiz, ...e.prueba.corre.split('/'));
    let r;
    if (motivo) r = { ...base, veredicto: V.MAL, motivo };
    else if (!fs.existsSync(prueba)) r = { ...base, veredicto: V.FALTA, motivo: `no existe ${e.prueba.corre}` };
    else if (!fs.existsSync(archivo)) r = { ...base, veredicto: V.FALTA, motivo: `no existe ${e.ruta}` };
    else {
      const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;   // si nos corre otro `node --test`
      const p = spawnSync(process.execPath, ['--test', '--test-reporter=tap', e.prueba.corre], { cwd: raiz, env, encoding: 'utf8', timeout: 180000 });
      const cuenta = k => Number((String(p.stdout).match(new RegExp(`^# ${k} (\\d+)`, 'm')) || [])[1] ?? NaN);
      const [pruebas, pasan, fallan] = ['tests', 'pass', 'fail'].map(cuenta);
      // Salir con 0 sin haber corrido nada no prueba nada: un archivo sin pruebas también "pasa",
      // y node lo reporta como una sola prueba con el nombre del archivo (en Windows, tests\\\\x.test.js).
      // Esa no cuenta.
      const reales = [...String(p.stdout).matchAll(/^\s*# Subtest: (.+)$/gm)].filter(m => !m[1].trim().replace(/[\\/]+/g, '/').endsWith(e.prueba.corre)).length;
      const bien = p.status === 0 && reales > 0 && pasan > 0 && fallan === 0;
      r = { ...base, comando: `node --test ${e.prueba.corre}`, sale: p.status, pruebas, pasan, fallan,
        veredicto: bien ? V.OK : V.NO,
        sha256_archivo: fs.statSync(archivo).isFile() ? huella(archivo) : null, sha256_prueba: huella(prueba), sha256_salida: sha(String(p.stdout)),
        node: process.version, plataforma: process.platform };
    }
    r.anterior = anterior;
    r.yo = sha(JSON.stringify(r));
    anterior = r.yo;
    recibos.push(r);
  }
  if (registrar && recibos.length) fs.appendFileSync(path.join(raiz, RECIBOS), recibos.map(r => JSON.stringify(r)).join('\n') + '\n');
  return recibos;
}

// ¿En qué quedó cada entrada? Un recibo solo vale mientras el archivo y su prueba sigan iguales.
// -> [{ id, estado: 'probada' | 'probada-sola' | 'vieja' | 'contradicha' | 'sin-correr' | 'sin-prueba', quien? }]
function estadoPruebas(raiz) {
  const recibos = leerRecibos(raiz);
  return leerIndice(raiz).entradas.map(e => {
    if (!e.prueba) return { id: e.id, estado: 'sin-prueba' };
    const mios = recibos.filter(r => r.id === e.id);
    if (!mios.length) return { id: e.id, estado: 'sin-correr' };
    const archivo = path.join(raiz, e.ruta);
    const prueba = pruebaInvalida(e.prueba) ? null : path.join(raiz, ...e.prueba.corre.split('/'));
    const ahora = { a: fs.existsSync(archivo) && fs.statSync(archivo).isFile() ? huella(archivo) : null, p: prueba && fs.existsSync(prueba) ? huella(prueba) : null };
    const vigentes = mios.filter(r => r.sha256_prueba === ahora.p && (r.sha256_archivo ?? null) === ahora.a);
    if (!vigentes.length) return { id: e.id, estado: 'vieja' };
    const ultimo = vigentes[vigentes.length - 1];
    if (ultimo.veredicto !== V.OK) return { id: e.id, estado: 'contradicha', quien: ultimo.quien };
    // Basta con que UNA silla distinta al autor la haya confirmado sobre estos mismos bytes.
    const otra = vigentes.filter(r => r.veredicto === V.OK && r.independiente).pop();
    return otra ? { id: e.id, estado: 'probada', quien: otra.quien } : { id: e.id, estado: 'probada-sola', quien: ultimo.quien };
  });
}

if (require.main === module) {
  const [orden, ...resto] = process.argv.slice(2);
  const silla = process.env.CCP_AGENTE || process.env.INBEEBOX_AGENT || 'anonimo';
  if (orden === 'verificar') {
    const r = verificar(__dirname);
    for (const x of r) console.log(`${x.estado === 'verde' ? '🟢' : x.estado === 'cambio' ? '🟡' : '🔴'} ${x.id}${x.estado === 'verde' ? '' : ' — ' + x.estado}`);
    const mal = r.filter(x => x.estado !== 'verde');
    const p = estadoPruebas(__dirname); const cuantas = k => p.filter(x => x.estado === k).length;
    console.log(`PRUEBAS: ${cuantas('probada')} confirmadas por otra silla · ${cuantas('probada-sola')} solo por su autor · ${cuantas('vieja') + cuantas('sin-correr')} por correr · ${cuantas('contradicha')} contradichas · ${cuantas('sin-prueba')} sin prueba${cadenaRota(__dirname) ? ' · 🔴 el libro de recibos fue alterado' : ''}`);
    console.log(mal.length ? `VEREDICTO: 🟡 ${mal.length} de ${r.length} no coinciden. Si el cambio es tuyo: node ccp.js actualizar` : `VEREDICTO: 🟢 ${r.length} de ${r.length} coinciden`);
    process.exit(mal.length ? 1 : 0);
  } else if (orden === 'actualizar') {
    const c = actualizar(__dirname, silla);
    console.log(c.length ? `Actualizadas ${c.length}: ${c.join(', ')}` : 'Nada que actualizar: el mapa ya coincide.');
  } else if (orden === 'probar') {
    const seco = resto.includes('--seco');
    const r = probar(__dirname, { solo: resto.find(a => !a.startsWith('--')) || null, quien: silla, registrar: !seco });
    for (const x of r) {
      const luz = x.veredicto !== V.OK ? '🔴' : x.independiente ? '🟢' : '🟡';
      console.log(`${luz} ${x.id} — ${x.veredicto}${x.comando ? ` · ${x.comando} · salió ${x.sale} · pasan ${x.pasan} de ${x.pruebas}` : ` · ${x.motivo}`}${x.veredicto === V.OK && !x.independiente ? ' · la probó su propio autor' : ''}\n   afirma: ${x.afirma}`);
    }
    const no = r.filter(x => x.veredicto !== V.OK).length, sola = r.filter(x => x.veredicto === V.OK && !x.independiente).length;
    console.log(!r.length ? 'VEREDICTO: 🟡 ninguna entrada trae prueba' : no ? `VEREDICTO: 🔴 ${no} de ${r.length} no se sostienen`
      : sola ? `VEREDICTO: 🟡 ${r.length} de ${r.length} pasan, pero ${sola} las probó su propio autor (${silla}); falta que las corra otra silla`
        : `VEREDICTO: 🟢 ${r.length} de ${r.length} confirmadas por ${silla}, que no es su autor`);
    console.log(seco ? 'Corrida en seco: no se escribió recibo.' : `Recibos: ${RECIBOS.replace(/\\/g, '/')}`);
    process.exit(no || !r.length ? 1 : 0);
  } else {
    console.log('Uso: node ccp.js verificar | actualizar | probar [id] [--seco]');
    process.exit(2);
  }
}

module.exports = { verificar, actualizar, huella, probar, estadoPruebas, pruebaInvalida, leerRecibos, cadenaRota, RECIBOS };
