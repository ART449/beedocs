// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — árbol genealógico de las páginas: qué nació primero y de qué salió cada una.
// Puro (sin disco ni reloj): recibe las páginas y devuelve el árbol. Cero dependencias.
'use strict';

// 'AAAA-MM-DD' de lo que venga (ISO completo, fecha suelta o Date). '' si no es una fecha.
function aDia(valor) {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? '' : valor.toISOString().slice(0, 10);
  const m = String(valor ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

// `origen: slug` o `origen: [[slug]]` en las propiedades de la página.
function origenDeclarado(valor) {
  const t = String(Array.isArray(valor) ? valor[0] ?? '' : valor ?? '').trim();
  return (t.match(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/)?.[1] ?? t).trim().toLowerCase();
}

const diasEntre = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/**
 * paginas: [{ slug, titulo, icono, categoria, creado, fecha, origen, cuerpo }]
 * enlacesDe(cuerpo) -> [slug]
 * fechaArchivo(slug) -> fecha del archivo en disco (para la página que no trae ninguna).
 *
 * Cuándo nació una página: la más vieja entre `fecha` y `creado` (una página migrada trae en
 * `fecha` su día original y en `creado` el día de la mudanza). Sin ninguna, la del archivo,
 * marcada como aproximada.
 *
 * De qué salió:
 *   1. Lo que diga su propiedad `origen` (eso manda y sale como línea firme).
 *   2. Si no dice nada, se sugiere: la página más reciente, nacida antes, que ella misma
 *      enlaza; si no enlaza a ninguna más vieja, la más reciente que la enlaza a ella.
 *      Lo sugerido sale marcado, nunca como dicho por el dueño.
 */
function genealogia(paginas, enlacesDe, { fechaArchivo = () => '', hoy = new Date() } = {}) {
  const porSlug = new Map();
  for (const p of paginas) {
    const dias = [['fecha', aDia(p.fecha)], ['creado', aDia(p.creado)]].filter(([, d]) => d).sort((a, b) => a[1].localeCompare(b[1]));
    let [fuente, nacio] = dias[0] || ['', ''];
    let aprox = false;
    if (!nacio) { nacio = aDia(fechaArchivo(p.slug)); fuente = nacio ? 'archivo' : ''; aprox = !!nacio; }
    porSlug.set(p.slug, {
      id: p.slug, titulo: p.titulo || p.slug, icono: p.icono || '', categoria: p.categoria || '',
      nacio, aprox, fuente, padre: null, sugerido: false, nivel: 0, hijos: [], descendientes: 0,
    });
  }

  const salientes = new Map(), entrantes = new Map();
  for (const p of paginas) {
    const dest = [...new Set(enlacesDe(p.cuerpo || ''))].filter(s => s !== p.slug && porSlug.has(s));
    salientes.set(p.slug, dest);
    for (const s of dest) { if (!entrantes.has(s)) entrantes.set(s, []); entrantes.get(s).push(p.slug); }
  }

  // Orden de nacimiento estable: por día; el mismo día (una mudanza trae cientos) va primero la
  // más citada, que suele ser el tronco, y luego por slug. Orden total: nunca hay ciclos sugeridos.
  const clave = n => `${n.nacio || '9999-99-99'} ${String(999999 - (entrantes.get(n.id)?.length || 0)).padStart(6, '0')} ${n.id}`;
  const antes = (a, b) => clave(a) < clave(b);

  const avisos = [];
  for (const p of paginas) {
    const n = porSlug.get(p.slug);
    const dicho = origenDeclarado(p.origen);
    if (dicho) {
      if (dicho === n.id) avisos.push({ pagina: n.id, aviso: 'su origen apunta a sí misma' });
      else if (!porSlug.has(dicho)) avisos.push({ pagina: n.id, aviso: `su origen «${dicho}» no existe` });
      else { n.padre = dicho; continue; }
    }
    if (!n.nacio) continue;
    const masReciente = lista => lista.map(s => porSlug.get(s)).filter(x => x.nacio && antes(x, n)).sort((a, b) => clave(b).localeCompare(clave(a)))[0];
    const sugerida = masReciente(salientes.get(n.id) || []) || masReciente(entrantes.get(n.id) || []);
    if (sugerida) { n.padre = sugerida.id; n.sugerido = true; }
  }

  // Un origen dicho a mano puede cerrar un ciclo (A sale de B, B sale de A): se corta en el que lo cierra.
  for (const n of porSlug.values()) {
    const vistos = new Set([n.id]);
    for (let x = n; x.padre; x = porSlug.get(x.padre)) {
      if (vistos.has(x.padre)) {
        avisos.push({ pagina: x.id, aviso: `su origen «${x.padre}» cerraba un ciclo; se dejó como raíz` });
        x.padre = null; x.sugerido = false;
        break;
      }
      vistos.add(x.padre);
    }
  }

  const orden = [...porSlug.values()].sort((a, b) => clave(a).localeCompare(clave(b)));
  for (const n of orden) if (n.padre) porSlug.get(n.padre).hijos.push(n.id);
  const raices = orden.filter(n => !n.padre);
  const bajar = (n, nivel) => {
    n.nivel = nivel;
    n.descendientes = n.hijos.reduce((s, h) => s + 1 + bajar(porSlug.get(h), nivel + 1), 0);
    return n.descendientes;
  };
  raices.forEach(r => bajar(r, 0));

  const conFecha = orden.filter(n => n.nacio);
  const primera = conFecha[0] || null;
  const ultima = conFecha[conFecha.length - 1] || null;
  const dia = aDia(hoy);
  return {
    nodos: orden,
    familias: raices.filter(r => r.hijos.length).map(r => r.id),
    sueltas: raices.filter(r => !r.hijos.length).map(r => r.id),
    avisos,
    resumen: {
      paginas: orden.length,
      familias: raices.filter(r => r.hijos.length).length,
      sueltas: raices.filter(r => !r.hijos.length).length,
      primera: primera && { id: primera.id, titulo: primera.titulo, icono: primera.icono, nacio: primera.nacio, aprox: primera.aprox },
      ultima: ultima && { id: ultima.id, nacio: ultima.nacio },
      diasConstruyendo: primera && dia ? Math.max(0, diasEntre(primera.nacio, dia)) : 0,
      aproximadas: orden.filter(n => n.aprox).length,
      sinFecha: orden.length - conFecha.length,
      dichos: orden.filter(n => n.padre && !n.sugerido).length,
      sugeridos: orden.filter(n => n.sugerido).length,
    },
  };
}

module.exports = { genealogia, aDia, origenDeclarado };
