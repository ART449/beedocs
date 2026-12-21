// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Herramienta de ejemplo del laboratorio: verifica la cadena de recibos de BeeDocs.
// Uso: node verificar.js <carpeta de datos>   |   node verificar.js --probar
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Recibos } = require('../../lib/recibos');

function revisar(datos) {
  const archivo = path.join(datos, 'recibos.jsonl');
  if (!fs.existsSync(archivo)) { console.log(`No hay recibos todavía en ${archivo}`); return 0; }
  const r = new Recibos(archivo);
  const v = r.verificar();
  const porAccion = {};
  for (const x of r.todos()) porAccion[x.accion] = (porAccion[x.accion] || 0) + 1;
  console.log(`Recibos: ${r.todos().length} · cadena ${v.ok ? 'ÍNTEGRA ✓' : 'ROTA ✗'}`);
  for (const [a, n] of Object.entries(porAccion).sort((a, b) => b[1] - a[1])) console.log(`  ${a.padEnd(14)} ${n}`);
  if (!v.ok) console.log(JSON.stringify(v));
  return v.ok ? 0 : 1;
}

if (process.argv[2] === '--probar') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beedocs-lab-'));
  const r = new Recibos(path.join(dir, 'recibos.jsonl'));
  r.emitir({ accion: 'prueba', slug: null, quien: 'laboratorio', contenido: 'uno' });
  r.emitir({ accion: 'prueba', slug: null, quien: 'laboratorio', contenido: 'dos' });
  const codigo = revisar(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(codigo);
}
process.exit(revisar(process.argv[2] || path.join(__dirname, '..', '..', 'datos')));
