'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Who may write. Four modes, decided once at startup:
//   local   — only listens on this machine, no token: anyone who reaches it is here.
//   token   — BEEDOCS_TOKEN is set: the token or a paired device.
//   qr      — shared on the network with NO token: this machine writes freely, any other
//             device has to be paired with the QR first.
//   abierto — shared with BEEDOCS_SIN_TOKEN=1: anyone writes (at the owner's own risk).
const { esLocal } = require('./terminal');

const CABECERAS_DE_REENVIO = ['x-forwarded-for', 'forwarded', 'x-real-ip'];

// Was the request made from this very machine? Loopback address and no forwarding headers:
// behind a proxy (tailscale serve, nginx) everything arrives as 127.0.0.1.
function vieneDeAqui(req) {
  const h = (req && req.headers) || {};
  if (CABECERAS_DE_REENVIO.some(c => h[c])) return false;
  return esLocal((req && req.socket && req.socket.remoteAddress) || '');
}

function modoDeAcceso({ token, hosts, sinToken }) {
  if (token) return 'token';
  if (!(hosts || []).some(h => h && !esLocal(h))) return 'local';
  return sinToken ? 'abierto' : 'qr';
}

function puedeEscribir({ modo, token, dado, emparejado, deAqui }) {
  if (dado && emparejado) return true;
  if (modo === 'token') return Boolean(dado) && dado === token;
  if (modo === 'qr') return Boolean(deAqui);
  return true;
}

const AVISO_401 = {
  token: 'falta el token de BeeDocs',
  qr: 'Este dispositivo todavía no está conectado. En la computadora donde corre BeeDocs abre «Conectar celular» y escanea el código QR.',
};

module.exports = { vieneDeAqui, modoDeAcceso, puedeEscribir, AVISO_401 };
