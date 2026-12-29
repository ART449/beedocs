// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Árbol de tiempo: qué nació primero, qué salió de ahí y cómo se fue colgando lo demás.
// El tiempo corre de izquierda a derecha; cada página va en su renglón, debajo de la que le dio origen.
'use strict';
(function (global) {
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIA = 86400000;
  const FILA = 34, CABEZA = 30, MARGEN = 18, COLA = 300;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ms = dia => Date.parse(dia + 'T00:00:00Z');

  // '2026-04-03' -> '3 abr 2026'
  function fechaCorta(dia) {
    const m = String(dia || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${+m[3]} ${MESES[+m[2] - 1]} ${m[1]}` : 'sin fecha';
  }

  // Tiempo de calendario entre dos días, en palabras: '8 meses y 26 días'.
  function duracion(desde, hasta) {
    const a = String(desde || '').match(/^(\d{4})-(\d{2})-(\d{2})/), b = String(hasta || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!a || !b || desde > hasta) return '0 días';
    let anios = +b[1] - +a[1], meses = +b[2] - +a[2], dias = +b[3] - +a[3];
    if (dias < 0) {
      // El mes anterior puede ser más corto que el día de arranque (31 ene -> 1 mar): se cuenta desde su último día.
      const previo = new Date(Date.UTC(+b[1], +b[2] - 1, 0)).getUTCDate();
      meses--; dias = previo - Math.min(+a[3], previo) + +b[3];
    }
    if (meses < 0) { anios--; meses += 12; }
    const partes = [[anios, 'año', 'años'], [meses, 'mes', 'meses'], [dias, 'día', 'días']].filter(([n]) => n).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
    if (!partes.length) return '0 días';
    return partes.length === 1 ? partes[0] : partes.slice(0, -1).join(', ') + ' y ' + partes[partes.length - 1];
  }

  // Qué ramas arrancan abiertas: con pocas páginas, todas; con muchas, solo el primer piso de cada familia.
  function abiertosDeInicio(datos) {
    const nodos = datos.nodos || [];
    return new Set(nodos.filter(n => n.hijos.length && (nodos.length <= 80 || n.nivel === 0)).map(n => n.id));
  }

  /**
   * Acomoda el árbol en renglones y columnas. Puro: no toca el DOM.
   * datos: lo que devuelve /api/genealogia. abiertos: Set de ids con sus hijos a la vista.
   * Devuelve { ancho, alto, meses:[{x,etiqueta}], filas:[{id,x,y,nodo,...}], lineas:[{d,sugerido}] }.
   */
  function disponer(datos, abiertos, { ancho = 900, sueltasAbiertas = false } = {}) {
    const porId = new Map((datos.nodos || []).map(n => [n.id, n]));
    const conFecha = (datos.nodos || []).filter(n => n.nacio);
    const primer = conFecha.length ? conFecha.reduce((m, n) => (n.nacio < m ? n.nacio : m), conFecha[0].nacio) : '';
    const ultimo = conFecha.length ? conFecha.reduce((m, n) => (n.nacio > m ? n.nacio : m), conFecha[0].nacio) : '';
    // El eje empieza el día 1 del primer mes y acaba el último día del último mes; nunca mide menos de un mes.
    const t0 = primer ? Date.UTC(+primer.slice(0, 4), +primer.slice(5, 7) - 1, 1) : 0;
    const t1 = ultimo ? Date.UTC(+ultimo.slice(0, 4), +ultimo.slice(5, 7), 0) : 0;
    const dias = Math.max(28, Math.round((t1 - t0) / DIA));
    const libre = Math.max(240, ancho - MARGEN - COLA);
    const pxDia = Math.min(16, Math.max(1.4, libre / dias));
    const xDe = n => MARGEN + (n.nacio ? Math.round(((ms(n.nacio) - t0) / DIA) * pxDia) : 0);

    const meses = [];
    if (primer) {
      const cada = Math.max(1, Math.ceil(64 / (pxDia * 30.4)));
      let anio = +primer.slice(0, 4), mes = +primer.slice(5, 7) - 1, i = 0;
      for (;;) {
        const t = Date.UTC(anio, mes, 1);
        if (t > t1) break;
        meses.push({ x: MARGEN + Math.round(((t - t0) / DIA) * pxDia), etiqueta: i % cada === 0 ? `${MESES[mes]} ${anio}` : '' });
        mes++; i++; if (mes > 11) { mes = 0; anio++; }
      }
    }

    const filas = [], lineas = [];
    const poner = (n, padre) => {
      const fila = { id: n.id, nodo: n, x: xDe(n), y: CABEZA + filas.length * FILA + FILA / 2, abierto: abiertos.has(n.id) };
      filas.push(fila);
      if (padre) lineas.push({ d: `M${padre.x} ${padre.y + 7}V${fila.y}H${fila.x - 7}`, sugerido: !!n.sugerido, tipo: n.tipo || '', de: padre.id, a: n.id });
      if (fila.abierto) n.hijos.forEach(h => porId.has(h) && poner(porId.get(h), fila));
    };
    (datos.familias || []).forEach(id => porId.has(id) && poner(porId.get(id), null));

    const sueltas = (datos.sueltas || []).map(id => porId.get(id)).filter(Boolean);
    let grupoSueltas = null;
    if (sueltas.length) {
      grupoSueltas = { y: CABEZA + filas.length * FILA + FILA / 2, cuantas: sueltas.length, abierto: sueltasAbiertas };
      filas.push({ id: '', grupo: 'sueltas', x: MARGEN, y: grupoSueltas.y, abierto: sueltasAbiertas, cuantas: sueltas.length });
      if (sueltasAbiertas) sueltas.forEach(n => filas.push({ id: n.id, nodo: n, x: xDe(n), y: CABEZA + filas.length * FILA + FILA / 2, abierto: false, suelta: true }));
    }

    const maxX = filas.reduce((m, f) => Math.max(m, f.x), MARGEN);
    return {
      ancho: Math.max(ancho, Math.max(maxX, MARGEN + Math.round(dias * pxDia)) + COLA),
      alto: CABEZA + filas.length * FILA + 12,
      meses, filas, lineas, grupoSueltas, pxDia,
    };
  }

  // Lo que se lee arriba, en palabras. Los números salen del cálculo, no se inventan.
  function resumenEnPalabras(r, hoy) {
    if (!r || !r.paginas) return 'Todavía no hay páginas.';
    const frases = [];
    if (r.primera) {
      frases.push(`Lo primero que nació fue ${r.primera.icono ? r.primera.icono + ' ' : ''}«${r.primera.titulo}», el ${fechaCorta(r.primera.nacio)}${r.primera.aprox ? ' (fecha aproximada)' : ''}.`);
      frases.push(`Llevas ${duracion(r.primera.nacio, hoy)} construyendo.`);
    }
    const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    frases.push(`Hay ${pl(r.paginas, 'página', 'páginas')}: ${pl(r.familias, 'familia', 'familias')} y ${pl(r.sueltas, 'suelta', 'sueltas')}.`);
    const origenes = [
      r.dichos && pl(r.dichos, 'lo dijiste tú', 'los dijiste tú'),
      r.heredados && pl(r.heredados, 'viene de la mudanza', 'vienen de la mudanza'),
      r.sugeridos && pl(r.sugeridos, 'es sugerido por los enlaces', 'son sugeridos por los enlaces'),
    ].filter(Boolean);
    if (origenes.length) frases.push(`De los orígenes, ${origenes.length === 1 ? origenes[0] : origenes.slice(0, -1).join(', ') + ' y ' + origenes[origenes.length - 1]}.`);
    if (r.aproximadas) frases.push(`${pl(r.aproximadas, 'fecha es aproximada', 'fechas son aproximadas')} (sale del archivo).`);
    if (r.sinFecha) frases.push(`${pl(r.sinFecha, 'página no trae fecha', 'páginas no traen fecha')}.`);
    return frases.join(' ');
  }

  function montar(seccion, abrirPagina) {
    const doc = seccion.ownerDocument;
    const $ = s => seccion.querySelector(s);
    const lienzo = $('#arbol-lienzo'), resumen = $('#arbol-resumen'), avisos = $('#arbol-avisos');
    let datos = null, abiertos = new Set(), sueltasAbiertas = false;

    function pintar() {
      if (!datos) return;
      const d = disponer(datos, abiertos, { ancho: Math.max(320, lienzo.clientWidth - 2), sueltasAbiertas });
      const meses = d.meses.map(m => `<span style="left:${m.x}px">${esc(m.etiqueta)}</span>`).join('');
      const rejilla = d.meses.map(m => `<line x1="${m.x}" y1="0" x2="${m.x}" y2="${d.alto}"/>`).join('');
      const lineas = d.lineas.map(l => `<path d="${l.d}"${l.tipo && l.tipo !== 'dicho' ? ` class="${l.tipo}"` : ''}/>`).join('');
      const filas = d.filas.map(f => {
        if (f.grupo) {
          return `<div class="arbol-fila arbol-grupo" style="left:${f.x - 9}px;top:${f.y - FILA / 2}px"><button type="button" class="arbol-rama" data-sueltas aria-expanded="${f.abierto}">${f.abierto ? '▾' : '▸'} ${f.cuantas} ${f.cuantas === 1 ? 'página suelta' : 'páginas sueltas'}</button><span class="arbol-fecha">no salieron de otra ni dieron otra</span></div>`;
        }
        const n = f.nodo;
        const rama = n.hijos.length
          ? `<button type="button" class="arbol-rama" data-rama="${esc(n.id)}" aria-expanded="${f.abierto}" aria-label="${f.abierto ? 'Cerrar' : 'Abrir'} lo que salió de ${esc(n.titulo)}">${f.abierto ? '▾' : '▸'} ${n.descendientes}</button>`
          : '';
        const origen = { dicho: 'origen dicho por ti', heredado: 'origen heredado de la mudanza', sugerido: 'origen sugerido por los enlaces' }[n.tipo] || 'no salió de otra página';
        return `<div class="arbol-fila${n.aprox ? ' aprox' : ''}${f.suelta ? ' suelta' : ''}" style="left:${f.x - 9}px;top:${f.y - FILA / 2}px">`
          + `<i class="arbol-punto" aria-hidden="true"></i>`
          + `<a href="#/p/${encodeURIComponent(n.id)}" data-slug="${esc(n.id)}" title="${esc(fechaCorta(n.nacio))}${n.aprox ? ' (aproximada)' : ''} · ${origen}">${esc(n.icono || '📄')} ${esc(n.titulo)}</a>`
          + `<span class="arbol-fecha">${n.aprox ? '≈ ' : ''}${esc(fechaCorta(n.nacio))}</span>${rama}</div>`;
      }).join('');
      const arriba = lienzo.scrollTop, lado = lienzo.scrollLeft;
      lienzo.innerHTML = `<div class="arbol-meses" style="width:${d.ancho}px">${meses}</div>`
        + `<div class="arbol-cuerpo" style="width:${d.ancho}px;height:${d.alto}px">`
        + `<svg width="${d.ancho}" height="${d.alto}" aria-hidden="true"><g class="rejilla">${rejilla}</g><g class="lineas">${lineas}</g></svg>${filas}</div>`;
      lienzo.scrollTop = arriba; lienzo.scrollLeft = lado;
    }

    lienzo.addEventListener('click', e => {
      const rama = e.target.closest('[data-rama]');
      if (rama) { const id = rama.dataset.rama; abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); pintar(); lienzo.querySelector(`[data-rama="${CSS.escape(id)}"]`)?.focus(); return; }
      if (e.target.closest('[data-sueltas]')) { sueltasAbiertas = !sueltasAbiertas; pintar(); lienzo.querySelector('[data-sueltas]')?.focus(); return; }
      const a = e.target.closest('a[data-slug]');
      if (a && abrirPagina) { e.preventDefault(); abrirPagina(a.dataset.slug); }
    });
    let espera;
    global.addEventListener?.('resize', () => { clearTimeout(espera); espera = setTimeout(() => { if (!seccion.hidden) pintar(); }, 120); });

    return {
      mostrar(nuevos) {
        datos = nuevos;
        abiertos = abiertosDeInicio(datos);
        sueltasAbiertas = (datos.sueltas || []).length <= 12;
        resumen.textContent = resumenEnPalabras(datos.resumen, new Date().toISOString().slice(0, 10));
        avisos.hidden = !(datos.avisos || []).length;
        avisos.innerHTML = (datos.avisos || []).map(a => `<li>${esc(a.pagina)}: ${esc(a.aviso)}</li>`).join('');
        pintar();
      },
      abrirTodo() { if (!datos) return; abiertos = new Set(datos.nodos.filter(n => n.hijos.length).map(n => n.id)); sueltasAbiertas = true; pintar(); },
      cerrarTodo() { abiertos = new Set(); sueltasAbiertas = false; pintar(); },
    };
  }

  const api = { disponer, duracion, fechaCorta, abiertosDeInicio, resumenEnPalabras, montar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.BeeArbol = api;
})(globalThis);
