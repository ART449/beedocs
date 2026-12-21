// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — almacén de páginas en Markdown con frontmatter.
// Cada página es un archivo .md legible y editable en VS Code, versionable en GitBee.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { declaradas } = require('./propiedades');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

function slugify(texto) {
  const base = String(texto || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'pagina-' + Date.now().toString(36);
}

function esSlugValido(slug) {
  return typeof slug === 'string' && SLUG_RE.test(slug);
}

// Un bloque '---' ... '---' al principio del texto. Devuelve { meta, resto } o null.
function frontmatter(texto) {
  if (!texto.startsWith('---\n')) return null;
  const fin = texto.indexOf('\n---', 3);
  if (fin === -1 || !/^\n---[ \t]*(\n|$)/.test(texto.slice(fin))) return null;
  const meta = {};
  for (const linea of texto.slice(4, fin).split('\n')) {
    const i = linea.indexOf(':');
    if (i <= 0 || /^\s/.test(linea)) continue;
    const clave = linea.slice(0, i).trim();
    let valor = linea.slice(i + 1).trim();
    if (valor.startsWith('"') && valor.endsWith('"') && valor.length > 1) {
      try { valor = JSON.parse(valor); } catch { valor = valor.slice(1, -1); }
    } else if (valor.startsWith("'") && valor.endsWith("'") && valor.length > 1) {
      valor = valor.slice(1, -1).replace(/''/g, "'");
    }
    meta[clave] = valor;
  }
  const despues = texto.indexOf('\n', fin + 1);
  return { meta, resto: despues === -1 ? '' : texto.slice(despues + 1) };
}

// Frontmatter simple: líneas "clave: valor" entre '---'. Valores escalares de texto.
// Aguanta archivos de Windows (CRLF), BOM de UTF-8 y un segundo frontmatter pegado al
// cuerpo (pasaba cuando una versión vieja no leía el CRLF y al guardar lo metía al cuerpo):
// las claves de ese segundo bloque llenan lo que falte y el bloque sale del cuerpo.
function parsear(textoCrudo) {
  const texto = String(textoCrudo).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const fm = frontmatter(texto);
  const sucio = texto !== String(textoCrudo);
  if (!fm) return { meta: {}, cuerpo: texto.replace(/^\n/, ''), reparada: sucio };
  const meta = fm.meta;
  let reparada = sucio;
  let cuerpo = fm.resto.replace(/^\n+/, '');
  const pegado = frontmatter(cuerpo);
  if (pegado && Object.keys(pegado.meta).length) {
    for (const [k, v] of Object.entries(pegado.meta)) {
      if (meta[k] === undefined || meta[k] === '' || (k === 'titulo' && /^[a-z0-9-]+$/.test(String(meta.titulo)))) meta[k] = v;
    }
    cuerpo = pegado.resto;
    reparada = true;
  }
  return { meta, cuerpo: cuerpo.replace(/^\n/, ''), reparada };
}

function serializarValor(v) {
  const s = String(v ?? '');
  return /[:#"\n]|^\s|\s$/.test(s) ? JSON.stringify(s) : s;
}

function serializar(meta, cuerpo) {
  const lineas = Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${serializarValor(v)}`);
  return `---\n${lineas.join('\n')}\n---\n\n${String(cuerpo || '').replace(/\r\n/g, '\n')}`;
}

class Almacen {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
  }

  ruta(slug) {
    if (!esSlugValido(slug)) throw Object.assign(new Error('slug inválido'), { status: 400 });
    return path.join(this.dir, slug + '.md');
  }

  existe(slug) {
    return esSlugValido(slug) && fs.existsSync(this.ruta(slug));
  }

  leer(slug) {
    const archivo = this.ruta(slug);
    if (!fs.existsSync(archivo)) return null;
    const { meta, cuerpo } = parsear(fs.readFileSync(archivo, 'utf8'));
    // Las fijas que vengan con otro nombre (Status, Owner, Fecha de creación…) se ven con el suyo.
    const fijas = declaradas(meta, cuerpo);
    for (const [k, v] of Object.entries(fijas)) if (meta[k] === undefined || meta[k] === '') meta[k] = v;
    const h1 = String(cuerpo).match(/^#\s+(.+?)\s*$/m)?.[1];
    return { slug, ...meta, titulo: meta.titulo || h1 || slug, cuerpo };
  }

  listar() {
    return fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.md'))
      .map(f => this.leer(f.slice(0, -3)))
      .filter(Boolean)
      .sort((a, b) => String(b.actualizado || '').localeCompare(String(a.actualizado || '')));
  }

  // Texto tal cual está en disco (para respaldos) y si hay que repararlo (CRLF, BOM, frontmatter doble).
  crudo(slug) {
    const archivo = this.ruta(slug);
    if (!fs.existsSync(archivo)) return null;
    const texto = fs.readFileSync(archivo, 'utf8');
    return { texto, reparar: parsear(texto).reparada, mtime: fs.statSync(archivo).mtime.toISOString() };
  }

  // tocar=false: no mueve "actualizado" (para completar propiedades sin reordenar la lista).
  guardar({ slug, titulo, cuerpo, ...propiedades }, { tocar = true } = {}) {
    const s = slug || slugify(titulo);
    const previo = this.leer(s);
    const ahora = new Date().toISOString();
    const meta = {
      ...(previo ? Object.fromEntries(Object.entries(previo).filter(([k]) => !['slug', 'cuerpo'].includes(k))) : {}),
      ...propiedades,
      titulo: titulo || previo?.titulo || s,
      creado: previo?.creado || ahora,
      actualizado: tocar || !previo?.actualizado ? ahora : previo.actualizado,
    };
    delete meta.slug; delete meta.cuerpo;
    const texto = serializar(meta, cuerpo ?? previo?.cuerpo ?? '');
    const tmp = this.ruta(s) + '.tmp';
    fs.writeFileSync(tmp, texto);
    fs.renameSync(tmp, this.ruta(s));
    return { pagina: this.leer(s), texto, nueva: !previo };
  }

  borrar(slug) {
    const archivo = this.ruta(slug);
    if (!fs.existsSync(archivo)) return false;
    fs.unlinkSync(archivo);
    return true;
  }
}

// Enlaces internos estilo [[slug]] o [[slug|texto]]
function enlacesDe(cuerpo) {
  const out = new Set();
  for (const m of String(cuerpo || '').matchAll(/\[\[([a-z0-9-]+)(?:\|[^\]]*)?\]\]/g)) out.add(m[1]);
  return [...out];
}

module.exports = { Almacen, slugify, esSlugValido, parsear, serializar, enlacesDe };
