// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — propiedades fijas de cada página: categoria, estado, dueno, fecha.
// Reconoce los nombres que traen las páginas migradas (Notion, Obsidian, otras sillas)
// y completa lo que falte sin pisar nunca un valor que ya existe.
'use strict';

const FIJAS = ['categoria', 'estado', 'dueno', 'fecha'];

// Nombre normalizado (minúsculas, sin acentos, espacios → _) → propiedad fija.
const ALIAS = {
  categoria: ['categoria', 'category', 'categorias', 'categories', 'tipo', 'type', 'area', 'seccion', 'section', 'clase'],
  estado: ['estado', 'status', 'state', 'estatus', 'etapa', 'stage', 'fase'],
  dueno: ['dueno', 'owner', 'duena', 'responsable', 'autor', 'author', 'asignado', 'assignee', 'assigned_to', 'asignado_a', 'created_by', 'creado_por', 'propietario'],
  fecha: ['fecha', 'date', 'due', 'due_date', 'vence', 'fecha_limite', 'deadline', 'created', 'created_time', 'creado_el', 'fecha_de_creacion', 'last_edited_time', 'updated'],
};
const ALIAS_A_FIJA = new Map();
for (const [fija, lista] of Object.entries(ALIAS)) for (const a of lista) ALIAS_A_FIJA.set(a, fija);

function normalizarClave(k) {
  return String(k || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

// Palabras del título/slug → categoría. El primero que cuadre gana.
const CATEGORIAS = [
  ['comercial', /\b(brief|comercial|venta|ventas|cliente|clientes|cotizacion|propuesta|precio|precios|pitch)\b/],
  ['tablero', /\b(dashboard|tablero|panel|metricas|kpi)\b/],
  ['catalogo', /\b(catalogo|inventario|productos?)\b/],
  ['guia', /\b(manual|guia|instructivo|tutorial|como|inicio|empieza|ejemplo|bienvenid[oa])\b/],
  ['doctrina', /\b(regla|reglas|doctrina|politica|politicas|principios|licencia)\b/],
  ['handoff', /\b(handoff|relevo|encargo)\b/],
  ['agenda', /\b(agenda|bitacora|junta|reunion|minuta)\b/],
  ['creativo', /\b(rola|rolas|cancion|letra|guion|comic|video|musica|fuga|bares|historia)\b/],
];

function plano(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
}

function categoriaPorNombre(titulo, slug) {
  const t = ` ${plano(titulo)} ${plano(slug)} `;
  for (const [cat, re] of CATEGORIAS) if (re.test(t)) return cat;
  return 'general';
}

// Solo la parte de fecha (YYYY-MM-DD o YYYY-MM-DDTHH:MM); si no se entiende, null.
function aFecha(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (m) return m[4] ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // 21/12/2026 (día/mes/año, como en México)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s); // "December 21, 2026 6:22 PM" de Notion
  if (!Number.isNaN(d.getTime()) && /\d{4}/.test(s)) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return null;
}

// Propiedades estilo export de Notion: justo debajo del "# Título", líneas "Clave: valor"
// hasta la primera línea vacía. Solo se toman las que son alias de una fija.
function propsDelCuerpo(cuerpo) {
  const out = {};
  const lineas = String(cuerpo || '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lineas.length && !lineas[i].trim()) i++;
  if (i < lineas.length && /^#\s/.test(lineas[i])) i++;
  while (i < lineas.length && !lineas[i].trim()) i++;
  for (; i < lineas.length && lineas[i].trim(); i++) {
    const m = lineas[i].match(/^\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ _-]{2,30}):\s+(.+?)\s*$/);
    if (!m) break;
    const fija = ALIAS_A_FIJA.get(normalizarClave(m[1]));
    if (fija && out[fija] === undefined) out[fija] = m[2];
  }
  return out;
}

// Lo que la página ya dice de sus fijas (frontmatter con su nombre o un alias, o líneas
// tipo Notion en el cuerpo). No inventa nada.
function declaradas(meta, cuerpo) {
  const out = {};
  for (const f of FIJAS) if (meta[f] !== undefined && String(meta[f]).trim() !== '') out[f] = String(meta[f]).trim();
  for (const [k, v] of Object.entries(meta)) {
    const fija = ALIAS_A_FIJA.get(normalizarClave(k));
    if (fija && out[fija] === undefined && String(v ?? '').trim() !== '') out[fija] = String(v).trim();
  }
  const delCuerpo = propsDelCuerpo(cuerpo);
  for (const [f, v] of Object.entries(delCuerpo)) if (out[f] === undefined) out[f] = v;
  if (out.fecha !== undefined) out.fecha = aFecha(out.fecha) || out.fecha;
  return out;
}

// Completa las cuatro fijas. Devuelve { valores, origen } donde origen[f] es
// 'pagina' (ya estaba), 'alias' (venía con otro nombre), 'deducida' o 'falta'.
function completar(pagina, { dueno = '', fechaArchivo = null, estadoDefecto = 'por revisar' } = {}) {
  const meta = pagina || {};
  const ya = declaradas(meta, meta.cuerpo);
  const valores = {}; const origen = {};
  for (const f of FIJAS) {
    if (ya[f] !== undefined) { valores[f] = ya[f]; origen[f] = String(meta[f] ?? '').trim() ? 'pagina' : 'alias'; }
  }
  if (valores.categoria === undefined) { valores.categoria = categoriaPorNombre(meta.titulo, meta.slug); origen.categoria = 'deducida'; }
  if (valores.estado === undefined) { valores.estado = estadoDefecto; origen.estado = 'deducida'; }
  if (valores.fecha === undefined) {
    const f = aFecha(meta.creado) || aFecha(fechaArchivo);
    if (f) { valores.fecha = f.slice(0, 10); origen.fecha = 'deducida'; } else origen.fecha = 'falta';
  }
  if (valores.dueno === undefined) {
    if (String(dueno).trim()) { valores.dueno = String(dueno).trim(); origen.dueno = 'deducida'; } else origen.dueno = 'falta';
  }
  return { valores, origen };
}

module.exports = { FIJAS, ALIAS, normalizarClave, categoriaPorNombre, aFecha, propsDelCuerpo, declaradas, completar };
