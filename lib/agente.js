// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — agente que actúa: ciclo de herramientas por JSON en texto, para que
// jale con cualquier modelo (hasta un qwen 7B). En cada paso el modelo contesta
// SOLO {"accion": "...", "args": {...}} o {"respuesta": "..."}.
'use strict';

const MAX_PASOS = 6;

// Busca el primer objeto JSON válido con "accion" o "respuesta" dentro del texto.
// Tolera texto alrededor y cercas ```json.
function parsearAccion(texto) {
  const t = String(texto ?? '');
  const candidatos = [];
  for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidatos.push(m[1]);
  candidatos.push(t);
  for (const c of candidatos) {
    for (let i = c.indexOf('{'); i !== -1; i = c.indexOf('{', i + 1)) {
      const fin = cierreBalanceado(c, i);
      if (fin === -1) continue;
      let obj;
      try { obj = JSON.parse(c.slice(i, fin + 1)); } catch { continue; }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      if (typeof obj.accion === 'string' && obj.accion) {
        const args = obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args) ? obj.args : {};
        return { tipo: 'accion', accion: obj.accion, args };
      }
      if ('respuesta' in obj) return { tipo: 'respuesta', respuesta: typeof obj.respuesta === 'string' ? obj.respuesta : JSON.stringify(obj.respuesta) };
    }
  }
  return null;
}

// Índice de la llave que cierra la que abre en `i`, respetando strings JSON.
function cierreBalanceado(s, i) {
  let prof = 0, enCadena = false, escape = false;
  for (let k = i; k < s.length; k++) {
    const ch = s[k];
    if (enCadena) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') enCadena = false;
      continue;
    }
    if (ch === '"') enCadena = true;
    else if (ch === '{') prof++;
    else if (ch === '}') { prof--; if (prof === 0) return k; }
  }
  return -1;
}

function resumir(x, n = 300) {
  const s = typeof x === 'string' ? x : JSON.stringify(x);
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function promptSistema(herramientas) {
  const lista = Object.entries(herramientas).map(([n, h]) => `- ${n} ${h.args}: ${h.desc}`).join('\n');
  return [
    'Eres la IA de BeeDocs (iArtLabs), el Notion propio de Art. Hablas español, directo.',
    'Puedes ACTUAR: leer, buscar, crear y editar páginas, y hablar con otros agentes por INBEEBOX si está la herramienta.',
    'NO puedes borrar páginas (eso lo hace solo el dueño a mano). NO ejecutas comandos: solo puedes proponerlos con proponer_comando.',
    '',
    'Herramientas:',
    lista,
    '',
    'PROTOCOLO OBLIGATORIO: en cada turno contesta SOLO un objeto JSON, sin nada más:',
    '{"accion": "<nombre>", "args": {...}}   para usar una herramienta, o',
    '{"respuesta": "<texto final para el dueño>"}   cuando ya terminaste.',
    'Después de cada acción te paso el resultado y decides el siguiente paso. Máximo 6 acciones.',
    'Cita páginas como [[slug]]. Si no sabes algo, búscalo antes de inventarlo.',
  ].join('\n');
}

// opciones: { mensaje, historial, chat: async ({sistema, mensajes}) => {texto,...}, herramientas, maxPasos }
async function correrAgente({ mensaje, historial = [], chat, herramientas, maxPasos = MAX_PASOS }) {
  const sistema = promptSistema(herramientas);
  const mensajes = [];
  for (const h of (Array.isArray(historial) ? historial : []).slice(-12)) {
    const rol = h?.role || h?.rol; const txt = h?.content ?? h?.texto;
    if (typeof txt !== 'string' || !txt) continue;
    mensajes.push({ role: rol === 'assistant' || rol === 'ia' ? 'assistant' : 'user', content: txt.slice(0, 4000) });
  }
  mensajes.push({ role: 'user', content: String(mensaje).slice(0, 8000) });

  const pasos = [];
  const fuentes = new Set();
  const propuestas = [];
  let info = {};

  const pedirDecision = async () => {
    for (let intento = 1; intento <= 2; intento++) {
      const r = await chat({ sistema, mensajes });
      info = r;
      const d = parsearAccion(r.texto);
      if (d) { mensajes.push({ role: 'assistant', content: r.texto }); return d; }
      if (intento === 1) {
        mensajes.push({ role: 'assistant', content: r.texto });
        mensajes.push({ role: 'user', content: 'Eso no fue JSON válido. Contesta SOLO {"accion": ..., "args": {...}} o {"respuesta": "..."}.' });
      } else {
        return { tipo: 'respuesta', respuesta: r.texto, sinJson: true };
      }
    }
  };

  let respuesta = null;
  for (let paso = 0; paso <= maxPasos; paso++) {
    if (paso === maxPasos) mensajes.push({ role: 'user', content: `Ya usaste ${maxPasos} acciones, el máximo. Da tu respuesta final: {"respuesta": "..."}.` });
    const d = await pedirDecision();
    if (d.tipo === 'respuesta' || paso === maxPasos) {
      respuesta = d.tipo === 'respuesta' ? d.respuesta : `Llegué al máximo de ${maxPasos} pasos sin terminar.`;
      break;
    }
    const h = Object.prototype.hasOwnProperty.call(herramientas, d.accion) ? herramientas[d.accion] : null;
    let resultado;
    if (!h) {
      resultado = { error: `La herramienta "${d.accion}" no existe. Usa solo: ${Object.keys(herramientas).join(', ')}.` };
    } else {
      try {
        resultado = await h.fn(d.args || {}, { fuentes, propuestas });
      } catch (e) {
        resultado = { error: e.message };
      }
    }
    pasos.push({ accion: d.accion, args: d.args, resultado_resumido: resumir(resultado) });
    mensajes.push({ role: 'user', content: `Resultado de ${d.accion}:\n${resumir(resultado, 6000)}\n\nSiguiente paso: SOLO JSON.` });
  }

  return { respuesta: respuesta ?? '', pasos, fuentes: [...fuentes], comandos_propuestos: propuestas, proveedor: info.proveedor, modelo: info.modelo };
}

module.exports = { parsearAccion, correrAgente, promptSistema, MAX_PASOS };
