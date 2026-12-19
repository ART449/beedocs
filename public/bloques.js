// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Markdown <-> bloques. Lo usa el navegador y las pruebas de Node.
'use strict';
(function (raiz) {
  // Tipos: parrafo, h1, h2, h3, vineta, numero, tarea, cita, codigo, widget, tabla, separador
  function aBloques(md) {
    const lineas = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lineas.length) {
      const l = lineas[i];
      const cerca = l.match(/^```(\S*)\s*$/);
      if (cerca) {
        const lang = cerca[1];
        const buf = [];
        i++;
        while (i < lineas.length && !/^```\s*$/.test(lineas[i])) buf.push(lineas[i++]);
        i++; // cierra ```
        out.push(lang === 'colmena-ui' ? { tipo: 'widget', texto: buf.join('\n') } : { tipo: 'codigo', lang, texto: buf.join('\n') });
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(l)) {
        const filas = [];
        while (i < lineas.length && /^\s*\|.*\|\s*$/.test(lineas[i])) {
          const celdas = lineas[i].trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
          if (!celdas.every(c => /^:?-{3,}:?$/.test(c))) filas.push(celdas);
          i++;
        }
        const ancho = Math.max(...filas.map(f => f.length));
        out.push({ tipo: 'tabla', filas: filas.map(f => [...f, ...Array(ancho - f.length).fill('')]) });
        continue;
      }
      let m;
      if (l.trim() === '') { i++; continue; }
      if (/^(-{3,}|\*{3,})\s*$/.test(l)) out.push({ tipo: 'separador', texto: '' });
      else if ((m = l.match(/^(#{1,3})\s+(.*)$/))) out.push({ tipo: 'h' + m[1].length, texto: m[2] });
      else if ((m = l.match(/^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/))) out.push({ tipo: 'tarea', hecha: m[1] !== ' ', texto: m[2] });
      else if ((m = l.match(/^\s*[-*]\s+(.*)$/))) out.push({ tipo: 'vineta', texto: m[1] });
      else if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) out.push({ tipo: 'numero', texto: m[1] });
      else if ((m = l.match(/^>\s?(.*)$/))) out.push({ tipo: 'cita', texto: m[1] });
      else {
        // Párrafo: junta líneas seguidas hasta una línea vacía o un bloque distinto.
        const buf = [l];
        while (i + 1 < lineas.length && lineas[i + 1].trim() !== '' && !/^(#{1,3}\s|\s*[-*]\s|\s*\d+[.)]\s|>|```|\s*\||-{3,}\s*$)/.test(lineas[i + 1])) buf.push(lineas[++i]);
        out.push({ tipo: 'parrafo', texto: buf.join('\n') });
      }
      i++;
    }
    return out;
  }

  function aMarkdown(bloques) {
    const partes = [];
    let previo = null;
    for (const b of bloques) {
      let t;
      switch (b.tipo) {
        case 'h1': t = '# ' + b.texto; break;
        case 'h2': t = '## ' + b.texto; break;
        case 'h3': t = '### ' + b.texto; break;
        case 'vineta': t = '- ' + b.texto; break;
        case 'numero': t = '1. ' + b.texto; break;
        case 'tarea': t = `- [${b.hecha ? 'x' : ' '}] ` + b.texto; break;
        case 'cita': t = '> ' + b.texto; break;
        case 'separador': t = '---'; break;
        case 'codigo': t = '```' + (b.lang || '') + '\n' + b.texto + '\n```'; break;
        case 'widget': t = '```colmena-ui\n' + b.texto + '\n```'; break;
        case 'tabla': {
          const filas = (b.filas && b.filas.length ? b.filas : [['', '']]).map(f => f.map(c => String(c ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')));
          const fila = f => '| ' + f.join(' | ') + ' |';
          t = [fila(filas[0]), '| ' + filas[0].map(() => '---').join(' | ') + ' |', ...filas.slice(1).map(fila)].join('\n');
          break;
        }
        default: t = b.texto || '';
      }
      const lista = ['vineta', 'numero', 'tarea'];
      const pegado = previo && lista.includes(previo) && lista.includes(b.tipo);
      partes.push((partes.length ? (pegado ? '\n' : '\n\n') : '') + t);
      previo = b.tipo;
    }
    return partes.join('') + '\n';
  }

  const api = { aBloques, aMarkdown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.BeeBloques = api;
})(typeof window !== 'undefined' ? window : globalThis);
