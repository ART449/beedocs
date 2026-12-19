// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — almacén de páginas en Markdown con frontmatter.
// Cada página es un archivo .md legible y editable en VS Code, versionable en GitBee.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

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

// Frontmatter simple: líneas "clave: valor" entre '---'. Valores escalares de texto.
function parsear(texto) {
  const meta = {};
  let cuerpo = texto;
  if (texto.startsWith('---\n')) {
    const fin = texto.indexOf('\n---\n', 4);
    if (fin !== -1) {
      const bloque = texto.slice(4, fin);
      cuerpo = texto.slice(fin + 5);
      for (const linea of bloque.split('\n')) {
        const i = linea.indexOf(':');
        if (i <= 0) continue;
        const clave = linea.slice(0, i).trim();
        let valor = linea.slice(i + 1).trim();
        if (valor.startsWith('"') && valor.endsWith('"')) {
          try { valor = JSON.parse(valor); } catch { /* deja el texto tal cual */ }
        }
        meta[clave] = valor;
      }
    }
  }
  return { meta, cuerpo: cuerpo.replace(/^\n/, '') };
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
    return { slug, ...meta, titulo: meta.titulo || slug, cuerpo };
  }

  listar() {
    return fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.md'))
      .map(f => this.leer(f.slice(0, -3)))
      .filter(Boolean)
      .sort((a, b) => String(b.actualizado || '').localeCompare(String(a.actualizado || '')));
  }

  guardar({ slug, titulo, cuerpo, ...propiedades }) {
    const s = slug || slugify(titulo);
    const previo = this.leer(s);
    const ahora = new Date().toISOString();
    const meta = {
      ...(previo ? Object.fromEntries(Object.entries(previo).filter(([k]) => !['slug', 'cuerpo'].includes(k))) : {}),
      ...propiedades,
      titulo: titulo || previo?.titulo || s,
      creado: previo?.creado || ahora,
      actualizado: ahora,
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
