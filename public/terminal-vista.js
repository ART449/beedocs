// © 2026 iArtLabs / Javier Arturo Torres Casillas — presentación de Terminal.
// Interpreta los códigos ANSI de la salida (colores, negritas, \r de barras de
// progreso, borrado de línea) en vez de mostrarlos crudos. Todo el texto entra
// con textContent: nunca se interpreta HTML de la salida.
(function () {
  'use strict';
  const etiquetas = {
    consulta: 'Consultando', apagada: 'Apagada', lista: 'Lista', preparando: 'Iniciando',
    'en-curso': 'Corriendo', completa: 'Completada', fallo: 'Error', cortada: 'Sin cierre confirmado',
  };

  const ESC = '\x1b';
  const MAX_PENDIENTE = 4096; // un código partido más largo que esto se descarta
  const FONDO = '#121116';
  const TEXTO = '#f5ebd8';
  // 16 colores básicos afinados para el fondo oscuro de la cabina.
  const PALETA = [
    '#3b3646', '#ff8b7b', '#a5edb3', '#ffd478', '#8fb8ff', '#cdb5ff', '#7fe0e0', '#e8e0d2',
    '#7d7590', '#ffb3a8', '#c8ffd2', '#ffe3a9', '#b9d3ff', '#e2d3ff', '#b0f3f3', '#ffffff',
  ];
  const AVISO_PANTALLA = '\n[Este programa usa pantalla completa: aquí se ve aproximado y no recibe tu teclado. '
    + 'Para manejarlo, ábrelo en tu terminal de Windows.]\n';

  const ESTILO_BASE = Object.freeze({
    fg: null, bg: null, negrita: false, tenue: false, cursiva: false,
    subrayado: false, tachado: false, inverso: false,
  });

  function hex2(n) { return Math.max(0, Math.min(255, n | 0)).toString(16).padStart(2, '0'); }

  function color256(n) {
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    if (n < 16) return PALETA[n];
    if (n >= 232) { const g = 8 + (n - 232) * 10; return '#' + hex2(g) + hex2(g) + hex2(g); }
    const i = n - 16;
    const nivel = v => (v === 0 ? 0 : 55 + v * 40);
    return '#' + hex2(nivel(Math.floor(i / 36))) + hex2(nivel(Math.floor(i / 6) % 6)) + hex2(nivel(i % 6));
  }

  // Lee un color extendido (38/48) desde la posición i. Acepta ; y : como separador.
  function colorExtendido(nums, i) {
    const modo = nums[i + 1];
    if (modo === 5) return { color: color256(nums[i + 2]), salto: 2 };
    if (modo === 2) {
      const [r, g, b] = [nums[i + 2], nums[i + 3], nums[i + 4]];
      const ok = [r, g, b].every(v => Number.isInteger(v));
      return { color: ok ? '#' + hex2(r) + hex2(g) + hex2(b) : null, salto: 4 };
    }
    return { color: null, salto: 0 };
  }

  // Devuelve un estilo nuevo; nunca muta el anterior.
  function aplicarSgr(estado, params) {
    const nums = params.length ? params.flatMap(p => String(p).split(':')).map(p => (p === '' ? 0 : Number(p))) : [0];
    let e = { ...estado };
    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      if (n === 0) e = { ...ESTILO_BASE };
      else if (n === 1) e.negrita = true;
      else if (n === 2) e.tenue = true;
      else if (n === 3) e.cursiva = true;
      else if (n === 4) e.subrayado = true;
      else if (n === 7) e.inverso = true;
      else if (n === 9) e.tachado = true;
      else if (n === 22) { e.negrita = false; e.tenue = false; }
      else if (n === 23) e.cursiva = false;
      else if (n === 24) e.subrayado = false;
      else if (n === 27) e.inverso = false;
      else if (n === 29) e.tachado = false;
      else if (n >= 30 && n <= 37) e.fg = PALETA[n - 30];
      else if (n >= 90 && n <= 97) e.fg = PALETA[n - 90 + 8];
      else if (n >= 40 && n <= 47) e.bg = PALETA[n - 40];
      else if (n >= 100 && n <= 107) e.bg = PALETA[n - 100 + 8];
      else if (n === 39) e.fg = null;
      else if (n === 49) e.bg = null;
      else if (n === 38 || n === 48) {
        const { color, salto } = colorExtendido(nums, i);
        if (color) e[n === 38 ? 'fg' : 'bg'] = color;
        i += salto;
      }
    }
    return Object.freeze(e);
  }

  function estiloCss(e) {
    let fg = e.fg, bg = e.bg;
    if (e.inverso) { fg = e.bg || FONDO; bg = e.fg || TEXTO; }
    const css = [];
    if (fg) css.push('color:' + fg);
    if (bg) css.push('background-color:' + bg);
    if (e.negrita) css.push('font-weight:700');
    if (e.tenue) css.push('opacity:.68');
    if (e.cursiva) css.push('font-style:italic');
    const deco = [e.subrayado && 'underline', e.tachado && 'line-through'].filter(Boolean);
    if (deco.length) css.push('text-decoration:' + deco.join(' '));
    return css.join(';');
  }

  // Convierte texto crudo en fichas. Guarda lo que quede a medias para el siguiente trozo.
  function crearAnalizador() {
    let pendiente = '';
    return {
      alimentar(trozo) {
        const s = pendiente + String(trozo);
        pendiente = '';
        const fichas = [];
        let texto = '';
        const soltarTexto = () => { if (texto) { fichas.push({ tipo: 'texto', s: texto }); texto = ''; } };
        let i = 0;
        while (i < s.length) {
          const c = s[i];
          if (c === ESC) {
            const fin = leerEscape(s, i);
            if (fin === -1) { // incompleto: esperar al siguiente trozo
              soltarTexto();
              const resto = s.slice(i);
              pendiente = resto.length <= MAX_PENDIENTE ? resto : '';
              return fichas;
            }
            soltarTexto();
            const ficha = fichaDeEscape(s.slice(i, fin));
            if (ficha) fichas.push(ficha);
            i = fin;
            continue;
          }
          if (c === '\n') { soltarTexto(); fichas.push({ tipo: 'lf' }); }
          else if (c === '\r') { soltarTexto(); fichas.push({ tipo: 'cr' }); }
          else if (c === '\t' || c >= ' ') { if (c !== '\x7f') texto += c; }
          // el resto de controles (BEL, backspace, etc.) se descarta
          i++;
        }
        soltarTexto();
        return fichas;
      },
      reiniciar() { pendiente = ''; },
    };
  }

  // Índice justo después del escape que empieza en i, o -1 si falta texto.
  function leerEscape(s, i) {
    if (i + 1 >= s.length) return -1;
    const t = s[i + 1];
    if (t === '[') {
      for (let j = i + 2; j < s.length; j++) {
        const k = s.charCodeAt(j);
        if (k >= 0x40 && k <= 0x7e) return j + 1;
        if (k < 0x20) return j; // corrupto: cortar aquí
      }
      return -1;
    }
    if (t === ']' || t === 'P' || t === 'X' || t === '^' || t === '_') {
      for (let j = i + 2; j < s.length; j++) {
        if (s[j] === '\x07' && t === ']') return j + 1;
        if (s[j] === ESC) { if (j + 1 >= s.length) return -1; if (s[j + 1] === '\\') return j + 2; }
      }
      return -1;
    }
    if ('()*+-./#%'.includes(t)) return i + 2 < s.length ? i + 3 : -1;
    return i + 2;
  }

  function fichaDeEscape(seq) {
    if (seq[1] !== '[') return null; // OSC, DCS, juegos de caracteres: se descartan
    const m = /^\x1b\[([<=>?]?)([0-9;:]*)[ -\/]*([@-~])$/.exec(seq);
    if (!m) return null;
    return { tipo: 'csi', priv: m[1], params: m[2] === '' ? [] : m[2].split(';'), fin: m[3] };
  }

  function montar(doc) {
    const panel = doc.getElementById('vista-terminal');
    const insignia = doc.getElementById('term-insignia');
    const detalle = doc.getElementById('term-estado');
    const salida = doc.getElementById('term-salida');
    const vacia = doc.getElementById('term-vacia');
    const ajuste = doc.getElementById('term-ajuste');
    const final = doc.getElementById('term-final');

    const alFinal = () => salida.scrollTop + salida.clientHeight >= salida.scrollHeight - 24;
    function bajar() { salida.scrollTop = salida.scrollHeight; }
    ajuste.addEventListener('click', () => {
      const pegado = alFinal();
      const ajustada = salida.classList.toggle('term-ajustada');
      ajuste.setAttribute('aria-pressed', String(ajustada));
      if (pegado) bajar();
    });
    final.addEventListener('click', () => { bajar(); salida.focus({ preventScroll: true }); });

    // Estado del intérprete. Cada flujo (stdout / err / cmd…) tiene su analizador
    // para que un código partido en stdout no se mezcle con stderr.
    let estilo = ESTILO_BASE;
    let linea = [];          // fragmentos de la línea en curso
    let reescribir = false;  // hubo \r: el siguiente texto reemplaza la línea
    let avisado = false;
    let analizadores = new Map();

    function analizadorDe(clase) {
      const clave = clase || '';
      if (!analizadores.has(clave)) analizadores.set(clave, crearAnalizador());
      return analizadores.get(clave);
    }

    function quitar(n) {
      if (typeof n.remove === 'function') n.remove();
      else if (typeof salida.removeChild === 'function') salida.removeChild(n);
    }

    function borrarLinea() { linea.forEach(quitar); linea = []; reescribir = false; }

    function pintar(s, clase) {
      const css = estiloCss(estilo);
      const clave = (clase || '') + '|' + css;
      const ultimo = linea[linea.length - 1];
      if (ultimo && ultimo.claveEstilo === clave) { ultimo.textContent += s; return; }
      const fragmento = doc.createElement('span');
      if (clase) fragmento.className = clase;
      if (css) fragmento.style.cssText = css;
      fragmento.claveEstilo = clave;
      fragmento.textContent = s;
      salida.appendChild(fragmento);
      linea.push(fragmento);
    }

    function aplicarCsi(f, clase) {
      const n0 = f.params.length ? Number(f.params[0]) || 0 : 0;
      if (f.priv === '?' && (f.fin === 'h' || f.fin === 'l')) {
        const pantalla = f.params.some(p => p === '1049' || p === '1047' || p === '47');
        if (pantalla && f.fin === 'h' && !avisado) {
          avisado = true;
          const previo = estilo; estilo = ESTILO_BASE;
          pintar(AVISO_PANTALLA, 'err'); linea = [];
          estilo = previo;
        }
        return;
      }
      if (f.priv) return;
      if (f.fin === 'm') estilo = aplicarSgr(estilo, f.params);
      else if (f.fin === 'K') { if (reescribir || n0 === 1 || n0 === 2) borrarLinea(); }
      else if (f.fin === 'G' && n0 <= 1) reescribir = true; // volver a la columna 1
      else if (f.fin === 'J' && (n0 === 2 || n0 === 3)) { salida.textContent = ''; linea = []; reescribir = false; }
      // movimientos de cursor (A, B, C, D, H, F…) no se pueden reproducir en un flujo: se ignoran
      void clase;
    }

    return {
      estado(clave, texto) {
        if (!Object.hasOwn(etiquetas, clave)) return;
        panel.dataset.estado = clave;
        insignia.textContent = etiquetas[clave];
        if (texto !== undefined) detalle.textContent = texto;
      },
      escribir(texto, clase) {
        if (texto == null || texto === '') return;
        const pegado = alFinal();
        let pinto = false;
        for (const f of analizadorDe(clase).alimentar(texto)) {
          if (f.tipo === 'texto') { if (reescribir) borrarLinea(); pintar(f.s, clase); pinto = true; }
          else if (f.tipo === 'lf') { reescribir = false; pintar('\n', clase); linea = []; pinto = true; }
          else if (f.tipo === 'cr') reescribir = true;
          else if (f.tipo === 'csi') aplicarCsi(f, clase);
        }
        if (pinto) vacia.hidden = true;
        if (pegado) bajar();
      },
      limpiar() {
        salida.textContent = '';
        vacia.hidden = false;
        estilo = ESTILO_BASE; linea = []; reescribir = false; avisado = false;
        analizadores = new Map();
      },
    };
  }

  const api = { montar, crearAnalizador, aplicarSgr, estiloCss, color256 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BeeTerminalVista = api;
}());
