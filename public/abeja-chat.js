// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs · the bee is the hive's floating chat. Click it on any view: it knows which page you
// are on, answers right there with the same AI as «Preguntar a la IA», and can relay your
// message to the hive (INBEEBOX) when this BeeDocs is connected to it.
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { raiz.BeeAbejaChat = api; if (raiz.document) api.montar(raiz); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // '#/p/mi-pagina' -> 'mi-pagina'; any other view -> null.
  function slugDe(hash) {
    const m = String(hash || '').match(/^#\/p\/([a-z0-9-]+)/);
    return m ? m[1] : null;
  }

  // 'ver [[byflow]] y [[colmena|La Colmena]]' -> pieces of text and links, in order.
  function trozos(texto) {
    const out = []; const re = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g; let i = 0, m;
    const s = String(texto || '');
    while ((m = re.exec(s))) {
      if (m.index > i) out.push({ texto: s.slice(i, m.index) });
      out.push({ slug: m[1], texto: m[2] || m[1] });
      i = m.index + m[0].length;
    }
    if (i < s.length) out.push({ texto: s.slice(i) });
    return out;
  }

  function montar(w) {
    const d = w.document;
    const caja = d.querySelector('.bee-companion');
    if (!caja) return null;
    const img = caja.querySelector('img');

    const panel = d.createElement('section');
    panel.className = 'abeja-chat'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Chat con la abeja');
    panel.innerHTML = `
      <header><b>🐝 La abeja</b><span class="abeja-viendo"></span><button type="button" class="abeja-cerrar" aria-label="Cerrar el chat">✕</button></header>
      <div class="abeja-log" aria-live="polite"></div>
      <form class="abeja-form">
        <div class="abeja-destino" role="radiogroup" aria-label="A quién le escribes" hidden>
          <label><input type="radio" name="abeja-destino" value="ia" checked> A la IA</label>
          <label><input type="radio" name="abeja-destino" value="colmena"> A la Colmena</label>
        </div>
        <textarea rows="2" aria-label="Mensaje para la abeja"></textarea>
        <button type="submit">Enviar</button>
      </form>`;
    d.body.append(panel);
    const $ = s => panel.querySelector(s);
    const log = $('.abeja-log'), caja2 = $('textarea'), destino = $('.abeja-destino');

    const llamar = (metodo, ruta, cuerpo) => w.BeeApi
      ? w.BeeApi(metodo, ruta, cuerpo)
      : w.fetch(ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
        .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; });

    function pintarViendo() {
      const s = slugDe(w.location.hash);
      $('.abeja-viendo').textContent = s ? `Viendo: ${s}` : 'Sin página abierta';
      caja2.placeholder = s ? 'Pregunta sobre esta página…' : 'Pregúntale a tus páginas…';
    }

    function agregar(clase, texto) {
      const el = d.createElement('div'); el.className = 'm ' + clase;
      for (const t of trozos(texto)) {
        if (!t.slug) { el.append(d.createTextNode(t.texto)); continue; }
        const a = d.createElement('a'); a.href = '#/p/' + t.slug; a.textContent = t.texto; el.append(a);
      }
      log.append(el); el.scrollIntoView({ block: 'nearest' });
      return el;
    }

    let conColmena = null; // null = aún no se pregunta
    async function abrir() {
      panel.hidden = false; pintarViendo();
      if (!log.childElementCount) agregar('nota', 'Te veo la página que tengas abierta. Pregunta lo que quieras.');
      if (conColmena === null) {
        conColmena = false;
        try { conColmena = Boolean((await llamar('GET', '/api/salud')).inbeebox); } catch { /* sin salud, sin Colmena */ }
        destino.hidden = !conColmena;
      }
      if (!w.BeeMovil || !w.BeeMovil.es()) caja2.focus();
    }
    function cerrar() { panel.hidden = true; }

    let ocupada = false;
    async function enviar() {
      const texto = caja2.value.trim(); if (!texto || ocupada) return;
      const aColmena = conColmena && panel.querySelector('input[name="abeja-destino"]:checked').value === 'colmena';
      const pagina = slugDe(w.location.hash);
      caja2.value = ''; ocupada = true;
      agregar('yo', texto);
      const espera = agregar('nota', aColmena ? 'Mandando a la Colmena…' : 'Pensando con tus páginas…');
      try {
        if (aColmena) {
          const r = await llamar('POST', '/api/colmena/mensaje', { texto, pagina });
          espera.remove(); agregar('ia', `Enviado a la Colmena, canal #${r.canal}.`);
        } else {
          const r = await llamar('POST', '/api/preguntar', { pregunta: texto, pagina });
          espera.remove(); agregar('ia', r.respuesta);
          const fuentes = (r.fuentes || []).map(s => `[[${s}]]`).join(', ') || 'ninguna';
          agregar('nota', `${r.nube ? '☁ nube' : '🏠 local'} · ${r.proveedor || ''}/${r.modelo || ''} · Fuentes: ${fuentes}`);
        }
      } catch (e) {
        espera.remove(); agregar('error', e.message || 'No se pudo.');
      } finally { ocupada = false; }
    }

    // In the AI view the bee is docked next to the full chat: there it stays a mascot.
    img.setAttribute('role', 'button'); img.tabIndex = 0; img.title = 'Hablar con la abeja';
    const alternar = () => { if (caja.classList.contains('docked')) return; panel.hidden ? abrir() : cerrar(); };
    img.addEventListener('click', alternar);
    img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
    $('.abeja-cerrar').addEventListener('click', cerrar);
    $('.abeja-form').addEventListener('submit', e => { e.preventDefault(); enviar(); });
    caja2.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !(w.BeeMovil && w.BeeMovil.es())) { e.preventDefault(); enviar(); }
    });
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) cerrar(); });
    w.addEventListener('hashchange', pintarViendo);
    return { abrir, cerrar, panel };
  }

  return { slugDe, trozos, montar };
});
