// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — cuadros propios para preguntar, confirmar y avisar.
// prompt(), confirm() y alert() no salen dentro del WebView de Android: aquí no se usan.
'use strict';
(function () {
  let dlg = null, aviso = null, tAviso = null;

  function armar() {
    dlg = document.createElement('dialog');
    dlg.className = 'ag-dialogo bee-dialogo'; dlg.id = 'bee-dialogo';
    dlg.innerHTML = `<form method="dialog"><h3></h3><div class="nota"></div><label><span></span><input autocomplete="off"></label>
      <div class="fila acciones"><button class="principal" value="si"></button><button type="button" class="secundario">Cancelar</button></div></form>`;
    dlg.querySelector('.secundario').onclick = () => dlg.close('');
    document.body.append(dlg);
  }

  function abrir({ titulo, nota = '', etiqueta = '', valor = null, boton = 'Aceptar', peligro = false }) {
    if (!dlg) armar();
    if (dlg.open) dlg.close('');
    const caja = dlg.querySelector('label'); const input = dlg.querySelector('input'); const si = dlg.querySelector('.principal');
    dlg.querySelector('h3').textContent = titulo;
    dlg.querySelector('.nota').textContent = nota; dlg.querySelector('.nota').hidden = !nota;
    caja.hidden = valor === null; caja.querySelector('span').textContent = etiqueta; input.value = valor ?? '';
    si.textContent = boton; si.classList.toggle('peligro', peligro);
    return new Promise(resolve => {
      dlg.returnValue = '';
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'si' ? (valor === null ? true : input.value) : null), { once: true });
      dlg.showModal();
      if (valor !== null) { input.focus(); input.select(); }
    });
  }

  window.BeeUI = {
    // Devuelve el texto, o null si cancelan.
    pedirTexto: op => abrir({ valor: '', ...op }),
    // Devuelve true o false.
    confirmar: async op => (await abrir({ ...op, valor: null })) === true,
    // Aviso corto abajo. Con { boton, accion } trae un botón (p. ej. Deshacer).
    avisar(texto, { boton, accion, error = false } = {}) {
      if (!aviso) { aviso = document.createElement('div'); aviso.className = 'bee-aviso'; aviso.setAttribute('role', 'status'); document.body.append(aviso); }
      clearTimeout(tAviso);
      aviso.className = 'bee-aviso' + (error ? ' con-error' : '');
      aviso.replaceChildren(Object.assign(document.createElement('span'), { textContent: texto }));
      if (boton) {
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: boton });
        b.onclick = () => { aviso.hidden = true; accion(); };
        aviso.append(b);
      }
      aviso.hidden = false;
      tAviso = setTimeout(() => { aviso.hidden = true; }, boton || error ? 8000 : 3500);
    },
  };
})();
