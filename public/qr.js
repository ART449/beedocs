// © 2026 iArtLabs / Javier Arturo Torres Casillas
// QR encoder, byte mode, error level M, versions 1-10 (up to 213 bytes). No dependencies.
'use strict';
(function (raiz) {
  // [ec codewords per block, blocks] for level M; total codewords per version
  const EC = [null, [10, 1], [16, 1], [26, 1], [18, 2], [24, 2], [16, 4], [18, 4], [22, 4], [22, 5], [26, 5]];
  const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const ALIN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
  const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;

  function reedSolomon(datos, n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const s = new Array(g.length + 1).fill(0);
      g.forEach((c, j) => { s[j] ^= c; s[j + 1] ^= mul(c, EXP[i]); });
      g = s;
    }
    const r = new Array(n).fill(0);
    for (const d of datos) {
      const f = d ^ r.shift(); r.push(0);
      for (let i = 0; i < n; i++) r[i] ^= mul(g[i + 1], f);
    }
    return r;
  }

  function palabras(bytes, v) {
    const [ec, nb] = EC[v], cap = TOTAL[v] - ec * nb, bits = [];
    const mete = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
    mete(4, 4); mete(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => mete(b, 8));
    mete(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0xec; d.length < cap; p ^= 0xec ^ 0x11) d.push(p);
    const corto = Math.floor(cap / nb), largos = cap % nb, bl = [], er = [];
    for (let i = 0, k = 0; i < nb; i++) { const l = corto + (i >= nb - largos ? 1 : 0); bl.push(d.slice(k, k += l)); er.push(reedSolomon(bl[i], ec)); }
    const sale = [];
    for (let i = 0; i <= corto; i++) for (const b of bl) if (i < b.length) sale.push(b[i]);
    for (let i = 0; i < ec; i++) for (const b of er) sale.push(b[i]);
    return sale;
  }

  const MASCARAS = [(y, x) => (y + x) % 2, y => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
    (y, x) => y * x % 2 + y * x % 3, (y, x) => (y * x % 2 + y * x % 3) % 2, (y, x) => ((y + x) % 2 + y * x % 3) % 2];

  function castigo(m) {
    const n = m.length; let p = 0, negros = 0;
    for (const lee of [(a, b) => m[a][b], (a, b) => m[b][a]]) for (let a = 0; a < n; a++) {
      let s = ''; for (let b = 0; b < n; b++) s += lee(a, b);
      for (const r of s.match(/0{5,}|1{5,}/g) || []) p += r.length - 2;
      for (let i = 0; i <= n - 11; i++) { const t = s.slice(i, i + 11); if (t === '10111010000' || t === '00001011101') p += 40; }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      negros += m[y][x];
      if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
    }
    return p + Math.floor(Math.abs(negros * 20 / (n * n) - 10)) * 10;
  }

  function matriz(texto) {
    const bytes = [...new TextEncoder().encode(texto)];
    let v = 1; while (v <= 10 && bytes.length > TOTAL[v] - EC[v][0] * EC[v][1] - (v < 10 ? 2 : 3)) v++;
    if (v > 10) throw new Error('texto demasiado largo para el QR');
    const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(0)), f = m.map(r => r.map(() => false));
    const pon = (y, x, b) => { if (y >= 0 && x >= 0 && y < n && x < n) { m[y][x] = b ? 1 : 0; f[y][x] = true; } };
    for (let i = 0; i < n; i++) { pon(6, i, i % 2 === 0); pon(i, 6, i % 2 === 0); }
    for (const [cy, cx] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); pon(cy + y, cx + x, d !== 2 && d !== 4); }
    const al = ALIN[v], u = al.length - 1;
    al.forEach((cy, i) => al.forEach((cx, j) => {
      if ((!i && !j) || (!i && j === u) || (i === u && !j)) return;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) pon(cy + y, cx + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }));
    const formato = k => { // level M = 00
      let r = k; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >>> 9) * 0x537;
      const b = (k << 10 | r) ^ 0x5412, bit = i => b >>> i & 1;
      for (let i = 0; i < 6; i++) pon(i, 8, bit(i));
      pon(7, 8, bit(6)); pon(8, 8, bit(7)); pon(8, 7, bit(8));
      for (let i = 9; i < 15; i++) pon(8, 14 - i, bit(i));
      for (let i = 0; i < 8; i++) pon(8, n - 1 - i, bit(i));
      for (let i = 8; i < 15; i++) pon(n - 15 + i, 8, bit(i));
      pon(n - 8, 8, 1);
    };
    formato(0);
    if (v > 6) {
      let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >>> 11) * 0x1f25;
      const b = v << 12 | r;
      for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); pon(c, a, b >>> i & 1); pon(a, c, b >>> i & 1); }
    }
    const cw = palabras(bytes, v); let k = 0;
    for (let der = n - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const x = der - j, y = (der + 1 & 2) === 0 ? n - 1 - i : i;
        if (!f[y][x]) { m[y][x] = k < cw.length * 8 ? cw[k >>> 3] >>> 7 - (k & 7) & 1 : 0; k++; }
      }
    }
    const aplica = q => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!f[y][x] && MASCARAS[q](y, x) === 0) m[y][x] ^= 1; };
    let mejor = 0, min = Infinity;
    for (let q = 0; q < 8; q++) { aplica(q); formato(q); const c = castigo(m); if (c < min) { min = c; mejor = q; } aplica(q); }
    aplica(mejor); formato(mejor);
    return m;
  }

  function svg(texto) {
    const m = matriz(texto), n = m.length + 8; let d = '';
    m.forEach((r, y) => r.forEach((b, x) => { if (b) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Código QR para conectar tu celular"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }
  const BeeQR = { matriz, svg };
  if (typeof module !== 'undefined') module.exports = BeeQR; else raiz.BeeQR = BeeQR;
})(globalThis);
