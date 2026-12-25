// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Grafo visual: los grupos no son páginas ni se guardan en la API.
'use strict';
(function (global) {
  const texto = s => String(s ?? '');
  const normal = s => texto(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
  const orden = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const paleta = ['#efc678', '#c4a8ef', '#87cdbf', '#eb9c91', '#a5b7f0', '#b9d77f', '#f0a6cf', '#7fc4e8', '#d9b08c', '#9fe0a8'];
  const AUREO = Math.PI * (3 - Math.sqrt(5));

  function modelo({ nodos = [], aristas = [] } = {}) {
    const mapa = new Map(), grupos = new Map(), vecinos = new Map();
    for (const n of nodos) {
      const id = texto(n.id);
      if (!id || mapa.has(id)) continue;
      const categoria = texto(n.categoria).trim();
      const hoja = { id, titulo: texto(n.titulo) || id, categoria, grado: 0 };
      hoja.busqueda = normal(hoja.titulo + ' ' + id + ' ' + categoria);
      mapa.set(id, hoja);
      if (!grupos.has(categoria)) grupos.set(categoria, { clave: categoria, nombre: categoria || 'Sin categoría', ids: [] });
      grupos.get(categoria).ids.push(id);
      vecinos.set(id, new Set());
    }
    const enlaces = [];
    for (const a of aristas) {
      const de = mapa.get(texto(a.de)), aPagina = mapa.get(texto(a.a));
      if (!de || !aPagina) continue;
      enlaces.push({ de, a: aPagina });
      if (de.id === aPagina.id) continue;
      de.grado++; aPagina.grado++;
      vecinos.get(de.id).add(aPagina.id); vecinos.get(aPagina.id).add(de.id);
    }
    const gruposOrden = [...grupos.values()].sort((a, b) => (b.ids.length - a.ids.length) || orden(a.clave, b.clave));
    gruposOrden.forEach((g, i) => { g.color = paleta[i % paleta.length]; });
    // Semilla en espiral, sin azar: la misma bóveda siempre arranca igual, con
    // las páginas más enlazadas al centro. De ahí la física acomoda.
    const paginas = [...mapa.values()].sort((a, b) => (b.grado - a.grado) || orden(a.id, b.id));
    paginas.forEach((p, i) => {
      const r = 26 * Math.sqrt(i + .5);
      p.x = r * Math.cos(i * AUREO); p.y = r * Math.sin(i * AUREO);
      p.radio = 3.4 + Math.sqrt(p.grado) * 1.9;
      p.color = grupos.get(p.categoria).color;
    });
    return { paginas, grupos: gruposOrden, enlaces, mapa, vecinos };
  }

  // Física: enlaces como resortes, repulsión Barnes-Hut (n log n), gravedad
  // suave y cohesión ligera por categoría. Se enfría sola y deja de gastar CPU.
  function fisica(datos) {
    const ps = datos.paginas, n = ps.length, indice = new Map(ps.map((p, i) => [p.id, i]));
    const X = Float64Array.from(ps, p => p.x), Y = Float64Array.from(ps, p => p.y);
    const VX = new Float64Array(n), VY = new Float64Array(n), R = Float64Array.from(ps, p => p.radio);
    const carga = Float64Array.from(ps, p => 150 + p.radio * 16);
    const claves = new Map(datos.grupos.map((g, i) => [g.clave, i]));
    const grupo = Int32Array.from(ps, p => claves.get(p.categoria));
    const resortes = [];
    ps.forEach((p, i) => {
      const gi = datos.vecinos.get(p.id).size;
      for (const j of [...datos.vecinos.get(p.id)].map(id => indice.get(id)).sort((a, b) => a - b)) {
        if (j <= i) continue;
        const gj = datos.vecinos.get(ps[j].id).size;
        resortes.push({ i, j, fuerza: 1 / Math.min(gi, gj), peso: gi / (gi + gj), largo: 34 + R[i] + R[j] });
      }
    });
    const T2 = .81, LEJOS2 = 700 * 700, PROFUNDO = 28;
    let hijos = new Int32Array(0), punto, masa, mx, my, lado, total = 0;
    const siguiente = new Int32Array(n), pila = [];

    function celda(l) {
      const k = total++;
      hijos.fill(-1, k * 4, k * 4 + 4); punto[k] = -1; masa[k] = mx[k] = my[k] = 0; lado[k] = l;
      return k;
    }
    function reservar(m) {
      const copia = (T, v, t) => { const r = new T(t); if (v) r.set(v); return r; };
      hijos = copia(Int32Array, hijos, m * 4); punto = copia(Int32Array, punto, m); masa = copia(Float64Array, masa, m);
      mx = copia(Float64Array, mx, m); my = copia(Float64Array, my, m); lado = copia(Float64Array, lado, m);
    }
    function arbol() {
      let xi = Infinity, yi = Infinity, xf = -Infinity, yf = -Infinity;
      for (let i = 0; i < n; i++) { xi = Math.min(xi, X[i]); xf = Math.max(xf, X[i]); yi = Math.min(yi, Y[i]); yf = Math.max(yf, Y[i]); }
      total = 0;
      if (hijos.length < 4) reservar(n * 4 + 64);
      const l0 = Math.max(xf - xi, yf - yi, 1) + 1;
      celda(l0);
      for (let i = 0; i < n; i++) {
        siguiente[i] = -1;
        let k = 0, l = l0, x0 = xi, y0 = yi;
        for (let prof = 0; ; prof++) {
          if (total + 8 > punto.length) reservar(punto.length * 2);
          const hoja = punto[k], vacia = masa[k] === 0;
          masa[k] += carga[i]; mx[k] += X[i] * carga[i]; my[k] += Y[i] * carga[i];
          if (vacia) { punto[k] = i; break; }
          if (prof >= PROFUNDO) { siguiente[i] = hoja; punto[k] = i; break; }
          const m = l / 2;
          if (hoja >= 0) {
            // Era hoja: baja a su inquilino un nivel y sigue con el nuevo.
            punto[k] = -1;
            const q = (X[hoja] >= x0 + m ? 1 : 0) + (Y[hoja] >= y0 + m ? 2 : 0), h = celda(m);
            hijos[k * 4 + q] = h; punto[h] = hoja; masa[h] = carga[hoja]; mx[h] = X[hoja] * carga[hoja]; my[h] = Y[hoja] * carga[hoja];
          }
          const dx = X[i] >= x0 + m ? 1 : 0, dy = Y[i] >= y0 + m ? 1 : 0, q = k * 4 + dx + dy * 2;
          if (hijos[q] < 0) hijos[q] = celda(m);
          k = hijos[q]; l = m; x0 += dx * m; y0 += dy * m;
        }
      }
    }
    function repeler(alfa) {
      arbol();
      for (let i = 0; i < n; i++) {
        pila.length = 0; pila.push(0);
        while (pila.length) {
          const k = pila.pop();
          if (punto[k] >= 0) {
            for (let j = punto[k]; j >= 0; j = siguiente[j]) {
              if (j === i) continue;
              let dx = X[i] - X[j], dy = Y[i] - Y[j], d2 = dx * dx + dy * dy;
              if (d2 > LEJOS2) continue;
              if (d2 < 1e-6) { dx = (i < j ? -1 : 1) * .5; dy = (i % 7 - 3) * .1 * (i < j ? -1 : 1); d2 = dx * dx + dy * dy; }
              const f = carga[j] * alfa / Math.max(d2, 60); VX[i] += dx * f; VY[i] += dy * f;
              const junto = R[i] + R[j] + 5;
              if (d2 < junto * junto) { const d = Math.sqrt(d2), e = (junto - d) / d * .35; VX[i] += dx * e; VY[i] += dy * e; }
            }
            continue;
          }
          const dx = X[i] - mx[k] / masa[k], dy = Y[i] - my[k] / masa[k], d2 = dx * dx + dy * dy;
          if (lado[k] * lado[k] < T2 * d2) {
            if (d2 < LEJOS2) { const f = masa[k] * alfa / d2; VX[i] += dx * f; VY[i] += dy * f; }
          } else for (let q = 0; q < 4; q++) { const h = hijos[k * 4 + q]; if (h >= 0) pila.push(h); }
        }
      }
    }
    const sim = {
      alfa: 1, meta: 0, fijo: -1, fx: 0, fy: 0,
      activa: () => n > 0 && (sim.alfa > .004 || sim.meta > 0),
      indice: p => indice.get(p.id),
      sincronizar() { for (let i = 0; i < n; i++) { X[i] = ps[i].x; Y[i] = ps[i].y; } },
      paso() {
        if (!n) return;
        sim.alfa += (sim.meta - sim.alfa) * .0228;
        const alfa = sim.alfa, G = datos.grupos.length;
        for (const s of resortes) {
          let dx = X[s.j] + VX[s.j] - X[s.i] - VX[s.i], dy = Y[s.j] + VY[s.j] - Y[s.i] - VY[s.i];
          const d = Math.hypot(dx, dy) || 1e-3, f = (d - s.largo) / d * alfa * s.fuerza;
          dx *= f; dy *= f;
          VX[s.j] -= dx * s.peso; VY[s.j] -= dy * s.peso; VX[s.i] += dx * (1 - s.peso); VY[s.i] += dy * (1 - s.peso);
        }
        repeler(alfa);
        const cx = new Float64Array(G), cy = new Float64Array(G), cn = new Float64Array(G);
        for (let i = 0; i < n; i++) { const g = grupo[i]; cx[g] += X[i]; cy[g] += Y[i]; cn[g]++; }
        for (let i = 0; i < n; i++) {
          const g = grupo[i];
          VX[i] += ((cx[g] / cn[g] - X[i]) * .035 - X[i] * .055) * alfa;
          VY[i] += ((cy[g] / cn[g] - Y[i]) * .035 - Y[i] * .055) * alfa;
          VX[i] *= .6; VY[i] *= .6;
          if (i === sim.fijo) { X[i] = sim.fx; Y[i] = sim.fy; VX[i] = VY[i] = 0; } else { X[i] += VX[i]; Y[i] += VY[i]; }
          ps[i].x = X[i]; ps[i].y = Y[i];
        }
      },
      // Adelanta la simulación sin pintar, con tope de pasos y de tiempo.
      asentar(pasos, ms = Infinity) {
        const t = Date.now();
        for (let i = 0; i < pasos && sim.activa() && Date.now() - t < ms; i++) sim.paso();
      },
    };
    return sim;
  }

  function buscar(datos, consulta, limite = 25) {
    const q = normal(consulta);
    if (!q) return [];
    const palabras = q.split(/\s+/);
    const nivel = p => normal(p.titulo) === q || p.id === q ? 0 : normal(p.titulo).startsWith(q) ? 1 : 2;
    return datos.paginas.filter(p => palabras.every(s => p.busqueda.includes(s)))
      .sort((a,b) => nivel(a)-nivel(b) || orden(a.id,b.id)).slice(0, limite);
  }

  function montar(raiz, abrir) {
    const $ = s => raiz.querySelector(s), c = $('#grafo'), ctx = c.getContext('2d');
    const campo = $('#grafo-buscar'), lista = $('#grafo-resultados'), estado = $('#grafo-estado');
    const abrirBoton = $('#grafo-abrir'), cont = $('#grafo-lienzo'), leyenda = $('#grafo-leyenda'), pantalla = $('#grafo-pantalla');
    const quieto = !!global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let datos = modelo(), sim = fisica(datos), w = 0, h = 0, escala = 1, min = .05, tx = 0, ty = 0, raf = 0;
    let activo = null, sobre = null, arrastre = null, modo = null, movio = false, inicio = null;
    let seguir = true, brillo = 0, ultimoFoco = null;
    const puntos = new Map();
    const programar = () => { if (!raf && ctx) raf = requestAnimationFrame(cuadro); };
    const camara = (s, px, py) => {
      const anterior = escala;
      seguir = false;
      escala = Math.min(4, Math.max(min, s));
      tx = px - (px - tx) * escala / anterior; ty = py - (py - ty) * escala / anterior;
      programar();
    };
    function encuadre() {
      let xi = Infinity, yi = Infinity, xf = -Infinity, yf = -Infinity;
      for (const p of datos.paginas) {
        xi = Math.min(xi, p.x - p.radio); xf = Math.max(xf, p.x + p.radio);
        yi = Math.min(yi, p.y - p.radio); yf = Math.max(yf, p.y + p.radio);
      }
      // El mapa se centra en lo que la barra flotante deja libre.
      const barra = raiz.querySelector('.grafo-flotante'), arriba = Math.min(h * .4, barra ? barra.offsetTop + barra.offsetHeight + 8 : 0);
      const e = Math.max(.001, Math.min(1.5, (w - 40) / Math.max(1, xf - xi), (h - arriba - 40) / Math.max(1, yf - yi)));
      return { e, x: w / 2 - (xi + xf) / 2 * e, y: arriba + (h - arriba) / 2 - (yi + yf) / 2 * e };
    }
    function ajustar() {
      if (!w || !h) return;
      seguir = true;
      if (!datos.paginas.length) { escala = 1; tx = w / 2; ty = h / 2; }
      else { const q = encuadre(); escala = q.e; tx = q.x; ty = q.y; min = Math.min(.1, escala * .5); }
      programar();
    }
    function redimensionar() {
      const rect = c.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const pw = w, ph = h; w = rect.width; h = rect.height;
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!pw || !ph || seguir) ajustar(); else { tx += (w - pw) / 2; ty += (h - ph) / 2; programar(); }
    }
    const posicion = p => [p.x * escala + tx, p.y * escala + ty];
    const mundo = q => [(q.x - tx) / escala, (q.y - ty) / escala];
    const tam = p => Math.max(1.7, p.radio * Math.pow(escala, .85));

    function cuadro() {
      raf = 0;
      if (!w || !h || raiz.hidden) return;
      if (sim.activa()) {
        sim.paso();
        if (seguir && datos.paginas.length) {
          const q = encuadre(); escala += (q.e - escala) * .12; tx += (q.x - tx) * .12; ty += (q.y - ty) * .12;
          min = Math.min(.1, q.e * .5);
        }
        programar();
      }
      const foco = arrastre || sobre || activo;
      if (foco) ultimoFoco = foco;
      const meta = foco ? 1 : 0;
      brillo = quieto || Math.abs(meta - brillo) < .02 ? meta : brillo + (meta - brillo) * .2;
      if (brillo !== meta) programar();
      dibujar(brillo > 0 ? ultimoFoco : null);
    }

    function dibujar(foco) {
      ctx.clearRect(0, 0, w, h);
      const cerca = foco ? datos.vecinos.get(foco.id) : null;
      const resalta = p => p === foco || cerca.has(p.id);
      const trazo = (filtro, color, ancho, alfa) => {
        ctx.beginPath();
        for (const ar of datos.enlaces) {
          if (ar.de === ar.a || !filtro(ar)) continue;
          const [x, y] = posicion(ar.de), [u, v] = posicion(ar.a);
          if (Math.max(x, u) < 0 || Math.min(x, u) > w || Math.max(y, v) < 0 || Math.min(y, v) > h) continue;
          ctx.moveTo(x, y); ctx.lineTo(u, v);
        }
        ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.globalAlpha = alfa; ctx.stroke(); ctx.globalAlpha = 1;
      };
      const toca = ar => ar.de === foco || ar.a === foco;
      const ancho = Math.max(.8, Math.min(1.8, escala * 1.3));
      trazo(foco ? ar => !toca(ar) : () => true, '#b9a894', ancho, .5 - .4 * brillo);
      if (foco) trazo(toca, foco.color, ancho + .7 * brillo, .5 + .45 * brillo);

      for (const p of datos.paginas) {
        const [x, y] = posicion(p), r = tam(p);
        if (x + r < 0 || x - r > w || y + r < 0 || y - r > h) continue;
        ctx.globalAlpha = foco && !resalta(p) ? 1 - .82 * brillo : 1;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill();
        if (p === activo || p === foco) { ctx.strokeStyle = '#fff0d2'; ctx.lineWidth = 2; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;

      const ocupadas = [];
      function etiqueta(p, fuerte, alfa) {
        const [x, y0] = posicion(p), y = y0 + tam(p) + 14;
        if (x < 0 || x > w || y < 10 || y > h + 8) return;
        ctx.font = (fuerte ? '600 13px' : '12px') + ' system-ui, sans-serif';
        const max = fuerte ? 280 : 170;
        let s = p.titulo.length > 90 ? p.titulo.slice(0, 89) + '…' : p.titulo;
        if (ctx.measureText(s).width > max) {
          s = s.replace(/…$/, '');
          while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
          s += '…';
        }
        const m = ctx.measureText(s).width / 2, cx = Math.max(m + 6, Math.min(w - m - 6, x));
        const r = { x: cx - m - 3, y: y - 12, d: cx + m + 3, b: y + 5 };
        if (ocupadas.some(q => r.x < q.d && r.d > q.x && r.y < q.b && r.b > q.y)) return;
        ocupadas.push(r);
        ctx.globalAlpha = alfa; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
        ctx.strokeStyle = '#211f1e'; ctx.lineWidth = 4; ctx.strokeText(s, cx, y);
        ctx.fillStyle = fuerte ? '#fff0d2' : '#e9dcc9'; ctx.fillText(s, cx, y); ctx.globalAlpha = 1;
      }
      if (foco) etiqueta(foco, true, 1);
      if (activo && activo !== foco) etiqueta(activo, true, 1);
      if (foco && brillo > .5) for (const p of datos.paginas) if (cerca.has(p.id)) etiqueta(p, false, brillo);
      const apagado = 1 - brillo * .9;
      if (apagado > .2) for (const p of datos.paginas) {
        if (ocupadas.length > 160) break;
        if (escala < .95 && tam(p) < 6.5 && datos.paginas.length > 30) break; // van de mayor a menor
        etiqueta(p, false, apagado);
      }
    }

    function elegir(p, centrar = false) {
      activo = p;
      if (centrar && p) { seguir = false; escala = Math.max(escala, 1.1); tx = w / 2 - p.x * escala; ty = h / 2 - p.y * escala; }
      abrirBoton.disabled = !p;
      const sueltas = datos.paginas.filter(q => !q.grado).length;
      estado.textContent = p
        ? `${p.titulo} · ${p.categoria || 'Sin categoría'} · ${p.grado} enlaces`
        : `${datos.paginas.length} páginas · ${datos.enlaces.length} enlaces · ${sueltas} sueltas`;
      programar();
    }
    function punto(e) { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function hit(x, y, dedo) {
      let mejor = null, limite = Infinity;
      for (const p of datos.paginas) {
        const [u, v] = posicion(p), d = Math.hypot(u - x, v - y) - tam(p);
        if (d < (dedo ? 14 : 5) && d < limite) { mejor = p; limite = d; }
      }
      return mejor;
    }
    function soltar() { if (arrastre) { arrastre = null; sim.fijo = -1; sim.meta = 0; programar(); } }
    const par = () => { const [a, b] = puntos.values(); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y)) }; };
    if (ctx) {
      c.addEventListener('wheel', e => { e.preventDefault(); const p = punto(e); const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1); camara(escala * Math.exp(-d * .0018), p.x, p.y); }, { passive: false });
      c.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (puntos.size >= 2) return;
        c.setPointerCapture(e.pointerId);
        const p = punto(e);
        puntos.set(e.pointerId, p);
        if (puntos.size === 1) { modo = null; movio = false; inicio = { ...p, nodo: hit(p.x, p.y, e.pointerType === 'touch') }; }
        else { soltar(); modo = par(); movio = true; inicio = null; }
      });
      c.addEventListener('pointermove', e => {
        const p = punto(e), a = puntos.get(e.pointerId);
        if (!a) {
          if (e.pointerType !== 'touch' && !puntos.size) { const n = hit(p.x, p.y); if (n !== sobre) { sobre = n; c.style.cursor = n ? 'pointer' : ''; programar(); } }
          return;
        }
        puntos.set(e.pointerId, p);
        sobre = null;
        if (puntos.size === 2) {
          const nuevo = par();
          if (modo) { camara(escala * nuevo.dist / modo.dist, modo.x, modo.y); tx += nuevo.x - modo.x; ty += nuevo.y - modo.y; }
          modo = nuevo;
        } else {
          if (!movio) {
            if (!inicio || Math.hypot(p.x - inicio.x, p.y - inicio.y) < (e.pointerType === 'touch' ? 8 : 4)) return;
            movio = true; seguir = false;
            if (inicio.nodo) { arrastre = inicio.nodo; sim.fijo = sim.indice(arrastre); if (!quieto) sim.meta = .3; }
          }
          if (arrastre) {
            [sim.fx, sim.fy] = mundo(p);
            if (quieto) { arrastre.x = sim.fx; arrastre.y = sim.fy; sim.sincronizar(); }
          } else { tx += p.x - a.x; ty += p.y - a.y; }
        }
        programar();
      });
      function fin(e, seleccionar) {
        if (!puntos.has(e.pointerId)) return;
        if (seleccionar && !movio && puntos.size === 1 && inicio) elegir(inicio.nodo);
        puntos.delete(e.pointerId); modo = null; soltar();
      }
      c.addEventListener('pointerup', e => fin(e, true));
      c.addEventListener('pointercancel', e => fin(e, false));
      c.addEventListener('lostpointercapture', e => fin(e, false));
      c.addEventListener('pointerleave', () => { sobre = null; programar(); });
      c.addEventListener('dblclick', e => { const p = punto(e), n = hit(p.x, p.y); if (n && !movio) abrir(n.id); });
      c.addEventListener('keydown', e => {
        const ts = { ArrowLeft: [36, 0], ArrowRight: [-36, 0], ArrowUp: [0, 36], ArrowDown: [0, -36] };
        if (ts[e.key]) { e.preventDefault(); seguir = false; tx += ts[e.key][0]; ty += ts[e.key][1]; programar(); }
        else if (e.key === '+' || e.key === '=') { e.preventDefault(); camara(escala * 1.25, w / 2, h / 2); }
        else if (e.key === '-') { e.preventDefault(); camara(escala / 1.25, w / 2, h / 2); }
        else if (e.key === '0') { e.preventDefault(); ajustar(); }
        else if (e.key === 'Enter' && activo) { e.preventDefault(); abrir(activo.id); }
      });
      new ResizeObserver(redimensionar).observe(cont);
    } else { c.hidden = true; }
    function completa(si) {
      raiz.classList.toggle('completa', si);
      pantalla.setAttribute('aria-pressed', String(si));
      pantalla.textContent = si ? 'Salir de pantalla completa' : 'Pantalla completa';
    }
    pantalla.addEventListener('click', () => completa(!raiz.classList.contains('completa')));
    raiz.addEventListener('keydown', e => { if (e.key === 'Escape' && raiz.classList.contains('completa')) { completa(false); pantalla.focus(); } });
    function pintarLeyenda() {
      const doc = raiz.ownerDocument, visibles = datos.grupos.slice(0, 8), resto = datos.grupos.length - visibles.length;
      leyenda.replaceChildren(...visibles.map(g => {
        const li = doc.createElement('li'), color = doc.createElement('i');
        color.style.background = g.color; li.append(color, g.nombre + ' · ' + g.ids.length); return li;
      }));
      if (resto > 0) { const li = doc.createElement('li'); li.textContent = '+ ' + resto + ' más'; leyenda.append(li); }
    }
    function resultados(){
      lista.replaceChildren();
      const coincidencias=buscar(datos,campo.value);
      const doc=raiz.ownerDocument;
      for(const p of coincidencias){
        const li=doc.createElement('li'),b=doc.createElement('button');
        b.type='button';b.textContent=p.titulo+' · '+(p.categoria||'Sin categoría')+' · '+p.id;
        b.addEventListener('click',()=>elegir(p,true));li.append(b);lista.append(li);
      }
      lista.hidden=!lista.children.length;
      if(normal(campo.value)&&!coincidencias.length)estado.textContent='No hay coincidencias.';
      return coincidencias;
    }
    $('#grafo-form').addEventListener('submit',e=>{e.preventDefault();const primero=resultados()[0];if(primero)elegir(primero,true);});
    campo.addEventListener('input',resultados);
    abrirBoton.addEventListener('click',()=>{if(activo)abrir(activo.id);});
    $('#grafo-acercar').addEventListener('click',()=>camara(escala*1.28,w/2,h/2));
    $('#grafo-alejar').addEventListener('click',()=>camara(escala/1.28,w/2,h/2));
    $('#grafo-ajustar').addEventListener('click',ajustar);
    return { mostrar(red) {
      const antes = datos.mapa;
      soltar(); puntos.clear();
      datos = modelo(red);
      // Al volver al mapa, lo ya acomodado se queda en su lugar.
      let conocidas = 0;
      for (const p of datos.paginas) { const q = antes.get(p.id); if (q) { p.x = q.x; p.y = q.y; conocidas++; } }
      sim = fisica(datos);
      if (conocidas && conocidas === datos.paginas.length) sim.alfa = .05;
      if (quieto) sim.asentar(300, 1500); else sim.asentar(60, 120);
      if (quieto) sim.alfa = 0;
      sobre = null; ultimoFoco = null; brillo = 0; seguir = true;
      campo.value = ''; lista.replaceChildren(); lista.hidden = true;
      pintarLeyenda(); elegir(null); redimensionar(); ajustar();
    } };
  }

  const api={ modelo, fisica, buscar, montar };
  if(typeof module==='object' && module.exports) module.exports=api;
  else global.BeeGrafoCanvas=api;
})(globalThis);
