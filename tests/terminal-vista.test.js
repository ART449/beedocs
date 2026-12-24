// © 2026 iArtLabs / Javier Arturo Torres Casillas
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { montar } = require('../public/terminal-vista');

function nodo() {
  const clases = new Set();
  return {
    dataset: {}, atributos: {}, eventos: {}, nodos: [],
    clientHeight: 140, scrollHeight: 140, scrollTop: 0,
    texto: '', hidden: false,
    addEventListener(n, fn) { this.eventos[n] = fn; },
    setAttribute(n, v) { this.atributos[n] = v; },
    appendChild(n) { this.nodos.push(n); this.scrollHeight += 40; },
    set textContent(s) { this.texto = s; this.nodos = []; },
    get textContent() { return this.texto; },
    focus(opciones) { this.foco = opciones; },
    classList: { toggle(c) { if (clases.has(c)) { clases.delete(c); return false; } clases.add(c); return true; } },
  };
}

function interfaz() {
  const ids = new Map(['vista-terminal', 'term-insignia', 'term-estado', 'term-salida', 'term-vacia', 'term-ajuste', 'term-final'].map(i => [i, nodo()]));
  return { buscar: i => ids.get(i), vista: montar({ getElementById: i => ids.get(i), createElement: nodo }) };
}

test('Terminal pinta estado y conserva detalles válidos sin HTML', () => {
  const { buscar, vista } = interfaz();
  vista.estado('apagada', '<b>deshabilitada</b>');
  assert.equal(buscar('vista-terminal').dataset.estado, 'apagada');
  assert.equal(buscar('term-insignia').textContent, 'Apagada');
  assert.equal(buscar('term-estado').textContent, '<b>deshabilitada</b>');
  vista.estado('cortada');
  assert.equal(buscar('term-insignia').textContent, 'Sin cierre confirmado');
  vista.estado('toString');
  assert.equal(buscar('vista-terminal').dataset.estado, 'cortada');
});

test('Terminal sigue la salida solo al estar abajo, y puede saltar al final', () => {
  const { buscar, vista } = interfaz();
  const salida = buscar('term-salida');
  vista.escribir('<span>literal</span>\n', 'err');
  assert.equal(salida.nodos[0].textContent, '<span>literal</span>\n');
  assert.equal(salida.nodos[0].className, 'err');
  assert.equal(salida.scrollTop, 180);
  salida.scrollTop = 0;
  vista.escribir('otra línea\n');
  assert.equal(salida.scrollTop, 0);
  assert.equal(buscar('term-vacia').hidden, true);
  const ajuste = buscar('term-ajuste');
  ajuste.eventos.click();
  assert.equal(ajuste.atributos['aria-pressed'], 'true');
  assert.equal(salida.scrollTop, 0);
  buscar('term-final').eventos.click();
  assert.equal(salida.scrollTop, salida.scrollHeight);
  assert.deepEqual(salida.foco, { preventScroll: true });
  vista.limpiar();
  assert.equal(salida.nodos.length, 0);
  assert.equal(buscar('term-vacia').hidden, false);
});

// ── Intérprete ANSI ────────────────────────────────────────────────────────
const { crearAnalizador, aplicarSgr, color256 } = require('../public/terminal-vista');

function nodoDom(padre) {
  const n = nodo();
  n.style = {};
  n.remove = function () { const p = this.padre; p.nodos = p.nodos.filter(x => x !== this); };
  const append = n.appendChild;
  n.appendChild = function (h) { h.padre = this; append.call(this, h); };
  return n;
}
function interfazDom() {
  const ids = new Map(['vista-terminal', 'term-insignia', 'term-estado', 'term-salida', 'term-vacia', 'term-ajuste', 'term-final'].map(i => [i, nodoDom()]));
  const vista = montar({ getElementById: i => ids.get(i), createElement: () => nodoDom() });
  const salida = ids.get('term-salida');
  return { vista, salida, texto: () => salida.nodos.map(n => n.textContent).join('') };
}

test('el caso real: 256 colores ya no salen crudos', () => {
  const { vista, salida, texto } = interfazDom();
  vista.escribir('\x1b[38;5;214mBeeCode\x1b[0m listo\n');
  assert.equal(texto(), 'BeeCode listo\n');
  assert.doesNotMatch(texto(), /\x1b|\[38;5/);
  assert.match(salida.nodos[0].style.cssText, /color:#ffaf00/);
  assert.equal(salida.nodos[1].style.cssText, undefined);
});

test('un código partido entre dos trozos se junta', () => {
  const { vista, salida, texto } = interfazDom();
  vista.escribir('hola \x1b[3');
  vista.escribir('1mrojo\x1b[0m\n');
  assert.equal(texto(), 'hola rojo\n');
  assert.match(salida.nodos[1].style.cssText, /color:#ff8b7b/);
});

test('barra de progreso con \\r reescribe la línea', () => {
  const { vista, texto } = interfazDom();
  vista.escribir('10%\r');
  vista.escribir('50%\r');
  vista.escribir('100%\n');
  vista.escribir('listo\r\n');
  assert.equal(texto(), '100%\nlisto\n');
});

test('borrar línea (\\x1b[2K) y columna 1 (\\x1b[1G) de los spinners', () => {
  const { vista, texto } = interfazDom();
  vista.escribir('⠋ cargando');
  vista.escribir('\x1b[2K\x1b[1G⠙ cargando');
  vista.escribir('\x1b[2K\x1b[1G✔ hecho 🐝\n');
  assert.equal(texto(), '✔ hecho 🐝\n');
});

test('títulos de ventana, cursor y pantalla completa no ensucian', () => {
  const { vista, salida, texto } = interfazDom();
  vista.escribir('\x1b]0;mi título\x07\x1b[?25l\x1b[?1049h\x1b[Hhola\x1b[5C\n');
  assert.match(texto(), /pantalla completa/);
  assert.match(texto(), /hola\n$/);
  assert.doesNotMatch(texto(), /título|\x1b/);
  vista.escribir('\x1b[?1049h');
  assert.equal(salida.nodos.filter(n => /pantalla completa/.test(n.textContent)).length, 1);
});

test('el texto de la salida nunca se vuelve HTML, ni con estilos', () => {
  const { vista, salida } = interfazDom();
  vista.escribir('\x1b[1m<img src=x onerror=alert(1)>\x1b[0m\n');
  assert.equal(salida.nodos[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(salida.nodos[0].innerHTML, undefined);
});

test('stderr no rompe un código a medias de stdout', () => {
  const { vista, texto } = interfazDom();
  vista.escribir('a\x1b[3');
  vista.escribir('aviso\n', 'err');
  vista.escribir('2mverde\x1b[0m\n');
  assert.equal(texto(), 'aaviso\nverde\n');
});

test('aplicarSgr no muta y entiende RGB, : y reinicios', () => {
  const base = aplicarSgr({}, ['0']);
  const rgb = aplicarSgr(base, ['38', '2', '255', '0', '128']);
  assert.equal(rgb.fg, '#ff0080');
  assert.equal(base.fg, null);
  assert.equal(aplicarSgr(base, ['48:5:21']).bg, '#0000ff');
  const b = aplicarSgr(rgb, ['1', '4']);
  assert.equal(b.negrita && b.subrayado, true);
  assert.equal(aplicarSgr(b, ['22', '39']).negrita, false);
  assert.equal(aplicarSgr(b, []).fg, null);
  assert.equal(color256(232), '#080808');
  assert.equal(color256(999), null);
});

test('limpiar reinicia estilo y códigos pendientes', () => {
  const { vista, texto } = interfazDom();
  vista.escribir('\x1b[31mrojo \x1b[3');
  vista.limpiar();
  vista.escribir('normal\n');
  assert.equal(texto(), 'normal\n');
  const a = crearAnalizador();
  assert.deepEqual(a.alimentar('x\x1b'), [{ tipo: 'texto', s: 'x' }]);
  assert.deepEqual(a.alimentar('[0m'), [{ tipo: 'csi', priv: '', params: ['0'], fin: 'm' }]);
});
