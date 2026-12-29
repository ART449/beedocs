#!/usr/bin/env node
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// CCP (contexto compartido) de este repo, sin dependencias: comprueba que el mapa de .ccp/
// siga diciendo la verdad y lo pone al día cuando cambias un archivo que está en el índice.
//   node ccp.js verificar    -> recibo por entrada; sale con 1 si algo cambió o falta
//   node ccp.js actualizar   -> recalcula huella y tamaño de lo que cambió (firma: CCP_AGENTE)
// Mismo formato que el MCP de CCP (mcp-colmena): cualquiera de los dos puede leer al otro.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const INDICE = path.join('.ccp', 'indice.json');

function huella(archivo) {
  return crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
}

// -> [{ id, estado: 'verde' | 'cambio' | 'falta', sha256? }]
function verificar(raiz) {
  const indice = JSON.parse(fs.readFileSync(path.join(raiz, INDICE), 'utf8'));
  return indice.entradas.map(e => {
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

if (require.main === module) {
  const orden = process.argv[2];
  if (orden === 'verificar') {
    const r = verificar(__dirname);
    for (const x of r) console.log(`${x.estado === 'verde' ? '🟢' : x.estado === 'cambio' ? '🟡' : '🔴'} ${x.id}${x.estado === 'verde' ? '' : ' — ' + x.estado}`);
    const mal = r.filter(x => x.estado !== 'verde');
    console.log(mal.length ? `VEREDICTO: 🟡 ${mal.length} de ${r.length} no coinciden. Si el cambio es tuyo: node ccp.js actualizar` : `VEREDICTO: 🟢 ${r.length} de ${r.length} coinciden`);
    process.exit(mal.length ? 1 : 0);
  } else if (orden === 'actualizar') {
    const c = actualizar(__dirname, process.env.CCP_AGENTE || process.env.INBEEBOX_AGENT || 'anonimo');
    console.log(c.length ? `Actualizadas ${c.length}: ${c.join(', ')}` : 'Nada que actualizar: el mapa ya coincide.');
  } else {
    console.log('Uso: node ccp.js verificar | actualizar');
    process.exit(2);
  }
}

module.exports = { verificar, actualizar, huella };
