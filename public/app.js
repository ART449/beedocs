// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — interfaz: editor de bloques, propiedades, vista tabla, grafo, recibos, IA (agente), terminal y agenda.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TOKEN_KEY = 'beedocs.token';
  let token = '';
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* sin almacenamiento */ }

  async function api(metodo, ruta, cuerpo) {
    const r = await fetch(ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', 'X-BeeDocs-Quien': 'navegador', ...(token ? { 'X-BeeDocs-Token': token } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    // Compartido sin token: aquí no hay token que pedir, este dispositivo se conecta con el QR.
    if (r.status === 401 && j.acceso === 'qr') throw Object.assign(new Error(j.error), { status: 401 });
    if (r.status === 401) {
      const t = await pedirToken(Boolean(token));
      if (t) { token = t; try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ok */ } return api(metodo, ruta, cuerpo); }
    }
    if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
    return j;
  }


  // Pide el token con un diálogo propio: prompt() no aparece dentro del WebView de Android.
  let tokenPendiente = null;
  function pedirToken(malo = false) {
    if (tokenPendiente) return tokenPendiente;
    const dlg = document.getElementById('token-dialogo');
    document.getElementById('token-malo').hidden = !malo;
    const input = document.getElementById('token-input');
    input.value = '';
    tokenPendiente = new Promise(resolve => {
      const fin = v => { dlg.removeEventListener('close', alCerrar); tokenPendiente = null; resolve(v); };
      const alCerrar = () => fin(dlg.returnValue === 'guardar' ? input.value.trim() : '');
      dlg.addEventListener('close', alCerrar);
      document.getElementById('token-cancelar').onclick = () => dlg.close('');
      dlg.returnValue = '';
      dlg.showModal();
      setTimeout(() => input.focus(), 50);
    });
    return tokenPendiente;
  }

  $('#poner-token').addEventListener('click', async () => {
    const t = await pedirToken(); if (!t) return;
    token = t; try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ok */ }
    $('#poner-token').textContent = '🔑 Cambiar token';
    BeeUI.avisar('Token guardado en este dispositivo');
  });

  // ---------- Inline: **negrita**, *itálica*, `código`, [[enlace]], [texto](https://…)
  function inline(texto) {
    let h = esc(texto);
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    h = h.replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    h = h.replace(/\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g, (m, s, t) => `<a href="#/p/${s}" data-interno="${s}">${t || s}</a>`);
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return h;
  }

  // ---------- Estado
  let pagina = null;     // página abierta
  let bloques = [];      // modelo de bloques
  let timer = null;
  let sucio = false;     // hay cambios sin guardar
  let guardando = null;  // guardado en curso

  const TIPOS_MENU = [
    ['parrafo', 'Texto', 'Párrafo normal'], ['h1', 'Título 1', 'Encabezado grande'], ['h2', 'Título 2', 'Encabezado medio'],
    ['h3', 'Título 3', 'Encabezado chico'], ['vineta', 'Lista', 'Viñetas'], ['numero', 'Lista numerada', '1. 2. 3.'],
    ['tarea', 'Tarea', 'Casilla para palomear'], ['cita', 'Cita', 'Texto resaltado'], ['tabla', 'Tabla', 'Celdas editables'],
    ['codigo', 'Código', 'Bloque de código'], ['widget', 'Bloque Colmena', 'Tarjeta, checklist, estado…'], ['separador', 'Separador', 'Línea divisoria'],
  ];
  const AYUDA = { parrafo: 'Escribe, o "/" para bloques', h1: 'Título 1', h2: 'Título 2', h3: 'Título 3', vineta: 'Lista', numero: 'Lista', tarea: 'Tarea', cita: 'Cita' };

  // ---------- Lista lateral
  async function cargarLista() {
    const paginas = await api('GET', '/api/paginas');
    $('#lista').innerHTML = paginas.map(p => `<li><button data-slug="${esc(p.slug)}" class="${pagina && pagina.slug === p.slug ? 'activa' : ''}">${esc(p.icono || '📄')} ${esc(p.titulo)}</button></li>`).join('');
    return paginas;
  }

  // ---------- Página
  async function abrir(slug) {
    pagina = await api('GET', '/api/paginas/' + slug);
    sucio = false;
    bloques = BeeBloques.aBloques(pagina.cuerpo);
    if (!bloques.length) bloques.push({ tipo: 'parrafo', texto: '' });
    mostrar('pagina');
    $('#icono').value = pagina.icono || '📄';
    $('#titulo').value = pagina.titulo || ''; ajustarTitulo();
    pintarPropiedades();
    pintarBloques();
    pintarRetro();
    $('#guardado').textContent = pagina.recibos?.[0] ? `Último recibo #${pagina.recibos[0].n} · ${pagina.recibos[0].hash.slice(0, 10)}` : '';
    document.querySelectorAll('#lista button').forEach(b => b.classList.toggle('activa', b.dataset.slug === slug));
  }

  const PROPS_FIJAS = ['categoria', 'estado', 'dueno', 'fecha'];
  const OCULTAS = new Set(['slug', 'titulo', 'icono', 'cuerpo', 'creado', 'actualizado', 'retroenlaces', 'recibos']);
  const ETIQUETA_PROP = { categoria: 'Categoría', estado: 'Estado', dueno: 'Dueño', fecha: 'Fecha' };
  const AYUDA_PROP = { dueno: 'sin dueño · ▦ Vista tabla → Completar', fecha: 'AAAA-MM-DD', categoria: 'vacío', estado: 'vacío' };
  function pintarPropiedades() {
    const claves = [...new Set([...PROPS_FIJAS, ...Object.keys(pagina).filter(k => !OCULTAS.has(k))])];
    const resumen = PROPS_FIJAS.map(k => String(pagina[k] ?? '').trim()).filter(Boolean).join(' · ');
    $('#propiedades').innerHTML = `<button type="button" class="props-resumen" id="props-resumen" aria-expanded="${$('#propiedades').classList.contains('abiertas')}"><b>Propiedades</b><span>${esc(resumen || 'vacías')}</span></button>` + claves.map(k => `<label for="prop-${k}">${esc(ETIQUETA_PROP[k] || k)}</label><input id="prop-${k}" data-prop="${esc(k)}" value="${esc(pagina[k] ?? '')}" placeholder="${esc(AYUDA_PROP[k] || 'vacío')}"${String(pagina[k] ?? '').trim() ? '' : ' class="vacia"'}>`).join('')
      + '<button class="agregar-prop" id="agregar-prop">＋ Agregar propiedad</button>';
  }

  function pintarRetro() {
    const r = pagina.retroenlaces || [];
    $('#retro').innerHTML = r.length ? 'Enlazan aquí: ' + r.map(p => `<a data-interno="${esc(p.slug)}">${esc(p.icono || '📄')} ${esc(p.titulo)}</a>`).join('') : '';
  }

  function nodoBloque(b, i) {
    const el = document.createElement('div');
    el.className = 'bloque' + (b.tipo === 'tarea' && b.hecha ? ' hecha' : '');
    el.dataset.tipo = b.tipo; el.dataset.i = i;
    const asa = `<span class="asa" draggable="true" title="Arrastra para mover">⋮⋮</span>`;
    if (b.tipo === 'separador') { el.innerHTML = asa + '<hr>'; return el; }
    if (b.tipo === 'codigo') {
      el.innerHTML = asa + `<textarea class="codigo" spellcheck="false" placeholder="código…">${esc(b.texto)}</textarea>`;
      return el;
    }
    if (b.tipo === 'widget') {
      el.innerHTML = asa + `<div class="widget"><div class="vista-widget">${BeeWidgets.render(b.texto || '{}')}</div>
        <div class="widget-acciones"><button data-accion="editar-widget">Editar JSON</button></div>
        <textarea class="codigo" hidden spellcheck="false">${esc(b.texto)}</textarea></div>`;
      return el;
    }
    if (b.tipo === 'tabla') {
      const filas = b.filas && b.filas.length ? b.filas : [['Columna 1', 'Columna 2'], ['', '']];
      b.filas = filas;
      el.innerHTML = asa + `<div class="tabla-bloque"><table>${filas.map((f, r) => `<tr>${f.map((c, k) => `<${r ? 'td' : 'th'}><input data-r="${r}" data-k="${k}" value="${esc(c)}"></${r ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table>
        <div class="tabla-acciones"><button data-accion="fila">＋ fila</button><button data-accion="columna">＋ columna</button><button data-accion="quitar-fila">− fila</button><button data-accion="quitar-columna">− columna</button></div></div>`;
      return el;
    }
    let prefijo = '';
    if (b.tipo === 'tarea') prefijo = `<input type="checkbox" ${b.hecha ? 'checked' : ''} aria-label="hecha">`;
    if (b.tipo === 'vineta') prefijo = '<span class="marcador">•</span>';
    if (b.tipo === 'numero') {
      let n = 1;
      for (let j = i - 1; j >= 0 && bloques[j].tipo === 'numero'; j--) n++;
      prefijo = `<span class="marcador">${n}.</span>`;
    }
    el.innerHTML = asa + prefijo + `<div class="contenido" contenteditable="true" data-ayuda="${AYUDA[b.tipo] || ''}">${inline(b.texto)}</div>`;
    return el;
  }

  function pintarBloques(enfocar) {
    const cont = $('#bloques');
    cont.innerHTML = '';
    bloques.forEach((b, i) => cont.appendChild(nodoBloque(b, i)));
    if (enfocar != null) {
      const el = cont.children[enfocar]?.querySelector('.contenido, textarea, input');
      if (el) { el.focus(); if (el.isContentEditable) colocarAlFinal(el); }
    }
  }

  function colocarAlFinal(el) {
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  // ---------- Guardado con recibo
  function programarGuardado() {
    sucio = true;
    $('#guardado').className = 'guardado pendiente';
    $('#guardado').textContent = 'Cambios sin guardar…';
    clearTimeout(timer);
    timer = setTimeout(guardar, 1200);
  }

  // Solo escribe si cambiaste algo: salir de una página que nomás leíste no deja recibo,
  // no pide token y no pisa lo que otra silla haya editado mientras la tenías abierta.
  async function guardar(forzar = false) {
    clearTimeout(timer);
    if (guardando) await guardando;
    if (!pagina || (!sucio && !forzar)) return;
    guardando = guardarYa(pagina);
    try { await guardando; } finally { guardando = null; }
  }

  async function guardarYa(p) {
    const props = {};
    document.querySelectorAll('[data-prop]').forEach(i => { props[i.dataset.prop] = i.value; });
    const cuerpo = { ...props, titulo: $('#titulo').value.trim() || 'Sin título', icono: $('#icono').value || '📄', cuerpo: BeeBloques.aMarkdown(bloques) };
    sucio = false;
    try {
      const r = await api('PUT', '/api/paginas/' + p.slug, cuerpo);
      Object.assign(p, r);
      if (!sucio) {
        $('#guardado').className = 'guardado listo';
        $('#guardado').textContent = `Guardado · recibo #${r.recibo.n} · ${r.recibo.hash.slice(0, 10)}`;
      }
      cargarLista().catch(() => { /* la lista se refresca a la próxima */ });
    } catch (e) {
      sucio = true;
      $('#guardado').className = 'guardado';
      $('#guardado').innerHTML = `<span class="error">No se guardó: ${esc(e.message)}</span>`;
      BeeUI.avisar(`No se guardó "${cuerpo.titulo}": ${e.message}`, { error: true });
    }
  }

  // ---------- Eventos del editor
  const cont = () => $('#bloques');
  const indiceDe = el => Number(el.closest('.bloque')?.dataset.i);

  document.addEventListener('focusin', e => {
    if (e.target.classList?.contains('contenido')) e.target.textContent = bloques[indiceDe(e.target)]?.texto ?? '';
  });
  document.addEventListener('focusout', e => {
    if (e.target.classList?.contains('contenido')) {
      const i = indiceDe(e.target);
      if (bloques[i]) e.target.innerHTML = inline(bloques[i].texto);
    }
  });

  $('#bloques').addEventListener('input', e => {
    const t = e.target; const i = indiceDe(t); const b = bloques[i];
    if (!b) return;
    if (t.classList.contains('contenido')) {
      b.texto = t.textContent;
      // Atajos markdown al inicio del bloque
      const atajos = [[/^# $/, 'h1'], [/^## $/, 'h2'], [/^### $/, 'h3'], [/^[-*] $/, 'vineta'], [/^1\. $/, 'numero'], [/^\[\] $/, 'tarea'], [/^> $/, 'cita']];
      for (const [re, tipo] of atajos) if (b.tipo === 'parrafo' && re.test(b.texto)) { b.tipo = tipo; b.texto = ''; pintarBloques(i); break; }
      if (b.texto === '/') abrirMenu(t, i); else cerrarMenu();
    } else if (t.matches('.tabla-bloque input')) {
      b.filas[+t.dataset.r][+t.dataset.k] = t.value;
    } else if (t.matches('textarea.codigo')) {
      b.texto = t.value;
      if (b.tipo === 'widget') t.closest('.widget').querySelector('.vista-widget').innerHTML = BeeWidgets.render(t.value);
    }
    programarGuardado();
  });

  $('#bloques').addEventListener('change', e => {
    if (e.target.type === 'checkbox') {
      const i = indiceDe(e.target); bloques[i].hecha = e.target.checked;
      e.target.closest('.bloque').classList.toggle('hecha', e.target.checked);
      programarGuardado();
    }
  });

  // Tocar un enlace dentro de un párrafo lo abre. Sin esto el párrafo toma el foco, se vuelve texto y el clic se pierde.
  $('#bloques').addEventListener('mousedown', e => { const a = e.target.closest('.contenido a'); if (a && !a.closest('.contenido:focus')) e.preventDefault(); });
  $('#bloques').addEventListener('click', e => {
    const externo = e.target.closest('.contenido a[target]');
    if (externo) { e.preventDefault(); window.open(externo.href, '_blank', 'noopener'); return; }
    const interno = e.target.closest('[data-interno]');
    if (interno && !e.target.closest('[contenteditable]:focus')) { e.preventDefault(); location.hash = '#/p/' + interno.dataset.interno; return; }
    const acc = e.target.dataset.accion; if (!acc) return;
    const i = indiceDe(e.target); const b = bloques[i];
    if (acc === 'editar-widget') { const ta = e.target.closest('.widget').querySelector('textarea'); ta.hidden = !ta.hidden; return; }
    if (acc === 'fila') b.filas.push(b.filas[0].map(() => ''));
    if (acc === 'columna') b.filas.forEach((f, r) => f.push(r ? '' : 'Columna ' + (f.length + 1)));
    if (acc === 'quitar-fila' && b.filas.length > 1) b.filas.pop();
    if (acc === 'quitar-columna' && b.filas[0].length > 1) b.filas.forEach(f => f.pop());
    pintarBloques(); programarGuardado();
  });

  $('#bloques').addEventListener('keydown', e => {
    const t = e.target; if (!t.classList.contains('contenido')) return;
    const i = indiceDe(t);
    if (!$('#menu-barra').hidden && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) { navegarMenu(e); return; }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const b = bloques[i];
      const sel = getSelection(); const pos = sel.rangeCount ? posicionCursor(t) : b.texto.length;
      const resto = b.texto.slice(pos); b.texto = b.texto.slice(0, pos);
      const sigueLista = ['vineta', 'numero', 'tarea'].includes(b.tipo) && (b.texto || resto);
      if (['vineta', 'numero', 'tarea'].includes(b.tipo) && !b.texto && !resto) { b.tipo = 'parrafo'; pintarBloques(i); programarGuardado(); return; }
      bloques.splice(i + 1, 0, { tipo: sigueLista ? b.tipo : 'parrafo', texto: resto, hecha: false });
      pintarBloques(i + 1); programarGuardado();
    } else if (e.key === 'Backspace' && posicionCursor(t) === 0 && getSelection().isCollapsed) {
      const b = bloques[i];
      if (b.tipo !== 'parrafo') { e.preventDefault(); b.tipo = 'parrafo'; pintarBloques(i); programarGuardado(); return; }
      if (i > 0 && ['parrafo', 'h1', 'h2', 'h3', 'vineta', 'numero', 'tarea', 'cita'].includes(bloques[i - 1].tipo)) {
        e.preventDefault();
        const prev = bloques[i - 1]; const largo = prev.texto.length;
        prev.texto += b.texto; bloques.splice(i, 1); pintarBloques(i - 1);
        const el = cont().children[i - 1].querySelector('.contenido'); el.textContent = prev.texto; ponerCursor(el, largo);
        programarGuardado();
      }
    } else if (e.key === 'ArrowUp' && posicionCursor(t) === 0 && i > 0) {
      const el = cont().children[i - 1]?.querySelector('.contenido'); if (el) { e.preventDefault(); el.focus(); colocarAlFinal(el); }
    } else if (e.key === 'ArrowDown' && posicionCursor(t) === t.textContent.length && i < bloques.length - 1) {
      const el = cont().children[i + 1]?.querySelector('.contenido'); if (el) { e.preventDefault(); el.focus(); }
    }
  });

  // Pegar como texto plano
  $('#bloques').addEventListener('paste', e => {
    if (!e.target.classList?.contains('contenido')) return;
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });

  function posicionCursor(el) {
    const s = getSelection(); if (!s.rangeCount) return 0;
    const r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(s.getRangeAt(0).endContainer, s.getRangeAt(0).endOffset);
    return r.toString().length;
  }
  function ponerCursor(el, pos) {
    el.focus();
    const nodo = el.firstChild || el; const r = document.createRange();
    r.setStart(nodo, Math.min(pos, (nodo.textContent || '').length)); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  // Arrastrar para reordenar
  let arrastre = null;
  $('#bloques').addEventListener('dragstart', e => { if (e.target.classList.contains('asa')) arrastre = indiceDe(e.target); });
  $('#bloques').addEventListener('dragover', e => { if (arrastre != null) e.preventDefault(); });
  $('#bloques').addEventListener('drop', e => {
    if (arrastre == null) return;
    e.preventDefault();
    const destino = indiceDe(e.target); if (Number.isNaN(destino)) { arrastre = null; return; }
    const [b] = bloques.splice(arrastre, 1); bloques.splice(destino, 0, b); arrastre = null;
    pintarBloques(); programarGuardado();
  });

  // ---------- Menú "/"
  // Modos: 'barra' (escribiste "/": reemplaza el bloque), 'insertar' (uno nuevo abajo), 'cambiar' (otro tipo, mismo texto).
  let menuIdx = 0, menuBloque = -1, menuModo = 'barra';
  const DE_TEXTO = Object.keys(AYUDA);
  function abrirMenu(el, i, modo = 'barra') {
    menuBloque = i; menuIdx = 0; menuModo = modo;
    const m = $('#menu-barra'); const r = el.getBoundingClientRect();
    m.style.left = r.left + 'px'; m.style.top = Math.min(r.bottom + 4, innerHeight - 330) + 'px';
    m.innerHTML = TIPOS_MENU.filter(([t]) => modo !== 'cambiar' || DE_TEXTO.includes(t)).map(([t, n, d], k) => `<button data-tipo="${t}" class="${k ? '' : 'sel'}">${n}<small>${d}</small></button>`).join('');
    m.hidden = false; m.scrollTop = 0;
  }
  function cerrarMenu() { $('#menu-barra').hidden = true; }
  function llenarBloque(b, tipo) {
    b.tipo = tipo; b.texto = '';
    if (tipo === 'tabla') b.filas = [['Columna 1', 'Columna 2'], ['', '']];
    if (tipo === 'widget') b.texto = BeeWidgets.ejemplo();
    return b;
  }
  function elegirTipo(tipo) {
    const b = bloques[menuBloque]; if (!b) return;
    if (menuModo === 'cambiar') b.tipo = tipo;
    else if (menuModo === 'insertar') bloques.splice(++menuBloque, 0, llenarBloque({}, tipo));
    else llenarBloque(b, tipo);
    if (tipo === 'separador') bloques.splice(++menuBloque, 0, { tipo: 'parrafo', texto: '' });
    cerrarMenu(); pintarBloques(menuBloque); programarGuardado();
  }
  function navegarMenu(e) {
    e.preventDefault();
    const btns = [...$('#menu-barra').children];
    if (e.key === 'Escape') return cerrarMenu();
    if (e.key === 'Enter') return elegirTipo(btns[menuIdx].dataset.tipo);
    menuIdx = (menuIdx + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns.forEach((b, k) => b.classList.toggle('sel', k === menuIdx));
    btns[menuIdx].scrollIntoView({ block: 'nearest' });
  }
  $('#menu-barra').addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); elegirTipo(b.dataset.tipo); } });

  document.addEventListener('pointerdown', e => { if (!$('#menu-barra').hidden && !e.target.closest('#menu-barra, #barra-bloque')) cerrarMenu(); });

  // Lo que usa la barra del bloque en el celular (movil.js).
  window.BeeApi = api; // la abeja flotante (companion.js) pregunta con el mismo candado
  window.BeeEditor = {
    esTexto: i => DE_TEXTO.includes(bloques[i]?.tipo),
    menu: (i, modo) => abrirMenu(cont().children[i], i, modo),
    mover(i, d) {
      const j = i + d; if (j < 0 || j >= bloques.length) return i;
      [bloques[i], bloques[j]] = [bloques[j], bloques[i]];
      pintarBloques(j); programarGuardado();
      cont().children[j].scrollIntoView({ block: 'nearest' });
      return j;
    },
    borrar(i) {
      const p = pagina; const [b] = bloques.splice(i, 1);
      const relleno = !bloques.length; if (relleno) bloques.push({ tipo: 'parrafo', texto: '' });
      pintarBloques(); programarGuardado();
      return () => { if (pagina !== p) return; bloques.splice(i, relleno && bloques.length === 1 && !bloques[0].texto ? 1 : 0, b); pintarBloques(); programarGuardado(); };
    },
  };

  // ---------- Encabezado y propiedades
  // El título es de varias líneas para que uno largo se lea completo; se guarda en una sola.
  function ajustarTitulo() { const t = $('#titulo'); t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  $('#titulo').addEventListener('input', e => { if (e.target.value.includes('\n')) e.target.value = e.target.value.replace(/\s*\n\s*/g, ' '); ajustarTitulo(); });
  $('#titulo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); cont().querySelector('.contenido')?.focus(); } });
  addEventListener('resize', ajustarTitulo);
  $('#titulo').addEventListener('input', programarGuardado);
  $('#icono').addEventListener('input', programarGuardado);
  $('#propiedades').addEventListener('input', programarGuardado);
  $('#propiedades').addEventListener('click', async e => {
    const r = e.target.closest('#props-resumen');
    if (r) { r.setAttribute('aria-expanded', String($('#propiedades').classList.toggle('abiertas'))); return; }
    if (e.target.id !== 'agregar-prop') return;
    const p = pagina;
    const t = await BeeUI.pedirTexto({ titulo: 'Agregar propiedad', etiqueta: 'Nombre, sin espacios (ej. prioridad)', boton: 'Agregar' });
    const nombre = (t || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_]/g, '_').slice(0, 30);
    if (!nombre || pagina !== p) return;
    if (!/^[a-z_]/.test(nombre) || OCULTAS.has(nombre)) return BeeUI.avisar(`"${nombre}" no se puede usar como nombre de propiedad`, { error: true });
    document.querySelectorAll('[data-prop]').forEach(i => { pagina[i.dataset.prop] = i.value; }); // no perder lo que ibas escribiendo
    pagina[nombre] = pagina[nombre] ?? ''; pintarPropiedades(); $('#prop-' + nombre)?.focus();
  });
  $('#retro').addEventListener('click', e => { const a = e.target.closest('[data-interno]'); if (a) location.hash = '#/p/' + a.dataset.interno; });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); guardar(true); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); $('#busqueda').focus(); }
  });

  // ---------- Nueva página
  $('#nueva').addEventListener('click', async () => {
    const titulo = (await BeeUI.pedirTexto({ titulo: 'Página nueva', etiqueta: 'Título', valor: 'Página nueva', boton: 'Crear' }) || '').trim();
    if (!titulo) return;
    try {
      const p = await api('POST', '/api/paginas', { titulo, icono: '📄', categoria: 'general', cuerpo: '' });
      await cargarLista();
      location.hash = '#/p/' + p.slug;
    } catch (e) { BeeUI.avisar('No se creó la página: ' + e.message, { error: true }); }
  });

  $('#lista').addEventListener('click', e => { const b = e.target.closest('button'); if (b) location.hash = '#/p/' + b.dataset.slug; });

  // ---------- Búsqueda
  let tBusq = null;
  $('#busqueda').addEventListener('input', () => {
    clearTimeout(tBusq);
    tBusq = setTimeout(async () => {
      const q = $('#busqueda').value.trim(); const box = $('#resultados');
      if (!q) { box.hidden = true; return; }
      const r = await api('GET', '/api/buscar?q=' + encodeURIComponent(q));
      box.innerHTML = r.length ? r.map(x => `<a href="#/p/${esc(x.slug)}">${esc(x.icono || '📄')} ${esc(x.titulo)}<small>${esc(x.fragmento)}</small></a>`).join('') : '<a>Sin resultados</a>';
      box.hidden = false;
    }, 200);
  });
  $('#resultados').addEventListener('click', () => { $('#resultados').hidden = true; $('#busqueda').value = ''; });

  // ---------- Vistas
  function mostrar(v) {
    cerrarMenu();
    ['pagina', 'tabla', 'grafo', 'arbol', 'recibos', 'ia', 'terminal', 'agenda', 'laboratorio', 'celular', 'app'].forEach(x => { $('#vista-' + x).hidden = x !== v; });
  }
  document.querySelector('.vistas').addEventListener('click', e => { const b = e.target.closest('button'); if (b) location.hash = '#/' + b.dataset.vista; });

  let ordenCol = 'actualizado', ordenAsc = false, vistaDatos = null;
  async function vistaTabla() {
    if (pagina) await guardar();
    pagina = null; mostrar('tabla');
    vistaDatos = await api('GET', '/api/vista');
    pintarFaltantes(await api('GET', '/api/propiedades').catch(() => null));
    $('#filtro-cat').innerHTML = '<option value="">Todas</option>' + vistaDatos.categorias.map(c => `<option>${esc(c)}</option>`).join('');
    pintarTabla();
  }
  function pintarTabla() {
    const cat = $('#filtro-cat').value; const txt = $('#filtro-texto').value.toLowerCase();
    const orden = ['icono', 'titulo', 'categoria', 'estado', 'dueno', 'fecha'];
    const cols = [...orden.filter(c => vistaDatos.columnas.includes(c)), ...vistaDatos.columnas.filter(c => !orden.includes(c))];
    const filas = vistaDatos.filas.filter(f => (!cat || f.categoria === cat) && (!txt || JSON.stringify(f).toLowerCase().includes(txt)))
      .sort((a, b) => String(a[ordenCol] ?? '').localeCompare(String(b[ordenCol] ?? ''), 'es', { numeric: true }) * (ordenAsc ? 1 : -1));
    $('#orden-tabla').innerHTML = cols.filter(c => c !== 'icono').flatMap(c => [[c, true, '▲'], [c, false, '▼']]).map(([c, a, f]) => `<option value="${esc(c)}|${a ? 1 : 0}"${c === ordenCol && a === ordenAsc ? ' selected' : ''}>${esc(ETIQUETA_PROP[c] || (c === 'titulo' ? 'Título' : c))} ${f}</option>`).join('');
    $('#tabla-db').innerHTML = `<thead><tr>${cols.map(c => `<th data-col="${esc(c)}">${esc(c)}${c === ordenCol ? (ordenAsc ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>`
      + `<tbody>${filas.map(f => `<tr data-slug="${esc(f.slug)}">${cols.map(c => `<td data-col="${esc(c)}"${String(f[c] ?? '').trim() ? '' : ' class="vacia"'}>${esc(c === 'actualizado' || c === 'creado' ? String(f[c] || '').slice(0, 16).replace('T', ' ') : f[c])}</td>`).join('')}</tr>`).join('')}</tbody>`;
  }
  // Propiedades fijas que faltan + botón Completar (pide el dueño una vez y lo guarda).
  let propsInfo = null;
  function pintarFaltantes(info) {
    propsInfo = info;
    if (!info) { $('#props-faltan').textContent = ''; return; }
    const n = Object.values(info.faltan).reduce((a, l) => a + l.length, 0);
    $('#props-faltan').innerHTML = n
      ? `Faltan ${n} propiedades: ${Object.entries(info.faltan).filter(([, l]) => l.length).map(([k, l]) => `${esc(ETIQUETA_PROP[k] || k)} en ${l.length}`).join(' · ')}.`
      : `✓ Las ${info.paginas} páginas tienen categoría, estado, dueño y fecha.${info.dueno ? ` Dueño: <b>${esc(info.dueno)}</b>.` : ''}`;
  }
  $('#completar-props').addEventListener('click', async () => {
    let dueno;
    if (!propsInfo?.dueno || propsInfo.faltan?.dueno?.length) {
      dueno = await BeeUI.pedirTexto({ titulo: 'Completar propiedades', nota: 'Se le pone a las páginas que no tienen dueño y se guarda en datos/config.json.', etiqueta: '¿Quién es el dueño?', valor: propsInfo?.dueno || '', boton: 'Completar' });
      if (dueno === null) return;
      dueno = dueno.trim(); if (!dueno) return;
    }
    try {
      const r = await api('POST', '/api/propiedades/completar', dueno && dueno !== propsInfo?.dueno ? { dueno } : {});
      $('#props-faltan').textContent = `Listo: ${r.completadas.length} páginas completadas, ${r.reparadas.length} reparadas${r.respaldo ? ' · respaldo en ' + r.respaldo : ''}.`;
      await vistaTabla();
    } catch (e) { $('#props-faltan').innerHTML = `<span class="error">${esc(e.message)}</span>`; }
  });
  $('#orden-tabla').addEventListener('change', e => { const [c, a] = e.target.value.split('|'); ordenCol = c; ordenAsc = a === '1'; pintarTabla(); });
  $('#filtro-cat').addEventListener('change', pintarTabla);
  $('#filtro-texto').addEventListener('input', pintarTabla);
  $('#tabla-db').addEventListener('click', e => {
    const th = e.target.closest('th'); if (th) { ordenAsc = ordenCol === th.dataset.col ? !ordenAsc : true; ordenCol = th.dataset.col; return pintarTabla(); }
    const tr = e.target.closest('tr[data-slug]'); if (tr) location.hash = '#/p/' + tr.dataset.slug;
  });

  let mapaGrafo;
  async function vistaGrafo() {
    // Entrar al mapa es lectura. Solo se cierra un guardado editado de verdad.
    if (pagina) await guardar();
    if (location.hash !== '#/grafo') return;
    if (pagina && sucio) {
      history.replaceState(null, '', '#/p/' + pagina.slug);
      return;
    }
    pagina = null; mostrar('grafo');
    const red = await api('GET', '/api/grafo');
    if (location.hash !== '#/grafo') return;
    mapaGrafo ||= BeeGrafoCanvas.montar($('#vista-grafo'), slug => { location.hash = '#/p/' + slug; });
    mapaGrafo.mostrar(red);
  }

  // El mismo mapa, acomodado por tiempo: qué nació primero y de qué salió cada página.
  let arbolTiempo;
  async function vistaArbol() {
    if (pagina) await guardar();
    if (location.hash !== '#/arbol') return;
    if (pagina && sucio) {
      history.replaceState(null, '', '#/p/' + pagina.slug);
      return;
    }
    pagina = null; mostrar('arbol');
    const datos = await api('GET', '/api/genealogia');
    if (location.hash !== '#/arbol') return;
    arbolTiempo ||= BeeArbol.montar($('#vista-arbol'), slug => { location.hash = '#/p/' + slug; });
    arbolTiempo.mostrar(datos);
  }
  $('#grafo-ver-arbol').addEventListener('click', () => { location.hash = '#/arbol'; });
  $('#arbol-ver-red').addEventListener('click', () => { location.hash = '#/grafo'; });
  $('#arbol-abrir-todo').addEventListener('click', () => arbolTiempo?.abrirTodo());
  $('#arbol-cerrar-todo').addEventListener('click', () => arbolTiempo?.cerrarTodo());

  async function vistaRecibos() {
    if (pagina) await guardar();
    pagina = null; mostrar('recibos');
    const [v, lista] = await Promise.all([api('GET', '/api/recibos/verificar'), api('GET', '/api/recibos')]);
    $('#verificacion').innerHTML = v.ok ? `✅ Cadena íntegra: ${v.total} recibos, ninguno alterado.` : `<span class="error">⚠️ Cadena rota en el recibo #${v.roto_en}. Alguien editó el historial.</span>`;
    $('#tabla-recibos').innerHTML = '<tr><th>#</th><th>Fecha</th><th>Acción</th><th>Página</th><th>Quién</th><th>Hash</th></tr>'
      + lista.map(r => `<tr><td data-l="#">${r.n}</td><td data-l="Fecha">${esc(r.fecha.slice(0, 19).replace('T', ' '))}</td><td data-l="Acción">${esc(r.accion)}</td><td data-l="Página">${r.slug ? `<a href="#/p/${esc(r.slug)}">${esc(r.slug)}</a>` : `<small>${esc(r.detalle ? Object.entries(r.detalle).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ').slice(0, 160) : '')}</small>`}</td><td data-l="Quién">${esc(r.quien)}</td><td data-l="Hash"><code>${esc(r.hash.slice(0, 12))}</code></td></tr>`).join('');
  }

  // ---------- IA: proveedor/modelo, chat y agente
  const bee = estado => window.dispatchEvent(new CustomEvent('bee-state', { detail: estado }));
  const NOMBRE_PROV = { ollama: 'Ollama (local)', gemini: 'Gemini', openai: 'OpenAI compatible', anthropic: 'Anthropic' };
  let iaEstado = null;
  let chat = [];          // historial de la sesión: {rol: 'usuario'|'ia', texto}
  const avisoNube = prov => `Ojo: la IA en la nube suele ser más rápida y puede ser más eficiente, pero tus páginas salen a Internet hacia ${prov}.`;
  const avisoLocal = 'IA local: tus datos se quedan en tu máquina. No sale nada a Internet ni a ninguna empresa externa — ni siquiera a iArtLabs.';

  function esNubeSel() {
    const p = $('#ia-proveedor').value;
    if (p === 'ollama') return false;
    if (p === 'openai') { try { const h = new URL($('#ia-base').value || 'https://api.openai.com/v1').hostname; return !(h === 'localhost' || h === '::1' || h === '[::1]' || /^127\./.test(h)); } catch { return true; } }
    return true;
  }
  function pintarAviso() {
    const nube = esNubeSel();
    const prov = NOMBRE_PROV[$('#ia-proveedor').value];
    $('#ia-aviso').className = 'aviso ' + (nube ? 'nube' : 'local');
    $('#ia-aviso').textContent = nube ? avisoNube(prov) : avisoLocal;
  }
  function pintarCamposProveedor() {
    const p = $('#ia-proveedor').value;
    $('#ia-base-caja').hidden = p !== 'openai';
    $('#ia-llave-caja').hidden = p === 'ollama';
    const guardada = iaEstado?.llaves?.[p];
    $('#ia-llave').value = '';
    $('#ia-llave').placeholder = guardada ? 'guardada' : 'pega tu llave';
    pintarAviso();
  }
  async function cargarModelos() {
    const p = $('#ia-proveedor').value; const sel = $('#ia-modelo');
    const actual = iaEstado && iaEstado.proveedor === p ? iaEstado.modelo : '';
    sel.innerHTML = '<option value="">cargando…</option>';
    try {
      const r = await api('GET', '/api/ia/modelos?proveedor=' + encodeURIComponent(p));
      sel.innerHTML = '<option value="">— escoge —</option>' + r.modelos.map(m => `<option ${m === actual ? 'selected' : ''}>${esc(m)}</option>`).join('');
      $('#ia-config-estado').textContent = `${r.modelos.length} modelos en vivo`;
    } catch (e) {
      sel.innerHTML = `<option value="">— escoge —</option>${actual ? `<option selected>${esc(actual)}</option>` : ''}`;
      $('#ia-config-estado').innerHTML = `<span class="error">${esc(e.message)}</span>`;
    }
  }
  async function cargarIA() {
    iaEstado = await api('GET', '/api/ia');
    $('#ia-proveedor').value = iaEstado.proveedor;
    $('#ia-base').value = iaEstado.base_url || '';
    pintarCamposProveedor();
    pintarResumenIA();
    await cargarModelos();
  }
  // En el celular los ajustes se pliegan cuando ya hay modelo; en compu siempre están a la vista.
  function pintarResumenIA() {
    $('#ia-resumen').textContent = `${NOMBRE_PROV[iaEstado.proveedor]} · ${iaEstado.modelo || 'escoge modelo'}`;
    $('#ia-ajustes').open = !BeeMovil.es() || !iaEstado.modelo;
  }
  BeeMovil.mq.addEventListener('change', () => { if (!BeeMovil.es()) $('#ia-ajustes').open = true; });
  $('#ia-proveedor').addEventListener('change', () => { pintarCamposProveedor(); if (iaEstado.proveedor === $('#ia-proveedor').value || $('#ia-proveedor').value === 'ollama' || iaEstado.llaves[$('#ia-proveedor').value]) cargarModelos(); else { $('#ia-modelo').innerHTML = '<option value="">— pon la llave y Guardar —</option>'; $('#ia-config-estado').textContent = ''; } });
  $('#ia-base').addEventListener('input', pintarAviso);
  $('#ia-refrescar').addEventListener('click', cargarModelos);
  $('#ia-config').addEventListener('submit', async e => {
    e.preventDefault();
    const cuerpo = { proveedor: $('#ia-proveedor').value, modelo: $('#ia-modelo').value };
    if (cuerpo.proveedor === 'openai') cuerpo.base_url = $('#ia-base').value.trim();
    const llave = $('#ia-llave').value.trim();
    if (llave) cuerpo.llave = llave;
    try {
      iaEstado = await api('PUT', '/api/ia', cuerpo);
      $('#ia-llave').value = '';
      pintarCamposProveedor();
      $('#ia-config-estado').textContent = `Guardado: ${NOMBRE_PROV[iaEstado.proveedor]}${iaEstado.modelo ? ' · ' + iaEstado.modelo : ' · falta escoger modelo'}`;
      pintarResumenIA();
      if (!iaEstado.modelo || llave) await cargarModelos();
    } catch (err) {
      $('#ia-config-estado').innerHTML = `<span class="error">${esc(err.message)}</span>`;
    }
  });

  function pintarChat() {
    $('#ia-chat').innerHTML = chat.map((m, i) => {
      if (m.rol === 'usuario') return `<div class="msg yo">${esc(m.texto)}</div>`;
      if (m.rol === 'error') return `<div class="msg ia error">${esc(m.texto)}</div>`;
      if (m.rol === 'pensando') return `<div class="msg ia nota">Pensando con tus páginas…</div>`;
      const pasos = (m.pasos || []).map((p, k) => `<details><summary>🧾 Paso ${k + 1}: <b>${esc(p.accion)}</b></summary><pre>args: ${esc(JSON.stringify(p.args))}\nresultado: ${esc(p.resultado_resumido)}</pre></details>`).join('');
      const props = (m.comandos || []).map((c, k) => `<div class="propuesta">La IA propone correr:<code>${esc(c.comando)}</code><span class="nota">${esc(c.por_que)}</span><br><button class="btn-correr" data-msg="${i}" data-cmd="${k}">Correr en terminal</button></div>`).join('');
      const nota = `<p class="nota">${m.nube ? '☁ nube' : '🏠 local'} · ${esc(m.proveedor || '')}/${esc(m.modelo || '')} · Fuentes: ${(m.fuentes || []).map(s => `<a href="#/p/${esc(s)}">${esc(s)}</a>`).join(', ') || 'ninguna'}</p>`;
      return `<div class="msg ia">${inline(m.texto)}${pasos ? `<div class="pasos">${pasos}</div>` : ''}${props}${nota}</div>`;
    }).join('');
    $('#ia-chat').lastElementChild?.scrollIntoView({ block: 'nearest' });
  }

  async function mandar() {
    const q = $('#pregunta').value.trim(); if (!q) return;
    const modo = document.querySelector('input[name="ia-modo"]:checked').value;
    const historial = chat.filter(m => m.rol === 'usuario' || m.rol === 'ia').map(m => ({ rol: m.rol, texto: m.texto }));
    chat.push({ rol: 'usuario', texto: q }, { rol: 'pensando' });
    $('#pregunta').value = ''; pintarChat();
    bee(modo === 'agente' ? 'running' : 'review');
    try {
      const r = modo === 'agente' ? await api('POST', '/api/agente', { mensaje: q, historial }) : await api('POST', '/api/preguntar', { pregunta: q });
      chat.pop();
      chat.push({ rol: 'ia', texto: r.respuesta, pasos: r.pasos, comandos: r.comandos_propuestos, fuentes: r.fuentes, modelo: r.modelo, proveedor: r.proveedor, nube: r.nube });
      pintarChat();
      if ((r.pasos || []).some(p => /crear|editar|agregar/.test(p.accion))) cargarLista();
      bee((r.comandos_propuestos || []).length ? 'waiting' : 'jumping');
    } catch (err) {
      chat.pop(); chat.push({ rol: 'error', texto: err.message }); pintarChat();
      bee('failed');
    }
  }
  $('#form-ia').addEventListener('submit', e => { e.preventDefault(); mandar(); });
  $('#pregunta').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !BeeMovil.es()) { e.preventDefault(); mandar(); } });
  $('#ia-limpiar').addEventListener('click', () => { chat = []; pintarChat(); });
  $('#ia-chat').addEventListener('click', e => {
    const b = e.target.closest('.btn-correr'); if (!b) return;
    const c = chat[+b.dataset.msg].comandos[+b.dataset.cmd];
    location.hash = '#/terminal';
    setTimeout(() => correrComando(c.comando), 50);
  });

  const AYUDA_PREGUNTA = $('#pregunta').placeholder;
  async function vistaIA() {
    if (pagina) await guardar();
    pagina = null; mostrar('ia');
    await cargarIA().catch(e => { $('#ia-config-estado').innerHTML = `<span class="error">${esc(e.message)}</span>`; });
    $('#pregunta').placeholder = BeeMovil.es() ? 'Pregúntale a tus páginas…' : AYUDA_PREGUNTA;
    if (!BeeMovil.es()) $('#pregunta').focus(); // en el cel, el teclado sale cuando tocas la caja
  }

  // ---------- Terminal (ejecutor de comandos con salida en vivo)
  const histTerm = []; let histPos = 0; let procActual = null; let termActiva = false;
  try { histTerm.push(...JSON.parse(sessionStorage.getItem('beedocs.term') || '[]')); histPos = histTerm.length; } catch { /* nada */ }
  const terminalVista = window.BeeTerminalVista.montar(document);
  const escribirTerm = terminalVista.escribir;
  async function vistaTerminal() {
    if (pagina) await guardar();
    pagina = null; mostrar('terminal');
    const t = await api('GET', '/api/terminal');
    termActiva = t.activa;
    if (!procActual) terminalVista.estado(t.activa ? 'lista' : 'apagada',
      t.activa ? `${t.plataforma} · límite ${t.timeout_s} s · cada comando deja recibo.` : (t.motivo || 'La terminal está deshabilitada por el servidor.'));
    $('#term-cwd').placeholder = t.cwd;
    $('#term-ejecutar').disabled = !t.activa; $('#term-comando').disabled = !t.activa;
    if (t.activa && !BeeMovil.es()) $('#term-comando').focus(); // en el cel el foco sube el teclado y recorre la vista
  }
  async function correrComando(comando, lanzar = () => api('POST', '/api/terminal', { comando, cwd: $('#term-cwd').value.trim() || undefined })) {
    if (!termActiva) { escribirTerm('La terminal está apagada: abre arrancar-terminal.bat (o ./arrancar-terminal.sh), o arranca con BEEDOCS_TERMINAL=1.\n', 'err'); return; }
    if (procActual) { escribirTerm('Ya hay un comando corriendo; mátalo o espera.\n', 'err'); return; }
    const propio = arguments.length < 2; // las herramientas del laboratorio no entran al historial
    if (propio && histTerm[histTerm.length - 1] !== comando) histTerm.push(comando);
    histTerm.splice(0, Math.max(0, histTerm.length - 200)); histPos = histTerm.length;
    try { sessionStorage.setItem('beedocs.term', JSON.stringify(histTerm)); } catch { /* nada */ }
    escribirTerm(`$ ${comando}\n`, 'cmd');
    terminalVista.estado('preparando');
    let p;
    try { p = await lanzar(); }
    catch (e) {
      terminalVista.estado('fallo'); escribirTerm(e.message + '\n', 'err'); bee('failed');
      if (e.status === 401) escribirTerm('Ponlo con 🔑 Poner token, en el menú, y vuelve a correr el comando.\n');
      return;
    }
    procActual = p.id; $('#term-matar').disabled = false; bee('running');
    terminalVista.estado('en-curso');
    let cierre = false;
    try {
      const r = await fetch('/api/terminal/' + p.id, { headers: token ? { 'X-BeeDocs-Token': token } : {} });
      const lector = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await lector.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n\n')) !== -1) {
          const bloque = buf.slice(0, k); buf = buf.slice(k + 2);
          const ev = bloque.match(/^event: (.*)$/m)?.[1]; const d = bloque.match(/^data: (.*)$/m)?.[1];
          if (!ev || d == null) continue;
          const datos = JSON.parse(d);
          if (ev === 'stdout') escribirTerm(datos);
          else if (ev === 'stderr') escribirTerm(datos, 'err');
          else if (ev === 'fin') {
            cierre = true;
            terminalVista.estado(datos.codigo === 0 ? 'completa' : 'fallo');
            escribirTerm(`[salió con código ${datos.codigo ?? '—'}${datos.senal ? ' · ' + datos.senal : ''} · ${datos.duracion_ms} ms]\n`, datos.codigo === 0 ? 'fin' : 'err');
            bee(datos.codigo === 0 ? 'jumping' : 'failed');
          }
        }
      }
      if (!cierre) {
        terminalVista.estado('cortada');
        escribirTerm('[Conexión cerrada sin confirmar el resultado del proceso.]\n', 'err');
      }
    } catch (e) {
      if (!cierre) terminalVista.estado('cortada');
      escribirTerm(`[stream cortado: ${e.message}]\n`, 'err');
    }
    procActual = null; $('#term-matar').disabled = true;
  }
  $('#form-term').addEventListener('submit', e => { e.preventDefault(); const c = $('#term-comando').value.trim(); if (!c) return; $('#term-comando').value = ''; correrComando(c); });
  // En el celular no hay flecha arriba: este botón trae el comando anterior sin cerrar el teclado.
  $('#term-anterior').addEventListener('mousedown', e => e.preventDefault());
  $('#term-anterior').addEventListener('click', () => { if (histPos > 0) $('#term-comando').value = histTerm[--histPos]; });
  $('#term-comando').addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' && histPos > 0) { e.preventDefault(); $('#term-comando').value = histTerm[--histPos]; }
    if (e.key === 'ArrowDown') { e.preventDefault(); histPos = Math.min(histPos + 1, histTerm.length); $('#term-comando').value = histTerm[histPos] || ''; }
  });
  $('#term-matar').addEventListener('click', () => { if (procActual) api('POST', `/api/terminal/${procActual}/matar`).catch(e => escribirTerm(e.message + '\n', 'err')); });
  $('#term-limpiar').addEventListener('click', terminalVista.limpiar);

  // ---------- Agenda: calendario del mes + BZZ y tareas programadas
  const ICONO_TIPO = { nota: '📝', recordatorio: '⏰', bzz: '🐝', ia: '🤖' };
  const DIAS_SEM = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const p2 = n => String(n).padStart(2, '0');
  const fechaISO = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  let agMes = null;            // Date del primer día del mes que se ve
  let agDatos = null;          // respuesta de /api/agenda
  let agEditando = null;       // evento abierto en el diálogo
  let agPorDia = {}, agDia = null; // lo de cada día y el día tocado (celular)

  async function vistaAgenda() {
    if (pagina) await guardar();
    pagina = null; mostrar('agenda');
    if (!agMes) { const h = new Date(); agMes = new Date(h.getFullYear(), h.getMonth(), 1); }
    await pintarAgenda();
  }

  async function pintarAgenda() {
    const inicio = new Date(agMes); inicio.setDate(1 - ((agMes.getDay() + 6) % 7)); // lunes antes del día 1
    const fin = new Date(inicio); fin.setDate(inicio.getDate() + 41);
    agDatos = await api('GET', `/api/agenda?desde=${fechaISO(inicio)}&hasta=${fechaISO(fin)}`);
    const hoy = agDatos.ahora.slice(0, 10);
    // si el mes es el actual del servidor, úsalo como referencia de "hoy"
    const mesTxt = agMes.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
    $('#ag-mes').textContent = mesTxt.charAt(0).toUpperCase() + mesTxt.slice(1);
    $('#ag-zona').textContent = `Zona del servidor: ${agDatos.zona} · ahora ${agDatos.ahora.replace('T', ' ')}`;
    $('#ag-bus').textContent = agDatos.inbeebox ? 'INBEEBOX conectado: los BZZ salen al bus.' : 'INBEEBOX apagado: los BZZ van a fallar con error claro (pon INBEEBOX_URL).';
    const porDia = {};
    const meter = (dia, item) => { (porDia[dia] = porDia[dia] || []).push(item); };
    for (const p of agDatos.paginas) meter(String(p.fecha).slice(0, 10), { clase: 'pagina', hora: String(p.fecha).slice(11, 16), texto: `${p.icono || '📄'} ${p.titulo}`, data: `data-slug="${esc(p.slug)}" data-fecha="${esc(p.fecha)}"` });
    for (const ev of agDatos.eventos) for (const o of ev.ocurrencias) {
      meter(o.slice(0, 10), { clase: `${ev.tipo}${ev.ultimo?.estado === 'error' ? ' error' : ''}`, hora: o.slice(11, 16), texto: `${ICONO_TIPO[ev.tipo]} ${o.slice(11, 16)} ${ev.titulo}`, data: `data-ev="${esc(ev.id)}"` });
    }
    let html = DIAS_SEM.map(d => `<div class="dsem">${d}</div>`).join('');
    for (let k = 0; k < 42; k++) {
      const d = new Date(inicio); d.setDate(inicio.getDate() + k);
      const iso = fechaISO(d);
      const items = (porDia[iso] || []).sort((a, b) => a.hora.localeCompare(b.hora));
      html += `<div class="ag-dia${d.getMonth() !== agMes.getMonth() ? ' fuera' : ''}${iso === hoy ? ' hoy' : ''}" data-dia="${iso}"><span class="num">${d.getDate()}</span>`
        + items.map(i => `<div class="ag-item ${i.clase}" draggable="true" ${i.data} title="${esc(i.texto)}">${esc(i.texto)}</div>`).join('') + '</div>';
    }
    $('#ag-mesgrid').innerHTML = html;
    agPorDia = porDia; pintarDia(agDia || hoy);
    // semana: hoy + 6 días (del servidor)
    const semana = [];
    const h0 = new Date(hoy + 'T00:00');
    for (let k = 0; k < 7; k++) {
      const d = new Date(h0); d.setDate(h0.getDate() + k); const iso = fechaISO(d);
      for (const i of (porDia[iso] || []).sort((a, b) => a.hora.localeCompare(b.hora))) semana.push(`<li ${i.data}><small>${NOMBRE_DIA[d.getDay()]} ${d.getDate()}${i.hora ? ' · ' + i.hora : ''}</small>${esc(i.texto)}</li>`);
    }
    $('#ag-semana').innerHTML = semana.join('') || '<li class="nota">Nada esta semana (o está en otro mes: navega con ‹ ›).</li>';
    await revisarAvisos();
  }

  // Celular: debajo del mes sale lo del día que tocaste, con su botón para programar.
  function pintarDia(iso) {
    // Si cambiaste de mes y ese día ya no se ve, cae al día 1 del mes que estás viendo.
    if (!document.querySelector(`.ag-dia[data-dia="${iso}"]`)) iso = fechaISO(agMes);
    agDia = iso;
    document.querySelectorAll('.ag-dia').forEach(d => d.classList.toggle('elegido', d.dataset.dia === iso));
    const d = new Date(iso + 'T00:00');
    const nombre = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    $('#ag-diasel').innerHTML = `<h2>${esc(nombre.charAt(0).toUpperCase() + nombre.slice(1))}</h2><ul class="ag-semana">${(agPorDia[iso] || []).map(i => `<li ${i.data}>${esc(i.texto)}</li>`).join('') || '<li class="nota">Nada este día.</li>'}</ul><button type="button" class="principal" data-programar="${iso}">＋ Programar este día</button>`;
  }
  $('#ag-diasel').addEventListener('click', e => {
    const b = e.target.closest('[data-programar]'); if (b) return abrirDialogo(null, b.dataset.programar);
    const li = e.target.closest('li'); if (li) clicItem(li);
  });

  $('#ag-ant').addEventListener('click', () => { agMes = new Date(agMes.getFullYear(), agMes.getMonth() - 1, 1); pintarAgenda(); });
  $('#ag-sig').addEventListener('click', () => { agMes = new Date(agMes.getFullYear(), agMes.getMonth() + 1, 1); pintarAgenda(); });
  $('#ag-hoy').addEventListener('click', () => { const h = new Date(); agMes = new Date(h.getFullYear(), h.getMonth(), 1); pintarAgenda(); });

  function clicItem(el) {
    if (el.dataset.slug) { location.hash = '#/p/' + el.dataset.slug; return true; }
    if (el.dataset.ev) { abrirDialogo(agDatos.eventos.find(e => e.id === el.dataset.ev)); return true; }
    return false;
  }
  $('#ag-mesgrid').addEventListener('click', e => {
    if (BeeMovil.es()) { const d = e.target.closest('.ag-dia'); if (d) pintarDia(d.dataset.dia); return; }
    const it = e.target.closest('.ag-item'); if (it && clicItem(it)) return;
    const dia = e.target.closest('.ag-dia'); if (dia) abrirDialogo(null, dia.dataset.dia);
  });
  $('#ag-semana').addEventListener('click', e => { const li = e.target.closest('li'); if (li) clicItem(li); });

  // Arrastrar a otro día: cambia la fecha (página) o el "cuando" (evento). Ambos dejan recibo.
  let agArrastre = null;
  $('#ag-mesgrid').addEventListener('dragstart', e => {
    const it = e.target.closest('.ag-item'); if (!it) return;
    agArrastre = { slug: it.dataset.slug, fecha: it.dataset.fecha, ev: it.dataset.ev };
    e.dataTransfer.setData('text/plain', it.dataset.slug || it.dataset.ev); e.dataTransfer.effectAllowed = 'move';
  });
  $('#ag-mesgrid').addEventListener('dragover', e => { const d = e.target.closest('.ag-dia'); if (agArrastre && d) { e.preventDefault(); document.querySelectorAll('.ag-dia.sobre').forEach(x => x.classList.remove('sobre')); d.classList.add('sobre'); } });
  $('#ag-mesgrid').addEventListener('dragleave', e => { e.target.closest?.('.ag-dia')?.classList.remove('sobre'); });
  $('#ag-mesgrid').addEventListener('drop', async e => {
    const d = e.target.closest('.ag-dia'); if (!agArrastre || !d) return;
    e.preventDefault(); d.classList.remove('sobre');
    const a = agArrastre; agArrastre = null;
    try {
      if (a.slug) {
        const hora = String(a.fecha).includes('T') ? String(a.fecha).slice(10) : '';
        await api('PUT', '/api/paginas/' + a.slug, { fecha: d.dataset.dia + hora });
      } else {
        const ev = agDatos.eventos.find(x => x.id === a.ev);
        await api('PUT', '/api/agenda/' + a.ev, { cuando: d.dataset.dia + 'T' + ev.cuando.slice(11, 16) });
      }
      bee('jumping');
    } catch (err) { BeeUI.avisar('No se movió: ' + err.message, { error: true }); }
    pintarAgenda();
  });

  // Diálogo crear/editar
  function pintarCamposTipo() {
    const t = $('#ag-tipo').value;
    $('#ag-bzz-caja').hidden = t !== 'bzz';
    $('#ag-contenido-caja').firstChild.textContent = t === 'ia' ? 'Prompt para la IA ' : t === 'bzz' ? 'Mensaje al bus ' : 'Nota ';
    $('#ag-contenido').placeholder = t === 'ia' ? 'Hazme un resumen de lo que cambió hoy en mis páginas' : '';
  }
  function pintarDiaRep() {
    const r = $('#ag-repetir').value; const caja = $('#ag-diarep-caja'); const sel = $('#ag-diarep');
    caja.hidden = !['semanal', 'mensual'].includes(r);
    const base = new Date(($('#ag-dia').value || fechaISO(new Date())) + 'T00:00');
    if (r === 'semanal') sel.innerHTML = NOMBRE_DIA.map((n, i) => `<option value="${i}" ${i === base.getDay() ? 'selected' : ''}>${n}</option>`).join('');
    if (r === 'mensual') sel.innerHTML = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === base.getDate() ? 'selected' : ''}>${i + 1}</option>`).join('');
  }
  $('#ag-tipo').addEventListener('change', () => { pintarCamposTipo(); if ($('#ag-tipo').value === 'bzz' && !$('#ag-contenido').value) $('#ag-contenido').value = $('#ag-plantilla').value; });
  $('#ag-plantilla').addEventListener('change', () => { $('#ag-contenido').value = $('#ag-plantilla').value; if (!$('#ag-titulo').value) $('#ag-titulo').value = $('#ag-plantilla').value === 'BZZ' ? 'Despertar a la Colmena' : $('#ag-plantilla').value ? 'Quiet: déjenme respirar' : ''; });
  $('#ag-repetir').addEventListener('change', pintarDiaRep);
  $('#ag-dia').addEventListener('change', pintarDiaRep);

  function abrirDialogo(ev, dia) {
    agEditando = ev || null;
    $('#ag-form-titulo').textContent = ev ? `${ICONO_TIPO[ev.tipo]} ${ev.titulo}` : `Programar el ${dia}`;
    $('#ag-titulo').value = ev?.titulo || '';
    $('#ag-dia').value = ev ? ev.cuando.slice(0, 10) : dia;
    $('#ag-hora').value = ev ? ev.cuando.slice(11, 16) : '09:00';
    $('#ag-tipo').value = ev?.tipo || 'nota';
    $('#ag-canal').value = ev?.canal || 'ops';
    $('#ag-contenido').value = ev?.contenido || '';
    $('#ag-plantilla').value = ev && ['BZZ', 'bzZzZzZZ'].includes(ev.contenido) ? ev.contenido : ev ? '' : 'BZZ';
    $('#ag-repetir').value = ev?.repetir?.tipo || 'una';
    pintarCamposTipo(); pintarDiaRep();
    if (ev?.repetir?.dia !== undefined) $('#ag-diarep').value = String(ev.repetir.dia);
    $('#ag-probar').hidden = !ev; $('#ag-borrar').hidden = !ev;
    const u = ev?.ultimo;
    $('#ag-detalle').innerHTML = ev ? `Próximo: ${ev.proximo ? esc(new Date(ev.proximo).toLocaleString('es-MX')) : '—'} · Último: ${u ? `<b>${esc(u.estado)}</b> ${esc(new Date(u.fecha).toLocaleString('es-MX'))}${u.error ? ` · <span class="error">${esc(u.error)}</span>` : ''}${u.resultado ? ` · ${esc(u.resultado.slice(0, 160))}` : ''}` : 'nunca'}` : '';
    if (!$('#ag-dialogo').open) $('#ag-dialogo').showModal();
    if (!ev || !BeeMovil.es()) $('#ag-titulo').focus();
  }
  $('#ag-cerrar').addEventListener('click', () => $('#ag-dialogo').close());
  $('#ag-form').addEventListener('submit', async e => {
    e.preventDefault();
    const r = $('#ag-repetir').value;
    const cuerpo = { titulo: $('#ag-titulo').value.trim(), cuando: `${$('#ag-dia').value}T${$('#ag-hora').value}`, tipo: $('#ag-tipo').value, contenido: $('#ag-contenido').value,
      repetir: { tipo: r, ...(['semanal', 'mensual'].includes(r) ? { dia: Number($('#ag-diarep').value) } : {}) } };
    if (cuerpo.tipo === 'bzz') cuerpo.canal = $('#ag-canal').value.trim() || 'ops';
    try {
      agEditando = agEditando ? await api('PUT', '/api/agenda/' + agEditando.id, cuerpo) : await api('POST', '/api/agenda', cuerpo);
      $('#ag-dialogo').close(); pintarAgenda();
    } catch (err) { $('#ag-detalle').innerHTML = `<span class="error">${esc(err.message)}</span>`; bee('failed'); }
  });
  $('#ag-probar').addEventListener('click', async () => {
    if (!agEditando) return;
    $('#ag-detalle').textContent = 'Disparando…'; bee('running');
    try {
      const r = await api('POST', `/api/agenda/${agEditando.id}/probar`);
      agEditando = r.evento;
      bee(r.estado === 'error' ? 'failed' : 'jumping');
      abrirDialogo(agEditando);
      pintarAgenda();
    } catch (err) { $('#ag-detalle').innerHTML = `<span class="error">${esc(err.message)}</span>`; bee('failed'); }
  });
  $('#ag-borrar').addEventListener('click', async () => {
    const ev = agEditando;
    if (!ev || !await BeeUI.confirmar({ titulo: '¿Borrar de la agenda?', nota: ev.titulo, boton: 'Borrar', peligro: true })) return;
    await api('DELETE', '/api/agenda/' + ev.id).catch(err => BeeUI.avisar('No se borró: ' + err.message, { error: true }));
    $('#ag-dialogo').close(); pintarAgenda();
  });

  // Avisos (badge): lo que se disparó y Art no ha visto
  async function revisarAvisos() {
    let av = [];
    try { av = (await api('GET', '/api/agenda/avisos')).avisos; } catch { return; }
    const b = $('#badge-agenda');
    b.hidden = !av.length; b.textContent = av.length;
    const caja = $('#ag-avisos');
    caja.hidden = !av.length;
    caja.innerHTML = av.length ? `<b>🔔 ${av.length} aviso${av.length > 1 ? 's' : ''} de la agenda</b><ul>${av.slice(0, 8).map(a => `<li>${ICONO_TIPO[a.tipo] || ''} <b>${esc(a.titulo)}</b> · ${esc(a.estado)} · ${esc(new Date(a.fecha).toLocaleString('es-MX'))}${a.error ? ` · <span class="error">${esc(a.error)}</span>` : ''}</li>`).join('')}</ul><button type="button" id="ag-vistos">Marcar como vistos</button>` : '';
  }
  $('#ag-avisos').addEventListener('click', async e => { if (e.target.id === 'ag-vistos') { await api('POST', '/api/agenda/avisos/vistos'); revisarAvisos(); } });
  setInterval(revisarAvisos, 30000);

  // ---------- Laboratorio: herramientas registradas que se prueban y corren aquí mismo
  let labDatos = null;
  async function vistaLaboratorio() {
    if (pagina) await guardar();
    pagina = null; mostrar('laboratorio');
    labDatos = await api('GET', '/api/herramientas');
    $('#lab-estado').className = 'aviso ' + (labDatos.terminal ? 'apagada' : 'local');
    $('#lab-estado').textContent = labDatos.terminal ? `Para correr herramientas hace falta la terminal. ${labDatos.terminal}` : `Terminal prendida: cada corrida sale en ⌨ Terminal y deja recibo. Tus herramientas viven en ${labDatos.carpeta_local}.`;
    $('#lab-lista').innerHTML = labDatos.herramientas.length ? labDatos.herramientas.map(h => `<li class="lab-tarjeta${h.lista ? '' : ' con-error'}">
      <div class="lab-cabeza"><span class="lab-icono">${esc(h.icono)}</span><b>${esc(h.nombre)}</b> <small class="lab-origen">${h.origen === 'local' ? 'tuya' : 'de BeeDocs'} · ${esc(h.id)}</small></div>
      <p>${esc(h.descripcion)}</p>
      <code>${esc(h.comando)}</code>
      ${h.lista ? '' : `<p class="error">${esc(h.errores.join(' · '))}</p>`}
      <div class="lab-botones">${h.lista ? `<button data-lab="correr" data-id="${esc(h.id)}"${labDatos.terminal ? ' disabled' : ''}>▶ Correr</button>${h.probar ? `<button class="secundario" data-lab="probar" data-id="${esc(h.id)}"${labDatos.terminal ? ' disabled' : ''}>✓ Probar</button>` : ''}` : ''}${h.pagina ? `<a href="#/p/${esc(h.pagina)}">Manual</a>` : ''}</div>
    </li>`).join('') : '<li class="nota">Todavía no hay herramientas. Registra una abajo o pon una carpeta con herramienta.json.</li>';
  }
  $('#lab-lista').addEventListener('click', async e => {
    const b = e.target.closest('button[data-lab]'); if (!b) return;
    const h = labDatos.herramientas.find(x => x.id === b.dataset.id);
    location.hash = '#/terminal';
    await vistaTerminal();
    await correrComando(`[${b.dataset.lab}] ${h.nombre}: ${b.dataset.lab === 'probar' ? h.probar : h.comando}`, () => api('POST', `/api/herramientas/${h.id}/${b.dataset.lab}`));
  });
  $('#lab-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    try {
      const h = await api('POST', '/api/herramientas', { ...f, etiquetas: String(f.etiquetas || '').split(',').map(x => x.trim()).filter(Boolean) });
      $('#lab-form-estado').textContent = `${h.nueva ? 'Registrada' : 'Actualizada'}: ${h.id} (${h.archivo})`;
      e.target.reset();
      await vistaLaboratorio();
    } catch (err) { $('#lab-form-estado').innerHTML = `<span class="error">${esc(err.message)}</span>`; }
  });

  // ---------- Conectar celular (QR de un solo uso)
  let celReloj = null;
  async function vistaCelular() {
    mostrar('celular'); clearInterval(celReloj); $('#cel-otro').hidden = true; $('#cel-qr').innerHTML = ''; $('#cel-estado').textContent = 'Preparando el código…';
    let c;
    try { c = await api('POST', '/api/emparejar'); } catch (e) { $('#cel-estado').innerHTML = `<span class="error">${esc(e.message)}</span>`; return; }
    $('#cel-qr').innerHTML = BeeQR.svg(c.url);
    const vence = Date.now() + c.vence_s * 1000, antes = await pintarDispositivos();
    const acaba = t => { clearInterval(celReloj); $('#cel-qr').innerHTML = ''; $('#cel-estado').textContent = t; $('#cel-otro').hidden = false; };
    celReloj = setInterval(async () => {
      if (location.hash !== '#/celular') return clearInterval(celReloj);
      const s = Math.round((vence - Date.now()) / 1000);
      if (s <= 0) return acaba('El código venció.');
      $('#cel-estado').textContent = `El código sirve una vez y vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.`;
      if (s % 3) return;
      const hay = await pintarDispositivos().catch(() => antes), nuevo = hay.find(d => !antes.some(a => a.id === d.id));
      if (nuevo) acaba(`✅ Listo: ${nuevo.nombre} ya está conectado.`);
    }, 1000);
  }
  async function pintarDispositivos() {
    const { dispositivos } = await api('GET', '/api/dispositivos');
    $('#cel-lista').innerHTML = dispositivos.map(d => `<li>${esc(d.nombre)} <small>${esc(d.creado.slice(0, 10))}</small> <button type="button" class="secundario" data-quitar="${esc(d.id)}">Quitar</button></li>`).join('') || '<li class="nota">Todavía no hay ninguno.</li>';
    return dispositivos;
  }
  $('#cel-otro').addEventListener('click', vistaCelular);
  $('#cel-lista').addEventListener('click', async e => {
    const b = e.target.closest('[data-quitar]'); if (!b) return;
    b.disabled = true;
    try { await api('POST', `/api/dispositivos/${b.dataset.quitar}/quitar`); await pintarDispositivos(); } catch (err) { $('#cel-estado').textContent = err.message; }
  });
  function nombreDispositivo() {
    const u = navigator.userAgent, m = u.match(/Android [^;)]*; ([^;)]+)/);
    if (m && m[1].trim() !== 'K') return m[1].replace(/ Build\/.*/, '').trim();
    return /Android/.test(u) ? 'Android' : /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Windows/.test(u) ? 'Computadora Windows' : /Mac/.test(u) ? 'Mac' : 'Computadora';
  }
  // El código llega en el # de la dirección, así que no viaja al servidor hasta que se canjea.
  async function emparejar(codigo, sigue) {
    const d = await api('POST', '/api/emparejar/usar', { codigo, nombre: nombreDispositivo() });
    token = d.token; try { localStorage.setItem(TOKEN_KEY, token); } catch { /* sin almacenamiento */ }
    history.replaceState(null, '', sigue === 'celular' ? '#/celular' : '#/');
    return rutear();
  }

  // ---------- Pestañas de apps propias (datos/config.json). Each app stays loaded while you move around BeeDocs.
  let apps = [];
  async function cargarApps() {
    apps = (await api('GET', '/api/pestanas').catch(() => ({ pestanas: [] }))).pestanas;
    apps.forEach((p, i) => {
      const b = document.createElement('button'); b.dataset.vista = 'app/' + i; b.textContent = `${p.icono} ${p.nombre}`;
      document.querySelector('.vistas').append(b);
    });
  }
  function vistaApp(i) {
    const p = apps[i]; if (!p) throw new Error('Esa pestaña ya no está en la configuración.');
    const caja = $('#vista-app'); let marco = caja.querySelector(`iframe[data-i="${i}"]`);
    if (!marco) {
      marco = document.createElement('iframe'); marco.dataset.i = i; marco.title = p.nombre; marco.src = p.url;
      marco.allow = 'publickey-credentials-get *; publickey-credentials-create *; camera *; microphone *; fullscreen *; autoplay *; clipboard-write *';
      caja.append(marco);
    }
    caja.querySelectorAll('iframe').forEach(x => { x.hidden = x !== marco; });
    mostrar('app');
  }

  // ---------- Rutas
  async function rutear() {
    const h = location.hash;
    try {
      if (h.startsWith('#/p/')) { if (pagina && pagina.slug !== h.slice(4)) await guardar(); return await abrir(h.slice(4)); }
      if (h.startsWith('#/app/')) return vistaApp(Number(h.slice(6)));
      if (h === '#/tabla') return await vistaTabla();
      if (h === '#/grafo') return await vistaGrafo();
      if (h === '#/arbol') return await vistaArbol();
      if (h === '#/recibos') return await vistaRecibos();
      if (h === '#/ia') return await vistaIA();
      if (h === '#/terminal') return await vistaTerminal();
      if (h === '#/agenda') return await vistaAgenda();
      if (h === '#/laboratorio') return await vistaLaboratorio();
      if (h === '#/celular') return await vistaCelular();
      if (h.startsWith('#/emparejar/')) { const [, , codigo, sigue] = h.split('/'); return await emparejar(codigo, sigue); }
      const lista = await cargarLista();
      if (lista[0]) location.hash = '#/p/' + (lista.find(p => p.slug === 'inicio') || lista[0]).slug;
    } catch (e) {
      mostrar('pagina'); $('#bloques').innerHTML = `<p class="error">${esc(e.message)}</p>`;
    }
  }
  addEventListener('hashchange', rutear);
  addEventListener('beforeunload', () => { if (timer && pagina) navigator.sendBeacon?.('/api/noop'); });

  (async () => {
    await cargarApps();
    await cargarLista();
    const s = await api('GET', '/api/salud').catch(() => null);
    $('#poner-token').hidden = !s?.protegido;
    if (token) $('#poner-token').textContent = '🔑 Cambiar token';
    $('#app-servidor').hidden = !navigator.userAgent.includes('BeeDocsApp/'); // solo la app de Android entiende ese enlace
    if (s?.dueno) window.BeeCompanion?.nombre?.(s.dueno);
    if (s) $('#estado-servidor').textContent = `v${s.version} · ${s.paginas} páginas · ${s.recibos.ok ? 'recibos ✓' : 'recibos ⚠️'}${s.protegido ? ' · 🔒' : ''} · IA ${s.ia.nube ? '☁' : '🏠'} ${s.ia.proveedor}${s.terminal ? ' · ⌨' : ''}`;
    rutear();
    revisarAvisos();
  })();
})();
