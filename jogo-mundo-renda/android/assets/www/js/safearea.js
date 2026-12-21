/* Mundo Renda - área segura no Android 15+ (entalhe da câmera).
 * Com targetSdk 35+ o Android desenha o jogo também sob o entalhe. A casca Android informa
 * o recorte em pixels físicos por AndroidBridge.safeArea() ("topo,base"); aqui ele vira as
 * variáveis --safe-t e --safe-b do style.css. Sem entalhe (ou no navegador) nada muda. */
'use strict';

(function () {
  function apply() {
    try {
      var b = window.AndroidBridge;
      if (!b || typeof b.safeArea !== 'function') return;
      var p = String(b.safeArea() || '').split(',');
      var d = window.devicePixelRatio || 1;
      var t = Math.round((Number(p[0]) || 0) / d);
      var bo = Math.round((Number(p[1]) || 0) / d);
      if (!t && !bo) return;
      var s = document.documentElement.style;
      s.setProperty('--safe-t', t + 'px');
      s.setProperty('--safe-b', bo + 'px');
    } catch (e) { /* mantém os valores do CSS */ }
  }
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', function () { setTimeout(apply, 300); });
  setTimeout(apply, 400);
  setTimeout(apply, 1500);
})();
