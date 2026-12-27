'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// One click: signs this computer's browser in and opens the QR to connect a phone. Nobody types a token.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const BASE = (process.env.BEEDOCS_URL || 'http://127.0.0.1:3880').replace(/\/+$/, '');
let token = process.env.BEEDOCS_TOKEN || '';
if (!token) try { token = fs.readFileSync(path.join(__dirname, 'TOKEN-BeeDocs.txt'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\s/)[0]; } catch { /* sin token */ }
(async () => {
  const r = await fetch(`${BASE}/api/emparejar`, { method: 'POST', headers: token ? { 'X-BeeDocs-Token': token } : {} });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  const url = `${BASE}/#/emparejar/${j.codigo}/celular`;
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Abre tu navegador en BeeDocs y elige "Conectar celular".')).unref();
  console.log('Listo: escanea el código con la app BeeDocs.');
})().catch(e => { console.error('No se pudo: ' + (e.cause?.code === 'ECONNREFUSED' ? 'BeeDocs está apagado.' : e.message)); process.exitCode = 1; });
