// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Renderizador de bloques "colmena-ui", portado del contrato de Colmena/apps/ui-block-demo.
// Un bloque ```colmena-ui {json}``` dentro de la página se dibuja como tarjeta, checklist, etc.
'use strict';
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enlaceSeguro = u => /^https?:\/\//i.test(String(u || '')) ? esc(u) : '';

  const R = {
    card: c => `<h4>${esc(c.title)}</h4><div>${esc(c.description)}</div>${(c.meta || []).length ? `<div class="meta">${c.meta.map(esc).join(' · ')}</div>` : ''}${(c.actions || []).filter(a => enlaceSeguro(a.url)).map(a => `<div class="widget-acciones"><a href="${enlaceSeguro(a.url)}" target="_blank" rel="noopener">${esc(a.label)}</a></div>`).join('')}`,
    checklist: c => `<h4>${esc(c.title)}</h4><ul style="list-style:none;padding:0">${(c.items || []).map(i => `<li>${i.checked ? '☑' : '☐'} ${esc(i.label)}</li>`).join('')}</ul>`,
    status_panel: c => `<h4>${esc(c.title)}</h4>${(c.items || []).map(i => `<div><span class="st st-${esc(i.status)}">${esc(i.status)}</span><b>${esc(i.label)}</b> <span class="meta">${esc(i.detail)}</span></div>`).join('')}`,
    logs_panel: c => `<h4>${esc(c.title)}</h4>${(c.lines || []).map(l => `<div style="font-family:var(--mono);font-size:12px"><span class="meta">${esc(l.time)}</span> <span class="st st-${esc(l.level)}">${esc(l.level)}</span> ${esc(l.message)}</div>`).join('')}`,
    data_table: c => {
      const cols = c.columns || Object.keys((c.rows || [])[0] || {});
      return `<h4>${esc(c.title)}</h4><table class="tabla-simple"><tr>${cols.map(k => `<th>${esc(k)}</th>`).join('')}</tr>${(c.rows || []).map(r => `<tr>${cols.map(k => `<td>${esc(Array.isArray(r) ? r[cols.indexOf(k)] : r[k])}</td>`).join('')}</tr>`).join('')}</table>`;
    },
    cognitive_triage: c => `<h4>${esc(c.title)}</h4><div class="triage">${(c.layers || []).map(l => `<div><b>${esc(l.title)}</b><ul>${(l.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')}</div>`,
    text: c => `<h4>${esc(c.title)}</h4><div>${esc(c.body || c.text)}</div>`,
  };

  window.BeeWidgets = {
    tipos: Object.keys(R),
    render(json) {
      let datos;
      try { datos = JSON.parse(json); } catch (e) { return `<div class="error">JSON inválido: ${esc(e.message)}</div>`; }
      const c = datos.component || datos;
      const f = R[c.type];
      return f ? f(c) : `<div class="error">Tipo de bloque desconocido: ${esc(c.type)}. Soportados: ${Object.keys(R).join(', ')}</div>`;
    },
    ejemplo: () => JSON.stringify({ component: { type: 'status_panel', title: 'Estado', items: [{ label: 'INBEEBOX', status: 'done', detail: 'bus arriba' }, { label: 'GitBee', status: 'warning', detail: 'revisar Necua' }] } }, null, 2),
  };
})();
