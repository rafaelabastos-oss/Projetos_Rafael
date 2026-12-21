/* Mundo Renda - camada "cinematográfica" do 2D (inspirada no vídeo de referência):
   luz dourada vinda do alto à esquerda, raios de sol suaves, gradação de cor e desfoque de profundidade
   (tilt-shift) no alto e no pé da tela. Tudo em camadas CSS compostas pela GPU, sem custo no canvas.
   Só liga com "Gráficos em alta qualidade"; de noite a luz do sol some aos poucos.
   Desligar sem mexer no código: localStorage.setItem('mr_cine_off','1') e recarregar. */
'use strict';

var Cinema = (function () {
  var on = false, els = null, last = -1, prevDay = -1;
  var off = false;
  try { off = localStorage.getItem('mr_cine_off') === '1'; } catch (e) { off = false; }

  function make(id) {
    var d = document.createElement('div'); d.id = id; d.className = 'cine';
    return d;
  }

  function init() {
    if (els || off) return;
    var game = document.getElementById('game');
    if (!game || !game.parentNode) return;
    els = { sun: make('cine-sun'), rays: make('cine-rays'), top: make('cine-tilt-top'), bot: make('cine-tilt-bot') };
    var after = document.getElementById('vignette') || game;
    var ref = after.nextSibling;
    ['sun', 'rays', 'top', 'bot'].forEach(function (k) { game.parentNode.insertBefore(els[k], ref); });
  }

  function high() {
    var q = (typeof Game !== 'undefined' && Game.settings && Game.settings.quality) || 'alta';
    return q !== 'baixa';
  }

  // 1 de dia, 0 de noite (usa a mesma cor ambiente da iluminação do jogo)
  function daylight() {
    try {
      if (typeof Game === 'undefined' || !Game.s || typeof Light === 'undefined') return 1;
      if (Game.settings && Game.settings.daynight === false) return 1;
      var d = Light.darknessOf(Light.ambient(Game.s.t));
      return Math.max(0, Math.min(1, 1 - d * 1.8));
    } catch (e) { return 1; }
  }

  // chamado a cada quadro; só mexe no DOM poucas vezes por segundo
  function update(time) {
    if (off) return;
    if (!els) init();
    if (!els) return;
    var want = high();
    if (want !== on) {
      on = want;
      document.body.classList.toggle('cine-on', on);
    }
    if (!on || time - last < 0.5) return;
    last = time;
    var day = Math.round(daylight() * 20) / 20;
    if (day !== prevDay) {
      prevDay = day;
      els.sun.style.opacity = (0.35 + 0.65 * day).toFixed(2);
      els.rays.style.opacity = (day * 0.9).toFixed(2);
    }
  }

  return { update: update, init: init };
})();
