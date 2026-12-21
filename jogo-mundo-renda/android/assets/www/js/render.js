/* Mundo Renda - renderização: câmera, água animada, terreno em blocos, objetos por profundidade,
   camadas de efeitos, luz, interface sobre o mapa e minimapa */
'use strict';

var Render = (function () {
  var TW = 64, TH = 32;
  var w = World.w, I = DATA.BY_ID, T = DATA.T;
  var canvas, ctx, cw = 0, ch = 0, dpr = 1;
  var cam = { x: 0, y: 1536, z: 1 };
  var ZMIN = 0.38, ZMAX = 2.6;
  var roadTiles = [], roadVersion = -1;
  var walkers = [], floats = [];
  var time = 0;
  var mini = null, miniCtx = null, miniOff = null, miniVersion = -1;
  var hero = null, scaleCap = 2;
  var water = null, islandShadow = null;
  var lensMode = null;

  function prewarmSprites() {
    var kinds = { house: 1, shop: 1, commerce: 1, service: 1, industry: 1, processor: 1, producer: 1 };
    var n = 0;
    for (var id in I) {
      var it = I[id];
      if (!it || !kinds[it.kind]) continue;
      try { Sprites.object(id, 1, 0, 0, 0); n++; } catch (e) {}
      if (n >= 10) break;
    }
  }

  function init(cv) {
    canvas = cv; ctx = canvas.getContext('2d');
    Tex.init();
    water = { a: Tex.freshPattern('water'), b: Tex.freshPattern('water'), blobs: Tex.freshPattern('waterBlobs') };
    prewarmSprites();
    World.onChange(function (k, prev, obj) {
      Terrain.invalidate(k);
      if (typeof Fx !== 'undefined') Fx.onTile(k, prev, obj);
    });
    buildIslandShadow();
    resize();
  }

  function quality() { return (Game.settings && Game.settings.quality) || 'alta'; }
  function catColor(it) {
    if (!it) return null;
    if (it.kind === 'house') return 'rgba(245,200,90,0.55)';
    if (it.kind === 'commerce' || it.kind === 'shop') return 'rgba(255,150,80,0.55)';
    if (it.kind === 'industry' || it.kind === 'processor' || it.kind === 'producer') return 'rgba(170,130,255,0.55)';
    if (it.kind === 'service' || it.kind === 'hq') return 'rgba(90,190,255,0.55)';
    if (it.kind === 'decor') return 'rgba(120,210,120,0.45)';
    return null;
  }

  /* ---------------- Lentes de dados (v1.6.0) ---------------- */
  var LENS_ORDER = ['well', 'services', 'beauty', 'jobs', 'stock'];
  var LENS_META = {
    well: { html: '<b>Bem-estar</b><br><span class="lg"><i style="background:#3ccf7a"></i>70+</span><span class="lg"><i style="background:#ffbe3c"></i>45–69</span><span class="lg"><i style="background:#e64646"></i>&lt;45</span>' },
    services: { html: '<b>Serviços na casa</b><br><span class="lg"><i style="background:#3ccf7a"></i>3–4</span><span class="lg"><i style="background:#ffbe3c"></i>1–2</span><span class="lg"><i style="background:#e64646"></i>0</span>' },
    beauty: { html: '<b>Beleza ao redor</b><br><span class="lg"><i style="background:#3ccf7a"></i>15+</span><span class="lg"><i style="background:#ffbe3c"></i>5–14</span><span class="lg"><i style="background:#e64646"></i>&lt;5</span>' },
    jobs: { html: '<b>Empregos</b><br><span class="lg"><i style="background:#5aa0ff"></i>moradia</span><span class="lg"><i style="background:#3ccf7a"></i>vagas</span><span class="lg"><i style="background:#ffbe3c"></i>comércio/serviço</span>' },
    stock: { html: '<b>Estoque e produção</b><br><span class="lg"><i style="background:#3ccf7a"></i>produção</span><span class="lg"><i style="background:#ffbe3c"></i>comércio</span><span class="lg"><i style="background:#8fb7d9"></i>serviço</span>' }
  };
  function lensLegend() {
    var el = document.getElementById('lens-legend');
    if (!el) return;
    if (!lensMode) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = LENS_META[lensMode].html;
  }
  function setLens(mode) {
    lensMode = mode && LENS_META[mode] ? mode : null;
    lensLegend();
    var b = document.getElementById('z-lens');
    if (b) { b.classList.toggle('on', !!lensMode); b.setAttribute('aria-pressed', lensMode ? 'true' : 'false'); }
  }
  function cycleLens() {
    var i = LENS_ORDER.indexOf(lensMode);
    setLens(LENS_ORDER[(i + 1) % LENS_ORDER.length]);
  }
  function drawLens(v) {
    for (var j = v.jmin; j <= v.jmax; j++) for (var i = v.imin; i <= v.imax; i++) {
      if (!World.inside(i, j)) continue;
      var k = j * w.W + i, o = w.obj[k];
      if (!o || World.isNatural(o)) continue;
      var it = I[o.id];
      if (!it || it.kind === 'road' || it.kind === 'terrain' || it.kind === 'clear') continue;
      var color = null;
      if (lensMode === 'well') {
        if (it.kind !== 'house') continue;
        var st = Sim.status(k), wv = st && typeof st.well === 'number' ? st.well : 50;
        color = wv >= 70 ? 'rgba(60,207,122,0.42)' : wv >= 45 ? 'rgba(255,190,60,0.42)' : 'rgba(230,70,70,0.42)';
      } else if (lensMode === 'services') {
        if (it.kind !== 'house') continue;
        var n = (w.covCreche[k] ? 1 : 0) + (w.covEscola[k] ? 1 : 0) + (w.covSaude[k] ? 1 : 0) + (w.covSeguranca[k] ? 1 : 0);
        color = n >= 3 ? 'rgba(60,207,122,0.42)' : n >= 1 ? 'rgba(255,190,60,0.42)' : 'rgba(230,70,70,0.42)';
      } else if (lensMode === 'beauty') {
        var bv = w.beauty[k] || 0;
        color = bv >= 15 ? 'rgba(60,207,122,0.38)' : bv >= 5 ? 'rgba(255,190,60,0.38)' : 'rgba(230,70,70,0.38)';
      } else if (lensMode === 'jobs') {
        if (it.kind === 'house') color = 'rgba(90,160,255,0.40)';
        else if (it.jobs) color = 'rgba(60,207,122,0.40)';
        else if (it.kind === 'commerce' || it.kind === 'shop' || it.kind === 'service') color = 'rgba(255,190,60,0.38)';
      } else if (lensMode === 'stock') {
        if (it.kind === 'producer' || it.kind === 'processor' || it.kind === 'industry') color = 'rgba(60,207,122,0.40)';
        else if (it.kind === 'commerce' || it.kind === 'shop') color = 'rgba(255,190,60,0.38)';
        else if (it.kind === 'service') color = 'rgba(143,183,217,0.35)';
      }
      if (color) tileDiamond(k, color, null);
    }
  }
  function high() { return quality() !== 'baixa'; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, high() ? scaleCap : 1);
    var vg = document.getElementById('vignette');
    if (vg) vg.className = high() ? '' : 'off';
    oceanGrad = null;
    cw = window.innerWidth; ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    Sprites.setScale(Math.min(2.5, Math.max(1.25, dpr * 1.25)));
    if (typeof Light !== 'undefined') Light.resize(cw, ch, dpr);
    if (typeof World3D !== 'undefined') World3D.resize(cw, ch);
    clampCam();
  }

  /* ---------------- Câmera e coordenadas ---------------- */
  function tileCenter(i, j) { return { x: (i - j) * TW / 2, y: (i + j) * TH / 2 }; }
  function screenToWorld(sx, sy) { return { x: (sx - cw / 2) / cam.z + cam.x, y: (sy - ch / 2) / cam.z + cam.y }; }
  function worldToScreen(x, y) { return { x: (x - cam.x) * cam.z + cw / 2, y: (y - cam.y) * cam.z + ch / 2 }; }
  function worldToTileF(x, y) { var a = x / (TW / 2), b = y / (TH / 2); return { i: (a + b) / 2, j: (b - a) / 2 }; }
  function screenToTile(sx, sy) {
    if (typeof World3D !== 'undefined' && World3D.enabled()) return World3D.screenToTile(sx, sy);
    var p = screenToWorld(sx, sy), t = worldToTileF(p.x, p.y);
    var i = Math.round(t.i), j = Math.round(t.j);
    if (!World.inside(i, j)) return -1;
    return World.idx(i, j);
  }
  function clampCam() {
    var maxX = w.W * TW / 2, maxY = (w.W + w.H) * TH / 2;
    cam.x = U.clamp(cam.x, -maxX, maxX);
    cam.y = U.clamp(cam.y, 0, maxY);
    cam.z = U.clamp(cam.z, ZMIN, ZMAX);
  }
  function centerOn(i, j, z) { var p = tileCenter(i, j); cam.x = p.x; cam.y = p.y; if (z) cam.z = z; clampCam(); }
  function pan(dx, dy) { fly = null; cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(); }
  // v1.2: transição suave de câmera (≈ 350 ms), instantânea com "reduzir movimento"
  var fly = null;
  function flyTo(i, j, z) {
    var p = tileCenter(i, j), zz = z ? U.clamp(z, ZMIN, ZMAX) : cam.z;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { cam.x = p.x; cam.y = p.y; cam.z = zz; clampCam(); fly = null; return; }
    fly = { x0: cam.x, y0: cam.y, z0: cam.z, x1: p.x, y1: p.y, z1: zz, t: 0 };
  }
  function stepFly(dt) {
    if (!fly) return;
    fly.t = Math.min(1, fly.t + dt / 0.35);
    var e = 1 - Math.pow(1 - fly.t, 3);
    cam.x = fly.x0 + (fly.x1 - fly.x0) * e; cam.y = fly.y0 + (fly.y1 - fly.y0) * e; cam.z = fly.z0 + (fly.z1 - fly.z0) * e;
    clampCam();
    if (fly.t >= 1) fly = null;
  }
  function zoomAt(f, sx, sy) {
    fly = null;
    var before = screenToWorld(sx, sy);
    cam.z = U.clamp(cam.z * f, ZMIN, ZMAX);
    var after = screenToWorld(sx, sy);
    cam.x += before.x - after.x; cam.y += before.y - after.y;
    clampCam();
  }
  function worldTransform() {
    var z = cam.z * dpr;
    ctx.setTransform(z, 0, 0, z, (cw / 2 - cam.x * cam.z) * dpr, (ch / 2 - cam.y * cam.z) * dpr);
  }

  function visibleRange(margin) {
    var vw = cw / cam.z, vh = ch / cam.z;
    var x0 = cam.x - vw / 2 - TW, x1 = cam.x + vw / 2 + TW, y0 = cam.y - vh / 2 - TH, y1 = cam.y + vh / 2 + (margin || TH);
    var imin = Math.floor((x0 / 32 + y0 / 16) / 2) - 1, imax = Math.ceil((x1 / 32 + y1 / 16) / 2) + 1;
    var jmin = Math.floor((y0 / 16 - x1 / 32) / 2) - 1, jmax = Math.ceil((y1 / 16 - x0 / 32) / 2) + 1;
    return { x0: x0, x1: x1, y0: y0, y1: y1, imin: Math.max(0, imin), imax: Math.min(w.W - 1, imax), jmin: Math.max(0, jmin), jmax: Math.min(w.H - 1, jmax) };
  }

  /* ---------------- Ilha e água ---------------- */
  function mapDiamond(c, grow) {
    var g = grow || 0;
    c.beginPath();
    c.moveTo(0, -16 - g);
    c.lineTo(w.W * 32 + g * 2, (w.W - 1) * 16);
    c.lineTo(0, (w.W + w.H - 2) * 16 + 16 + g);
    c.lineTo(-w.H * 32 - g * 2, (w.H - 1) * 16);
    c.closePath();
  }
  function blurDiamond(col, blur) {
    var c = document.createElement('canvas'); c.width = 300; c.height = 170;
    var g = c.getContext('2d');
    if ('filter' in g) g.filter = 'blur(' + blur + 'px)';
    g.fillStyle = col;
    g.beginPath(); g.moveTo(150, 20); g.lineTo(280, 85); g.lineTo(150, 150); g.lineTo(20, 85); g.closePath(); g.fill();
    return c;
  }
  function buildIslandShadow() {
    islandShadow = blurDiamond('rgba(0,0,0,0.85)', 9);
    shallow = blurDiamond('rgba(120,214,214,0.9)', 7);
  }
  var EDGE = 54, shallow = null, oceanGrad = null;
  // a vista inteira está sobre a ilha? (então o mar e as encostas nem aparecem)
  function insideMap(x, y) { var t = worldToTileF(x, y); return t.i > -0.5 && t.j > -0.5 && t.i < w.W - 0.5 && t.j < w.H - 0.5; }
  function allLand(v) { return insideMap(v.x0, v.y0) && insideMap(v.x1, v.y0) && insideMap(v.x0, v.y1 + EDGE) && insideMap(v.x1, v.y1 + EDGE); }
  function drawOcean(v) {
    var mw = (w.W + w.H) * 32, cy = (w.W + w.H - 2) * 8 + EDGE;
    if (!oceanGrad) {
      // gradiente elíptico (achatado 2:1 como o mapa): azul-turquesa perto da ilha, azul profundo longe
      oceanGrad = ctx.createRadialGradient(0, cy * 2, mw * 0.3, 0, cy * 2, mw * 1.25);
      oceanGrad.addColorStop(0, '#2b93c6'); oceanGrad.addColorStop(0.35, '#1f78ad'); oceanGrad.addColorStop(1, '#0c3a63');
    }
    // só fora da ilha (o miolo é coberto pelo terreno): recorte par-ímpar entre a vista e o losango do mapa
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    ctx.moveTo(0, -14); ctx.lineTo(-w.H * 32 + 2, (w.H - 1) * 16); ctx.lineTo(0, (w.W + w.H - 2) * 16 + 14); ctx.lineTo(w.W * 32 - 2, (w.W - 1) * 16); ctx.closePath();
    ctx.clip('evenodd');
    ctx.save(); ctx.scale(1, 0.5);
    ctx.fillStyle = oceanGrad; ctx.fillRect(v.x0, v.y0 * 2, v.x1 - v.x0, (v.y1 - v.y0) * 2);
    ctx.restore();
    if (window.DOMMatrix && water.a.setTransform) {
      var t = time;
      water.blobs.setTransform(new DOMMatrix([1.6, 0, 0, 1.6, (t * 1.5) % 410, (t * 0.8) % 205]));
      ctx.globalAlpha = 0.5; ctx.fillStyle = water.blobs; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      // ondulações finas: invisíveis de longe, então só com a câmera perto
      if (cam.z > 0.55) {
        water.a.setTransform(new DOMMatrix([1.4, 0, 0, 1.4, (t * 4) % 358, (t * 1.5) % 179]));
        ctx.globalAlpha = high() ? 0.55 : 0.4; ctx.fillStyle = water.a; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      }
      ctx.globalAlpha = 1;
    }
    // faixa de água rasa em volta da base da ilha
    var mh = (w.W + w.H) * 16;
    ctx.globalAlpha = 0.55;
    ctx.drawImage(shallow, -w.H * 32 - mw * 0.16, -16 + EDGE - mh * 0.2, mw * 1.32, mh * 1.4);
    ctx.globalAlpha = 1;
    ctx.restore();
    drawOceanSparkles(v);
  }
  function drawOceanSparkles(v) {
    if (!high() || cam.z < 0.55) return;
    ctx.fillStyle = '#ffffff';
    var gx0 = Math.floor(v.x0 / 80), gx1 = Math.ceil(v.x1 / 80), gy0 = Math.floor(v.y0 / 40), gy1 = Math.ceil(v.y1 / 40);
    for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
      var h = U.hash2(gx + 5000, gy + 5000, 11), ph = (time * 0.3 + h * 13) % 1;
      if (ph > 0.1) continue;
      var x = (gx + U.hash2(gx, gy, 12)) * 80, y = (gy + U.hash2(gx, gy, 13)) * 40;
      if (insideMap(x, y - EDGE)) continue;
      var a = Math.sin(ph / 0.1 * Math.PI), s = 1.4 + a * 2;
      ctx.globalAlpha = a * 0.8;
      ctx.beginPath(); ctx.moveTo(x - s * 1.8, y); ctx.lineTo(x, y - s * 0.35); ctx.lineTo(x + s * 1.8, y); ctx.lineTo(x, y + s * 0.35); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // fração da tela ocupada pelo mar (amostra 4 × 4 pontos), usada pelo som das ondas
  var oceanFrac = 0;
  function measureOcean(v) {
    var c = 0;
    for (var a = 0; a < 4; a++) for (var b = 0; b < 4; b++) {
      var x = v.x0 + (v.x1 - v.x0) * (a + 0.5) / 4, y = v.y0 + (v.y1 - v.y0) * (b + 0.5) / 4;
      if (!insideMap(x, y - EDGE * 0.5)) c++;
    }
    oceanFrac = c / 16;
  }
  function drawIslandBase(v) {
    if (allLand(v)) { oceanFrac = 0; return false; }
    measureOcean(v);
    drawOcean(v);
    var mw = (w.W + w.H) * 32, mh = (w.W + w.H) * 16;
    ctx.globalAlpha = 0.4;
    ctx.drawImage(islandShadow, -w.H * 32 - mw * 0.086 + 18, -16 + EDGE + 10 - mh * 0.12, mw * 1.172, mh * 1.21);
    ctx.globalAlpha = 1;
    drawEdges(v);
    return true;
  }
  // caixa (no mundo) dos ladrilhos de água visíveis, com folga de um ladrilho para as margens
  var wbCache = { key: '', box: null };
  function waterBox(v) {
    var key = v.imin + ',' + v.imax + ',' + v.jmin + ',' + v.jmax + ',' + w.mapVersion;
    if (wbCache.key === key) return clampBox(wbCache.box, v);
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, any = false;
    for (var j = v.jmin; j <= v.jmax; j++) {
      var row = j * w.W;
      for (var i = v.imin; i <= v.imax; i++) {
        if (w.ter[row + i] !== T.AGUA) continue;
        var x = (i - j) * 32, y = (i + j) * 16;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        any = true;
      }
    }
    // guarda a caixa sem recorte: a vista pode mudar sem mudar os índices (presos na borda do mapa)
    wbCache.key = key; wbCache.box = any ? { x0: x0 - 64, x1: x1 + 64, y0: y0 - 32, y1: y1 + 32 } : null;
    return clampBox(wbCache.box, v);
  }
  function clampBox(r, v) {
    if (!r) return null;
    var b = { x0: Math.max(v.x0, r.x0), x1: Math.min(v.x1, r.x1), y0: Math.max(v.y0, r.y0), y1: Math.min(v.y1, r.y1) };
    return b.x1 > b.x0 && b.y1 > b.y0 ? b : null;    // água fora da tela: nada a pintar
  }
  function drawWater(vv) {
    var v = waterBox(vv);
    if (!v) return;
    ctx.save();
    mapDiamond(ctx, 0);
    ctx.clip();
    ctx.fillStyle = '#2b8ccc';
    ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    if (window.DOMMatrix && water.a.setTransform) {
      var t = time;
      water.blobs.setTransform(new DOMMatrix([1, 0, 0, 1, (t * 2.5) % 256, (t * 1.2) % 128]));
      ctx.fillStyle = water.blobs; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      if (high()) {
        water.a.setTransform(new DOMMatrix([1, 0, 0, 1, (t * 6) % 256, (t * 2) % 128]));
        ctx.fillStyle = water.a; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
        water.b.setTransform(new DOMMatrix([-1.3, 0, 0, 1.3, (-t * 4.5) % 333, (t * 3.2) % 166]));
        ctx.globalAlpha = 0.55; ctx.fillStyle = water.b; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = water.a; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      }
    }
    ctx.restore();
  }

  function drawSparkles(v) {
    if (!high() || cam.z < 0.75) return;
    ctx.fillStyle = '#ffffff';
    for (var j = v.jmin; j <= v.jmax; j++) for (var i = v.imin; i <= v.imax; i++) {
      var k = j * w.W + i;
      if (w.ter[k] !== T.AGUA || w.obj[k]) continue;
      var h = U.hash2(i, j, 3), ph = (time * 0.35 + h * 17) % 1;
      if (ph > 0.12) continue;
      var a = Math.sin(ph / 0.12 * Math.PI);
      var u = (U.hash2(i, j, 4) - 0.5) * 0.7, vv = (U.hash2(i, j, 5) - 0.5) * 0.7;
      var x = (i - j + u - vv) * 32, y = (i + j + u + vv) * 16, s = 1.2 + a * 1.8;
      ctx.globalAlpha = a * 0.9;
      ctx.beginPath(); ctx.moveTo(x - s * 1.8, y); ctx.lineTo(x, y - s * 0.35); ctx.lineTo(x + s * 1.8, y); ctx.lineTo(x, y + s * 0.35); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.3, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.3, y); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // laterais da ilha (falésia com camadas de terra), degradê úmido perto do mar, espuma e cachoeiras
  var strataL = null, strataR = null, edgeGrad = {};
  function drawEdges(v) {
    if (!strataL) { strataL = Tex.freshPattern('strata'); strataR = strataL; }
    if (v.imax === w.W - 1) edgeSide(1, Math.max(0, v.jmin), Math.min(w.H - 1, v.jmax));
    if (v.jmax === w.H - 1) edgeSide(-1, Math.max(0, v.imin), Math.min(w.W - 1, v.imax));
  }
  function edgeSide(sd, a0, a1) {
    if (a1 < a0) return;
    var D = EDGE, xa, ya, xb, yb, top;
    if (sd > 0) { var i = w.W - 1; xa = (i - a0) * 32 + 32; ya = (i + a0) * 16; xb = (i - a1) * 32; yb = (i + a1) * 16 + 16; top = 32 * i + 16; }
    else { var j = w.H - 1; xa = (a0 - j) * 32 - 32; ya = (a0 + j) * 16; xb = (a1 - j) * 32; yb = (a1 + j) * 16 + 16; top = 32 * j + 16; }
    ctx.beginPath(); ctx.moveTo(xa, ya - 0.5); ctx.lineTo(xb, yb - 0.5); ctx.lineTo(xb, yb + D); ctx.lineTo(xa, ya + D); ctx.closePath();
    // a textura acompanha a borda inclinada (cisalhamento) com a grama exatamente no topo; a transformação vai no
    // contexto na hora de pintar (o caminho já está pronto), o que funciona mesmo sem CanvasPattern.setTransform
    ctx.save(); ctx.transform(1, sd > 0 ? -0.5 : 0.5, 0, 1, 0, top);
    ctx.fillStyle = strataL; ctx.fill();
    ctx.restore();
    // degradê vertical medido a partir da borda de cima (inclinada): transformação de cisalhamento deixa a borda reta
    ctx.save(); ctx.clip();
    ctx.transform(1, sd > 0 ? -0.5 : 0.5, 0, 1, 0, 0);
    var key = sd + '_' + top;
    if (!edgeGrad[key]) {
      var gr = ctx.createLinearGradient(0, top, 0, top + D);
      var sh = sd > 0 ? 0.26 : 0.06;
      gr.addColorStop(0, 'rgba(255,236,190,0.18)'); gr.addColorStop(0.06, 'rgba(0,0,0,' + sh + ')');
      gr.addColorStop(0.62, 'rgba(10,20,25,' + (sh + 0.12) + ')'); gr.addColorStop(0.86, 'rgba(15,45,60,' + (sh + 0.3) + ')'); gr.addColorStop(1, 'rgba(10,50,70,' + (sh + 0.45) + ')');
      edgeGrad[key] = gr;
    }
    ctx.fillStyle = edgeGrad[key];
    ctx.fillRect(Math.min(xa, xb) - 4, top - 4, Math.abs(xb - xa) + 8, D + 8);
    ctx.restore();
    // cachoeiras onde rio/lago encontra a borda
    var fallT = time * 60, n, k, wx, wy;
    for (n = a0; n <= a1; n++) {
      k = sd > 0 ? n * w.W + (w.W - 1) : (w.H - 1) * w.W + n;
      if (w.ter[k] !== T.AGUA) continue;
      var ii = sd > 0 ? w.W - 1 : n, jj = sd > 0 ? n : w.H - 1;
      wx = (ii - jj) * 32; wy = (ii + jj) * 16;
      ctx.beginPath();
      if (sd > 0) { ctx.moveTo(wx + 32.5, wy); ctx.lineTo(wx - 0.5, wy + 16.3); ctx.lineTo(wx - 0.5, wy + 16 + D); ctx.lineTo(wx + 32.5, wy + D); }
      else { ctx.moveTo(wx - 32.5, wy); ctx.lineTo(wx + 0.5, wy + 16.3); ctx.lineTo(wx + 0.5, wy + 16 + D); ctx.lineTo(wx - 32.5, wy + D); }
      ctx.closePath();
      waterfall(wx, wy, sd, D, fallT);
    }
    // espuma batendo na base da falésia
    var len = Math.abs(xb - xa), steps = Math.max(2, Math.ceil(len / 10)), dx = (xb - xa) / steps, dy = (yb - ya) / steps;
    for (var layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      for (n = 0; n <= steps; n++) {
        var x = xa + dx * n, y = ya + dy * n + D + (layer ? 3.5 : 1);
        var wv = Math.sin(time * 1.6 + x * 0.045 + layer * 2) * 1.3 + Math.sin(time * 0.9 - x * 0.021) * 0.9;
        if (n) ctx.lineTo(x, y + wv); else ctx.moveTo(x, y + wv);
      }
      ctx.strokeStyle = layer ? 'rgba(255,255,255,' + (0.16 + 0.08 * Math.sin(time * 1.3)).toFixed(3) + ')' : 'rgba(255,255,255,0.62)';
      ctx.lineWidth = layer ? 6 : 2.2;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  function waterfall(wx, wy, side, depth, ft) {
    var g = ctx;
    g.save(); g.clip();
    g.fillStyle = side > 0 ? '#2a7bb3' : '#3389c2'; g.fillRect(wx - 34, wy - 2, 68, depth + 22);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.2;
    for (var n = 0; n < 9; n++) {
      var x = wx + side * (n * 3.6 + 1);
      var off = (ft + n * 13) % 30;
      for (var y = -30 + off; y < depth + 20; y += 30) {
        var yy = wy + (side > 0 ? (32 - (x - wx)) * 0.5 : (x - wx + 32) * 0.5) + y;
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x, yy + 12); g.stroke();
      }
    }
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath(); g.ellipse(wx + side * 16, wy + 8 + depth, 20, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.ellipse(wx + side * 16, wy + 9 + depth, 28 + Math.sin(time * 5) * 2, 7, 0, 0, Math.PI * 2); g.fill();
  }

  /* ---------------- Moradores (provisório até o módulo de pessoas) ---------------- */
  var SHIRTS = ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22', '#ecf0f1', '#ff6fa5', '#2ecc71'];
  function updateRoads() {
    if (roadVersion === w.mapVersion) return;
    roadVersion = w.mapVersion;
    World.recompute();
    roadTiles = [];
    for (var k = 0; k < w.N; k++) if (w.roadConn[k]) roadTiles.push(k);
  }
  function updateWalkers(dt, s) {
    var rep = Sim.report();
    var dark = s ? darkness(s.t) : 0;
    var want = 0;
    if (roadTiles.length > 1 && rep && s) {
      want = Math.min(high() ? 60 : 20, Math.floor(rep.employed * 0.7 + rep.c.houses * 0.8 + 2));
      want = Math.floor(want * (1 - dark * 0.7));
    } else if (roadTiles.length > 1 && !s) want = 25;
    while (walkers.length < want) {
      var k = roadTiles[Math.floor(Math.random() * roadTiles.length)];
      walkers.push({ i: World.iOf(k), j: World.jOf(k), ti: World.iOf(k), tj: World.jOf(k), pk: -1, di: 0, dj: 1,
        sp: 0.8 + Math.random() * 0.6, shirt: SHIRTS[Math.floor(Math.random() * SHIRTS.length)], ph: Math.random() * 6, say: null, sayT: 0 });
    }
    if (walkers.length > want) walkers.length = want;
    for (var n = 0; n < walkers.length; n++) {
      var a = walkers[n];
      var tk = World.idx(a.ti, a.tj);
      if (!World.isRoad(w.obj[tk])) { var nk = roadTiles[Math.floor(Math.random() * roadTiles.length)]; a.i = a.ti = World.iOf(nk); a.j = a.tj = World.jOf(nk); continue; }
      var di = a.ti - a.i, dj = a.tj - a.j, dist = Math.sqrt(di * di + dj * dj), step = a.sp * dt;
      a.ph += dt * 10;
      if (a.sayT > 0) a.sayT -= dt;
      if (dist <= step) {
        a.i = a.ti; a.j = a.tj;
        var opts = [], ck = World.idx(a.ti, a.tj);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          var ii = a.ti + d[0], jj = a.tj + d[1];
          if (World.inside(ii, jj) && World.isRoad(w.obj[World.idx(ii, jj)])) opts.push(World.idx(ii, jj));
        });
        if (opts.length > 1 && a.pk >= 0) opts = opts.filter(function (x) { return x !== a.pk; });
        if (opts.length) {
          var nx = opts[Math.floor(Math.random() * opts.length)]; a.pk = ck;
          a.ti = World.iOf(nx); a.tj = World.jOf(nx);
        }
      } else { a.i += di / dist * step; a.j += dj / dist * step; }
    }
  }

  function addFloat(k, text, color, dy) {
    if (floats.length > 40) return;
    var p = tileCenter(World.iOf(k), World.jOf(k));
    floats.push({ x: p.x, y: p.y - 30 - (dy || 0), text: text, color: color || '#fff', t: 0 });
  }

  // v1.1: enquadra as construções do jogador (botão ⌖ e tecla C)
  function frameSettlement() {
    var ww = World.w, i0 = 1e9, j0 = 1e9, i1 = -1e9, j1 = -1e9, any = false;
    for (var k = 0; k < ww.obj.length; k++) {
      var o = ww.obj[k];
      if (!o || World.isNatural(o)) continue;
      var i = k % ww.W, j = (k / ww.W) | 0;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      any = true;
    }
    if (!any) return false;
    i0 -= 3; j0 -= 3; i1 += 3; j1 += 3;
    var span = (i1 - i0) + (j1 - j0), wpx = span * 32 + 64, hpx = span * 16 + 140;
    var z = Math.min(cw * 0.6 / wpx, ch * 0.6 / hpx);
    flyTo((i0 + i1) / 2, (j0 + j1) / 2, U.clamp(z, 0.55, 1.8));
    return true;
  }
  function dayFloats(report) {
    var vis = visibleRange(40);
    var count = 0;
    report.outputs.forEach(function (b) {
      if (count > 14) return;
      var i = World.iOf(b.k), j = World.jOf(b.k), p = tileCenter(i, j);
      if (p.x < vis.x0 || p.x > vis.x1 || p.y < vis.y0 || p.y > vis.y1) return;
      var info = report.st[b.k];
      if (!info) return;
      var txt = '';
      for (var g in info.out) { if (info.out[g] >= 1) { txt = '+' + Math.round(info.out[g]) + ' ' + DATA.GOODS[g].icon; break; } }
      if (!txt && info.inc >= 1) txt = '+' + U.shortMoney(info.inc);
      if (txt) { addFloat(b.k, txt, '#fff'); count++; }
    });
    if (w.hq >= 0 && report) {
      var pr = report.profit;
      addFloat(w.hq, (pr >= 0 ? '+' : '') + U.shortMoney(pr), pr >= 0 ? '#7dffa1' : '#ff8a8a');
      if (report.lost > 0.5) addFloat(w.hq, '−' + Math.round(report.lost) + ' 📦 estragaram', '#ffb05c', 22);
      else if (report.c.store && Game.s) {
        var pct = Math.round(Sim.stockTotal(Game.s.stock) / report.c.store * 100);
        if (pct >= 80) addFloat(w.hq, '📦 Estoque ' + pct + '%', '#ffd27a', 22);
      }
    }
    if (typeof Fx !== 'undefined') Fx.dayEnd(report, vis);
  }

  /* ---------------- Dia e noite ---------------- */
  function darkness(t) {
    var h = t * 24;
    if (h >= 6.5 && h < 18) return 0;
    if (h >= 18 && h < 20) return (h - 18) / 2;
    if (h >= 20 || h < 4.5) return 1;
    return 1 - (h - 4.5) / 2;
  }

  /* ---------------- Desenho principal ---------------- */
  function draw(dt) {
    time += dt;
    stepFly(dt);
    var s = Game.s, ui = Game.ui;
    updateRoads();
    var simDt = dt * (s ? (s.speed > 0 ? Math.min(2, s.speed) : 0) : 1);
    if (typeof People !== 'undefined') People.update(simDt, s, roadTiles, time);
    else updateWalkers(simDt, s);
    if (typeof Fx !== 'undefined') Fx.update(dt, s, time);
    var view3d = typeof World3D !== 'undefined' && World3D.enabled();

    worldTransform();
    ctx.imageSmoothingEnabled = true;
    var v = visibleRange(TH);
    drawIslandBase(v);
    drawWater(v);
    Terrain.draw(ctx, v, cam.z * dpr, high() ? 7 : 5, high() ? 7 : 4, high() ? 12e6 : 6e6);
    drawSparkles(v);
    if (ui && s) drawGroundOverlays(v, ui);
    if (lensMode) drawLens(v);

    // objetos e pessoas em ordem de profundidade
    var vo = visibleRange(130);
    var dmin = vo.imin + vo.jmin, dmax = vo.imax + vo.jmax;
    var buckets = null;
    if (!view3d) {
      buckets = {};
      var movers = typeof People !== 'undefined' ? People.list() : walkers;
      for (var n = 0; n < movers.length; n++) {
        var a = movers[n], dk = Math.round(a.i) + Math.round(a.j);
        (buckets[dk] || (buckets[dk] = [])).push(a);
      }
    }
    var dark = s && Game.settings.daynight ? darkness(s.t) : 0;
    var lights = [];
    var fx = typeof Fx !== 'undefined' ? Fx : null;
    // camada das janelas acesas, montada na mesma ordem de profundidade: cada objeto apaga as janelas que cobre
    var emOn = typeof Light !== 'undefined' && s && Game.settings.daynight && Light.windowsAlpha(s.t) > 0;
    if (emOn) emBegin();
    for (var d = dmin; d <= dmax; d++) {
      var ia = Math.max(vo.imin, d - vo.jmax), ib = Math.min(vo.imax, d - vo.jmin);
      for (var i = ia; i <= ib; i++) {
        var j = d - i, k = j * w.W + i, o = w.obj[k];
        if (!o || o.id === 'estrada' || o.id === 'rua') continue;
        var wx = (i - j) * 32, wy = (i + j) * 16;
        if (wx < vo.x0 || wx > vo.x1 || wy < vo.y0 || wy > vo.y1) continue;
        var spr = o.id === 'ponte' ? Sprites.road('ponte', bridgeMask(i, j)) : Sprites.object(o.id, o.lv, Sprites.varFor(k, o.id), time, k);
        var it = I[o.id];
        if (!view3d) {
          if (ui && ui.moving === k) ctx.globalAlpha = 0.35;
          if (!(fx && fx.drawGrow(ctx, k, spr, wx, wy))) ctx.drawImage(spr.c, wx - spr.ox, wy - spr.oy, spr.w, spr.h);
          ctx.globalAlpha = 1;
          // LOD 1.5.0: marcador de categoria em zoom afastado (legibilidade sem mancha)
          if (cam.z <= 0.65 && it && o.id !== 'ponte') {
            var cc = catColor(it);
            if (cc) { ctx.fillStyle = cc; ctx.beginPath(); ctx.moveTo(wx, wy - 18); ctx.lineTo(wx + 20, wy - 8); ctx.lineTo(wx, wy + 2); ctx.lineTo(wx - 20, wy - 8); ctx.closePath(); ctx.fill(); }
          }
          if (emOn) emAdd(spr, wx, wy);
          if (spr.anim && Sprites.drawAnim) Sprites.drawAnim(ctx, spr, wx, wy, time, k);
        }
        if (fx && spr.emit && spr.emit.length && s) fx.smoke(k, spr, wx, wy);
        if (dark > 0.02) {
          if (spr.lights) for (var q = 0; q < spr.lights.length; q++) { var L = spr.lights[q]; lights.push([wx + L[0], wy + L[1], L[2], spr, wx, wy, L[3] || null]); }
          else {
            if (it && it.light) lights.push([wx + 6, wy - 24, 1.3]);
            else if (it && (it.kind === 'house' || it.kind === 'hq' || it.kind === 'service' || it.kind === 'shop' || it.kind === 'processor')) lights.push([wx, wy - 10, 0.8]);
          }
        }
      }
      var bk = buckets && buckets[d];
      if (bk) for (n = 0; n < bk.length; n++) {
        if (typeof People !== 'undefined') People.draw(ctx, bk[n], time);
        else drawPerson(bk[n]);
      }
    }
    if (hero) drawHero();
    if (fx) fx.drawWorld(ctx, vo, cam.z);

    if (typeof Light !== 'undefined' && s && Game.settings.daynight) {
      if (dark > 0.02 && typeof People !== 'undefined' && People.lights) People.lights(lights);
      if (fx) fx.drawSky(ctx, vo, cam.z, time);
      Light.apply(ctx, s.t, lights, emOn && emBox ? emCv : null, cam, dpr, time, high());
      worldTransform();
    } else {
      if (fx) fx.drawSky(ctx, vo, cam.z, time);
      if (dark > 0) simpleNight(dark, lights);
    }

    if (ui && s) drawTopOverlays(vo, ui);
    if (!view3d && typeof People !== 'undefined') People.drawSpeech(ctx);
    if (!view3d) drawFloats(dt);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fx) fx.drawScreen(ctx, cw, ch, dpr, time);
    drawMini();
    if (view3d) World3D.draw(dt);
  }

  var emCv = null, emG = null, emBox = null;
  function emBegin() {
    if (!emCv) { emCv = document.createElement('canvas'); emG = emCv.getContext('2d'); }
    if (emCv.width !== canvas.width || emCv.height !== canvas.height) { emCv.width = canvas.width; emCv.height = canvas.height; }
    else if (emBox) { emG.setTransform(1, 0, 0, 1, 0, 0); emG.clearRect(0, 0, emCv.width, emCv.height); }
    var z = cam.z * dpr;
    emG.setTransform(z, 0, 0, z, (cw / 2 - cam.x * cam.z) * dpr, (ch / 2 - cam.y * cam.z) * dpr);
    emBox = null;
  }
  function emAdd(spr, wx, wy) {
    var x0 = wx - spr.ox, y0 = wy - spr.oy, x1 = x0 + spr.w, y1 = y0 + spr.h;
    if (emBox && x0 < emBox[2] && x1 > emBox[0] && y0 < emBox[3] && y1 > emBox[1]) {
      emG.globalCompositeOperation = 'destination-out';
      emG.drawImage(spr.c, x0, y0, spr.w, spr.h);
      emG.globalCompositeOperation = 'source-over';
    }
    if (!spr.wins || !spr.wins.length) return;
    var em = Sprites.emissive(spr);
    if (!em) return;
    emG.drawImage(em, x0, y0, spr.w, spr.h);
    if (!emBox) emBox = [x0, y0, x1, y1];
    else { emBox[0] = Math.min(emBox[0], x0); emBox[1] = Math.min(emBox[1], y0); emBox[2] = Math.max(emBox[2], x1); emBox[3] = Math.max(emBox[3], y1); }
  }

  function bridgeMask(i, j) {
    var m = 0;
    if (j > 0 && World.isRoad(w.obj[(j - 1) * w.W + i])) m |= 1;
    if (i < w.W - 1 && World.isRoad(w.obj[j * w.W + i + 1])) m |= 2;
    if (j < w.H - 1 && World.isRoad(w.obj[(j + 1) * w.W + i])) m |= 4;
    if (i > 0 && World.isRoad(w.obj[j * w.W + i - 1])) m |= 8;
    return m;
  }

  var glow = null;
  function simpleNight(dark, lights) {
    if (!glow) {
      glow = document.createElement('canvas'); glow.width = glow.height = 64;
      var g = glow.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,214,140,1)'); gr.addColorStop(0.4, 'rgba(255,190,100,0.45)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(10,16,48,' + (dark * 0.5).toFixed(3) + ')';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    worldTransform();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = dark * 0.55;
    for (var n = 0; n < lights.length; n++) { var L = lights[n], r = 26 * L[2]; ctx.drawImage(glow, L[0] - r, L[1] - r, r * 2, r * 2); }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawFloats(dt, target) {
    var g = target || ctx;
    var drawn = 0;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 12px sans-serif, MREmoji';
    for (var n = floats.length - 1; n >= 0; n--) {
      var f = floats[n];
      f.t += dt;
      if (f.t > 1.8) { floats.splice(n, 1); continue; }
      g.globalAlpha = f.t < 1.2 ? 1 : 1 - (f.t - 1.2) / 0.6;
      g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 4; g.shadowOffsetY = 1;
      g.fillStyle = f.color; g.fillText(f.text, f.x, f.y - f.t * 18);
      drawn++;
    }
    g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.globalAlpha = 1;
    return drawn;
  }

  function drawWorldFloats(target, dt) {
    if (!target) return;
    target.save();
    target.setTransform(dpr * cam.z, 0, 0, dpr * cam.z,
      (cw / 2 - cam.x * cam.z) * dpr, (ch / 2 - cam.y * cam.z) * dpr);
    var drawn = drawFloats(dt, target);
    target.restore();
    return drawn;
  }

  function tileDiamond(k, fill, stroke, lw) {
    var p = tileCenter(World.iOf(k), World.jOf(k));
    Sprites.diamondPath(ctx, p.x, p.y, 0.96);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
  }

  function radiusDiamond(k, r, color) {
    var i = World.iOf(k), j = World.jOf(k);
    var top = tileCenter(i - r, j - r), right = tileCenter(i + r, j - r), bot = tileCenter(i + r, j + r), left = tileCenter(i - r, j + r);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - 16); ctx.lineTo(right.x + 32, right.y); ctx.lineTo(bot.x, bot.y + 16); ctx.lineTo(left.x - 32, left.y); ctx.closePath();
    ctx.fillStyle = color || 'rgba(255,255,255,0.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
  }

  // v1.2: lotes livres encostados numa estrada ligada ao Centro, num raio de 6 em volta do cursor (ou do Centro)
  var lotCache = { key: '', list: [] };
  function validLots(ui) {
    var tool = ui.tool, it = I[tool];
    if (!it || it.brush || ui.moving >= 0 || it.kind === 'road' || it.kind === 'terrain' || it.kind === 'clear' || it.kind === 'decor' || it.kind === 'hq') return null;
    var c = ui.hover >= 0 ? ui.hover : w.hq;
    if (c < 0) return null;
    var key = tool + ':' + c + ':' + w.mapVersion;
    if (key !== lotCache.key) {
      var list = [], bad = [], ci = World.iOf(c), cj = World.jOf(c), R = 6;
      for (var bj = cj - 8; bj <= cj + 8; bj++) for (var bi = ci - 8; bi <= ci + 8; bi++) {
        if (!World.inside(bi, bj)) continue;
        var bk = World.idx(bi, bj);
        if (bk !== ui.hover && !(w.obj[bk] && !World.isNatural(w.obj[bk])) && !World.evaluate(tool, bk).ok) bad.push(bk);
      }
      for (var j = cj - R; j <= cj + R; j++) for (var i = ci - R; i <= ci + R; i++) {
        if (!World.inside(i, j)) continue;
        var k = World.idx(i, j);
        if (k === ui.hover || w.obj[k] && !World.isNatural(w.obj[k])) continue;
        var road = (World.inside(i + 1, j) && w.roadConn[World.idx(i + 1, j)]) || (World.inside(i - 1, j) && w.roadConn[World.idx(i - 1, j)]) ||
          (World.inside(i, j + 1) && w.roadConn[World.idx(i, j + 1)]) || (World.inside(i, j - 1) && w.roadConn[World.idx(i, j - 1)]);
        if (road && World.evaluate(tool, k).ok) list.push(k);
      }
      lotCache = { key: key, list: list, bad: bad };
    }
    return lotCache.list;
  }

  function drawGroundOverlays(v, ui) {
    var tool = ui.tool;
    var lots = tool && tool !== 'info' && cam.z >= 0.5 ? validLots(ui) : null;
    if (lots && lotCache.bad) for (var nb = 0; nb < lotCache.bad.length; nb++) tileDiamond(lotCache.bad[nb], 'rgba(0,0,0,0.15)', null);
    if (lots) for (var n = 0; n < lots.length; n++) tileDiamond(lots[n], 'rgba(80,255,140,0.12)', 'rgba(80,255,140,0.40)', 1);
    if (tool && tool !== 'info' && Game.settings.grid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = 1 / cam.z;
      ctx.beginPath();
      for (var i = v.imin; i <= v.imax + 1; i++) { var a = tileCenter(i - 0.5, v.jmin - 0.5), b = tileCenter(i - 0.5, v.jmax + 0.5); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      for (var j = v.jmin; j <= v.jmax + 1; j++) { var c = tileCenter(v.imin - 0.5, j - 0.5), d = tileCenter(v.imax + 0.5, j - 0.5); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); }
      ctx.stroke();
    }
    if (ui.linePath && ui.linePath.length) {
      ui.linePath.forEach(function (e) { tileDiamond(e.k, e.ok ? 'rgba(80,255,140,0.35)' : 'rgba(255,80,80,0.35)', e.ok ? 'rgba(80,255,140,0.9)' : 'rgba(255,80,80,0.9)', 1); });
    }
    if (ui.selected >= 0 && ui.selected !== undefined) {
      var pulse = 0.5 + Math.sin(time * 5) * 0.3;
      tileDiamond(ui.selected, 'rgba(255,220,80,' + (pulse * 0.35).toFixed(2) + ')', 'rgba(255,220,80,0.95)', 2);
      var so = w.obj[ui.selected];
      if (so) { var sit = I[so.id]; var rr = (sit.eff && sit.eff.r) || (sit.beauty && sit.br) || 0; if (rr) radiusDiamond(ui.selected, rr, 'rgba(255,230,120,0.10)'); }
    }
    if (ui.hover >= 0 && tool && tool !== 'info' && !(ui.linePath && ui.linePath.length)) {
      var it = I[ui.moving >= 0 ? w.obj[ui.moving] && w.obj[ui.moving].id : tool];
      var ok = ui.hoverOk;
      if (it && it.kind !== 'road' && it.kind !== 'terrain' && it.kind !== 'clear') {
        var rad = (it.eff && it.eff.r) || (it.beauty && it.br) || (it.houses ? 5 : 0);
        if (rad) radiusDiamond(ui.hover, rad, 'rgba(255,255,255,0.10)');
      }
      tileDiamond(ui.hover, ok ? 'rgba(80,255,140,0.30)' : 'rgba(255,80,80,0.35)', ok ? 'rgba(80,255,140,0.95)' : 'rgba(255,80,80,0.95)', 1.5);
    }
  }

  // v1.3: antes de fundar, três lugares bons para o Centro (terra livre em volta, água por perto, perto do meio da tela)
  var hqCache = { key: '', list: [] };
  function hqSuggestions() {
    if (w.hq >= 0) return [];
    var c = screenToTile(cw / 2, ch / 2);
    if (c < 0) c = World.idx(w.W >> 1, w.W >> 1);
    var ci = World.iOf(c), cj = World.jOf(c);
    var key = w.mapVersion + ':' + Math.round(ci / 6) + ':' + Math.round(cj / 6);
    if (key === hqCache.key) return hqCache.list;
    var cand = [];
    for (var j = cj - 16; j <= cj + 16; j += 2) for (var i = ci - 16; i <= ci + 16; i += 2) {
      if (!World.inside(i, j)) continue;
      var k = World.idx(i, j);
      if (!World.evaluate('hq', k).ok) continue;
      var free = 0, water = 0;
      for (var dj = -3; dj <= 3; dj++) for (var di = -3; di <= 3; di++) {
        if (!World.inside(i + di, j + dj)) continue;
        var kk = World.idx(i + di, j + dj), o = w.obj[kk];
        if (w.ter[kk] === DATA.T.AGUA) continue;
        if (!o || World.isNatural(o)) free++;
      }
      for (var dj2 = -7; dj2 <= 7 && !water; dj2 += 2) for (var di2 = -7; di2 <= 7; di2 += 2) {
        if (World.inside(i + di2, j + dj2) && w.ter[World.idx(i + di2, j + dj2)] === DATA.T.AGUA) { water = 1; break; }
      }
      var dist = Math.abs(i - ci) + Math.abs(j - cj);
      cand.push({ k: k, i: i, j: j, score: free + water * 8 - dist * 0.35 });
    }
    cand.sort(function (a, b) { return b.score - a.score; });
    var pick = [];
    for (var n = 0; n < cand.length && pick.length < 3; n++) {
      var ok = true;
      for (var m = 0; m < pick.length; m++) if (Math.abs(pick[m].i - cand[n].i) + Math.abs(pick[m].j - cand[n].j) < 9) ok = false;
      if (ok) pick.push(cand[n]);
    }
    hqCache = { key: key, list: pick.map(function (p) { return p.k; }) };
    return hqCache.list;
  }

  function drawTopOverlays(v, ui) {
    var tool = ui.tool;
    if (tool === 'hq' && w.hq < 0 && cam.z >= 0.45) {
      var sug = hqSuggestions(), pz = 0.55 + Math.sin(time * 4) * 0.35;
      for (var sn = 0; sn < sug.length; sn++) {
        tileDiamond(sug[sn], 'rgba(255,211,77,' + (0.22 * pz).toFixed(2) + ')', 'rgba(255,211,77,0.95)', 2);
        var sp = tileCenter(World.iOf(sug[sn]), World.jOf(sug[sn]));
        ctx.font = '18px sans-serif, MREmoji'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⭐', sp.x, sp.y - 26 - pz * 4);
      }
    }
    // v1.2: à noite, os contornos de construção e seleção são redesenhados acima da luz (não escurecem)
    if (Game.s && Game.settings.daynight && darkness(Game.s.t) > 0.3) {
      var lotsN = tool && tool !== 'info' && cam.z >= 0.5 ? validLots(ui) : null;
      if (lotsN) for (var n = 0; n < lotsN.length; n++) tileDiamond(lotsN[n], null, 'rgba(120,255,170,0.55)', 1);
      if (ui.linePath && ui.linePath.length) ui.linePath.forEach(function (e) { tileDiamond(e.k, null, e.ok ? 'rgba(120,255,170,0.95)' : 'rgba(255,110,110,0.95)', 1.2); });
      if (ui.selected >= 0 && ui.selected !== undefined) tileDiamond(ui.selected, null, 'rgba(255,225,110,0.95)', 2);
      if (ui.hover >= 0 && tool && tool !== 'info') tileDiamond(ui.hover, null, ui.hoverOk ? 'rgba(120,255,170,1)' : 'rgba(255,110,110,1)', 1.8);
    }
    var view3d = typeof World3D !== 'undefined' && World3D.enabled();
    if (!view3d && ui.hover >= 0 && tool && (ui.moving >= 0 || (I[tool] && I[tool].draw))) {
      var id = ui.moving >= 0 ? (w.obj[ui.moving] && w.obj[ui.moving].id) : tool;
      var lv = ui.moving >= 0 && w.obj[ui.moving] ? w.obj[ui.moving].lv : 1;
      if (id) {
        var p = tileCenter(World.iOf(ui.hover), World.jOf(ui.hover));
        var spr = Sprites.object(id, lv, 1, time, ui.hover);
        ctx.globalAlpha = 0.72;
        ctx.drawImage(spr.c, p.x - spr.ox, p.y - spr.oy, spr.w, spr.h);
        ctx.globalAlpha = 1;
      }
    }
    if (!view3d) drawMapIndicators(ctx, v);
  }

  function drawMapIndicators(target, v) {
    var drawn = { badges: Sprites.drawBadges ? Sprites.drawBadges(target, v, cam.z, time) : 0, alerts: 0 };
    if (Game.settings.alerts && cam.z > 0.6) {
      var blink = Math.sin(time * 4) > -0.3;
      // v1.1: o Centro mostra o gargalo geral: 📦 estoque cheio/perdendo ou 👷 falta gente
      var rep = Sim.report(), hqIcon = null;
      if (rep && w.hq >= 0 && Game.s && Game.s.mode !== 'criativo') {
        var tot = Sim.stockTotal(Game.s.stock), capS = rep.c.store || 0;
        if (rep.lost > 0.5 || (capS && tot >= capS * 0.8)) hqIcon = '📦';
        else if (rep.c.jobs > 0 && rep.staff < 0.5) hqIcon = '👷';
      }
      if (blink) for (var j = v.jmin; j <= v.jmax; j++) for (var i = v.imin; i <= v.imax; i++) {
        var k = j * w.W + i, o = w.obj[k];
        if (!o || !World.isBuilding(o)) continue;
        var st = Sim.status(k);
        var al = st && (st.alert === 'road' || st.alert === 'input') ? st.alert : (k === w.hq && hqIcon ? 'hq' : null);
        if (!al) continue;
        var c = tileCenter(i, j);
        if (c.x < v.x0 || c.x > v.x1 || c.y < v.y0 || c.y > v.y1) continue;
        var spr2 = Sprites.object(o.id, o.lv, Sprites.varFor(k, o.id), time, k);
        var icon = al === 'road' ? '🛣️' : al === 'input' ? '⛔' : hqIcon;
        var badgeH = Sprites.hasBadge(o.id) && Game.settings.badges !== false && cam.z >= 0.5 ? 34 * U.clamp(1 / cam.z, 0.55, 1.6) * 0.8 : 0;
        var y = c.y + (spr2.top || -50) - 14 - badgeH;
        target.fillStyle = al === 'road' ? 'rgba(220,60,60,0.95)' : 'rgba(240,150,20,0.95)';
        roundRect(c.x - 13, y - 12, 26, 24, 8, target); target.fill();
        target.beginPath(); target.moveTo(c.x - 5, y + 11); target.lineTo(c.x + 5, y + 11); target.lineTo(c.x, y + 17); target.fill();
        target.font = '15px sans-serif, MREmoji'; target.textAlign = 'center'; target.textBaseline = 'middle';
        target.fillStyle = '#fff'; target.fillText(icon, c.x, y + 1);
        drawn.alerts++;
      }
    } else if (Game.settings.alerts && cam.z > 0.25 && Game.s) {
      // v1.4: com zoom afastado, um marcador por quarteirão (8×8) com o número de construções que precisam de atenção
      if (!groupCache || groupCache.t + 0.5 < time || groupCache.v !== w.mapVersion) {
        var groups = {};
        for (var gj = v.jmin; gj <= v.jmax; gj++) for (var gi = v.imin; gi <= v.imax; gi++) {
          var gk = gj * w.W + gi, go = w.obj[gk];
          if (!go || !World.isBuilding(go)) continue;
          var gs = Sim.status(gk);
          if (!gs || (gs.alert !== 'road' && gs.alert !== 'input')) continue;
          var bkey = (gi >> 3) + ':' + (gj >> 3), gg = groups[bkey] || (groups[bkey] = { n: 0, si: 0, sj: 0, road: 0 });
          gg.n++; gg.si += gi; gg.sj += gj; if (gs.alert === 'road') gg.road++;
        }
        groupCache = { t: time, v: w.mapVersion, list: Object.keys(groups).map(function (kk) { return groups[kk]; }) };
      }
      var sc = 1 / cam.z;
      groupCache.list.forEach(function (gg) {
        var gc = tileCenter(gg.si / gg.n, gg.sj / gg.n), wd = 34 * sc, ht = 22 * sc, gy = gc.y - 30 * sc;
        target.fillStyle = gg.road ? 'rgba(220,60,60,0.95)' : 'rgba(240,150,20,0.95)';
        roundRect(gc.x - wd / 2, gy - ht / 2, wd, ht, 8 * sc, target); target.fill();
        target.font = (13 * sc).toFixed(1) + 'px sans-serif, MREmoji'; target.textAlign = 'center'; target.textBaseline = 'middle';
        target.fillStyle = '#fff'; target.fillText('⚠️' + gg.n, gc.x, gy + 1 * sc);
        drawn.alerts++;
      });
    }
    return drawn;
  }
  var groupCache = null;

  function roundRect(x, y, wd, ht, r, target) {
    var g = target || ctx;
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + wd - r, y); g.quadraticCurveTo(x + wd, y, x + wd, y + r);
    g.lineTo(x + wd, y + ht - r); g.quadraticCurveTo(x + wd, y + ht, x + wd - r, y + ht);
    g.lineTo(x + r, y + ht); g.quadraticCurveTo(x, y + ht, x, y + ht - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  function speech(x, y, text, target) {
    var g = target || ctx;
    g.font = 'bold 7px sans-serif, MREmoji';
    var tw = g.measureText(text).width + 9, bx = x - tw / 2, by = y - 30;
    g.fillStyle = 'rgba(0,0,0,0.22)';
    roundRect(bx + 0.8, by + 1.2, tw, 13, 6.5, g); g.fill();
    g.fillStyle = '#fffdf6';
    roundRect(bx, by, tw, 13, 6.5, g); g.fill();
    g.beginPath(); g.moveTo(x - 3, by + 12.5); g.lineTo(x + 2, by + 12.5); g.lineTo(x - 1, by + 17); g.closePath(); g.fill();
    g.fillStyle = '#1d2b25'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, x, by + 6.8);
  }

  function drawPerson(a) {
    var p = tileCenter(a.i, a.j);
    var bob = Math.abs(Math.sin(a.ph)) * 1.2;
    var off = ((a.sp * 37) % 1 - 0.5) * 10;
    var x = p.x + off, y = p.y - bob + off * 0.3;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(x, p.y + 0.5 + off * 0.3, 3, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    Sprites.person(ctx, x, y, a.shirt);
    if (a.say && a.sayT > 0) speech(x, y, a.say);
  }
  function drawHero() {
    var hp = tileCenter(hero.i, hero.j);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y + 1, 9, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = hero.shirt; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y + 1, 11.5, 5.8, 0, 0, Math.PI * 2); ctx.stroke();
    if (typeof People !== 'undefined') People.drawHero(ctx, hero, time);
    else {
      var bob = Math.abs(Math.sin(hero.ph)) * 1.2;
      ctx.save(); ctx.translate(hp.x, hp.y - bob); ctx.scale(1.5, 1.5);
      Sprites.person(ctx, 0, 0, hero.shirt);
      ctx.fillStyle = hero.cap; ctx.fillRect(-2, -10.2, 4, 1.6);
      ctx.restore();
    }
  }

  /* ---------------- Minimapa ---------------- */
  function setMini(cv) { mini = cv; miniCtx = cv.getContext('2d'); }
  function drawMini() {
    if (!mini || mini.offsetParent === null) return;
    var mw = mini.clientWidth, mh = mini.clientHeight;
    if (!mw) return;
    var md = Math.min(window.devicePixelRatio || 1, 2);
    if (mini.width !== Math.round(mw * md)) { mini.width = Math.round(mw * md); mini.height = Math.round(mh * md); miniVersion = -1; }
    if (!miniOff) { miniOff = document.createElement('canvas'); miniOff.width = w.W; miniOff.height = w.H; }
    if (miniVersion !== w.mapVersion) {
      miniVersion = w.mapVersion;
      var oc = miniOff.getContext('2d'), img = oc.createImageData(w.W, w.H), dta = img.data;
      var cols = DATA.TERRAIN.map(function (t) { var c = t.color.replace('#', ''); return [parseInt(c.substr(0, 2), 16), parseInt(c.substr(2, 2), 16), parseInt(c.substr(4, 2), 16)]; });
      var br = Game.s ? Game.s.project.color : '#2e86de', bc = [parseInt(br.substr(1, 2), 16), parseInt(br.substr(3, 2), 16), parseInt(br.substr(5, 2), 16)];
      for (var k = 0; k < w.N; k++) {
        var c = cols[w.ter[k]], o = w.obj[k];
        if (w.ter[k] === T.AGUA) { var dd = Terrain.depthAt(k); c = [Math.max(10, 70 - dd * 9), Math.max(60, 170 - dd * 16), Math.max(110, 225 - dd * 14)]; }
        if (o) {
          var kd = I[o.id].kind;
          if (kd === 'road') c = [214, 190, 140];
          else if (kd === 'natural' || kd === 'decor') c = o.id === 'n_pedra' ? [120, 120, 120] : [40, 110, 50];
          else if (kd === 'house') c = [245, 230, 200];
          else c = bc;
          if (o.id === 'hq') c = [255, 230, 80];
        }
        dta[k * 4] = c[0]; dta[k * 4 + 1] = c[1]; dta[k * 4 + 2] = c[2]; dta[k * 4 + 3] = 255;
      }
      oc.putImageData(img, 0, 0);
    }
    var g = miniCtx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, mini.width, mini.height);
    var sx = mini.width / (2 * w.W), sy = mini.height / (2 * w.H);
    g.setTransform(sx, sy, -sx, sy, mini.width / 2, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(miniOff, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    var vw = cw / cam.z, vh = ch / cam.z;
    var x0 = (cam.x - vw / 2) * sx / 32 + mini.width / 2, y0 = (cam.y - vh / 2) * sy / 16;
    g.strokeStyle = '#fff'; g.lineWidth = 1.5 * md;
    g.strokeRect(x0, y0, vw * sx / 32, vh * sy / 16);
  }
  function miniToWorld(mx, my) {
    var sx = mini.clientWidth / (2 * w.W), sy = mini.clientHeight / (2 * w.H);
    return { x: (mx - mini.clientWidth / 2) * 32 / sx, y: my * 16 / sy };
  }

  function setHero(h) { hero = h; }

  function downscale() {
    if (typeof World3D !== 'undefined' && World3D.enabled()) return World3D.downscale();
    var cur = Math.min(window.devicePixelRatio || 1, scaleCap);
    if (!high() || cur <= 1) return false;
    scaleCap = Math.max(1, cur - 0.25);
    resize();
    return true;
  }

  return {
    init: init, resize: resize, draw: draw, cam: cam, screenToTile: screenToTile, screenToWorld: screenToWorld,
    worldToScreen: worldToScreen, worldToTileF: worldToTileF, tileCenter: tileCenter, centerOn: centerOn, pan: pan,
    zoomAt: zoomAt, clampCam: clampCam, addFloat: addFloat, frameSettlement: frameSettlement, flyTo: flyTo, validLots: validLots, hqSuggestions: hqSuggestions, dayFloats: dayFloats, setMini: setMini, miniToWorld: miniToWorld,
    walkers: function () { return typeof People !== 'undefined' ? People.list() : walkers; }, setHero: setHero, darkness: darkness,
    downscale: downscale, resetScale: function () { scaleCap = 2; resize(); World3D.resetScale(); },
    speech: speech, roundRect: roundRect, drawMapIndicators: drawMapIndicators, drawWorldFloats: drawWorldFloats,
    floatsList: function () { return floats; }, set3D: function (on) { return World3D.setEnabled(on); },
    rotate3D: function (direction) { World3D.rotate(direction); },
    size: function () { return { w: cw, h: ch }; }, high: high, time: function () { return time; },
    visibleRange: visibleRange, oceanAmount: function () { return Math.min(1, oceanFrac * 1.6); },
    setLens: setLens, cycleLens: cycleLens, lens: function () { return lensMode; },
    bridgeMask: bridgeMask,
    resetWalkers: function () { walkers = []; floats = []; roadVersion = -1; miniVersion = -1; if (typeof People !== 'undefined') People.reset(); if (typeof Fx !== 'undefined') Fx.reset(); }
  };
})();
