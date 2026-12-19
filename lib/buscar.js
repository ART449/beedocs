// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs — búsqueda BM25 en memoria (misma idea que el RAG BM25 de despacho-soberano).
'use strict';

const VACIAS = new Set('de la que el en y a los del se las por un para con no una su al lo como mas pero sus le ya o este si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mi antes algunos que unos yo otro otras otra el tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros the of and to in is for on with'.split(' '));

function tokens(texto) {
  return String(texto || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().match(/[a-z0-9ñ]{2,}/g)?.filter(t => !VACIAS.has(t)) || [];
}

function crearIndice(paginas) {
  const docs = paginas.map(p => {
    const t = [...tokens(p.titulo), ...tokens(p.titulo), ...tokens(p.categoria), ...tokens(p.cuerpo)];
    const tf = new Map();
    for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    return { p, tf, largo: t.length };
  });
  const df = new Map();
  for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  const promedio = docs.reduce((s, d) => s + d.largo, 0) / (docs.length || 1);
  return { docs, df, promedio, n: docs.length };
}

function buscar(indice, consulta, limite = 10) {
  const q = tokens(consulta);
  if (!q.length) return [];
  const k1 = 1.5, b = 0.75;
  const res = [];
  for (const d of indice.docs) {
    let score = 0;
    for (const w of q) {
      const f = d.tf.get(w);
      if (!f) continue;
      const n = indice.df.get(w) || 0;
      const idf = Math.log(1 + (indice.n - n + 0.5) / (n + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.largo / (indice.promedio || 1)));
    }
    if (score > 0) res.push({ score, p: d.p });
  }
  res.sort((a, b2) => b2.score - a.score);
  return res.slice(0, limite).map(({ score, p }) => ({
    slug: p.slug, titulo: p.titulo, icono: p.icono, categoria: p.categoria,
    score: Math.round(score * 1000) / 1000, fragmento: fragmento(p.cuerpo, q),
  }));
}

function fragmento(cuerpo, q) {
  const texto = String(cuerpo || '').replace(/\s+/g, ' ');
  const plano = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let i = -1;
  for (const w of q) { i = plano.indexOf(w); if (i !== -1) break; }
  if (i === -1) return texto.slice(0, 140);
  return (i > 40 ? '…' : '') + texto.slice(Math.max(0, i - 40), i + 120) + '…';
}

module.exports = { crearIndice, buscar, tokens };
