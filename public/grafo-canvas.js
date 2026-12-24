// © 2026 iArtLabs / Javier Arturo Torres Casillas
// Grafo visual: los grupos no son páginas ni se guardan en la API.
'use strict';
(function (global) {
  const texto = s => String(s ?? '');
  const normal = s => texto(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
  const orden = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const paso = 78;
  const paleta = ['#efc678', '#c4a8ef', '#87cdbf', '#eb9c91', '#a5b7f0'];

  // Anillos de una espiral hexagonal. La exploración de enlaces aproxima vecinos
  // sin simulación continua ni bucles cuadráticos.
  function celdas(cantidad) {
    if (!cantidad) return [];
    const r = [[0, 0]];
    const lados = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
    for (let k = 1; r.length < cantidad; k++) {
      let u = -k, v = k;
      for (const [du, dv] of lados) {
        for (let i = 0; i < k && r.length < cantidad; i++) {
          r.push([u + v / 2, v * Math.sqrt(3) / 2]);
          u += du; v += dv;
        }
      }
    }
    return r;
  }

  function enlazados(items, vecinos, ponderar) {
    const disponibles = new Set(items);
    const resultado = [];
    for (const primero of [...items].sort(ponderar)) {
      if (!disponibles.delete(primero)) continue;
      const cola = [primero];
      for (let i = 0; i < cola.length; i++) {
        const clave = cola[i];
        resultado.push(clave);
        for (const otro of [...(vecinos.get(clave) || [])].filter(x => disponibles.has(x)).sort(ponderar)) {
          if (disponibles.delete(otro)) cola.push(otro);
        }
      }
    }
    return resultado;
  }

  function modelo({ nodos = [], aristas = [] } = {}) {
    const mapa = new Map(), grupos = new Map(), vecinos = new Map(), vecinosGrupo = new Map();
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
      if (!vecinosGrupo.has(categoria)) vecinosGrupo.set(categoria, new Set());
    }
    const enlaces = [];
    for (const a of aristas) {
      const de = mapa.get(texto(a.de)), aPagina = mapa.get(texto(a.a));
      if (!de || !aPagina) continue;
      enlaces.push({ de, a: aPagina });
      if (de.id === aPagina.id) continue;
      de.grado++; aPagina.grado++;
      vecinos.get(de.id).add(aPagina.id); vecinos.get(aPagina.id).add(de.id);
      if (de.categoria !== aPagina.categoria) {
        vecinosGrupo.get(de.categoria).add(aPagina.categoria);
        vecinosGrupo.get(aPagina.categoria).add(de.categoria);
      }
    }
    const gruposOrden = enlazados([...grupos.keys()], vecinosGrupo, (a, b) =>
      (vecinosGrupo.get(b).size - vecinosGrupo.get(a).size) || orden(a, b));
    const radios = gruposOrden.map(k => {
      const g = grupos.get(k);
      g.sitios = celdas(g.ids.length);
      g.radio = Math.max(40, g.sitios.reduce((m, [x, y]) => Math.max(m, Math.hypot(x, y) * paso + 34), 0));
      return g.radio;
    });
    // Empaque por filas con separación proporcional al tamaño real de cada grupo.
    // No reserva una cuadrícula gigante cuando hay una categoría dominante.
    const ancho = Math.max(320, Math.sqrt(radios.reduce((s, r) => s + (2*r+60)**2, 0)) * 1.15);
    let x = 0, y = 0, altoFila = 0;
    const prioridad = (a,b) => (mapa.get(b).grado - mapa.get(a).grado) || orden(a,b);
    const gruposDibujo = gruposOrden.map((k,i) => {
      const g = grupos.get(k), lado = g.radio*2 + 64;
      if (x && x+lado > ancho) { x = 0; y += altoFila; altoFila = 0; }
      Object.assign(g, { x: x+lado/2, y: y+lado/2, color: paleta[i%paleta.length] });
      for (const [j,id] of enlazados(g.ids, vecinos, prioridad).entries()) {
        const [u,v] = g.sitios[j];
        Object.assign(mapa.get(id), { x: g.x+u*paso, y: g.y+v*paso, color: g.color });
      }
      x += lado; altoFila = Math.max(altoFila,lado);
      delete g.sitios;
      return g;
    });
    return { paginas: [...mapa.keys()].sort(prioridad).map(id=>mapa.get(id)), grupos: gruposDibujo, enlaces, mapa };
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
    const abrirBoton = $('#grafo-abrir'), cont = $('#grafo-lienzo');
    let datos = modelo(), w = 0, h = 0, escala=1, min=.08, tx=0, ty=0, raf=0;
    let activo=null, sobre=null, modo=null, movio=false;
    const puntos = new Map();
    const programar = () => { if (!raf && ctx) raf = requestAnimationFrame(dibujar); };
    const camara = (s,px,py) => {
      const anterior = escala;
      escala = Math.min(3.6,Math.max(min,s));
      tx=px-(px-tx)*escala/anterior; ty=py-(py-ty)*escala/anterior;
      programar();
    };
    function ajustar() {
      const gs = datos.grupos;
      if (!gs.length || !w || !h) { escala=1;tx=w/2;ty=h/2;programar();return; }
      let xi=Infinity,yi=Infinity,xf=-Infinity,yf=-Infinity;
      for (const g of gs) {
        xi=Math.min(xi,g.x-g.radio); yi=Math.min(yi,g.y-g.radio-15);
        xf=Math.max(xf,g.x+g.radio); yf=Math.max(yf,g.y+g.radio);
      }
      escala=Math.min(gs.length>1 ? .8 : 1.1,(w-34)/Math.max(1,xf-xi),(h-34)/Math.max(1,yf-yi));
      escala=Math.max(.001,escala); min=Math.min(.1,escala*.6);
      tx=w/2-(xi+xf)/2*escala;ty=h/2-(yi+yf)/2*escala;
      programar();
    }
    function redimensionar() {
      const rect=c.getBoundingClientRect();
      if (rect.width<1 || rect.height<1) return;
      const pw=w, ph=h; w=rect.width; h=rect.height;
      const dpr=Math.min(2,global.devicePixelRatio||1);
      c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
      if(ctx) ctx.setTransform(dpr,0,0,dpr,0,0);
      if(!pw || !ph) ajustar(); else {tx+=(w-pw)/2;ty+=(h-ph)/2;programar();}
    }
    function posicion(p) { return [p.x*escala+tx,p.y*escala+ty]; }
    function dibujar() {
      raf=0;
      if (!w || !h || raiz.hidden) return;
      ctx.clearRect(0,0,w,h);
      const cerca = escala>=.72;
      // Recortar aristas fuera de la cámara y omitir las de contexto si el
      // grafo es muy denso y se está lejos. Nunca altera la lista real.
      if (escala>=.18 || activo) {
        ctx.beginPath();ctx.strokeStyle=escala<.42?'#524c48':'#726658';ctx.lineWidth=1;
        let n=0;
        for(const ar of datos.enlaces) {
          if (ar.de===ar.a) continue;
          if (escala<.35 && datos.enlaces.length>1600 && !activo && ar.de.categoria!==ar.a.categoria) continue;
          if (escala<.18 && ar.de!==activo && ar.a!==activo) continue;
          const [x,y]=posicion(ar.de),[u,v]=posicion(ar.a);
          if(Math.max(x,u)<0 || Math.min(x,u)>w || Math.max(y,v)<0 || Math.min(y,v)>h) continue;
          if(n++>=5500) break;
          ctx.moveTo(x,y);ctx.lineTo(u,v);
        }
        ctx.stroke();
      }
      const ocupadas = new Map();
      function etiqueta(t,x,y,color,negrita=false){
        if (x<4 || y<17 || y>h-3 || x>w-25) return;
        ctx.font=(negrita?'600 ':'')+'12px system-ui, sans-serif';
        const max=Math.min(204,w-x-5);
        if(max<20) return;
        let s=t.length>82?t.slice(0,81)+'…':t;
        if (ctx.measureText(s).width>max) {
          s=s.replace(/…$/, '');
          while(s.length>1 && ctx.measureText(s+'…').width>max) s=s.slice(0,-1);
          s+='…';
        }
        const r={x,y:y-13,d:x+ctx.measureText(s).width+8,b:y+4};
        const primera=Math.floor(r.y/16),ultima=Math.floor(r.b/16);
        for(let i=primera;i<=ultima;i++) if((ocupadas.get(i)||[]).some(q=>r.x<q.d && r.d>q.x && r.y<q.b && r.b>q.y)) return;
        for(let i=primera;i<=ultima;i++) {if(!ocupadas.has(i))ocupadas.set(i,[]);ocupadas.get(i).push(r);}
        ctx.fillStyle='#272423';ctx.fillRect(r.x-3,r.y-1,r.d-r.x+3,18);
        ctx.fillStyle=color;ctx.fillText(s,x,y);
      }
      const etiquetasGrupos=[];
      for(const g of datos.grupos){
        const [x,y]=posicion(g),r=g.radio*escala;
        if(x+r<0||x-r>w||y+r<0||y-r>h)continue;
        ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
        ctx.globalAlpha=.085;ctx.fillStyle=g.color;ctx.fill();ctx.globalAlpha=.52;
        ctx.strokeStyle=g.color;ctx.lineWidth=1;ctx.stroke();ctx.globalAlpha=1;
        etiquetasGrupos.push([g.nombre+' · '+g.ids.length,Math.max(7,x-r+8),y-r+17,g.color]);
      }
      const etiquetasPaginas=[];
      for(const p of datos.paginas){
        const [x,y]=posicion(p);
        if(x< -10||x>w+10||y< -10||y>h+10) continue;
        const marcado=p===activo||p===sobre;
        const radio=marcado?6:Math.max(1.5,Math.min(5,escala*3+Math.min(2,p.grado*.2)));
        ctx.beginPath();ctx.arc(x,y,radio,0,Math.PI*2);ctx.fillStyle=marcado?'#fff0d2':p.color;ctx.fill();
        if(marcado){ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.stroke();}
        if(!marcado && ((cerca && (p.grado>=2 || datos.paginas.length<=30)) || (escala>=.28 && p.grado>=6))) etiquetasPaginas.push([p.titulo,x+radio+4,y+4,'#f7e9d5']);
      }
      for(const p of [activo,sobre!==activo?sobre:null]) if(p){const [x,y]=posicion(p);etiqueta(p.titulo,x+10,y+4,'#fff0d2',true);}
      for(const l of etiquetasGrupos) etiqueta(...l,true);
      for(const l of etiquetasPaginas) etiqueta(...l);
    }
    function elegir(p,centrar=false){
      activo=p;
      if(centrar && p){ escala=Math.max(escala,1.03);tx=w/2-p.x*escala;ty=h/2-p.y*escala; }
      abrirBoton.disabled=!p;
      estado.textContent=p
        ? `${p.titulo} · ${p.categoria||'Sin categoría'} · ${p.grado} enlaces`
        : `${datos.paginas.length} páginas · ${datos.enlaces.length} enlaces`;
      programar();
    }
    function punto(e){const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
    function hit(x,y){
      let mejor=null, limite=112;
      for(const p of datos.paginas){const [u,v]=posicion(p), d=(u-x)**2+(v-y)**2;if(d<limite){mejor=p;limite=d;}}
      return mejor;
    }
    const par=()=>{const [a,b]=puntos.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.max(4,Math.hypot(a.x-b.x,a.y-b.y))};};
    if (ctx) {
      c.addEventListener('wheel',e=>{e.preventDefault();const p=punto(e);const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1);camara(escala*Math.exp(-d*.0023),p.x,p.y);},{passive:false});
      c.addEventListener('pointerdown',e=>{
        if(e.pointerType==='mouse' && e.button!==0)return;
        if(puntos.size>=2)return;
        c.setPointerCapture(e.pointerId);
        puntos.set(e.pointerId,punto(e));
        if(puntos.size===1){modo=null;movio=false;}
        else{modo=par();movio=true;}
      });
      c.addEventListener('pointermove',e=>{
        const p=punto(e), a=puntos.get(e.pointerId);
        if(!a){if(e.pointerType!=='touch'&&!puntos.size){const n=hit(p.x,p.y);if(n!==sobre){sobre=n;programar();}}return;}
        puntos.set(e.pointerId,p);
        if(puntos.size===2){const nuevo=par(); if(modo){camara(escala*nuevo.dist/modo.dist,modo.x,modo.y);tx+=nuevo.x-modo.x;ty+=nuevo.y-modo.y;}modo=nuevo;}
        else {tx+=p.x-a.x;ty+=p.y-a.y;modo=null;if(Math.hypot(p.x-a.x,p.y-a.y)>1.5)movio=true;}
        sobre=null;programar();
      });
      function fin(e,seleccionar){
        if(!puntos.has(e.pointerId))return;
        if(seleccionar && !movio && puntos.size===1){const p=punto(e);elegir(hit(p.x,p.y));}
        puntos.delete(e.pointerId);modo=null;
      }
      c.addEventListener('pointerup',e=>fin(e,true));
      c.addEventListener('pointercancel',e=>fin(e,false));
      c.addEventListener('lostpointercapture',e=>fin(e,false));
      c.addEventListener('pointerleave',()=>{sobre=null;programar();});
      c.addEventListener('dblclick',e=>{const p=punto(e),n=hit(p.x,p.y);if(n && !movio)abrir(n.id);});
      c.addEventListener('keydown',e=>{
        const ts={ArrowLeft:[36,0],ArrowRight:[-36,0],ArrowUp:[0,36],ArrowDown:[0,-36]};
        if(ts[e.key]){e.preventDefault();tx+=ts[e.key][0];ty+=ts[e.key][1];programar();}
        else if(e.key==='+'||e.key==='='){e.preventDefault();camara(escala*1.25,w/2,h/2);}
        else if(e.key==='-'){e.preventDefault();camara(escala/1.25,w/2,h/2);}
        else if(e.key==='0'){e.preventDefault();ajustar();}
        else if(e.key==='Enter'&&activo){e.preventDefault();abrir(activo.id);}
      });
      new ResizeObserver(redimensionar).observe(cont);
    } else { c.hidden=true; }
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
    return { mostrar(red){ datos=modelo(red);sobre=null;campo.value='';lista.replaceChildren();lista.hidden=true;elegir(null);redimensionar();ajustar(); } };
  }

  const api={ modelo, buscar, montar };
  if(typeof module==='object' && module.exports) module.exports=api;
  else global.BeeGrafoCanvas=api;
})(globalThis);
