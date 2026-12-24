// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Candados de la interfaz: lo que rompe el celular sin que nadie se dé cuenta.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PUB = path.join(__dirname, '..', 'public');
const leer = f => fs.readFileSync(path.join(PUB, f), 'utf8');
const html = leer('index.html');
const sinComentarios = s => s.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

test('interfaz: nada de prompt(), confirm() ni alert() (no salen en el WebView de Android)', () => {
  for (const f of fs.readdirSync(PUB).filter(x => x.endsWith('.js'))) {
    assert.doesNotMatch(sinComentarios(leer(f)), /(?<![.\w])(prompt|confirm|alert)\(/, f);
  }
});

test('interfaz: los archivos que pide index.html existen', () => {
  const locales = [...html.matchAll(/(?:src|href)="\/([\w.-]+)"/g)].map(m => m[1]);
  assert.ok(locales.includes('movil.js') && locales.includes('movil.css') && locales.includes('dialogos.js'));
  for (const f of locales) assert.ok(fs.existsSync(path.join(PUB, f)), f);
});

test('interfaz: cada #id que usan app.js y movil.js existe', () => {
  const codigo = leer('app.js') + leer('movil.js');
  const hay = new Set([...(html + codigo).matchAll(/\bid=\\?"([\w-]+)"/g), ...codigo.matchAll(/\bid: '([\w-]+)'|\.id = '([\w-]+)'/g)].flatMap(m => m.slice(1)).filter(Boolean));
  for (const [, id] of codigo.matchAll(/\$\('#([\w-]+)'\)/g)) assert.ok(hay.has(id), '#' + id);
});

test('interfaz: movil.js y movil.css cortan en la misma medida', () => {
  const corte = '(max-width: 760px), (pointer: coarse) and (max-height: 500px)';
  assert.ok(leer('movil.js').includes(corte));
  assert.ok(leer('movil.css').includes(`@media ${corte} {`));
});
