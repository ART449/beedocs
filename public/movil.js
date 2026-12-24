// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — pantalla chica: barra para el pulgar, menú en hoja, barra del bloque y teclado.
// Se engancha a lo que ya existe (#lateral, #nueva, #busqueda, #bloques) y a window.BeeEditor.
// En pantalla grande no hace nada visible: los estilos viven en movil.css.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const raiz = document.documentElement;
  const mq = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)'); // igual que en movil.css
  window.BeeMovil = { es: () => mq.matches, mq };

  // ---------- Barra de abajo (de lado: riel a la izquierda)
  const barra = document.createElement('nav');
  barra.id = 'barra-movil'; barra.setAttribute('aria-label', 'Navegación');
  barra.innerHTML = `<button type="button" data-m="menu" aria-expanded="false" aria-controls="lateral"><i>☰</i>Menú</button>
    <button type="button" data-m="buscar"><i>🔍</i>Buscar</button>
    <button type="button" data-m="nueva"><i>＋</i>Nueva</button>
    <button type="button" data-m="agenda"><i>📅</i>Agenda<b class="badge" id="badge-movil" hidden></b></button>
    <span class="bm-ia"><button type="button" data-m="ia"><i>🐝</i>IA</button><span id="beeBarra"></span></span>`;
  const fondo = document.createElement('div'); fondo.id = 'fondo-menu';
  document.body.append(fondo, barra);
  const cerrarX = Object.assign(document.createElement('button'), { type: 'button', id: 'cerrar-menu', textContent: '✕' });
  cerrarX.setAttribute('aria-label', 'Cerrar menú');
  $('#lateral .marca').append(cerrarX);

  // El menú deja una entrada en el historial: el botón Atrás del cel lo cierra en vez de salirse de la página.
  const abierto = () => raiz.classList.contains('menu-abierto');
  function pintarMenu(si) {
    raiz.classList.toggle('menu-abierto', si);
    $('#principal').inert = si;
    barra.querySelector('[data-m="menu"]').setAttribute('aria-expanded', String(si));
  }
  function abrirMenu(buscar) {
    if (!abierto()) { history.pushState({ beeMenu: 1 }, ''); pintarMenu(true); }
    if (buscar) $('#busqueda').focus();
  }
  function cerrarMenu() {
    if (!abierto()) return;
    pintarMenu(false);
    if (history.state?.beeMenu) history.back();
  }
  addEventListener('popstate', e => {
    if (e.state?.beeMenu) { if (!abierto()) history.back(); } // de regreso: brinca la entrada del menú ya cerrado
    else pintarMenu(false);
  });
  addEventListener('hashchange', () => {
    pintarMenu(false);
    document.querySelectorAll('dialog[open]').forEach(d => d.close(''));
    marcar();
  });
  fondo.addEventListener('click', cerrarMenu);
  cerrarX.addEventListener('click', cerrarMenu);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMenu(); });
  // Tocar la página en la que ya estás no cambia la dirección: ciérralo igual.
  $('#lateral').addEventListener('click', e => { if (e.target.closest('[data-slug], [data-vista], #resultados a')) setTimeout(cerrarMenu, 60); });
  const AYUDA_BUSCAR = $('#busqueda').placeholder;
  const textos = () => { $('#busqueda').placeholder = mq.matches ? 'Buscar páginas…' : AYUDA_BUSCAR; };
  textos();
  // Grafo: al elegir un resultado se quitan la lista y el teclado, para que se vea el mapa.
  const soltarBusqueda = () => { if (mq.matches && !$('#grafo-abrir').disabled) { $('#grafo-resultados').hidden = true; $('#grafo-buscar').blur(); } };
  $('#grafo-resultados').addEventListener('click', soltarBusqueda);
  $('#grafo-form').addEventListener('submit', () => setTimeout(soltarBusqueda, 0));
  mq.addEventListener('change', () => { if (!mq.matches) cerrarMenu(); textos(); medir(); });

  barra.addEventListener('click', e => {
    const m = e.target.closest('button')?.dataset.m; if (!m) return;
    if (m === 'menu') return abierto() ? cerrarMenu() : abrirMenu();
    if (m === 'buscar') return abrirMenu(true);
    if (m === 'nueva') return $('#nueva').click();
    if (location.hash === '#/' + m) return cerrarMenu();
    location.hash = '#/' + m;
  });
  function marcar() {
    barra.querySelectorAll('button').forEach(b => b.classList.toggle('activa', location.hash === '#/' + b.dataset.m));
  }
  marcar();

  // El globito de avisos de la agenda también se ve en la barra.
  const globo = $('#badge-agenda');
  const copiarGlobo = () => { const g = $('#badge-movil'); g.hidden = globo.hidden; g.textContent = globo.textContent; };
  new MutationObserver(copiarGlobo).observe(globo, { attributes: true, childList: true });

  // ---------- Barra del bloque: lo que en compu haces arrastrando o con el teclado
  const herr = document.createElement('div');
  herr.id = 'barra-bloque'; herr.setAttribute('role', 'toolbar'); herr.setAttribute('aria-label', 'Bloque');
  herr.innerHTML = `<button type="button" data-b="mas"><i>＋</i>Bloque</button>
    <button type="button" data-b="tipo"><i>Aa</i>Tipo</button>
    <button type="button" data-b="subir"><i>↑</i>Subir</button>
    <button type="button" data-b="bajar"><i>↓</i>Bajar</button>
    <button type="button" data-b="borrar"><i>🗑</i>Borrar</button>
    <button type="button" data-b="listo"><i>✓</i>Listo</button>`;
  document.body.append(herr);
  let activo = -1;
  function activar(i) {
    activo = i;
    raiz.classList.toggle('editando', i >= 0);
    document.querySelectorAll('#bloques .bloque').forEach(b => b.classList.toggle('activo', Number(b.dataset.i) === i));
    if (i >= 0) herr.querySelector('[data-b="tipo"]').disabled = !window.BeeEditor.esTexto(i);
  }
  const indice = el => Number(el.closest?.('#bloques .bloque')?.dataset.i ?? -1);
  document.addEventListener('focusin', e => { if (!herr.contains(e.target)) activar(indice(e.target)); });
  $('#bloques').addEventListener('click', e => { const i = indice(e.target); if (i >= 0 && !e.target.closest('a, [data-interno]')) activar(i); });
  addEventListener('hashchange', () => activar(-1));
  function listo() { document.activeElement?.blur?.(); activar(-1); }
  herr.addEventListener('mousedown', e => e.preventDefault()); // que no se cierre el teclado
  herr.addEventListener('click', e => {
    const b = e.target.closest('button')?.dataset.b; if (!b || activo < 0) return;
    const ed = window.BeeEditor;
    if (b === 'listo') return listo();
    if (b === 'mas' || b === 'tipo') return ed.menu(activo, b === 'mas' ? 'insertar' : 'cambiar');
    if (b === 'subir' || b === 'bajar') return activar(ed.mover(activo, b === 'subir' ? -1 : 1));
    if (b === 'borrar') { const deshacer = ed.borrar(activo); listo(); window.BeeUI.avisar('Bloque borrado', { boton: 'Deshacer', accion: deshacer }); }
  });

  // ---------- Teclado: --kb es lo que tapa; con teclado se guarda la barra de navegación
  const altoMax = {}; let conTeclado = false, tCierre = null;
  const escribe = () => document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable="true"]');
  function medir() {
    const vv = window.visualViewport; if (!vv) return;
    if (vv.scale > 1.05) return; // zoom con los dedos, no teclado
    const giro = innerWidth > innerHeight ? 'h' : 'v';
    if (!escribe()) altoMax[giro] = vv.height; else altoMax[giro] = Math.max(altoMax[giro] || 0, vv.height);
    raiz.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
    const ahora = Boolean(escribe()) && altoMax[giro] - vv.height > 140;
    clearTimeout(tCierre);
    if (ahora) { conTeclado = true; raiz.classList.add('teclado'); return; }
    // Espera tantito: al repintar un bloque el teclado puede parpadear.
    tCierre = setTimeout(() => {
      raiz.classList.remove('teclado');
      if (conTeclado && mq.matches && activo >= 0) listo(); // cerraron el teclado con Atrás
      conTeclado = false;
    }, 250);
  }
  window.visualViewport?.addEventListener('resize', medir);
  window.visualViewport?.addEventListener('scroll', medir);
  document.addEventListener('focusin', medir);
  document.addEventListener('focusout', () => setTimeout(medir, 0));
  medir();
})();
