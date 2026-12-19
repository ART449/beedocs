// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — recibos encadenados: cada cambio deja un recibo con hash del contenido
// y el hash del recibo anterior. "El recibo manda, no la nota."
'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

class Recibos {
  constructor(archivo) {
    this.archivo = archivo;
    if (!fs.existsSync(archivo)) fs.writeFileSync(archivo, '');
  }

  todos() {
    return fs.readFileSync(this.archivo, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  }

  ultimo() {
    const t = this.todos();
    return t[t.length - 1] || null;
  }

  emitir({ accion, slug, quien, contenido, detalle }) {
    const previo = this.ultimo();
    const base = {
      n: previo ? previo.n + 1 : 1,
      fecha: new Date().toISOString(),
      accion, slug,
      quien: String(quien || 'anonimo').slice(0, 60),
      hash_contenido: contenido == null ? null : sha(contenido),
      previo: previo ? previo.hash : null,
    };
    // detalle opcional (terminal, config de IA, INBEEBOX). Entra al hash.
    if (detalle && typeof detalle === 'object') base.detalle = detalle;
    const recibo = { ...base, hash: sha(JSON.stringify(base)) };
    fs.appendFileSync(this.archivo, JSON.stringify(recibo) + '\n');
    return recibo;
  }

  // Verifica la cadena completa. Devuelve { ok, total, roto_en }.
  verificar() {
    const t = this.todos();
    let previo = null;
    for (const r of t) {
      const { hash, ...base } = r;
      if (sha(JSON.stringify(base)) !== hash || base.previo !== previo) return { ok: false, total: t.length, roto_en: r.n };
      previo = hash;
    }
    return { ok: true, total: t.length, roto_en: null };
  }

  dePagina(slug) {
    return this.todos().filter(r => r.slug === slug).reverse();
  }
}

module.exports = { Recibos, sha };
