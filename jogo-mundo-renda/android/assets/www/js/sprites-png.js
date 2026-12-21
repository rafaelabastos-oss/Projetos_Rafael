/* Mundo Renda — troca os desenhos de Canvas pelos sprites PNG da pasta img/sprites-v2/.
 * Carregue DEPOIS de js/sprites.js e ANTES de js/render.js:
 *   <script src="js/sprites-png.js"></script>
 * Não muda regras, custos, missões nem save. Se um PNG não existir ou não carregar,
 * o jogo continua usando o desenho antigo daquele item.
 * Para desligar tudo: localStorage.setItem('mr_png_off', '1') e recarregar.
 */
(function () {
  if (typeof Sprites === 'undefined' || typeof DATA === 'undefined') return;
  try { if (localStorage.getItem('mr_png_off') === '1') return; } catch (e) {}

  var PASTA = 'img/sprites-v2/';
  // id no data.js -> arquivo PNG, largura na tela em px do jogo (o tile tem 64 x 32) e âncora.
  //   'frente' = o pé do PNG cai na quina da frente do losango do tile (prédios e lotes)
  //   'centro' = o pé do PNG cai no centro do tile (árvores, postes, decoração pequena)
  // Ajuste só o número w se algo ficar grande ou pequeno demais.
  var MAPA = {
    // Comunidade
    hq:          { f: 'centro_comunitario', w: 92, a: 'frente' },
    casa:        { f: 'casa_morador',       w: 74, a: 'frente' },
    sobrado:     { f: 'sobrado',            w: 78, a: 'frente' },
    poco:        { f: 'poco',               w: 52, a: 'centro' },
    creche:      { f: 'creche',             w: 80, a: 'frente' },
    escola:      { f: 'escola',             w: 82, a: 'frente' },
    saude:       { f: 'saude',              w: 80, a: 'frente' },
    solar:       { f: 'solar',              w: 74, a: 'frente' },
    banco:       { f: 'banco',              w: 80, a: 'frente' },
    // Produção
    horta:       { f: 'horta_comunitaria',  w: 74, a: 'frente' },
    galinheiro:  { f: 'galinheiro',         w: 74, a: 'frente' },
    pomar:       { f: 'pequeno_pomar',      w: 76, a: 'frente' },
    viveiro:     { f: 'viveiro',            w: 78, a: 'frente' },
    apiario:     { f: 'apiario',            w: 74, a: 'frente' },
    estufa:      { f: 'estufa',             w: 78, a: 'frente' },
    coleta:      { f: 'coleta',             w: 74, a: 'frente' },
    triagem:     { f: 'triagem',            w: 82, a: 'frente' },
    padaria:     { f: 'padaria',            w: 78, a: 'frente' },
    cozinha:     { f: 'cozinha',            w: 80, a: 'frente' },
    doceria:     { f: 'doceria',            w: 78, a: 'frente' },
    artesanato:  { f: 'artesanato',         w: 80, a: 'frente' },
    costura:     { f: 'costura',            w: 78, a: 'frente' },
    marcenaria:  { f: 'marcenaria',         w: 80, a: 'frente' },
    tecnologia:  { f: 'tecnologia',         w: 78, a: 'frente' },
    pousada:     { f: 'pousada',            w: 82, a: 'frente' },
    // Comércio
    feira:       { f: 'feira',              w: 80, a: 'frente' },
    loja:        { f: 'loja',               w: 78, a: 'frente' },
    armazem:     { f: 'armazem',            w: 82, a: 'frente' },
    entrega:     { f: 'entrega',            w: 80, a: 'frente' },
    // Decorar
    arvore:      { f: 'carvalho',           w: 60, a: 'centro' },
    pinheiro:    { f: 'pinheiro',           w: 30, a: 'centro' },
    palmeira:    { f: 'palmeira',           w: 46, a: 'centro' },
    ipe:         { f: 'ipe',                w: 54, a: 'centro' },
    flores:      { f: 'flores',             w: 44, a: 'centro' },
    cerca:       { f: 'cerca',              w: 50, a: 'centro' },
    banco_praca: { f: 'banco_praca',        w: 40, a: 'centro' },
    poste:       { f: 'poste',              w: 18, a: 'centro' },
    praca:       { f: 'praca',              w: 76, a: 'frente' },
    fonte:       { f: 'fonte',              w: 56, a: 'centro' },
    parquinho:   { f: 'parquinho',          w: 74, a: 'frente' },
    mural:       { f: 'mural',              w: 56, a: 'centro' },
    estatua:     { f: 'estatua',            w: 44, a: 'centro' },
    catavento:   { f: 'moinho_vento',       w: 56, a: 'centro' },
    coreto:      { f: 'coreto',             w: 72, a: 'frente' },
    // Natureza (aparece no mapa sozinha)
    n_arvore:    { f: 'carvalho',           w: 54, a: 'centro' },
    n_pinheiro:  { f: 'pinheiro',           w: 28, a: 'centro' },
    n_palmeira:  { f: 'palmeira',           w: 42, a: 'centro' },
    n_ipe:       { f: 'ipe',                w: 50, a: 'centro' },
    n_arbusto:   { f: 'arbusto',            w: 30, a: 'centro' },
    n_salgueiro: { f: 'salgueiro_chorao',   w: 56, a: 'centro' },  // variação das árvores nativas (não é item do jogo)
    n_pedra:     { f: 'pedras',             w: 36, a: 'centro' },
    n_flores:    { f: 'flores_campo',       w: 40, a: 'centro' }
  };
  // Sobra sem uso direto: salgueiro_chorao.png, canteiro_ervas.png e ponte_madeira.png
  // (a ponte do jogo se liga às margens e continua com o desenho próprio).

  // escala geral: multiplica todos os w da tabela (ajuste fino depois de ver no celular)
  var ESCALA = 0.62;
  var ancoras = null, imgs = {}, prontos = {}, cache = {};
  var TH = Sprites.TH || 32;

  var avisoT = null;
  function avisar() {
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { try { if (typeof UI !== 'undefined' && UI.refreshPalette) UI.refreshPalette(); } catch (e) {} }, 300);
  }

  function carregarImagens() {
    Object.keys(MAPA).forEach(function (id) {
      var nome = MAPA[id].f;
      if (imgs[nome]) return;
      var im = new Image();
      im.onload = function () { prontos[nome] = true; cache = {}; if (Sprites.clearCache) Sprites.clearCache(); avisar(); };
      im.src = PASTA + nome + '.png';
      imgs[nome] = im;
    });
  }

  function carregar() {
    // No APK o jogo roda em file:// e o WebView não deixa ler JSON por XHR: as âncoras vêm de js/sprites-v2-ancoras.js
    if (window.MR_ANCORAS) { ancoras = window.MR_ANCORAS; carregarImagens(); return; }
    var xhr = new XMLHttpRequest();
    xhr.open('GET', PASTA + 'ancoras.json', true);
    xhr.onload = function () {
      try { ancoras = JSON.parse(xhr.responseText); } catch (e) { ancoras = {}; }
      carregarImagens();
    };
    xhr.onerror = function () { ancoras = null; };
    xhr.send();
  }

  var original = Sprites.object;
  Sprites.object = function (id, lv, variant, time, k) {
    var v = variant || 0;
    var m = (id === 'n_arvore' && v % 5 === 4 && prontos[MAPA.n_salgueiro.f]) ? MAPA.n_salgueiro : MAPA[id]; // alguns salgueiros na mata
    if (!m || !prontos[m.f] || !ancoras || !ancoras[m.f]) return original.apply(this, arguments);
    var key = id + '_' + (lv || 0) + '_' + v;
    if (cache[key]) return cache[key];
    var im = imgs[m.f], a = ancoras[m.f];
    var nat = m.a === 'centro' && /^n_|^arvore|^pinheiro|^palmeira|^ipe/.test(id);
    // árvores maiores e copadas, como no vídeo: as nativas bem mais altas que as casas, as plantadas um pouco menos
    var grande = !nat ? 1 : /^n_/.test(id) ? (id === 'n_arbusto' ? 1.25 : 1.6) : 1.3;
    var largura = m.w * ESCALA * grande * (nat ? 1 + ((v % 3) - 1) * 0.08 : 1); // árvores variam um pouco de tamanho
    var s = largura / a.largura;
    var w = a.largura * s, h = a.altura * s;
    var ox = a.ancora_px[0] * s, oy = a.ancora_px[1] * s - (m.a === 'frente' ? TH / 2 : 0);
    if (m.a === 'centro') {
      // objetos em diagonal (cerca, mural, poste com grama de lado): o ponto mais baixo não fica no meio;
      // centraliza na largura e sobe pela inclinação isométrica (1 para 2) a diferença
      var dx = Math.abs(a.ancora_px[0] / a.largura - 0.5) * w;
      ox = w / 2; oy -= dx * 0.5;
    }
    // aproveita as luzes noturnas e a fumaça da chaminé do desenho antigo (mesma posição no tile)
    var velho = null;
    try { velho = original.call(Sprites, id, lv, variant, 0, undefined); } catch (e) {}
    var spr = { c: im, ox: ox, oy: oy, w: w, h: h, top: -oy,
      shadow: null, lights: velho ? velho.lights : null, wins: [], emit: velho ? velho.emit : [], anim: null, em: null, png: true };
    cache[key] = spr;
    return spr;
  };

  // os PNG já trazem a própria sombra: não desenha a sombra projetada antiga por baixo deles
  var sombraOriginal = Sprites.shadowShapes;
  if (sombraOriginal) Sprites.shadowShapes = function (id) {
    var m = MAPA[id];
    if (m && prontos[m.f] && ancoras && ancoras[m.f]) return null;
    return sombraOriginal.apply(this, arguments);
  };

  // miniaturas do menu de construção a partir do PNG
  var miniCache = {}, thumbOriginal = Sprites.thumb;
  if (thumbOriginal) Sprites.thumb = function (id, lv) {
    var m = MAPA[id];
    if (!m || !prontos[m.f]) return thumbOriginal.apply(this, arguments);
    if (miniCache[id] !== undefined) return miniCache[id] || thumbOriginal.apply(this, arguments);
    var im = imgs[m.f], S = 112, c = document.createElement('canvas');
    c.width = S; c.height = S;
    var g = c.getContext('2d'), k = Math.min(S * 0.94 / im.width, S * 0.94 / im.height);
    var w = im.width * k, h = im.height * k;
    g.drawImage(im, (S - w) / 2, S - h - 3, w, h);
    try { miniCache[id] = c.toDataURL('image/png'); } catch (e) { miniCache[id] = null; } // WebView sem permissão: fica a miniatura antiga
    return miniCache[id] || thumbOriginal.apply(this, arguments);
  };

  var limpar = Sprites.clearCache;
  Sprites.clearCache = function () { cache = {}; miniCache = {}; return limpar.apply(this, arguments); };

  carregar();
})();
