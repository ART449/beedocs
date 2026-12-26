'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Device pairing: a one-time code (shown as QR) is exchanged for a token of its own per device.
// Only sha256 hashes touch disk (datos/dispositivos.json); each device can be removed on its own.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');

const huella = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const esMalla = ip => { const [a, b] = ip.split('.').map(Number); return a === 100 && b >= 64 && b < 128; };

class Emparejador {
  constructor(archivo, { vence_ms = 5 * 60_000, ahora = Date.now } = {}) {
    this.archivo = archivo; this.vence_ms = vence_ms; this.ahora = ahora;
    this.codigos = new Map();
    try { this.dispositivos = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch { this.dispositivos = []; }
    if (!Array.isArray(this.dispositivos)) this.dispositivos = [];
  }

  guardar() {
    fs.writeFileSync(this.archivo + '.tmp', JSON.stringify(this.dispositivos, null, 2), { mode: 0o600 });
    fs.renameSync(this.archivo + '.tmp', this.archivo);
  }

  crearCodigo() {
    for (const [h, v] of this.codigos) if (v <= this.ahora()) this.codigos.delete(h);
    while (this.codigos.size >= 20) this.codigos.delete(this.codigos.keys().next().value);
    const codigo = crypto.randomBytes(16).toString('base64url');
    this.codigos.set(huella(codigo), this.ahora() + this.vence_ms);
    return { codigo, vence_s: Math.round(this.vence_ms / 1000) };
  }

  // Returns the device and its token, or null if the code is unknown, used or expired.
  usar(codigo, nombre) {
    const h = huella(codigo || ''), vence = this.codigos.get(h);
    this.codigos.delete(h);
    if (!vence || vence <= this.ahora()) return null;
    const token = crypto.randomBytes(32).toString('base64url');
    const d = { id: crypto.randomBytes(6).toString('hex'), nombre: String(nombre || '').replace(/[\x00-\x1f]/g, '').trim().slice(0, 60) || 'Dispositivo', huella: huella(token), creado: new Date(this.ahora()).toISOString() };
    this.dispositivos.push(d);
    this.guardar();
    return { id: d.id, nombre: d.nombre, token };
  }

  valido(token) { return Boolean(token) && this.dispositivos.some(d => d.huella === huella(token)); }
  listar() { return this.dispositivos.map(({ id, nombre, creado }) => ({ id, nombre, creado })); }
  quitar(id) {
    const d = this.dispositivos.find(x => x.id === id);
    if (!d) return null;
    this.dispositivos = this.dispositivos.filter(x => x !== d);
    this.guardar();
    return { id: d.id, nombre: d.nombre };
  }
}

// Address another device can open: BEEDOCS_PUBLICA, or a non-local listening address. null if only local.
function direccionPublica({ publica, hosts, puerto, esLocal, interfaces = os.networkInterfaces() }) {
  if (publica) return publica.replace(/\/+$/, '');
  for (const h of hosts) {
    if (h === '0.0.0.0' || h === '::') {
      const ips = Object.values(interfaces).flat().filter(i => i && !i.internal && i.family === 'IPv4').map(i => i.address);
      const ip = ips.find(esMalla) || ips[0];
      if (ip) return `http://${ip}:${puerto}`;
    } else if (!esLocal(h)) return `http://${h.includes(':') ? `[${h}]` : h}:${puerto}`;
  }
  return null;
}

module.exports = { Emparejador, direccionPublica };
