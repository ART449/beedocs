// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — proveedores de IA intercambiables: ollama (local), gemini, openai
// (compatible: DeepSeek, OpenRouter, Groq, LM Studio…) y anthropic.
// Las llaves NUNCA salen de aquí: no se devuelven, no se loguean, no van a recibos.
// Sin fallback silencioso: si la nube falla, se contesta el error claro.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROVEEDORES = ['ollama', 'gemini', 'openai', 'anthropic'];
const NOMBRES = { ollama: 'Ollama (local)', gemini: 'Gemini', openai: 'OpenAI compatible', anthropic: 'Anthropic' };
const VAR_LLAVE = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
const OPENAI_BASE = 'https://api.openai.com/v1';

const err = (msg, status = 502) => Object.assign(new Error(msg), { status });
const sinBarra = u => String(u || '').replace(/\/+$/, '');

function esUrlHttp(u) {
  try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; } catch { return false; }
}

function esHostLocal(u) {
  try {
    const h = new URL(u).hostname.replace(/^\[|\]$/g, '');
    return h === 'localhost' || h === '::1' || /^127\./.test(h);
  } catch { return false; }
}

// Junta mensajes seguidos del mismo rol (Anthropic y Gemini piden alternancia).
function alternar(mensajes) {
  const out = [];
  for (const m of mensajes) {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content = String(m.content ?? '');
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += '\n\n' + content;
    else out.push({ role, content });
  }
  if (out.length && out[0].role !== 'user') out.unshift({ role: 'user', content: '(inicio)' });
  return out;
}

class IA {
  // opciones: { datos, ollamaUrl, modeloOllama, env, timeoutMs }
  // env permite BEEDOCS_GEMINI_BASE / BEEDOCS_ANTHROPIC_BASE (proxys o pruebas con servidores falsos).
  constructor({ datos, ollamaUrl, modeloOllama, env = process.env, timeoutMs = 120000 }) {
    this.archivoConfig = path.join(datos, 'ia.json');
    this.archivoLlaves = path.join(datos, 'ia-llaves.json');
    this.ollamaUrl = sinBarra(ollamaUrl);
    this.modeloOllama = modeloOllama;
    this.env = env;
    this.timeoutMs = timeoutMs;
    this.geminiBase = sinBarra(env.BEEDOCS_GEMINI_BASE || 'https://generativelanguage.googleapis.com');
    this.anthropicBase = sinBarra(env.BEEDOCS_ANTHROPIC_BASE || 'https://api.anthropic.com');
  }

  // ---------- Configuración
  config() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.archivoConfig, 'utf8')); } catch { /* sin archivo: defaults */ }
    const proveedor = PROVEEDORES.includes(c.proveedor) ? c.proveedor : 'ollama';
    const modelo = typeof c.modelo === 'string' && c.modelo ? c.modelo : (proveedor === 'ollama' ? this.modeloOllama : '');
    const base_url = proveedor === 'openai' ? (esUrlHttp(c.base_url) ? sinBarra(c.base_url) : OPENAI_BASE) : '';
    return { proveedor, modelo, base_url };
  }

  esNube(cfg = this.config()) {
    if (cfg.proveedor === 'ollama') return false;
    if (cfg.proveedor === 'openai') return !esHostLocal(cfg.base_url);
    return true;
  }

  guardarConfig({ proveedor, modelo, base_url, llave }) {
    if (!PROVEEDORES.includes(proveedor)) throw err(`proveedor inválido; usa uno de: ${PROVEEDORES.join(', ')}`, 400);
    if (modelo !== undefined && typeof modelo !== 'string') throw err('modelo debe ser texto', 400);
    if (modelo && (modelo.length > 200 || /[\s\u0000-\u001f]/.test(modelo))) throw err('modelo inválido', 400);
    if (base_url !== undefined && base_url !== '' && (typeof base_url !== 'string' || !esUrlHttp(base_url))) throw err('base_url debe ser http(s)://…', 400);
    if (llave !== undefined && typeof llave !== 'string') throw err('llave debe ser texto', 400);
    if (llave && (llave.length > 500 || /\s/.test(llave))) throw err('llave inválida', 400);
    if (llave && proveedor === 'ollama') throw err('ollama no usa llave', 400);
    const actual = this.config();
    const nueva = {
      proveedor,
      modelo: modelo !== undefined ? modelo : (actual.proveedor === proveedor ? actual.modelo : ''),
      base_url: proveedor === 'openai' ? sinBarra(base_url || (actual.proveedor === 'openai' ? actual.base_url : '') || OPENAI_BASE) : '',
    };
    if (proveedor === 'ollama' && !nueva.modelo) nueva.modelo = this.modeloOllama;
    if (llave) this.guardarLlave(proveedor, llave);
    escribirAtomico(this.archivoConfig, JSON.stringify(nueva, null, 2));
    return this.config();
  }

  // ---------- Llaves (variable de entorno primero, luego ia-llaves.json 0600)
  leerLlavesArchivo() {
    try { return JSON.parse(fs.readFileSync(this.archivoLlaves, 'utf8')) || {}; } catch { return {}; }
  }

  guardarLlave(proveedor, llave) {
    const todas = this.leerLlavesArchivo();
    todas[proveedor] = llave;
    escribirAtomico(this.archivoLlaves, JSON.stringify(todas), 0o600);
  }

  llave(proveedor) {
    const v = VAR_LLAVE[proveedor];
    if (!v) return '';
    return this.env[v] || this.leerLlavesArchivo()[proveedor] || '';
  }

  // Mapa público: solo true/false. Nunca la llave ni un pedazo.
  mapaLlaves() {
    return Object.fromEntries(Object.keys(VAR_LLAVE).map(p => [p, Boolean(this.llave(p))]));
  }

  estado() {
    const c = this.config();
    return { ...c, nombre: NOMBRES[c.proveedor], nube: this.esNube(c), ruta: this.esNube(c) ? 'nube' : 'local', llaves: this.mapaLlaves(), proveedores: PROVEEDORES, ollama: this.ollamaUrl };
  }

  // ---------- HTTP
  async pedir(url, opciones, quien) {
    let r;
    try {
      r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      throw err(`${quien} no contestó (red: ${e.cause?.code || e.message}).`, 503);
    }
    const texto = await r.text();
    let j = null; try { j = JSON.parse(texto); } catch { /* no json */ }
    if (!r.ok) {
      const detalle = String(j?.error?.message || j?.error || j?.message || texto || r.statusText).slice(0, 300);
      const pista = r.status === 401 || r.status === 403 ? ' Revisa la llave.' : r.status === 429 ? ' Se acabó la cuota o vas muy rápido.' : r.status === 404 ? ' Revisa el modelo o la URL.' : '';
      throw err(`${quien} respondió ${r.status}: ${detalle}.${pista}`, r.status === 429 ? 429 : 502);
    }
    if (j === null) throw err(`${quien} devolvió algo que no es JSON.`, 502);
    return j;
  }

  necesitaLlave(proveedor) {
    const k = this.llave(proveedor);
    if (!k) throw err(`No hay llave para ${NOMBRES[proveedor]}. Pónla en la vista IA o en la variable ${VAR_LLAVE[proveedor]}.`, 400);
    return k;
  }

  // ---------- Lista viva de modelos
  async modelos(proveedor, cfg = this.config()) {
    if (!PROVEEDORES.includes(proveedor)) throw err('proveedor inválido', 400);
    if (proveedor === 'ollama') {
      const j = await this.pedir(`${this.ollamaUrl}/api/tags`, {}, `Ollama (${this.ollamaUrl})`);
      return (j.models || []).map(m => m.name || m.model).filter(Boolean).sort();
    }
    const k = this.necesitaLlave(proveedor);
    if (proveedor === 'gemini') {
      const out = []; let token = '';
      for (let i = 0; i < 10; i++) {
        const j = await this.pedir(`${this.geminiBase}/v1beta/models?pageSize=1000${token ? '&pageToken=' + encodeURIComponent(token) : ''}`, { headers: { 'x-goog-api-key': k } }, 'Gemini');
        for (const m of j.models || []) if ((m.supportedGenerationMethods || []).includes('generateContent')) out.push(String(m.name || '').replace(/^models\//, ''));
        token = j.nextPageToken; if (!token) break;
      }
      return out.filter(Boolean).sort();
    }
    if (proveedor === 'openai') {
      const base = proveedor === cfg.proveedor ? cfg.base_url : OPENAI_BASE;
      const j = await this.pedir(`${base}/models`, { headers: { Authorization: `Bearer ${k}` } }, `OpenAI compatible (${base})`);
      return (j.data || []).map(m => m.id).filter(Boolean).sort();
    }
    // anthropic
    const out = []; let despues = '';
    for (let i = 0; i < 10; i++) {
      const j = await this.pedir(`${this.anthropicBase}/v1/models?limit=1000${despues ? '&after_id=' + encodeURIComponent(despues) : ''}`, { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01' } }, 'Anthropic');
      for (const m of j.data || []) out.push(m.id);
      if (!j.has_more || !j.last_id) break;
      despues = j.last_id;
    }
    return out.filter(Boolean).sort();
  }

  // ---------- Chat: { sistema, mensajes: [{role:'user'|'assistant', content}] } -> texto
  async chat({ sistema, mensajes }) {
    const cfg = this.config();
    const { proveedor, modelo } = cfg;
    if (!modelo) throw err(`Escoge un modelo de ${NOMBRES[proveedor]} en la vista IA (la lista viva) y dale Guardar.`, 400);
    const msgs = alternar(mensajes);
    if (proveedor === 'ollama') {
      let r;
      try {
        r = await fetch(`${this.ollamaUrl}/api/chat`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: modelo, stream: false, messages: [{ role: 'system', content: sistema }, ...msgs] }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        throw err(`La IA local no contestó (${e.cause?.code || e.message}). Revisa que Ollama esté corriendo en ${this.ollamaUrl} con el modelo ${modelo}.`, 503);
      }
      if (!r.ok) throw err(`Ollama respondió ${r.status}. Revisa que el modelo ${modelo} esté bajado (ollama pull ${modelo}).`, 502);
      const j = await r.json();
      return { texto: j.message?.content || '', ...cfg };
    }
    const k = this.necesitaLlave(proveedor);
    if (proveedor === 'gemini') {
      const j = await this.pedir(`${this.geminiBase}/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sistema }] },
          contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        }),
      }, 'Gemini');
      const partes = j.candidates?.[0]?.content?.parts || [];
      const texto = partes.map(p => p.text || '').join('');
      if (!texto && j.promptFeedback?.blockReason) throw err(`Gemini bloqueó la respuesta (${j.promptFeedback.blockReason}).`, 502);
      return { texto, ...cfg };
    }
    if (proveedor === 'openai') {
      const j = await this.pedir(`${cfg.base_url}/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model: modelo, messages: [{ role: 'system', content: sistema }, ...msgs] }),
      }, `OpenAI compatible (${cfg.base_url})`);
      return { texto: String(j.choices?.[0]?.message?.content ?? ''), ...cfg };
    }
    const j = await this.pedir(`${this.anthropicBase}/v1/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelo, max_tokens: 4096, system: sistema, messages: msgs }),
    }, 'Anthropic');
    return { texto: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), ...cfg };
  }
}

function escribirAtomico(archivo, texto, modo) {
  const tmp = archivo + '.tmp';
  fs.writeFileSync(tmp, texto, modo ? { mode: modo } : undefined);
  if (modo) { try { fs.chmodSync(tmp, modo); } catch { /* Windows: no aplica */ } }
  fs.renameSync(tmp, archivo);
}

module.exports = { IA, PROVEEDORES, NOMBRES, VAR_LLAVE, esHostLocal, alternar };
