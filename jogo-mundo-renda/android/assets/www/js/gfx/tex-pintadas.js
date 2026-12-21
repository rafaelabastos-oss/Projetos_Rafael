/* Mundo Renda - texturas pintadas do chão (geradas com IA, sem emenda), no lugar das procedurais.
   Cada imagem quadrada de img/terreno/ é achatada 2:1 (vista isométrica) e vira o padrão do terreno.
   Se uma imagem não carregar, o jogo continua com a textura desenhada por código.
   Desligar sem mexer no código: localStorage.setItem('mr_tex_off','1') e recarregar. */
'use strict';

var TexPintadas = (function () {
  var PASTA = 'img/terreno/';
  // nome da textura do jogo -> arquivo; tom = filtro leve para diferenciar campo de grama usando a mesma pintura
  var LISTA = [
    { nome: 'grama', arq: 'grama.jpg', tom: 'brightness(1.13) saturate(1.1) contrast(0.88)' },
    { nome: 'campo', arq: 'grama.jpg', tom: 'brightness(1.02) saturate(1.1) contrast(0.88) hue-rotate(-6deg)', desloc: 0.5 },
    { nome: 'areia', arq: 'areia.jpg' },
    { nome: 'terra', arq: 'terra.jpg' },
    { nome: 'estrada', arq: 'terra.jpg', tom: 'brightness(1.12) saturate(0.9)', desloc: 0.25 }
  ];
  var LADO = 1024;   // texels: cobre 512 x 256 px do mundo (8 x 8 ladrilhos), repetição pouco visível

  function off() { try { return localStorage.getItem('mr_tex_off') === '1'; } catch (e) { return false; } }

  function montar(item, im) {
    var c = document.createElement('canvas');
    c.width = LADO; c.height = LADO / 2;
    var g = c.getContext('2d');
    if (item.tom && 'filter' in g) g.filter = item.tom;
    // 2 x 2 cópias: com deslocamento de meia imagem o campo não fica idêntico à grama vizinha, sem abrir emenda
    var dx = (item.desloc || 0) * LADO, dy = (item.desloc || 0) * LADO / 2;
    for (var a = -1; a <= 0; a++) for (var b = -1; b <= 0; b++) g.drawImage(im, dx + a * LADO, dy + b * LADO / 2, LADO, LADO / 2);
    return c;
  }

  function aplicar(item, im) {
    if (typeof Tex === 'undefined' || !Tex.replace) return;
    Tex.replace(item.nome, montar(item, im));
    if (typeof Terrain !== 'undefined' && Terrain.clear) { try { Terrain.clear(); } catch (e) { /* o terreno ainda não existe */ } }
  }

  // água pintada: um padrão próprio, que o render desenha por cima da cor da água e anima devagar
  var agua = { im: null, pat: null };
  function aguaPadrao(ctx, t) {
    if (!agua.im) return null;
    if (!agua.pat) agua.pat = ctx.createPattern(agua.im, 'repeat');
    if (agua.pat && agua.pat.setTransform && window.DOMMatrix) {
      agua.pat.setTransform(new DOMMatrix([0.5, 0, 0, 0.25, (t * 3) % 512, (t * 1.2) % 256]));
    }
    return agua.pat;
  }

  function iniciar() {
    if (off()) return;
    var ia = new Image();
    ia.onload = function () { agua.im = ia; agua.pat = null; };
    ia.src = PASTA + 'agua.jpg';
    var imgs = {};
    LISTA.forEach(function (item) {
      var im = imgs[item.arq];
      if (!im) {
        im = imgs[item.arq] = new Image();
        im.fila = [];
        im.onload = function () { var f = im.fila; im.fila = null; f.forEach(function (it) { aplicar(it, im); }); };
        im.src = PASTA + item.arq;
      }
      if (im.fila) im.fila.push(item); else aplicar(item, im);
    });
  }

  // espera o jogo montar as texturas procedurais (Tex.init) antes de trocar
  function quandoPronto() {
    if (typeof Tex !== 'undefined' && Tex.tex && Tex.tex.grama) iniciar();
    else setTimeout(quandoPronto, 200);
  }
  quandoPronto();

  return { iniciar: iniciar, aguaPadrao: aguaPadrao };
})();
