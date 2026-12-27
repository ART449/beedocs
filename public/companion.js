// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs · mascota CyberBee × OctoHype (código y animaciones propias de iArtLabs, de Bee-Muse).
// La mascota refleja lo que hace BeeDocs y su IA: saluda, escucha, trabaja, revisa, celebra o avisa error.
// API: BeeCompanion.set(estado) o window.dispatchEvent(new CustomEvent('bee-state', {detail: estado})).
(() => {
  'use strict';
  const NOMBRES = {
    idle: 'En reposo', waving: 'Hola', waiting: 'Te escucho', running: 'Trabajando',
    review: 'Revisando', jumping: 'Listo', failed: 'Algo falló', 'running-left': 'Atrás', 'running-right': 'Adelante',
  };
  const TEMPORALES = { jumping: 3200, failed: 8000, waving: 3200, 'running-left': 1800, 'running-right': 1800 };
  const BASE = '/mascotas/cyberbee-octohype/';

  const caja = document.createElement('aside');
  caja.className = 'bee-companion';
  caja.setAttribute('aria-label', 'CyberBee y OctoHype');
  const img = document.createElement('img');
  img.alt = 'CyberBee y OctoHype'; img.width = 112; img.height = 112;
  const etiqueta = document.createElement('span');
  etiqueta.setAttribute('role', 'status');
  const boton = document.createElement('button');
  boton.type = 'button'; boton.textContent = 'Ocultar';
  boton.setAttribute('aria-label', 'Ocultar mascota');
  caja.append(img, etiqueta, boton);

  let actual = 'idle', regreso = null, pendientes = 0;
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  function set(estado) {
    if (!NOMBRES[estado]) return;
    clearTimeout(regreso);
    actual = estado;
    img.src = BASE + (reducido.matches ? 'still.png' : estado + '.gif');
    etiqueta.textContent = NOMBRES[estado];
    window.dispatchEvent(new CustomEvent('bee-companion-state', { detail: estado }));
    if (TEMPORALES[estado]) regreso = setTimeout(() => set(pendientes > 0 ? 'running' : 'idle'), TEMPORALES[estado]);
  }

  // Muelle: si la vista tiene #beeDock (p.ej. junto al chat de la IA), la mascota se acomoda ahí.
  function acomodar() {
    const muelle = document.getElementById('beeDock');
    const visible = muelle && !muelle.closest('[hidden]');
    // En pantalla chica vive en la barra de abajo, sobre el botón IA: ahí no tapa nada.
    const chica = window.BeeMovil?.es() ? document.getElementById('beeBarra') : null;
    const destino = visible ? muelle : chica || document.body;
    caja.classList.toggle('docked', Boolean(visible));
    caja.classList.toggle('en-barra', !visible && Boolean(chica));
    if (caja.parentElement !== destino) destino.append(caja);
  }

  // Lo que hace BeeDocs mueve a la mascota: llamadas que escriben o piensan.
  const fetchNativo = window.fetch.bind(window);
  window.fetch = async (entrada, opciones = {}) => {
    const url = new URL(typeof entrada === 'string' ? entrada : entrada.url, location.href);
    const metodo = (opciones.method || (typeof entrada === 'object' && entrada.method) || 'GET').toUpperCase();
    const activa = url.origin === location.origin && metodo !== 'GET' && url.pathname.startsWith('/api/');
    if (activa) { pendientes++; set(/recibos|verificar/.test(url.pathname) ? 'review' : 'running'); }
    try {
      const r = await fetchNativo(entrada, opciones);
      if (activa) set(r.ok ? 'jumping' : 'failed');
      return r;
    } catch (e) {
      if (activa) set('failed');
      throw e;
    } finally {
      if (activa) pendientes--;
    }
  };

  window.BeeCompanion = { set, nombre: n => { NOMBRES.waving = n ? `Hola, ${n}` : 'Hola'; if (actual === 'waving') etiqueta.textContent = NOMBRES.waving; } };
  window.addEventListener('bee-state', e => set(e.detail));
  window.addEventListener('hashchange', () => { acomodar(); set('running-right'); });
  reducido.addEventListener('change', () => set(actual));
  document.addEventListener('focusin', e => { if (e.target.matches('textarea, input:not([type=hidden])') && !pendientes) set('waiting'); });
  document.addEventListener('focusout', () => { if (!pendientes) set('idle'); });
  boton.onclick = () => { caja.hidden = true; try { localStorage.setItem('beedocs-mascota-oculta', '1'); } catch { /* sin storage */ } };
  try { caja.hidden = localStorage.getItem('beedocs-mascota-oculta') === '1'; } catch { /* sin storage */ }
  window.BeeCompanion.mostrar = () => { caja.hidden = false; try { localStorage.removeItem('beedocs-mascota-oculta'); } catch { /* sin storage */ } };

  document.body.append(caja);
  new MutationObserver(acomodar).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.BeeMovil?.mq.addEventListener('change', acomodar);
  acomodar();
  set('waving');
})();
