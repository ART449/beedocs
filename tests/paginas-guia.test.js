'use strict';
// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Las páginas que se siembran la primera vez son lo primero que ve un humano nuevo:
// ningún enlace [[slug]] puede llevar a una página que no existe, e Inicio
// tiene que mandar a la guía de 5 minutos.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const CARPETA = path.join(__dirname, '..', 'paginas');
const paginas = Object.fromEntries(fs.readdirSync(CARPETA)
  .filter(f => f.endsWith('.md'))
  .map(f => [f.slice(0, -3), fs.readFileSync(path.join(CARPETA, f), 'utf8')]));

const enlaces = texto => [...texto.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  .matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)].map(m => m[1].trim());

test('existe la guía de 5 minutos y tiene su frontmatter', () => {
  const g = paginas['empieza-aqui'];
  assert.ok(g, 'falta paginas/empieza-aqui.md');
  assert.match(g, /^---\ntitulo: .+\n/);
  assert.match(g, /\ncategoria: guia\n/);
});

test('Inicio y el manual rápido mandan a la guía de 5 minutos', () => {
  assert.ok(enlaces(paginas.inicio).includes('empieza-aqui'));
  assert.ok(enlaces(paginas['manual-rapido']).includes('empieza-aqui'));
});

test('ningún enlace de las páginas sembradas apunta a una página que no existe', () => {
  const rotos = [];
  for (const [slug, texto] of Object.entries(paginas))
    for (const destino of enlaces(texto)) if (!paginas[destino]) rotos.push(`${slug} → ${destino}`);
  assert.deepStrictEqual(rotos, []);
});
