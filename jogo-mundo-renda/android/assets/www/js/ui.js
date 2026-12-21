/* Mundo Renda - interface: HUD, barra de ferramentas, paleta, cartões, painéis, diálogos e assistente de novo projeto */
'use strict';

var UI = (function () {
  var $ = U.el, I = DATA.BY_ID, G = DATA.GOODS;
  var curCat = null, cardK = -1, modalType = null, dialogCb = null;

  function init() {
    Studio.boot();
    // barra de ferramentas
    var tb = $('toolbar');
    DATA.CATS.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'tool'; b.dataset.cat = c.id;
      b.innerHTML = '<span class="ti">' + c.icon + '</span><span class="tl">' + c.name + '</span>';
      b.addEventListener('click', function () { Sfx.unlock(); Sfx.play('click'); setCategory(c.id); });
      tb.appendChild(b);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#speeds button'), function (b) {
      b.addEventListener('click', function () { Sfx.play('click'); Game.setSpeed(Number(b.dataset.speed)); });
    });
    $('speed-cycle').addEventListener('click', function () {
      Sfx.play('click');
      var cur = Game.s ? Game.s.speed : 0;
      Game.setSpeed(cur === 0 ? 1 : cur === 1 ? 2 : cur === 2 ? 4 : 0);
    });
    $('btn-menu').addEventListener('click', function () { Sfx.play('click'); openModal('menu'); });
    $('btn-project').addEventListener('click', function () { Sfx.play('click'); openModal('projeto'); });
    $('mission').addEventListener('click', function () { Sfx.play('click'); missionGo(); });
    $('z-center').addEventListener('click', function () { Sfx.play('click'); Render.frameSettlement(); });
    $('chip-jobs').addEventListener('click', function () { Sfx.play('click'); jobsInfo(); });
    $('hint-close').addEventListener('click', function () { Sfx.play('click'); setTool(null); });
    $('z-lens').addEventListener('click', function () { Sfx.play('click'); Render.cycleLens(); });
    $('z-in').addEventListener('click', function () { Render.zoomAt(1.25, innerWidth / 2, innerHeight / 2); });
    $('z-out').addEventListener('click', function () { Render.zoomAt(0.8, innerWidth / 2, innerHeight / 2); });
    $('rotate-left').addEventListener('click', function () { Render.rotate3D(-1); });
    $('rotate-right').addEventListener('click', function () { Render.rotate3D(1); });
    $('modal-close').addEventListener('click', closeModal);
    $('modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });
    $('dlg-cancel').addEventListener('click', function () { closeDialog(false); });
    $('dlg-ok').addEventListener('click', function () { closeDialog(true); });
    $('walk-exit').addEventListener('click', function () { Game.setWalk(false); });
    var mm = $('minimap');
    var miniMove = function (e) {
      var r = mm.getBoundingClientRect(), p = Render.miniToWorld(e.clientX - r.left, e.clientY - r.top);
      Render.cam.x = p.x; Render.cam.y = p.y; Render.clampCam();
    };
    U.pointer(mm, {
      down: function (e) { e.preventDefault(); try { mm.setPointerCapture(e.pointerId); } catch (er) { /* ignora */ } mm._drag = true; miniMove(e); },
      move: function (e) { if (mm._drag) miniMove(e); },
      up: function () { mm._drag = false; }
    });
    Render.setMini(mm);
    initJoystick();

    $('t-new').addEventListener('click', function () { Sfx.unlock(); Sfx.play('click'); showWizard(); });
    $('t-continue').addEventListener('click', function () { Sfx.unlock(); Sfx.play('click'); var l = Store.list(); if (l.length) Game.load(l[0].id); });
    $('t-load').addEventListener('click', function () { Sfx.unlock(); Sfx.play('click'); openModal('carregar'); });
    $('t-help').addEventListener('click', function () { Sfx.unlock(); Sfx.play('click'); openModal('ajuda'); });
  }

  /* ---------------- Telas ---------------- */
  function showTitle() {
    $('title').classList.remove('hidden');
    $('wizard').classList.add('hidden');
    $('hud').classList.add('hidden');
    closeBuilding(); closeModal();
    var l = Store.list();
    $('t-continue').classList.toggle('hidden', !l.length);
    $('t-load').classList.toggle('hidden', !l.length);
    if (l.length) $('t-continue').innerHTML = '<span class="bi">▶</span><span class="bt">Continuar <small>' + U.esc(l[0].emoji + ' ' + l[0].name) + '</small></span>';
  }
  function showHUD() {
    $('title').classList.add('hidden');
    $('wizard').classList.add('hidden');
    $('hud').classList.remove('hidden');
    setCategory('info');
    refreshHUD(true);
    showDecision();
    $('dawn').classList.add('hidden');
    warmThumbs();
  }
  // gera as miniaturas aos poucos, em segundo plano, para a paleta abrir sem travar
  var warmQ = null;
  function warmThumbs() {
    if (!Sprites.thumb || Game.settings.thumbs === false) return;
    var first = !warmQ;
    warmQ = DATA.ITEMS.filter(function (it) { return it.cat !== 'none' && it.kind !== 'clear'; }).map(function (it) { return it.id; });
    if (!first) return;
    (function tick() {
      if (!warmQ.length) { warmQ = null; return; }
      if (Game.s) Sprites.thumb(warmQ.shift(), 1);
      setTimeout(tick, Game.s && Game.s.speed > 1 ? 120 : 45);
    })();
  }

  /* ---------------- Assistente de novo projeto ---------------- */
  var wz = null, editSymbolCategory = 'Natureza';
  function symbolCategories() {
    var categories = [];
    DATA.PROJECT_SYMBOLS.forEach(function (symbol) {
      if (categories.indexOf(symbol.category) < 0) categories.push(symbol.category);
    });
    return categories;
  }
  function symbolIcon(symbol) {
    var marks = {
      'Broto': '<path class="symbol-accent" d="M24 31V17m0 7c-8 0-12-4-12-11 8 0 12 4 12 11Zm0-7c0-7 4-11 12-11 0 7-4 11-12 11Z"/><path d="M13 37h22"/>',
      'Árvore': '<path class="symbol-accent" d="M24 8 12 21h7L10 31h11v7h6v-7h11L29 21h7L24 8Z"/><path d="M24 38v4"/>',
      'Girassol': '<circle class="symbol-accent" cx="24" cy="18" r="4"/><path d="M24 7v5m0 12v5M13 18h5m12 0h5m-19-8 4 4m8 8 4 4m0-16-4 4m-8 8-4 4"/><path d="M24 22v16m0-8c-5 0-8 3-8 7 5 0 8-2 8-7Zm0-3c0-4 3-7 7-7 0 4-3 7-7 7Z"/>',
      'Flor': '<path class="symbol-accent" d="M24 9c3-5 9-2 7 3 6-1 8 5 3 8 5 3 2 9-3 7 1 6-5 8-7 3-3 5-9 2-7-3-6 1-8-5-3-8-5-3-2-9 3-7-1-6 5-8 7-3Z"/><circle cx="24" cy="21" r="3"/><path d="M24 24v14m0-7c-5-1-8 1-8 5 5 0 8-1 8-5Z"/>',
      'Folhas': '<path class="symbol-accent" d="M24 37V12m0 13c-8 0-12-4-12-11 8 0 12 4 12 11Zm0-6c0-8 4-12 12-12 0 8-4 12-12 12Zm0 13c-6 0-9-3-9-8 6 0 9 3 9 8Zm0-5c0-6 3-9 9-9 0 6-3 9-9 9Z"/>',
      'Safra': '<path class="symbol-accent" d="M24 39V8m0 8c-6 0-9-3-9-8 6 0 9 3 9 8Zm0 6c6 0 9-3 9-8-6 0-9 3-9 8Zm0 4c-6 0-9-3-9-8 6 0 9 3 9 8Zm0 6c6 0 9-3 9-8-6 0-9 3-9 8Z"/><path d="M16 40h16"/>',
      'Trevo': '<path class="symbol-accent" d="M24 22c-8-1-11-6-8-11 4-2 8 1 8 7 0-6 4-9 8-7 3 5 0 10-8 11 7-3 12-1 12 4-3 5-8 5-12 0 3 7 0 12-5 12-5-3-5-8 0-12-7 3-12 0-12-5 3-5 8-5 17 1Z"/><path d="M24 24v16"/>',
      'Mandacaru': '<path class="symbol-accent" d="M21 39V14c0-5 7-5 7 0v25M21 23h-5v-6c0-4-6-4-6 0v10c0 4 3 6 7 6h4m7-11h5v-6c0-4 6-4 6 0v10c0 4-3 6-7 6h-4"/><path d="M24 17v3m0 7v3M15 27v3m18-3v3"/>',
      'União': '<path class="symbol-accent" d="M18 16 13 12 8 17l8 8a5 5 0 0 0 7 0l2-2a5 5 0 0 1 7 0l8-8-5-5-5 5"/><path d="m17 20 5-5a4 4 0 0 1 6 0l3 3m-16 10-5 5m10-3-4 5m10-5 4 4"/>',
      'Lar': '<path class="symbol-accent" d="m7 22 17-14 17 14"/><path d="M12 20v19h24V20M21 39V27h7v12"/><path d="M16 24h4"/>',
      'Comunidade': '<circle class="symbol-accent" cx="24" cy="15" r="5"/><circle cx="11" cy="19" r="4"/><circle cx="37" cy="19" r="4"/><path d="M14 38v-5a10 10 0 0 1 20 0v5M4 37v-4a7 7 0 0 1 8-7m32 11v-4a7 7 0 0 0-8-7"/>',
      'Cuidado': '<path class="symbol-accent" d="M24 38 9 24C2 15 13 7 20 15l4 4 4-4c7-8 18 0 11 9L24 38Z"/><path d="M24 17v12m-6-6h12"/>',
      'Acolhimento': '<path class="symbol-accent" d="M24 34 12 23c-6-7 2-14 8-8l4 4 4-4c6-6 14 1 8 8L24 34Z"/><path d="M7 32c4 0 6 3 9 6h16c4-1 7-4 9-7m-34 0 5-4 8 6"/>',
      'Família': '<circle cx="24" cy="14" r="5"/><circle class="symbol-accent" cx="12" cy="20" r="4"/><circle class="symbol-accent" cx="36" cy="20" r="4"/><path d="M14 39v-5a10 10 0 0 1 20 0v5m-28-1v-3a7 7 0 0 1 8-7m28 10v-3a7 7 0 0 0-8-7"/>',
      'Vizinhança': '<path class="symbol-accent" d="m5 23 10-8 10 8v15H7V23m16 3 10-8 10 8v12H25"/><path d="M12 30h5v8m13-4h5m-5-5h5"/>',
      'Coletivo': '<circle class="symbol-accent" cx="24" cy="14" r="5"/><circle cx="10" cy="20" r="4"/><circle cx="38" cy="20" r="4"/><path d="M15 38v-4a9 9 0 0 1 18 0v4M3 37v-4a7 7 0 0 1 8-7m34 11v-4a7 7 0 0 0-8-7"/>',
      'Colheita': '<path class="symbol-accent" d="M10 22h28l-3 16H13l-3-16Zm4 0 3-8h12l3 8"/><path d="M17 27v6m7-6v6m7-6v6"/>',
      'Horta': '<path class="symbol-accent" d="M10 36h28M14 31h20M18 26h12"/><path d="M17 31v-8m14 8v-8M24 26v-9m-7 8c-4 0-6-2-6-6 4 0 6 2 6 6Zm14 0c4 0 6-2 6-6-4 0-6 2-6 6Zm-7-6c-4 0-6-2-6-6 4 0 6 2 6 6Zm0 0c4 0 6-2 6-6-4 0-6 2-6 6Z"/>',
      'Pão': '<path class="symbol-accent" d="M8 29c0-9 7-16 16-16s16 7 16 16v8H8v-8Z"/><path d="M17 22c2-3 4-4 7-4m2 5c2-3 4-4 7-4"/>',
      'Mel': '<path class="symbol-accent" d="M15 18h18l4 7-4 15H15l-4-15 4-7Z"/><path d="M19 18v-5h10v5m-9 13h8"/><path d="M8 10h4m-2-2v4m25 2h4m-2-2v4"/>',
      'Galinheiro': '<path class="symbol-accent" d="M15 31c0-8 5-14 12-14 6 0 10 4 10 10 0 7-6 12-14 12-5 0-8-3-8-8Z"/><path d="m33 18 3-5 3 5m-2 8 6 2-6 3m-18 8-2 4m10-4v4m4-20h.1"/>',
      'Costura': '<path class="symbol-accent" d="m14 36 20-25 4 3-20 25H14v-3Z"/><path d="m31 15 5 4m-23 20 4-1m9-16 4 3m-9 3 4 3m-9 3 4 3"/>',
      'Artesanato': '<path class="symbol-accent" d="M15 13h18l-2 7 5 16H12l5-16-2-7Z"/><path d="M17 20h14m-13 8h12M20 13v-4h8v4"/>',
      'Viveiro': '<path class="symbol-accent" d="M14 31h20l-3 10H17l-3-10Z"/><path d="M24 31V14m0 10c-6 0-9-3-9-8 6 0 9 3 9 8Zm0-6c0-6 3-9 9-9 0 6-3 9-9 9Z"/>',
      'Comércio': '<path class="symbol-accent" d="M8 18h32l-3-9H11l-3 9Z"/><path d="M10 18v21h28V18m-20 21V27h12v12"/><path d="m10 18 4 5 4-5 4 5 4-5 4 5 4-5 4 5"/>',
      'Loja': '<path class="symbol-accent" d="M8 19h32l-3-10H11l-3 10Z"/><path d="M12 19v20h24V19m-16 20V27h9v12"/><path d="m12 19 4 5 4-5 4 5 4-5 4 5 4-5"/>',
      'Armazém': '<path class="symbol-accent" d="m7 19 17-11 17 11v20H7V19Z"/><path d="M14 22h20v17H14V22Zm5 5h10m-10 5h10"/>',
      'Doces': '<path class="symbol-accent" d="M11 22h26v17H11V22Zm-3 0 4-8h20l5 8"/><path d="M18 14v-4h12v4m-7 8v17"/>',
      'Entregas': '<path class="symbol-accent" d="m8 16 16-8 16 8v17l-16 8-16-8V16Z"/><path d="m8 16 16 9 16-9M24 25v16m-8-29 16 9"/>',
      'Renda': '<circle class="symbol-accent" cx="24" cy="24" r="16"/><path d="M29 18c-2-3-9-3-10 1-2 5 11 3 10 9-1 5-9 6-12 2m7-16v20"/>',
      'Educação': '<path class="symbol-accent" d="m5 17 19-9 19 9-19 9-19-9Z"/><path d="M13 22v9c7 6 15 6 22 0v-9m8-5v14"/>',
      'Infância': '<path class="symbol-accent" d="M15 21h18l-2 18H17l-2-18Z"/><path d="M18 21c0-5 3-9 6-9s6 4 6 9m-6 5v7m-4-4h8"/>',
      'Saúde': '<path class="symbol-accent" d="M24 8v32m-16-16h32"/><path d="M10 10h6m16 22h6"/>',
      'Aprendizado': '<path class="symbol-accent" d="M24 15c-6-5-13-5-18-3v25c6-2 12-1 18 4 6-5 12-6 18-4V12c-5-2-12-2-18 3Z"/><path d="M24 15v26m-12-19h6m-6 6h6m12-6h6m-6 6h6"/>',
      'Bem-estar': '<path class="symbol-accent" d="M8 27h8l5 5h8c4 0 4 6 0 6H18l-7-5H8"/><path d="M8 27v12m32-12h-8l-5 5m5-13c-3-5 4-9 7-4 3-5 10-1 7 4l-7 8-6-8Z"/>',
      'Trabalho': '<path class="symbol-accent" d="m18 30-7 7 4 4 7-7m5-5 8-8-7-7-8 8"/><path d="m28 11 4-4 9 9-4 4M10 29l-3-3 9-9 5 5"/>',
      'Ofício': '<path class="symbol-accent" d="m12 37 17-17 6 6-17 17h-6v-6Z"/><path d="m25 12 6-6 11 11-6 6m-22 5 9-9"/>',
      'Energia solar': '<circle class="symbol-accent" cx="24" cy="13" r="6"/><path d="M24 3v3m0 14v3m-10-10h-3m26 0h-3m-17-7 2 2m10 10 2 2m0-14-2 2m-10 10-2 2M10 27h28l4 12H6l4-12Z"/><path d="m17 27-2 12m10-12v12m8-12 2 12"/>',
      'Energia': '<path class="symbol-accent" d="m27 5-16 22h11l-2 16 17-24H26l1-14Z"/>',
      'Água': '<path class="symbol-accent" d="M24 7C19 15 12 21 12 29a12 12 0 0 0 24 0C36 21 29 15 24 7Z"/><path d="M18 30c0 4 3 7 7 7"/>',
      'Construção': '<path class="symbol-accent" d="M7 12h34v27H7V12Z"/><path d="M7 21h34M7 30h34M18 12v9m12-9v9M13 21v9m12 0v9m12-9v9"/>',
      'Reciclagem': '<path class="symbol-accent" d="m20 8 5-4 7 12h-7m9 6 6 2-7 11-4-7m-8 8-1 7-13-1 4-7"/><path d="m20 8-6 11m20 3H22m-2 13 8-10M16 29l-7-1"/>',
      'Estrela': '<path class="symbol-accent" d="m24 6 5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1 5-12Z"/>',
      'Meta': '<circle class="symbol-accent" cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="10"/><circle cx="24" cy="24" r="3"/><path d="m24 24 13-13m-5 0h5v5"/>',
      'Esperança': '<path class="symbol-accent" d="M10 31a17 17 0 0 1 28 0"/><path d="M15 31a12 12 0 0 1 18 0m-13 0a6 6 0 0 1 8 0m-4 0h.1"/>',
      'Inspiração': '<path class="symbol-accent" d="M24 6v7m0 22v7M6 24h7m22 0h7M11 11l5 5m16 16 5 5m0-26-5 5m-16 16-5 5"/><path d="m24 16 3 5 6 3-6 3-3 5-3-5-5-3 5-3 3-5Z"/>',
      'Paz': '<path class="symbol-accent" d="M8 24c8-10 20-12 32-10-5 11-15 18-25 15"/><path d="m8 24 12 4 7-7m-7 7-7 8m10-12-1 12m-6-13 7 3"/>',
      'Futuro': '<path class="symbol-accent" d="M8 29c0-9 7-16 16-16s16 7 16 16l-4 5H12l-4-5Z"/><path d="M24 13V8m-9 8-4-4m22 4 4-4M18 25l6 4 6-4M17 34v5m14-5v5"/>'
    };
    var artKey = symbol.label === 'Colheita' && symbol.category === 'Natureza'
      ? 'Safra' : symbol.label;
    var body = marks[artKey] ||
      '<circle class="symbol-accent" cx="24" cy="24" r="14"/><path d="M16 24h16m-8-8v16"/>';
    return '<svg class="symbol-artwork" data-symbol-art="' + U.esc(symbol.label) + '" data-symbol-custom="' + (!!marks[artKey]) + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      body + '</g></svg>';
  }
  function symbolPicker(category, selected) {
    return '<div class="symbol-picker"><div class="symbol-categories" role="group" aria-label="Categorias de símbolos">' +
      symbolCategories().map(function (name) {
        var active = name === category;
        return '<button type="button" class="symbol-category' + (active ? ' on' : '') +
          '" data-symbol-category="' + U.esc(name) + '" aria-pressed="' + active + '">' + U.esc(name) + '</button>';
      }).join('') + '</div><div class="grid-emoji">' +
      DATA.PROJECT_SYMBOLS.filter(function (symbol) { return symbol.category === category; }).map(function (symbol) {
        var active = symbol.emoji === selected;
        return '<button type="button" class="emo' + (active ? ' on' : '') + '" data-emo="' +
          U.esc(symbol.emoji) + '" aria-label="' + U.esc(symbol.label) + '" title="' +
          U.esc(symbol.label) + '" aria-pressed="' + active + '"><span class="emo-glyph">' +
          symbolIcon(symbol) + '</span><small>' + U.esc(symbol.label) +
          '</small><i aria-hidden="true">✓</i></button>';
      }).join('') + '</div></div>';
  }
  function colorPicker(selected) {
    return DATA.COLORS.map(function (color, index) {
      var active = color === selected, name = DATA.COLOR_NAMES[index] || 'Cor ' + (index + 1);
      return '<button type="button" class="sw' + (active ? ' on' : '') + '" data-col="' + color +
        '" style="background:' + color + '" aria-label="' + U.esc(name) + '" title="' +
        U.esc(name) + '" aria-pressed="' + active + '"></button>';
    }).join('');
  }
  var wz = null;
  function showWizard() {
    wz = { step: 0, name: '', emoji: DATA.EMOJIS[0], color: DATA.COLORS[3], symbolCategory: 'Natureza', branch: 'agro', branchName: '', preset: 'rio',
      mode: 'desafio', seed: Math.floor(Math.random() * 99999) };
    $('title').classList.add('hidden');
    $('wizard').classList.remove('hidden');
    renderWizard();
  }
  function renderWizard() {
    var el = $('wizard'), h = '';
    var prev = el.querySelector('.wz-body'), keep = prev && wz.lastStep === wz.step ? prev.scrollTop : 0;
    var steps = ['Identidade', 'Estratégia', 'Território'];
    var stepTitles = ['Estruture a identidade do projeto', 'Defina sua estratégia de impacto', 'Configure o território do projeto'];
    var stepHints = [
      'Crie uma marca clara para representar sua iniciativa e acompanhar seu crescimento.',
      'Escolha o foco inicial. Todas as categorias de construção continuam disponíveis.',
      'Selecione o território e o ritmo de gestão para iniciar sua operação.'
    ];
    h += '<div class="wz-box"><header class="wz-head"><div class="wz-kicker"><span></span> PLANEJAMENTO DO PROJETO <b>FASE 0' + (wz.step + 1) + ' / 03</b></div>' +
      '<h2>' + stepTitles[wz.step] + '</h2><p>' + stepHints[wz.step] + '</p>' +
      '<div class="wz-progress" role="progressbar" aria-label="Progresso da criação" aria-valuemin="1" aria-valuemax="3" aria-valuenow="' + (wz.step + 1) + '">' +
      '<i style="width:' + ((wz.step + 1) * 100 / 3) + '%"></i></div></header><div class="wz-steps">' + steps.map(function (s, n) {
      return '<span class="' + (n === wz.step ? 'on' : n < wz.step ? 'done' : '') + '" aria-current="' + (n === wz.step ? 'step' : 'false') + '"><i>0' + (n + 1) + '</i><b>' + s + '</b></span>';
    }).join('') + '</div><div class="wz-body">';
    if (wz.step === 0) {
      h += '<div class="wz-identity-layout"><div class="wz-identity-fields">' +
        '<label class="lbl" for="wz-name">Nome do projeto</label>' +
        '<div class="wz-name-field"><span aria-hidden="true">ID</span><input id="wz-name" maxlength="28" aria-label="Nome do projeto" placeholder="Ex.: Cooperativa Mãos que Criam" value="' + U.esc(wz.name) + '"></div>' +
        '<label class="lbl">Símbolo da marca</label>' + symbolPicker(wz.symbolCategory, wz.emoji) +
        '<label class="lbl">Cor da marca <small>Aplicada aos telhados e placas</small></label><div class="grid-color" role="group" aria-label="Cores do projeto">' + colorPicker(wz.color) + '</div>' +
        '</div><aside class="wz-brand-panel" aria-label="Prévia da identidade do projeto">' +
        '<div class="wz-brand-panel-head"><span>IDENTIDADE VISUAL</span><span class="wz-brand-draft"><i></i> RASCUNHO</span></div>' +
        '<div class="wz-preview" style="--project-color:' + wz.color + '">' +
        '<span class="wz-preview-icon" data-emoji="' + U.esc(wz.emoji) + '" role="img" aria-label="Símbolo escolhido: ' + U.esc(emojiLabel(wz.emoji)) + '">' +
        symbolIcon(DATA.PROJECT_SYMBOLS.filter(function (symbol) { return symbol.emoji === wz.emoji; })[0] || { label: '' }) + '</span>' +
        '<div class="wz-preview-copy"><small>MARCA DO PROJETO</small><b>' + U.esc(wz.name || 'Meu Projeto') + '</b>' +
        '<span class="wz-preview-caption">' + U.esc(wz.symbolCategory.toUpperCase()) + '</span></div><i class="wz-preview-swatch" aria-label="Cor selecionada"></i></div>' +
        '<div class="wz-brand-milestone"><span>01</span><div><b>Fundação</b><small>Identidade e posicionamento</small></div><strong>01 / 03</strong></div>' +
        '<div class="wz-brand-track" aria-hidden="true"><i></i><i></i><i></i></div>' +
        '<p class="wz-brand-note">Esta identidade também aparece nas construções da comunidade.</p>' +
        '</aside></div>';
    } else if (wz.step === 1) {
      h += '<p class="muted">Escolha o foco do seu projeto. Construções do ramo produzem +25% e já começam liberadas. Você pode construir de tudo!</p><div class="grid-cards">' +
        DATA.BRANCHES.map(function (b) {
          return '<button class="pick' + (b.id === wz.branch ? ' on' : '') + '" data-br="' + b.id + '"><span class="pi">' + b.icon + '</span><b>' + b.name + '</b><small>' + b.desc + '</small></button>';
        }).join('') + '</div>';
      if (wz.branch === 'livre') h += '<label class="lbl">Nome do seu ramo</label><input id="wz-brname" maxlength="30" placeholder="Ex.: Economia Criativa" value="' + U.esc(wz.branchName) + '">';
    } else {
      h += '<label class="lbl">Paisagem</label><div class="grid-cards small">' + DATA.PRESETS.map(function (p) {
        return '<button class="pick' + (p.id === wz.preset ? ' on' : '') + '" data-pre="' + p.id + '"><span class="pi">' + p.icon + '</span><b>' + p.name + '</b><small>' + p.desc + '</small></button>';
      }).join('') + '</div>' +
        '<label class="lbl">Modo de jogo</label><div class="grid-cards small two">' +
        '<button class="pick' + (wz.mode === 'desafio' ? ' on' : '') + '" data-mode="desafio"><span class="pi">🎯</span><b>Desafio</b><small>Comece com ' + U.money(DATA.START_MONEY) + ', cuide do caixa e libere construções subindo de nível.</small></button>' +
        '<button class="pick' + (wz.mode === 'criativo' ? ' on' : '') + '" data-mode="criativo"><span class="pi">🎨</span><b>Criativo</b><small>Dinheiro infinito e tudo liberado. Monte o layout dos sonhos!</small></button></div>' +
        '<label class="lbl">Semente do mundo</label><div class="row"><input id="wz-seed" type="number" inputmode="numeric" value="' + wz.seed + '"><button class="btn ghost" id="wz-dice">🎲</button></div>';
    }
    h += '</div><div class="wz-foot"><button class="btn ghost" id="wz-back">' + (wz.step ? '← Voltar' : '✕ Cancelar') + '</button>' +
      '<button class="btn" id="wz-next">' + (wz.step < 2 ? 'Próximo →' : '🌍 Criar mundo') + '</button></div></div>';
    el.innerHTML = h;
    el.querySelector('.wz-body').scrollTop = keep;
    wz.lastStep = wz.step;

    var nm = $('wz-name');
    if (nm) nm.addEventListener('input', function () { wz.name = nm.value; var pv = el.querySelector('.wz-preview b'); if (pv) pv.textContent = wz.name || 'Meu Projeto'; });
    var bn = $('wz-brname');
    if (bn) bn.addEventListener('input', function () { wz.branchName = bn.value; });
    var sd = $('wz-seed');
    if (sd) sd.addEventListener('input', function () { wz.seed = Math.abs(parseInt(sd.value, 10) || 0); });
    if ($('wz-dice')) $('wz-dice').addEventListener('click', function () { wz.seed = Math.floor(Math.random() * 99999); renderWizard(); });
    bind(el, '[data-symbol-category]', function (b) {
      wz.symbolCategory = b.dataset.symbolCategory;
      renderWizard();
    });
    bind(el, '[data-emo]', function (b) { wz.emoji = b.dataset.emo; renderWizard(); });
    bind(el, '[data-col]', function (b) { wz.color = b.dataset.col; renderWizard(); });
    bind(el, '[data-br]', function (b) {
      wz.branch = b.dataset.br; renderWizard();
      if (wz.branch === 'livre' && $('wz-brname')) $('wz-brname').scrollIntoView({ block: 'center' });
    });
    bind(el, '[data-pre]', function (b) { wz.preset = b.dataset.pre; renderWizard(); });
    bind(el, '[data-mode]', function (b) { wz.mode = b.dataset.mode; renderWizard(); });
    $('wz-back').addEventListener('click', function () { Sfx.play('click'); if (wz.step) { wz.step--; renderWizard(); } else showTitle(); });
    $('wz-next').addEventListener('click', function () {
      Sfx.play('click');
      if (wz.step === 0 && !wz.name.trim()) { wz.name = 'Projeto ' + ['Esperança', 'Raízes', 'Futuro', 'União', 'Semear'][Math.floor(Math.random() * 5)]; }
      if (wz.step < 2) { wz.step++; renderWizard(); return; }
      Game.newGame({ name: wz.name.trim(), emoji: wz.emoji, color: wz.color, branch: wz.branch,
        branchName: wz.branch === 'livre' ? (wz.branchName.trim() || 'Projeto Personalizado') : '', preset: wz.preset, mode: wz.mode, seed: wz.seed });
    });
  }
  function bind(root, sel, fn) {
    Array.prototype.forEach.call(root.querySelectorAll(sel), function (b) { b.addEventListener('click', function () { Sfx.play('click'); fn(b); }); });
  }
  function emojiLabel(emoji) {
    for (var n = 0; n < DATA.PROJECT_SYMBOLS.length; n++) {
      if (DATA.PROJECT_SYMBOLS[n].emoji === emoji) return DATA.PROJECT_SYMBOLS[n].label;
    }
    var labels = {
      '🌱': 'Broto', '🤝': 'União', '🌻': 'Girassol', '🏡': 'Lar', '⭐': 'Estrela', '💚': 'Cuidado',
      '🔆': 'Energia', '🧺': 'Colheita', '🛠️': 'Trabalho', '🎯': 'Meta', '🌈': 'Esperança', '🐝': 'Comunidade'
    };
    return labels[emoji] || 'Símbolo';
  }

  /* ---------------- Ferramentas ---------------- */
  function setCategory(cat) {
    var s = Game.s;
    if (!s) return;
    if (cat === 'desfazer') { Game.undo(); return; }
    if (cat === 'passear') { Game.setWalk(true); return; }
    if (Game.walk) Game.setWalk(false);
    closeBuilding();
    if (cat === 'info') { curCat = 'info'; setTool(null); }
    else if (cat === 'demolir') { curCat = 'demolir'; setTool('demolir'); }
    else {
      if (curCat === cat && !$('palette').classList.contains('hidden')) { curCat = 'info'; setTool(null); }
      else { curCat = cat; renderPalette(cat); }
    }
    highlightToolbar();
  }
  function highlightToolbar() {
    Array.prototype.forEach.call(document.querySelectorAll('#toolbar .tool'), function (b) {
      b.classList.toggle('on', b.dataset.cat === curCat);
    });
  }
  // v1.1: disponíveis primeiro (os que cabem no caixa antes), bloqueados agrupados num cartão; selo 🎯 no item da missão
  var showLocked = false;
  function renderPalette(cat) {
    var s = Game.s, p = $('palette'), free = s.mode === 'criativo';
    var all = DATA.ITEMS.filter(function (it) { return it.cat === cat && it.id !== 'hq'; });
    var open = all.filter(function (it) { return World.unlocked(it); });
    var locked = all.filter(function (it) { return !World.unlocked(it); }).sort(function (a, b) { return a.lvl - b.lvl || (a.cost || 0) - (b.cost || 0); });
    var rank = function (it) { return free || (it.cost || 0) <= s.money ? 0 : 1; };
    open = open.map(function (it, n) { return [it, n]; }).sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    var tg = missionTarget(cat);
    var card = function (lock) {
      return function (it) {
        var poor = !lock && !free && (it.cost || 0) > s.money;
        var cost = free ? 'Grátis' : (it.cost ? U.shortMoney(it.cost) : 'Grátis');
        return '<button class="item' + (lock ? ' locked' : '') + (poor ? ' poor' : '') + (tg === it.id ? ' target' : '') + (Game.ui.tool === it.id ? ' on' : '') + '" data-id="' + it.id + '">' +
          '<span class="ii">' + thumbHtml(it.id, 1, it.icon) + '</span><span class="in">' + it.name + '</span>' +
          '<span class="ic">' + (lock ? '🔒 ' + it.lvl + ' · ' + DATA.LEVEL_NAMES[it.lvl - 1] : cost) + '</span></button>';
      };
    };
    var studioBtn = cat === 'meus' ? '<button class="item" data-studio="1"><span class="ii">✨</span><span class="in">Novo no Estúdio</span><span class="ic">Criar</span></button>' : '';
    var more = locked.length ? '<button class="item more" data-more="1"><span class="ii">' + (showLocked ? '◀' : '🔒') + '</span><span class="in">' +
      (showLocked ? 'Esconder bloqueados' : 'Próximos desbloqueios') + '</span><span class="ic">' + (showLocked ? locked.length + ' itens' : locked.length + ' · nível ' + locked[0].lvl) + '</span></button>' : '';
    var nextLv = locked.length ? locked[0].lvl : 0, nextItems = locked.filter(function (it) { return it.lvl === nextLv; }).slice(0, 3);
    var rest = locked.length - nextItems.length;
    var later = rest > 0 ? '<button class="item more" data-more="1"><span class="ii">⋯</span><span class="in">+' + rest + ' nos níveis seguintes</span><span class="ic">' + U.esc(DATA.LEVEL_NAMES[nextLv] || '') + '…</span></button>' : '';
    p.innerHTML = studioBtn + open.map(card(false)).join('') + more + (showLocked ? nextItems.map(card(true)).join('') + later : '');
    p.classList.remove('hidden');
    p.scrollLeft = 0;
    bind(p, '.item', function (b) {
      if (b.dataset.studio) { studio.tab = 'novo'; openModal('estudio'); return; }
      if (b.dataset.more) { showLocked = !showLocked; renderPalette(cat); return; }
      var it = I[b.dataset.id];
      if (!World.unlocked(it)) {
        var need = Math.max(0, (DATA.LEVELS[it.lvl - 1] || 0) - s.pts);
        toast('🔒 ' + it.name + ' desbloqueia no nível ' + it.lvl + ' (' + DATA.LEVEL_NAMES[it.lvl - 1] + ')' + (need ? ' · faltam ' + U.num(need) + ' pontos de impacto' : ''), 'bad');
        return;
      }
      setTool(it.id);
      if (s.mode !== 'criativo' && (it.cost || 0) > s.money) toast('💰 Faltam ' + U.money(it.cost - s.money) + ' para ' + it.name + '.', 'bad');
    });
  }
  function missionTarget(cat) {
    var s = Game.s, m = s && DATA.MISSIONS[s.mission], go = m && DATA.MISSION_GO[m.id];
    if (!go || !go.tools || go.cat !== cat) return null;
    for (var n = 0; n < go.tools.length; n++) { var it = I[go.tools[n]]; if (it && World.unlocked(it)) return it.id; }
    return null;
  }
  // v1.1: a missão leva direto à ferramenta certa (1 toque); tocar de novo abre a lista de missões
  var guided = -1;
  function missionGo(force) {
    var s = Game.s;
    if (!s) return;
    var m = DATA.MISSIONS[s.mission], go = m && DATA.MISSION_GO[m.id];
    var again = !force && guided === s.mission && go && !go.modal && curCat === go.cat && !$('palette').classList.contains('hidden');
    if (!go || again) { guided = -1; openModal('missoes'); return; }
    guided = s.mission;
    if (go.modal) { openModal(go.modal); return; }
    if (Game.walk) Game.setWalk(false);
    closeBuilding();
    curCat = go.cat; renderPalette(go.cat); highlightToolbar();
    pulse(document.querySelector('#toolbar .tool[data-cat="' + go.cat + '"]'));
    var pick = null, why = '';
    for (var n = 0; n < go.tools.length && !pick; n++) {
      var it = I[go.tools[n]];
      if (!it) continue;
      if (!World.unlocked(it)) { if (!why) why = it.name + ' desbloqueia no nível ' + it.lvl + '.'; continue; }
      if (s.mode !== 'criativo' && (it.cost || 0) > s.money) { if (!why) why = 'Faltam ' + U.money(it.cost - s.money) + ' para ' + it.name + '.'; continue; }
      pick = it;
    }
    if (pick) {
      setTool(pick.id);
      if (World.w.hq >= 0) { Render.flyTo(World.iOf(World.w.hq), World.jOf(World.w.hq), Math.max(Render.cam.z, 0.9)); Game.ui.hover = -1; }
      var b = document.querySelector('#palette .item[data-id="' + pick.id + '"]');
      pulse(b);
      if (b && b.scrollIntoView) try { b.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { /* navegador antigo */ }
    } else if (why) toast('🎯 ' + why, 'event', 5000);
  }
  // v1.3: cadeia de cada produto (ontem): produzido → usado no beneficiamento → vendido → estoque → estragou
  function chainHTML(r, st) {
    if (!r) return '';
    var prod = r.produced || {}, used = r.consumed || {}, sold = r.sold || {}, lost = r.lostBy || {}, stock = Game.s.stock || {};
    var keys = Object.keys(G).filter(function (g) { return (prod[g] || 0) + (used[g] || 0) + (sold[g] || 0) + (stock[g] || 0) + (lost[g] || 0) >= 0.5; });
    if (!keys.length) return '';
    var shops = r.list.filter(function (b) { return b.con && b.it.sell; });
    var accepts = function (g) { return shops.some(function (b) { var sp = b.it.sell; return (!sp.food || G[g].food) && (!sp.goods || sp.goods.indexOf(g) >= 0); }); };
    var rows = keys.map(function (g) {
      var p = prod[g] || 0, u = used[g] || 0, v = sold[g] || 0, e = stock[g] || 0, l = lost[g] || 0, why = '';
      if (l >= 0.5) why = '📦 estoque cheio';
      else if (p >= 0.5 && v < 0.5 && u < 0.5) why = !shops.length ? '🛒 sem ponto de venda' : accepts(g) ? '🛒 pontos lotados' : '🛒 nenhum ponto vende';
      else if (e > p * 2 && p >= 0.5) why = '🛒 venda no limite';
      return '<tr><td>' + G[g].icon + ' ' + G[g].name + '</td><td>' + Math.round(p) + '</td><td>' + Math.round(u) + '</td><td>' + Math.round(v) + '</td><td>' + Math.round(e) + '</td><td class="' + (l >= 0.5 ? 'bad' : '') + '">' + Math.round(l) + '</td><td class="why">' + why + '</td></tr>';
    }).join('');
    return '<h4>🔗 Cadeia de produção (por dia, no ritmo atual)</h4><div class="chain-wrap"><table class="chain"><thead><tr><th>Produto</th><th title="Produzido">Prod.</th><th title="Usado no beneficiamento">Usado</th><th title="Vendido">Vend.</th><th>Estoque</th><th title="Estragou">Perda</th><th>Gargalo</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  // v1.3: alavancas de gestão (preço e salário), liberadas no nível 3
  function policyHTML(s) {
    var lock = s.level < DATA.POLICY_LEVEL, cur = s.policy || {};
    var grp = function (kind, label, def) {
      var P = DATA.POLICIES[kind], sel = cur[kind] || def;
      return '<div class="pol"><b>' + label + '</b><div class="row wrap">' + Object.keys(P).map(function (id) {
        return '<button class="btn small' + (sel === id ? '' : ' ghost') + '" data-pol="' + kind + ':' + id + '"' + (lock ? ' disabled' : '') + ' title="' + U.esc(P[id].desc) + '">' + P[id].icon + ' ' + P[id].name + '</button>';
      }).join('') + '</div><small class="muted">' + P[sel].desc + '</small></div>';
    };
    return '<h4>⚙️ Gestão' + (lock ? ' <small class="muted">· libera no nível ' + DATA.POLICY_LEVEL + '</small>' : '') + '</h4>' + grp('price', '🏷️ Preço nos pontos de venda', 'justo') + grp('wage', '👷 Remuneração', 'basico');
  }

  // v1.2: cartão de decisão (não bloqueia o jogo) e cartão do amanhecer
  function showDecision() {
    var s = Game.s, box = $('decision');
    var p = s && s.decision, d = p && DATA.DECISIONS_BY_ID[p.id];
    if (!d) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    $('dawn').classList.add('hidden');
    var def = d.options.filter(function (o) { return o.def; })[0] || d.options[0];
    box.innerHTML = '<div class="dc-h"><span class="dc-i">' + d.icon + '</span><b>' + d.title + '</b></div><p>' + d.text + '</p><div class="dc-o">' +
      d.options.map(function (o, n) {
        var poor = s.mode !== 'criativo' && o.money < 0 && s.money + o.money < 0;
        return '<button class="btn' + (o.def ? ' ghost' : '') + '" data-dec="' + n + '"' + (poor ? ' disabled title="Caixa insuficiente"' : '') + '>' + o.label + '</button>';
      }).join('') + '</div><small class="muted">⏱️ Se ninguém decidir até o fim de amanhã: ' + def.label.charAt(0).toLowerCase() + def.label.slice(1) + '.</small>';
    box.classList.remove('hidden');
    bind(box, '[data-dec]', function (b) {
      var res = Sim.resolveDecision(s, Number(b.dataset.dec));
      showDecision();
      if (res) toast(res.d.icon + ' ' + res.o.result, 'good', 5000);
      Game.onDecision();
      refreshHUD(true);
    });
  }
  var dawnTimer = 0;
  function dawn(r) {
    var s = Game.s, box = $('dawn');
    if (!s || !r || Game.settings.dawnCard === false || s.mode === 'criativo' || (s.decision && !$('decision').classList.contains('hidden'))) return;
    var pr = Math.round(r.profit), parts = [];
    if (r.revenue + r.income >= 1) parts.push('vendas +' + U.money(r.revenue + r.income));
    if (r.wages >= 1) parts.push('salários −' + U.money(r.wages));
    if (r.upkeep + r.loanPay >= 1) parts.push((r.loanPay ? 'manutenção e crédito −' : 'manutenção −') + U.money(r.upkeep + r.loanPay));
    var cause = r.lost > 0.5 ? '<span class="bad">−' + Math.round(r.lost) + ' produtos estragaram: estoque cheio</span>' : '';
    box.innerHTML = '☀️ Dia ' + (s.day - 1) + ' · lucro <b class="' + (pr >= 0 ? 'good' : 'bad') + '">' + (pr >= 0 ? '+' : '−') + U.money(Math.abs(pr)) + '</b><br><span class="muted">' + parts.join(' · ') + '</span>' + (cause ? '<br>' + cause : '');
    box.classList.remove('hidden');
    clearTimeout(dawnTimer);
    dawnTimer = setTimeout(function () { box.classList.add('hidden'); }, 5200);
  }
  // abre a categoria e seleciona o primeiro item disponível de uma lista (usado pelas missões da vertente)
  function goTo(go) {
    var s = Game.s;
    if (!s || !go) return;
    closeBuilding(); curCat = go.cat; renderPalette(go.cat); highlightToolbar();
    pulse(document.querySelector('#toolbar .tool[data-cat="' + go.cat + '"]'));
    for (var n = 0; n < go.tools.length; n++) {
      var it = I[go.tools[n]];
      if (it && World.unlocked(it)) { setTool(it.id); pulse(document.querySelector('#palette .item[data-id="' + it.id + '"]')); return; }
    }
    var first = I[go.tools[0]];
    if (first) toast('🔒 ' + first.name + ' desbloqueia no nível ' + first.lvl + '.', 'event', 4500);
  }
  function pulse(el) {
    if (!el) return;
    el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
    setTimeout(function () { el.classList.remove('pulse'); }, 2600);
  }
  // v1.1: explicações curtas usadas no chip 👷, no alerta de perdas e no aviso de "empacou"
  function jobsInfo() {
    var s = Game.s, r = Sim.report();
    if (!s || !r) return;
    var part = Math.round((r.part || 0.55) * 100), falta = Math.max(0, r.c.jobs - r.employed);
    var msg = '👷 <b>' + r.employed + ' trabalhando</b> de ' + r.c.jobs + ' vagas. ' + U.num(s.pop) + ' moradores × ' + part + '% de participação = ' + r.labor + ' disponíveis.';
    if (falta > 0) msg += ' <b>Faltam ' + falta + '</b>: cada Casa traz 4 moradores (cerca de 2 trabalhadores) e a Creche aumenta a participação.';
    else if (r.labor > r.employed) msg += ' Há ' + (r.labor - r.employed) + ' pessoas sem vaga: construa produção ou comércio.';
    else msg += ' Tudo equilibrado.';
    toast(msg, falta > 0 ? 'event' : 'good', 9000);
  }
  function lossText(r) {
    var noShop = Sim.missionStat(Game.s, 'shops') < 1;
    return '📦 Ontem <b>' + Math.round(r.lost) + ' produtos estragaram</b> por falta de espaço. ' +
      (noShop ? 'Construa uma <b>Feira Livre</b> (🛒 Comércio, R$ 500) para vender.' : 'Construa mais pontos de venda ou um <b>Armazém</b>.');
  }
  function diagnose(r) {
    var s = Game.s;
    r = r || Sim.report();
    if (!s || !r) return '';
    if (Sim.missionStat(s, 'producers') > 0 && Sim.missionStat(s, 'shops') < 1) return 'Sem ponto de venda, a produção encalha: construa uma Feira Livre (🛒 Comércio, R$ 500).';
    if (r.lost > 0.5) return 'Estoque cheio: ' + Math.round(r.lost) + ' produtos estragaram ontem. Construa mais pontos de venda ou um Armazém.';
    if (r.c.jobs > 0 && r.employed < r.c.jobs * 0.7) return 'Faltam ' + (r.c.jobs - r.employed) + ' trabalhadores para as vagas: construa casas (🏘️ Comunidade › Casa).';
    if (r.profit < 0) return 'Salários e manutenção estão maiores que as vendas: venda mais ou beneficie os produtos.';
    return '';
  }
  function thumbHtml(id, lv, icon) {
    var th = Game.settings.thumbs !== false && Sprites.thumb ? Sprites.thumb(id, lv) : null;
    return th ? '<img src="' + th + '" alt="">' : icon;
  }
  function itemInfo(it) {
    var parts = [];
    if (it.jobs) parts.push('👷' + it.jobs);
    if (it.res) parts.push('👥' + it.res);
    if (it.out) for (var g in it.out) parts.push(G[g].icon + it.out[g] + '/dia');
    if (it.inp) { var ins = []; for (var g2 in it.inp) ins.push(G[g2].icon + it.inp[g2]); parts.push('usa ' + ins.join(' ')); }
    if (it.income) parts.push('💵' + U.shortMoney(it.income) + '/dia');
    if (it.sell) parts.push('🛒' + it.sell.cap + '/dia' +
      (it.sell.food ? ' (alimentos)' : it.sell.goods ? ' (' + it.sell.goods.map(function (g) { return G[g].name; }).join(', ') + ')' : ' (todos os produtos)'));
    if (it.store) parts.push('📦+' + it.store);
    if (it.beauty && it.kind === 'decor') parts.push('✨ beleza +' + it.beauty);
    if (!parts.length && it.desc) parts.push(it.desc);
    return parts.join(' · ');
  }
  function setTool(id) {
    var ui = Game.ui;
    ui.tool = id; ui.linePath = []; ui.hover = -1;
    if (id !== null) ui.selected = -1;
    if (ui.moving >= 0 && id !== 'move') ui.moving = -1;
    var h = $('hint');
    if (!id || id === 'info') {
      h.classList.add('hidden');
      $('palette').classList.add('hidden');
      curCat = 'info';
      highlightToolbar();
      return;
    }
    var txt, icon;
    if (id === 'demolir') { icon = '🧨'; txt = '<b>Demolir</b> Toque ou arraste. Devolve 50% do valor.'; $('palette').classList.add('hidden'); }
    else if (id === 'move') { icon = '✋'; txt = '<b>Mover</b> Toque no novo lugar.'; $('palette').classList.add('hidden'); }
    else {
      var it = I[id];
      icon = it.icon;
      var how = it.brush === 'line' ? 'Arraste para traçar.' : it.brush === 'paint' ? 'Toque ou arraste para pintar.' : 'Toque no mapa para construir.';
      txt = '<b>' + it.name + '</b> ' + how + ' <span class="muted">' + U.esc(itemInfo(it)) + '</span>';
      Array.prototype.forEach.call(document.querySelectorAll('#palette .item'), function (b) { b.classList.toggle('on', b.dataset.id === id); });
    }
    $('hint-icon').textContent = icon;
    $('hint-txt').innerHTML = txt;
    var rr = Sim.report(), it2 = I[id];
    $('hint-extra').textContent = it2 && it2.jobs && rr && Game.s && Game.s.mode !== 'criativo' && rr.c.jobs - rr.employed >= 2
      ? ' ⚠️ ' + (rr.c.jobs - rr.employed) + ' vagas sem gente: construa casas.' : '';
    if (it2 && it2.kind !== 'hq' && Game.s && Game.s.mode !== 'criativo' && (it2.jobs || it2.out || it2.sell || it2.income || it2.store)) {
      var ret = paybackText(it2);
      if (ret) $('hint-txt').innerHTML += ' <span class="ret">' + ret + '</span>';
    }
    h.classList.remove('hidden');
  }
  function setHintExtra(t) { $('hint-extra').textContent = t; }
  // v1.3: custo, manutenção e retorno estimado num lote ligado à estrada (mesmo cálculo do fim do dia, sem mexer no jogo)
  function paybackText(it) {
    var s = Game.s, k = Game.ui.hover >= 0 && Game.ui.hoverOk ? Game.ui.hover : -1;
    if (k < 0) { var lots = Render.validLots({ tool: it.id, hover: -1, moving: -1 }); k = lots && lots.length ? lots[0] : -1; }
    var head = '💰 ' + U.money(it.cost || 0) + (it.upkeep ? ' · 🔧 ' + U.money(it.upkeep) + '/dia' : '');
    if (k < 0) return head;
    var pv = null;
    try { pv = Sim.preview(s, it.id, k); } catch (e) { pv = null; }
    if (!pv) return head;
    var d = pv.delta;
    if (d > 0.5) return head + ' · ⏳ retorno em ~' + Math.max(1, Math.ceil((it.cost || 0) / d)) + ' dias (+' + U.money(d) + '/dia)';
    var why = it.jobs && pv.after.employed <= pv.base.employed ? ': falta gente (construa casas)'
      : (it.out && pv.after.revenue + pv.after.income - pv.base.revenue - pv.base.income < 1 ? ': falta ponto de venda para o que ela produz' : '');
    return head + ' · ⏳ hoje não se paga (' + (d < 0 ? '−' + U.money(-d) : 'R$ 0') + '/dia)' + why;
  }

  /* ---------------- Cartão da construção ---------------- */
  function openBuilding(k) {
    cardK = k;
    Game.ui.selected = k;
    renderCard();
    $('card').classList.remove('hidden');
  }
  function closeBuilding(keepSel) {
    cardK = -1;
    $('card').classList.add('hidden');
    if (!keepSel && Game.ui) Game.ui.selected = -1;
  }
  function renderCard() {
    var k = cardK, w = World.w, o = w.obj[k], s = Game.s;
    if (k < 0 || !o) { closeBuilding(); return; }
    var it = I[o.id], st = Sim.status(k) || {}, rep = Sim.report();
    var status = '<span class="st ok">✅ Funcionando</span>';
    if (st.alert === 'road') status = '<span class="st bad">🛣️ Sem estrada até o Centro Comunitário</span>';
    else if (st.alert === 'staff0') status = '<span class="st bad">👷 Sem trabalhadores: construa casas</span>';
    else if (st.alert === 'staff') status = '<span class="st warn">👷 Faltam trabalhadores</span>';
    else if (st.alert === 'input') status = '<span class="st warn">📦 Faltam insumos</span>';
    var rows = [];
    if (it.jobs) rows.push(['👷 Empregos', Math.round(it.jobs * o.lv * (st.staff || 0)) + ' de ' + it.jobs * o.lv]);
    if (it.res) rows.push(['👥 Moradores', it.res * o.lv + (st.well !== undefined ? ' · bem-estar ' + Math.round(st.well) + '%' : '')]);
    if (it.kind === 'house') {
      var cov = World.w;
      var beauty = Math.min(25, Math.round(cov.beauty[k] || 0));
      var empPart = Math.round((r.employed / Math.max(1, r.labor)) * 15);
      var wellParts = '🎨 beleza ' + beauty + '/25 · creche ' + (cov.covCreche[k] ? '✔+6' : '—') +
        ' · escola ' + (cov.covEscola[k] ? '✔+5' : '—') + ' · saúde ' + (cov.covSaude[k] ? '✔+12' : '—') +
        ' · segurança ' + (cov.covSeguranca[k] ? '✔+5' : '—') + ' · emprego ' + empPart + '/15';
      rows.push(['🙂 Bem-estar', wellParts]);
      var sugg = null;
      if (!cov.covSaude[k]) sugg = 'Construa um Posto de Saúde perto (+12)';
      else if (!cov.covCreche[k]) sugg = 'Construa uma Creche perto (+6)';
      else if (!cov.covEscola[k]) sugg = 'Construa uma Escola perto (+5)';
      else if (beauty < 20) sugg = 'Plante 2 árvores ao lado (+6)';
      else if (empPart < 12) sugg = 'Há pessoas sem trabalho: construa produção (+até 15)';
      if (sugg) rows.push(['💡 Sugestão', sugg]);
    }
    var outs = [];
    if (st.out) for (var g in st.out) outs.push(fmtQ(st.out[g]) + ' ' + G[g].icon + ' ' + G[g].name);
    if (outs.length) rows.push(['📦 Produção/dia', outs.join('<br>')]);
    else if (it.out) { var po = []; for (var g1 in it.out) po.push(it.out[g1] * o.lv + ' ' + G[g1].icon); rows.push(['📦 Produção máx./dia', po.join(' ')]); }
    if (it.inp) { var ins = []; for (var g2 in it.inp) ins.push(fmtQ(st.inp ? st.inp[g2] : it.inp[g2] * o.lv) + ' ' + G[g2].icon); rows.push(['🔁 Insumos/dia', ins.join(' ')]); }
    if (it.income) rows.push(['💵 Renda/dia', U.money(st.inc || 0)]);
    if (it.sell) rows.push(['🛒 Vendas/dia', fmtQ(st.sold || 0) + ' de ' + fmtQ(st.cap !== undefined ? st.cap : it.sell.cap * o.lv) + (it.sell.food ? ' (só alimentos)' : '')]);
    if (it.sell && it.sell.goods) rows.push(['🧺 Catálogo', it.sell.goods.map(function (g) { return G[g].name; }).join(', ')]);
    if (st.soldGoods) {
      var shopSales = Object.keys(st.soldGoods).filter(function (g) { return st.soldGoods[g] > 0.01; });
      if (shopSales.length) rows.push(['📈 Vendido por item', shopSales.map(function (g) {
        return fmtQ(st.soldGoods[g]) + ' ' + G[g].name;
      }).join(', ')]);
      if (st.salesRevenue > 0) rows.push(['💰 Receita da loja/dia', U.money(st.salesRevenue)]);
    }
    if (it.store) rows.push(['🏬 Estoque', '+' + it.store * o.lv]);
    if (it.eff) rows.push(['✨ Efeito', it.desc]);
    if (it.upkeep) rows.push(['🔧 Manutenção', U.money(it.upkeep * o.lv) + '/dia']);
    if (World.canUpgrade(it) && o.lv < World.maxBuildingLevel) {
      var nextUpkeep = it.upkeep ? U.money(it.upkeep * (o.lv + 1)) + '/dia' : 'sem custo';
      rows.push(['⬆️ Próximo nível', 'Nível ' + (o.lv + 1) + ': ' + upgradeSummary(it, o.lv) + '. Manutenção: ' + nextUpkeep]);
    } else if (World.canUpgrade(it)) rows.push(['⬆️ Evolução', 'Nível máximo (' + World.maxBuildingLevel + ')']);
    if (o.id === 'hq' && rep) rows.push(['🏛️ Projeto', U.esc(s.project.name)]);
    var bonus = (st.bonus && st.bonus.length) ? '<div class="bonus">' + st.bonus.map(function (b) { return '<span>' + b + '</span>'; }).join('') + '</div>' : '';
    var stars = '<span class="stars">' + '★★★★★'.substr(0, o.lv) + '<i>' + '★★★★★'.substr(o.lv) + '</i></span>';
    var upCost = s.mode === 'criativo' ? 0 : World.upgradeCost(it, o.lv);
    var refund = Math.floor(World.invested(it, o.lv) * 0.5);
    var acts = '';
    if (World.canUpgrade(it) && o.lv < World.maxBuildingLevel) acts += '<button class="btn" data-act="up">⬆️ Melhorar <small>' + (upCost ? U.shortMoney(upCost) : 'grátis') + '</small></button>';
    if (o.id !== 'hq') acts += '<button class="btn ghost" data-act="move">✋ Mover</button><button class="btn danger" data-act="del">🧨 Demolir' + (s.mode === 'criativo' ? '' : ' <small>+' + U.shortMoney(refund) + '</small>') + '</button>';
    else acts += '<button class="btn ghost" data-act="move">✋ Mover</button>';
    $('card').innerHTML = '<div class="card-head"><span class="card-icon">' + thumbHtml(o.id, o.lv, it.icon) + '</span><div class="card-t"><h3>' + it.name + ' ' + stars + '</h3>' + status + '</div>' +
      '<button class="round" id="card-close">✕</button></div>' +
      '<div class="card-body"><table>' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</table>' + bonus +
      (it.eff ? '' : '<p class="desc">' + it.desc + '</p>') + '</div>' +
      '<div class="card-actions">' + acts + '</div>';
    $('card-close').addEventListener('click', function () { Sfx.play('click'); closeBuilding(); });
    bind($('card'), '[data-act]', function (b) {
      var act = b.dataset.act;
      if (act === 'up') {
        var r = World.upgrade(k);
        if (r.ok) { Sfx.play('level'); if (r.cost) Render.addFloat(k, '-' + U.shortMoney(r.cost), '#ffd27a'); Game.onMapChanged(); renderCard(); toast('⬆️ ' + it.name + ' agora é nível ' + w.obj[k].lv + '!', 'good'); }
        else { toast(r.reason, 'bad'); Sfx.play('error'); }
      } else if (act === 'move') {
        Game.ui.moving = k; closeBuilding(true); setTool('move'); Game.ui.moving = k;
      } else if (act === 'del') {
        confirmDlg('Demolir ' + it.name + '?', 'Você recebe de volta ' + U.money(s.mode === 'criativo' ? 0 : refund) + '. Dá para desfazer com ↩️.', 'Demolir', function () {
          var r2 = World.apply('demolir', k);
          if (r2.ok) { Sfx.play('demolish'); closeBuilding(); Game.onMapChanged(); }
        });
      }
    });
  }
  function upgradeSummary(it, lv) {
    var effects = [];
    if (it.kind === 'house') effects.push('+' + it.res + ' moradores por nível');
    if (it.kind === 'producer' || it.kind === 'processor')
      effects.push(it.kind === 'processor' ? 'beneficiamento e consumo de insumos proporcionais ao nível' :
        it.out ? 'produção proporcional ao nível' : 'renda de serviços proporcional ao nível');
    if (it.kind === 'shop') effects.push('+' + it.sell.cap + ' de capacidade de venda/dia');
    if (it.store) effects.push('+' + it.store + ' de estoque');
    if (it.jobs) effects.push('+' + it.jobs + ' vagas');
    if (it.eff) {
      var radiusGain = Math.floor(lv / 2) - Math.floor((lv - 1) / 2);
      if (radiusGain) effects.push('+1 de alcance do serviço');
    }
    if (it.id === 'escola' && lv >= 3) effects.push('+2% de produtividade (até +10% nos níveis 4-5)');
    if (it.id === 'banco' && lv >= 3) effects.push('+2 p.p. no valor das vendas (limitado)');
    return effects.length ? effects.join('; ') : 'mais capacidade operacional';
  }
  function fmtQ(q) { q = q || 0; return q >= 10 ? String(Math.round(q)) : (Math.round(q * 10) / 10).toString().replace('.', ','); }

  /* ---------------- HUD ---------------- */
  var lastHud = 0;
  function refreshHUD(force) {
    var s = Game.s;
    if (!s) return;
    var now = performance.now();
    if (!force && now - lastHud < 250) return;
    lastHud = now;
    var r = Sim.report();
    $('v-money').textContent = s.mode === 'criativo' ? '∞' : U.shortMoney(s.money);
    $('v-money').parentNode.classList.toggle('neg', s.mode !== 'criativo' && s.money < 0);
    var dp = s.day > 1 && s.mode !== 'criativo' ? Math.round(s.stats.profit || 0) : 0;
    $('v-delta').textContent = dp ? (dp > 0 ? '▲' : '▼') + U.shortMoney(Math.abs(dp)) : '';
    $('v-delta').className = 'delta' + (dp > 0 ? ' up' : dp < 0 ? ' down' : '');
    $('v-delta').title = dp ? 'Lucro de ontem: ' + U.money(dp) : '';
    $('v-jobs').textContent = (r ? r.employed : 0) + '/' + (r ? r.c.jobs : 0);
    $('v-jobs').parentNode.classList.toggle('warn', !!(r && r.c.jobs > 0 && r.employed < r.c.jobs * 0.7));
    if (r) $('chip-jobs').title = r.employed + ' trabalhando de ' + r.c.jobs + ' vagas · ' + r.labor + ' pessoas disponíveis. Toque para entender.';
    if (s.mode !== 'criativo') Array.prototype.forEach.call(document.querySelectorAll('#palette .item[data-id]'), function (b) {
      var it = I[b.dataset.id];
      if (it && !b.classList.contains('locked')) b.classList.toggle('poor', (it.cost || 0) > s.money);
    });
    $('v-pop').textContent = U.num(s.pop);
    $('v-well').textContent = Math.round(s.stats.well) + '%';
    $('v-well').parentNode.firstChild.textContent = s.stats.well >= 70 ? '😄' : s.stats.well >= 45 ? '🙂' : '😟';
    if (force) {
      var lowHouses = 0;
      for (var wh = 0; wh < World.w.N; wh++) {
        var wo = World.w.obj[wh];
        if (!wo) continue;
        var wit = DATA.BY_ID[wo.id];
        if (!wit || wit.kind !== 'house' || !World.w.roadConn[wh]) continue;
        var wst = Sim.status(wh);
        if (wst && wst.well < 70) lowHouses++;
      }
      $('v-well').parentNode.title = 'Bem-estar médio ' + Math.round(s.stats.well) + '% · ' + lowHouses + ' casas abaixo de 70%';
    }
    var hh = Math.floor(s.t * 24), mm = Math.floor((s.t * 24 - hh) * 6) * 10;
    $('v-date').textContent = 'Dia ' + s.day + ' · ' + (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    $('proj-emoji').textContent = s.project.emoji;
    $('proj-name').textContent = s.project.name;
    $('proj-level').textContent = 'Nível ' + s.level + ' · ' + DATA.LEVEL_NAMES[s.level - 1];
    var lo = DATA.LEVELS[s.level - 1], hi = DATA.LEVELS[s.level] || lo;
    $('lvfill').style.width = (hi > lo ? U.clamp((s.pts - lo) / (hi - lo), 0, 1) * 100 : 100) + '%';
    Array.prototype.forEach.call(document.querySelectorAll('#speeds button'), function (b) { b.classList.toggle('on', Number(b.dataset.speed) === s.speed); });
    var sc = $('speed-cycle');
    if (sc) sc.textContent = s.speed === 0 ? '⏸' : s.speed === 1 ? '▶' : s.speed === 2 ? '▶▶' : '⏩';
    var m = DATA.MISSIONS[s.mission];
    if (!m) {
      var pending = DATA.MISSIONS.filter(function (x) { return (s.missionsDone || []).indexOf(x.id) < 0; });
      if (pending.length) {
        $('m-title').textContent = '🎯 Objetivos principais concluídos';
        $('m-prog').textContent = 'Próxima: ' + pending[0].title;
        $('m-hint').textContent = '';
        $('m-next').textContent = '';
        $('mission').classList.remove('hidden');
      } else {
        $('mission').classList.add('hidden');
        $('m-next').textContent = '';
      }
    } else {
      var goal = DATA.missionGoal(s, m), pv = Sim.missionStat(s, m.stat);
      $('m-title').textContent = m.title;
      $('m-prog').textContent = m.desc + ' (' + U.num(Math.min(pv, goal)) + '/' + U.num(goal) + ')';
      $('m-hint').textContent = '💡 ' + m.hint;
      var nm = null;
      for (var q = s.mission + 1; q < DATA.MISSIONS.length; q++) {
        var cand = DATA.MISSIONS[q];
        if (s.missionsDone && s.missionsDone.indexOf(cand.id) >= 0) continue;
        if (Sim.missionStat(s, cand.stat) >= DATA.missionGoal(s, cand)) { nm = cand; break; }
      }
      if (!nm) nm = DATA.MISSIONS[s.mission + 1] || null;
      $('m-next').textContent = nm ? 'Próxima: ' + nm.title : '';
      $('mission').classList.remove('hidden');
    }
    $('events').innerHTML = (s.events || []).map(function (e) {
      var ev = DATA.EVENTS.filter(function (x) { return x.id === e.id; })[0];
      var dd = !ev && DATA.DECISIONS_BY_ID[String(e.id).replace(/_b$/, '')];
      if (dd) ev = { icon: dd.icon, text: dd.title };
      return ev ? '<span class="evb" title="' + U.esc(ev.text) + '">' + ev.icon + ' ' + e.days + 'd</span>' : '';
    }).join('') + (s.loan ? '<span class="evb">💳 ' + s.loan.left + 'd</span>' : '');
    if (cardK >= 0 && !$('card').classList.contains('hidden') && force) renderCard();
    if ((modalType === 'projeto' || modalType === 'pesquisa') && force) renderModal();
  }

  /* ---------------- Painéis ---------------- */
  function openModal(type) {
    modalType = type;
    renderModal();
    $('modal').classList.remove('hidden');
  }
  function closeModal() { modalType = null; $('modal-body')._type = null; $('modal').classList.add('hidden'); }

  function renderModal() {
    var s = Game.s, title = '', body = '';
    if (modalType === 'projeto' && s) {
      var r = Sim.report() || { c: { jobs: 0, store: 0 }, employed: 0, labor: 0 };
      var researchState = Sim.researchState(s);
      var br = World.branchOf(s);
      title = s.project.emoji + ' ' + U.esc(s.project.name);
      var st = s.stats;
      body += '<p class="muted">' + (s.project.branch === 'livre' ? '✨ ' + U.esc(s.project.branchName) : br.icon + ' ' + br.name) + ' · ' + (s.mode === 'criativo' ? '🎨 Criativo' : '🎯 Desafio') + ' · Nível ' + s.level + ' (' + DATA.LEVEL_NAMES[s.level - 1] + ') · ' + U.num(s.pts) + ' pts de impacto</p>';
      body += '<div class="stats">' +
        stat('💰 Caixa', s.mode === 'criativo' ? '∞' : U.money(s.money), s.money < 0 ? 'bad' : '') +
        stat('💵 Faturamento ontem', U.money(st.revenue)) +
        stat('🤝 Salários pagos ontem', U.money(st.wages), 'gold') +
        stat('🔧 Manutenção ontem', U.money(st.upkeep)) +
        stat('📈 Lucro ontem', U.money(st.profit), st.profit >= 0 ? 'good' : 'bad') +
        stat('🌟 Renda distribuída (total)', U.money(st.totalWages), 'gold') +
        stat('👷 Empregos', r.employed + ' de ' + r.c.jobs + ' vagas') +
        stat('🙋 Pessoas disponíveis', r.labor + ' (' + Math.round((r.part || 0.55) * 100) + '% dos moradores)') +
        stat('👥 População', U.num(s.pop)) +
        stat('🔬 Conhecimento', fmtQ(r.researchRate) + ' pontos/dia') +
        stat('😊 Bem-estar', Math.round(st.well) + '%') + '</div>';
      body += '<h4>Últimos dias</h4><canvas id="chart" class="chart"></canvas><div class="legend"><span class="lg1">Faturamento</span><span class="lg2">Salários</span><span class="lg3">Lucro</span></div>';
      var stock = s.stock, tot = Sim.stockTotal(stock);
      body += '<h4>Estoque <small class="muted">' + Math.round(tot) + ' / ' + r.c.store + '</small></h4><div class="bar"><i style="width:' + (r.c.store ? Math.min(100, tot / r.c.store * 100) : 0) + '%"></i></div>';
      var gk = Object.keys(stock).filter(function (g) { return stock[g] >= 0.5; });
      body += gk.length ? '<div class="goods">' + gk.map(function (g) { return '<span>' + G[g].icon + ' ' + G[g].name + ' <b>' + Math.floor(stock[g]) + '</b></span>'; }).join('') + '</div>' : '<p class="muted">Estoque vazio.</p>';
      if (st.lost > 0.5) body += '<p class="warnbox">⚠️ Ontem ' + Math.round(st.lost) + ' produtos foram perdidos por falta de espaço. Construa Armazéns ou mais pontos de venda.</p>';
      var sold = st.sold || {}, sk = Object.keys(sold).filter(function (g) { return sold[g] >= 0.5; });
      if (sk.length) body += '<h4>Vendido ontem</h4><div class="goods">' + sk.map(function (g) { return '<span>' + G[g].icon + ' <b>' + Math.round(sold[g]) + '</b></span>'; }).join('') + '</div>';
      body += chainHTML(r, st);
      if (s.mode !== 'criativo') body += policyHTML(s);
      if (s.mode !== 'criativo') {
        body += '<h4>💳 Microcrédito</h4>' + (s.loan ? '<p>Restam <b>' + s.loan.left + ' dias</b> de parcelas de ' + U.money(s.loan.daily) + '.</p>' :
          '<p class="muted">Receba ' + U.money(3000) + ' agora e pague ' + U.money(40) + ' por dia durante 90 dias.</p><button class="btn" id="btn-loan">Pegar microcrédito</button>');
      }
      body += '<h4>Conhecimento</h4><p class="muted small">Pesquisas financiadas pela renda comunitária desbloqueiam melhorias permanentes e diversificam as estratégias do projeto.</p>' +
        '<div class="row wrap"><button class="btn" id="btn-research-tree">🔬 Pesquisa e inovação · ' + researchState.completed.length + '/' + DATA.RESEARCH.length + '</button>' +
        '<button class="btn ghost" id="btn-edit">✏️ Nome, símbolo e cor</button><button class="btn ghost" id="btn-share">📤 Compartilhar resultados</button></div>';
    } else if (modalType === 'pesquisa' && s) {
      var researchState = Sim.researchState(s), report = Sim.report() || {}, activeResearch = researchState.active && DATA.RESEARCH_BY_ID[researchState.active];
      title = '🔬 Pesquisa e inovação';
      body = '<div class="stats">' +
        stat('🧪 Conhecimento acumulado', fmtQ(researchState.points) + ' pts') +
        stat('📡 Geração diária', fmtQ(report.researchRate) + ' pts/dia') +
        stat('✅ Pesquisas concluídas', researchState.completed.length + ' de ' + DATA.RESEARCH.length) +
        stat('💰 Investimento disponível', s.mode === 'criativo' ? '∞' : U.money(s.money)) + '</div>';
      if (!report.researchRate) {
        body += '<p class="warnbox">Construa uma <b>Escola de Capacitação</b>, um <b>Centro de Tecnologia</b> ou um <b>Laboratório Comunitário</b> conectado por estrada ao Centro Comunitário. Essas instalações geram conhecimento todos os dias.</p>';
      } else {
        body += '<p class="muted small">Só uma pesquisa fica ativa por vez. Você pode trocar de linha sem perder o progresso. O custo é cobrado quando a pesquisa termina e é aplicada.</p>';
      }
      if (report.researchRate) {
         if (activeResearch) {
           var rem = Math.max(0, activeResearch.points - (researchState.progress[activeResearch.id] || 0));
           var eta = report.researchRate > 0 ? Math.ceil(rem / report.researchRate) : 0;
           body += '<p class="muted small">⏱️ Prazo estimado: <b>' + eta + ' dias</b> com ' + fmtQ(report.researchRate) + ' pts/dia.' + (report.researchRate < 2 ? ' Construa um Laboratório Comunitário (+1,6 pts/dia) para acelerar.' : '') + '</p>';
         } else {
           var avail = DATA.RESEARCH.filter(function (t) { return researchState.completed.indexOf(t.id) < 0 && (!t.requires || researchState.completed.indexOf(t.requires) >= 0); });
           if (avail.length) {
             avail.sort(function (a, b) { return a.points - b.points; });
             var nxt = avail[0], eta2 = report.researchRate > 0 ? Math.ceil(nxt.points / report.researchRate) : 0;
             body += '<p class="muted small">💡 Sugestão: ' + U.esc(nxt.name) + ' (' + nxt.points + ' pts, ~' + eta2 + ' dias). Toque em ▶ Iniciar.</p>';
           }
         }
         if (report.researchRate < 2) body += '<p class="warnbox">Construa um <b>Laboratório Comunitário</b> para acelerar a pesquisa.</p>';
       }
       if (activeResearch) {
        var activeProgress = researchState.progress[activeResearch.id] || 0;
        var activePct = Math.min(1, activeProgress / activeResearch.points) * 100;
        var ready = activeProgress >= activeResearch.points;
        body += '<div class="mis cur"><div class="mh"><b>🧪 Em andamento: ' + U.esc(activeResearch.name) + '</b><span>' + Math.floor(activePct) + '%</span></div>' +
          '<small>' + (ready
            ? (s.mode === 'criativo' || s.money >= activeResearch.cost
              ? 'Conhecimento suficiente. A pesquisa está pronta para ser aplicada.'
              : 'Pesquisa pronta. Falta acumular ' + U.money(activeResearch.cost) + ' para aplicá-la.')
            : 'Progresso guardado neste projeto mesmo que você pause a pesquisa.') + '</small>' +
          '<div class="bar"><i style="width:' + activePct + '%"></i></div>' +
          '<small>Conhecimento: ' + fmtQ(activeProgress) + ' / ' + activeResearch.points + ' pontos · investimento ' +
          (s.mode === 'criativo' ? 'gratuito no modo Criativo' : U.money(activeResearch.cost)) + '</small>' +
          '<button class="btn ghost" data-research-pause="true">⏸️ Pausar pesquisa e guardar progresso</button></div>';
      }
      body += DATA.RESEARCH_TRACKS.map(function (track) {
        var nodes = DATA.RESEARCH.filter(function (technology) { return technology.track === track.id; });
        return '<section class="research-track"><h4>' + track.icon + ' ' + U.esc(track.name) + '</h4><p class="muted small">' + U.esc(track.desc) + '</p><div class="missions">' +
          nodes.map(function (technology) {
            var completed = researchState.completed.indexOf(technology.id) >= 0;
            var unlocked = !technology.requires || researchState.completed.indexOf(technology.requires) >= 0;
            var progress = Math.min(technology.points, researchState.progress[technology.id] || 0);
            var pct = Math.min(100, progress / technology.points * 100);
            var isActive = researchState.active === technology.id;
            var canApply = progress >= technology.points && (s.mode === 'criativo' || s.money >= technology.cost);
            var action = completed ? '✅ Concluída' : !unlocked ? '🔒 Pesquise a etapa anterior' :
              isActive ? (canApply ? '✅ Aplicar pesquisa' : progress >= technology.points ? '⌛ Aguardando investimento' : '🧪 Pesquisa em andamento') :
              progress > 0 ? '▶ Retomar · ' + fmtQ(progress) + ' / ' + technology.points + ' pts' : '▶ Iniciar · ' + technology.points + ' pts';
            var investment = s.mode === 'criativo' ? 'sem custo no Criativo' : U.money(technology.cost) + ' ao concluir';
            return '<div class="mis ' + (completed ? 'done' : isActive ? 'cur' : unlocked ? 'next' : '') + '"><div class="mh"><b>' +
              (completed ? '✅ ' : 'Nível ' + technology.tier + ' · ' + technology.icon + ' ') + U.esc(technology.name) + '</b>' +
              '<span>' + (completed ? 'Concluída' : U.money(technology.cost)) + '</span></div>' +
              '<small>' + U.esc(technology.desc) + '</small>' +
              (progress > 0 && !completed ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' : '') +
              (!completed ? '<small>' + technology.points + ' pontos científicos · investimento ' + investment + '</small>' : '') +
              (!completed && unlocked ? '<button class="btn' + (isActive ? ' ghost' : '') + '" data-research="' + technology.id + '"' +
                (!report.researchRate || (progress >= technology.points && !canApply) ? ' disabled' : '') + '>' + action + '</button>' : '') +
              '</div>';
          }).join('') + '</div></section>';
      }).join('');
    } else if (modalType === 'missoes' && s) {
      title = '🎯 Missões';
      var blist = DATA.BRANCH_MISSIONS[s.project.branch], bm0 = s.bmission || 0;
      var bhead = blist ? '<h4>🧭 Missões da vertente' + (s.level < DATA.POLICY_LEVEL ? ' <small class="muted">· começam no nível ' + DATA.POLICY_LEVEL + '</small>' : '') + '</h4><div class="missions">' +
        blist.map(function (m, n) {
          var cls = n < bm0 ? 'done' : n === bm0 ? 'cur' : 'next', pv = Sim.missionStat(s, m.stat), pct = Math.min(1, pv / m.goal) * 100;
          return '<div class="mis ' + cls + '"><div class="mh"><b>' + (n < bm0 ? '✅ ' : n === bm0 ? '🧭 ' : '⬜ ') + m.title + '</b><span>+' + U.shortMoney(m.reward) + '</span></div><small>' + m.desc + '</small>' +
            (n === bm0 && s.level >= DATA.POLICY_LEVEL ? '<div class="bar"><i style="width:' + pct + '%"></i></div><button class="btn small" id="b-go">Ir agora ▶</button>' : '') + '</div>';
        }).join('') + '</div><h4>🎯 Missões principais</h4>' : '';
      var doneMain = s.missionsDone || [];
      body = bhead + '<div class="missions">' + DATA.MISSIONS.map(function (m, n) {
        var isDone = doneMain.indexOf(m.id) >= 0, isCur = n === s.mission;
        var cls = isDone ? 'done' : isCur ? 'cur' : 'next';
        var goal = DATA.missionGoal(s, m), pv = Sim.missionStat(s, m.stat), pct = Math.min(1, pv / goal) * 100;
        var tag = DATA.isParallelMission(m) ? ' <small class="muted">(paralela)</small>' : '';
        return '<div class="mis ' + cls + '"><div class="mh"><b>' + (isDone ? '✅ ' : isCur ? '🎯 ' : '⬜ ') + m.title + tag + '</b><span>' + (m.reward ? '+' + U.shortMoney(m.reward) : '') + '</span></div>' +
          '<small>' + m.desc + '</small>' + (isCur ? '<div class="bar"><i style="width:' + pct + '%"></i></div><small class="hint">💡 ' + m.hint + '</small>' + (DATA.MISSION_GO[m.id] ? '<button class="btn small" id="m-go">Ir agora ▶</button>' : '') : '') + '</div>';
      }).join('') + '</div>';
    } else if (modalType === 'menu') {
      var set = Game.settings;
      title = '☰ Menu';
      body = '<div class="menu-list">' +
        '<button class="btn" id="m-save">💾 Salvar agora</button>' +
        '<button class="btn ghost" id="m-load">📂 Meus projetos</button>' +
        '<button class="btn ghost" id="m-help">❔ Como jogar</button>' +
        '<button class="btn ghost" id="m-missions">🎯 Missões</button>' +
        '<button class="btn ghost" id="m-home">🏠 Voltar ao início</button></div>' +
        '<h4>Configurações</h4><div class="toggles">' +
        tog('sound', '🔊 Efeitos sonoros', set.sound) + tog('music', '🎵 Trilha sonora', set.music) +
        tog('ambience', '🌳 Sons da natureza (pássaros, mar, grilos, chuva)', set.ambience !== false) +
        (Store.native ? tog('vibrate', '📳 Vibração', set.vibrate) : '') +
        tog('daynight', '🌙 Ciclo de dia e noite', set.daynight) + tog('fastNight', '⏩ Madrugada mais rápida (21h–5h passam 3× mais depressa)', set.fastNight !== false) +
        tog('dawnCard', '☀️ Resumo do dia ao amanhecer', set.dawnCard !== false) + tog('pauseOnAlert', '⏸️ Pausar em decisões e quando produtos estragarem', !!set.pauseOnAlert) + tog('alerts', '⚠️ Alertas nas construções', set.alerts) +
        tog('badges', '🏷️ Placas com o que cada construção produz', set.badges !== false) + tog('weather', '🌦️ Nuvens, pássaros e chuva', set.weather !== false) +
        tog('grid', '▦ Grade ao construir', set.grid) + '</div>' +
        '<label class="lbl" for="night-mode">🌙 Luz da noite</label>' +
        '<select id="night-mode" aria-label="Luz da noite" style="width:100%;padding:11px;border:1px solid rgba(255,255,255,.15);border-radius:10px;background:#182b23;color:#fff;font:inherit">' +
        '<option value="suave"' + ((set.night || 'suave') === 'suave' ? ' selected' : '') + '>Suave — noite azulada e legível (padrão)</option>' +
        '<option value="clara"' + (set.night === 'clara' ? ' selected' : '') + '>Clara — quase dia, para telas escuras</option>' +
        '<option value="realista"' + (set.night === 'realista' ? ' selected' : '') + '>Realista — noite escura (visual antigo)</option></select>' +
        '<label class="lbl" for="quality-mode">✨ Qualidade gráfica</label>' +
        '<select id="quality-mode" aria-label="Qualidade gráfica" style="width:100%;padding:11px;border:1px solid rgba(255,255,255,.15);border-radius:10px;background:#182b23;color:#fff;font:inherit">' +
        '<option value="baixa"' + (set.quality === 'baixa' ? ' selected' : '') + '>Economia — terreno leve e texturas compactas</option>' +
        '<option value="alta"' + (set.quality !== 'baixa' && set.quality !== 'ultra' ? ' selected' : '') + '>Alta — terreno detalhado e texturas HD (recomendado)</option>' +
        '<option value="ultra"' + (set.quality === 'ultra' ? ' selected' : '') + '>' + (Store.native ? 'Ultra — mais detalhes 3D (sem texturas HD neste pacote compacto)' : 'Ultra — texturas na resolução máxima disponível') + '</option></select>' +
        '<p class="muted small">A qualidade alta acrescenta janelas nos quatro lados, frisos e fachadas de lojas no 3D. Ultra adiciona varandas e detalhes de telhado. A resolução real das texturas se ajusta ao limite informado pela GPU; dispositivos com menos de 4 GB não podem selecionar Ultra. Se houver lentidão, escolha Economia.</p>' +
        '<label class="lbl" for="color-style">🎨 Estilo de cor 3D</label>' +
        '<select id="color-style" aria-label="Estilo de cor 3D" style="width:100%;padding:11px;border:1px solid rgba(255,255,255,.15);border-radius:10px;background:#182b23;color:#fff;font:inherit">' +
        '<option value="alegre"' + ((set.colorStyle || 'alegre') === 'alegre' ? ' selected' : '') + '>Alegre — cores vivas e luz mais clara (padrão)</option>' +
        '<option value="natural"' + (set.colorStyle === 'natural' ? ' selected' : '') + '>Natural — cores suaves e luz equilibrada</option>' +
        '<option value="classico"' + (set.colorStyle === 'classico' ? ' selected' : '') + '>Clássico — visual 3D original</option></select>' +
        '<p class="muted small">Estilo ativo: <b>' + U.esc(({ alegre: 'Alegre', natural: 'Natural', classico: 'Clássico' }[set.colorStyle] || 'Alegre')) + '.</b> A troca é imediata e fica salva nas configurações. Economia mantém o estilo escolhido sem pós-processamento.</p>' +
        '<h4>🌎 Pacotes de paisagens HD</h4><p class="muted small">24 ambientes em alta definição. Terrenos, árvores e casas combinam com a paisagem. Funciona sem internet.</p>' +
        '<select id="visual-pack" aria-label="Selecionar pacote de paisagem" style="width:100%;padding:11px;border:1px solid rgba(255,255,255,.15);border-radius:10px;background:#182b23;color:#fff;font:inherit">' +
        '<option value="original"' + (!set.visualPack ? ' selected' : '') + '>Original — textura clássica do jogo</option>' +
        (Store.native ? [] : Tex.packs).map(function (pack) { return '<option value="' + pack.id + '"' + (set.visualPack === pack.id ? ' selected' : '') + '>' + U.esc(pack.name) + '</option>'; }).join('') +
        '</select>' +
        (Store.native ? '<p class="muted small">Pacote compacto: sem texturas de paisagem HD/4K; Alta e Ultra só mudam geometria e efeitos 3D.</p>'
          : '<p class="muted small">Alta usa seis texturas WebP de 2.048 × 1.024; Ultra usa seis imagens 4K quando o pacote ultra estiver instalado (sem ele, usa a Alta).</p>') +
        '<p class="muted small">Mundo Renda v' + DATA.VERSION + ' · jogo offline. Seu progresso é salvo automaticamente.</p>';
    } else if (modalType === 'carregar') {
      title = '📂 Meus projetos';
      var l = Store.list();
      body = l.length ? '<div class="saves">' + l.map(function (e) {
        return '<div class="save" style="border-color:' + e.color + '"><span class="se">' + e.emoji + '</span><div class="sd"><b>' + U.esc(e.name) + '</b><small>Dia ' + e.day + ' · Nível ' + e.level + ' · ' + (e.mode === 'criativo' ? 'Criativo' : U.shortMoney(e.money)) + '</small></div>' +
          '<button class="btn" data-load="' + e.id + '">Abrir</button><button class="round danger" data-del="' + e.id + '">🗑</button></div>';
      }).join('') + '</div>' : '<p class="muted">Nenhum projeto salvo ainda.</p>';
    } else if (modalType === 'estudio' && s) {
      title = '✨ Estúdio de Prédios';
      body = studioHTML();
    } else if (modalType === 'ajuda') {
      title = '❔ Como jogar';
      body = helpHTML();
    } else if (modalType === 'editar' && s) {
      editSymbolCategory = DATA.PROJECT_SYMBOLS.filter(function (symbol) { return symbol.emoji === s.project.emoji; })[0];
      editSymbolCategory = editSymbolCategory ? editSymbolCategory.category : 'Natureza';
      title = '✏️ Identidade do projeto';
      body = '<label class="lbl">Nome</label><input id="ed-name" maxlength="28" value="' + U.esc(s.project.name) + '">' +
        '<label class="lbl">Símbolo</label>' + symbolPicker(editSymbolCategory, s.project.emoji) +
        '<label class="lbl">Cor</label><div class="grid-color" role="group" aria-label="Cores do projeto">' + colorPicker(s.project.color) + '</div>' +
        '<div class="wz-preview" id="ed-preview" style="--project-color:' + s.project.color + '">' +
        '<span class="wz-preview-icon" id="ed-preview-icon" data-emoji="' + U.esc(s.project.emoji) + '" role="img" aria-label="Símbolo escolhido: ' +
        U.esc(emojiLabel(s.project.emoji)) + '">' + symbolIcon(DATA.PROJECT_SYMBOLS.filter(function (symbol) { return symbol.emoji === s.project.emoji; })[0] || { label: '' }) +
        '</span><div class="wz-preview-copy"><small>IDENTIDADE DO PROJETO</small><b id="ed-preview-name">' +
        U.esc(s.project.name) + '</b></div><i class="wz-preview-swatch" aria-label="Cor selecionada"></i></div>' +
        '<button class="btn" id="ed-ok">Salvar</button>';
    }
    var mb = $('modal-body'), keep = mb._type === modalType ? mb.scrollTop : 0;
    $('modal-title').innerHTML = title;
    mb.innerHTML = body;
    mb.scrollTop = keep;
    mb._type = modalType;
    wireModal();
  }
  /* ---------------- Estúdio de Prédios ---------------- */
  var studio = { tab: 'novo', idea: '', ref: '', res: null, draft: null, busy: false, msg: '', io: '', cfgMsg: '' };
  function studioClearDraft() {
    if (studio.draft) { if (Game.ui.tool === studio.draft.id) setTool(null); Studio.dropDraft(studio.draft.id); }
    studio.draft = null;
  }
  function studioSet(res, msg) {
    studioClearDraft();
    studio.res = res && res.ok ? res : null;
    studio.msg = msg || (res && !res.ok ? 'Não consegui montar: ' + res.errors.map(U.esc).join('; ') : '');
    if (studio.res) studio.draft = Studio.draftItem(studio.res.p);
    studio.busy = false;
    if (modalType === 'estudio') renderModal();
  }
  function studioSummary(it) { return U.esc(itemInfo(it) || it.desc); }
  function studioHTML() {
    Studio.boot();
    // Versão Google Play: o app não tem permissão de internet, então a aba do provedor externo fica oculta no Android
    if (Store.native && studio.tab === 'ia') studio.tab = 'novo';
    var tabs = ['novo:✨ Novo', 'meus:🏘️ Meus prédios (' + Studio.list().length + '/' + Studio.MAX_CUSTOM + ')'];
    if (!Store.native) tabs.push('ia:🤖 Provedor de IA');
    var h = '<div class="row wrap">' + tabs.map(function (t) {
      var a = t.split(':'); return '<button class="btn' + (studio.tab === a[0] ? '' : ' ghost') + '" data-sttab="' + a[0] + '">' + a[1] + '</button>';
    }).join('') + '</div>';
    if (studio.tab === 'novo') {
      h += '<p class="muted small">Descreva o prédio com suas palavras. As regras do jogo montam uma proposta, ajustam custo e produção para o nível e mostram o resultado antes de você confirmar. Funciona offline.</p>' +
        '<textarea id="st-idea" maxlength="240" rows="3" placeholder="Ex.: queijaria grande com telhado vermelho e chaminé">' + U.esc(studio.idea) + '</textarea>' +
        '<div class="row wrap"><button class="btn" id="st-gen"' + (studio.busy ? ' disabled' : '') + '>Gerar (regras, offline)</button>' +
        (Studio.getConfig().hasKey ? '<button class="btn ghost" id="st-ai"' + (studio.busy ? ' disabled' : '') + '>Gerar com IA</button>' : '') +
        (studio.busy ? '<button class="btn ghost" id="st-cancel">Cancelar</button>' : '') + '</div>';
      if (studio.busy) h += '<p class="muted" role="status">⏳ Aguardando o provedor…</p>';
      if (studio.msg) h += '<p class="warnbox" role="status">' + studio.msg + '</p>';
      if (studio.res && studio.draft) {
        var it = studio.draft, r = studio.res, p = r.p, th = Sprites.thumb ? Sprites.thumb(it.id, 1) : null;
        h += '<div class="save" style="align-items:flex-start"><span class="se">' + (th ? '<img src="' + th + '" alt="Prévia 2D" width="84" height="84">' : p.icon) + '</span><div class="sd"><b>' + p.icon + ' ' + U.esc(p.name) + '</b>' +
          '<small>' + Studio.CATEGORIES[p.category].label + ' · nível ' + p.level + ' · ' + U.shortMoney(p.cost) + ' · manutenção ' + U.shortMoney(p.upkeep) + '/dia · 👷' + p.jobs + '</small>' +
          '<small>' + studioSummary(it) + '</small><small class="muted">Origem: ' + (r.source === 'ia' ? 'provedor de IA (validado pelo jogo)' : 'regras locais') + '</small></div></div>';
        if (r.notes && r.notes.length) h += '<p class="muted small"><b>Ajustes do jogo:</b> ' + r.notes.map(U.esc).join(' · ') + '</p>';
        if (r.warnings && r.warnings.length) h += '<p class="muted small">⚠️ ' + r.warnings.map(U.esc).join(' · ') + '</p>';
        h += '<label class="lbl">Ajustar por texto</label><input id="st-ref" maxlength="120" placeholder="Ex.: telhado azul, mais empregos, dois andares" value="' + U.esc(studio.ref) + '">' +
          '<div class="row wrap"><button class="btn ghost" id="st-refine">Ajustar</button><button class="btn ghost" id="st-prev">👁️ Prévia no mapa (2D/3D)</button>' +
          '<button class="btn" id="st-ok">✅ Confirmar e adicionar</button></div>';
      }
    } else if (studio.tab === 'meus') {
      var list = Studio.list();
      h += list.length ? list.map(function (it) {
        var th = Sprites.thumb ? Sprites.thumb(it.id, 1) : null;
        return '<div class="save"><span class="se">' + (th ? '<img src="' + th + '" alt="" width="56" height="56">' : it.icon) + '</span><div class="sd"><b>' + it.icon + ' ' + U.esc(it.name) + '</b><small>' + studioSummary(it) + ' · nível ' + it.lvl + ' · ' + U.shortMoney(it.cost) + '</small></div>' +
          '<button class="btn" data-stbuild="' + it.id + '">Construir</button><button class="round danger" data-strm="' + it.id + '" aria-label="Excluir">🗑</button></div>';
      }).join('') : '<p class="muted">Você ainda não criou prédios. Use a aba Novo.</p>';
      h += '<h4>Exportar / importar</h4><textarea id="st-io" rows="4" maxlength="60000" placeholder="JSON dos prédios">' + U.esc(studio.io) + '</textarea>' +
        '<div class="row wrap"><button class="btn ghost" id="st-exp">Exportar</button><button class="btn ghost" id="st-imp">Importar</button></div>' +
        (studio.cfgMsg ? '<p class="muted" role="status">' + studio.cfgMsg + '</p>' : '');
    } else {
      var c = Studio.getConfig();
      h += '<p class="muted small">Opcional. Você informa o endereço e a chave do seu provedor (formato compatível com chat/completions). Eles ficam guardados só neste aparelho, nunca vão no jogo nem em logs. Sem provedor, as regras locais continuam funcionando.</p>' +
        '<label class="lbl">Endereço (https://…)</label><input id="st-ep" maxlength="300" autocomplete="off" value="' + U.esc(c.endpoint) + '">' +
        '<label class="lbl">Chave ' + (c.hasKey ? '(salva)' : '') + '</label><input id="st-key" type="password" maxlength="300" autocomplete="off" placeholder="' + (c.hasKey ? '••••••••' : 'cole sua chave') + '">' +
        '<label class="lbl">Modelo (opcional)</label><input id="st-model" maxlength="80" value="' + U.esc(c.model) + '">' +
        '<label class="tog"><span>Autorizo o envio descrito abaixo</span><input type="checkbox" id="st-consent"' + (c.consent ? ' checked' : '') + '><i></i></label>' +
        '<p class="warnbox small">' + U.esc(Studio.consentText()) + '</p>' +
        '<div class="row wrap"><button class="btn" id="st-cfg">Salvar</button><button class="btn ghost" id="st-keyclr">Apagar chave</button></div>' +
        (studio.cfgMsg ? '<p class="muted" role="status">' + studio.cfgMsg + '</p>' : '');
    }
    return h;
  }
  function wireStudio() {
    var body = $('modal-body'), g = function (id) { return $(id); };
    Array.prototype.forEach.call(body.querySelectorAll('[data-sttab]'), function (b) { b.addEventListener('click', function () { Sfx.play('click'); studio.tab = b.dataset.sttab; studio.cfgMsg = ''; renderModal(); }); });
    if (g('st-idea')) g('st-idea').addEventListener('input', function () { studio.idea = this.value; });
    if (g('st-ref')) g('st-ref').addEventListener('input', function () { studio.ref = this.value; });
    if (g('st-gen')) g('st-gen').addEventListener('click', function () { Sfx.play('click'); studioSet(Studio.propose(studio.idea)); });
    if (g('st-ai')) g('st-ai').addEventListener('click', function () {
      Sfx.play('click');
      var idea = studio.idea, block = Studio.canAsk();
      if (block) { studioSet(Studio.propose(idea), 'IA indisponível (' + U.esc(block) + '). Usei as regras locais.'); return; }
      studio.busy = true; studio.msg = ''; renderModal();
      Studio.askProvider(idea).then(function (r) {
        if (modalType !== 'estudio' && !studio.busy) return;
        if (r.fallback) studioSet(Studio.propose(idea), 'IA indisponível (' + U.esc(r.reason) + '). Usei as regras locais.');
        else studioSet(r, 'Proposta recebida e validada pelo jogo.');
      });
    });
    if (g('st-cancel')) g('st-cancel').addEventListener('click', function () { Studio.cancel(); });
    if (g('st-refine')) g('st-refine').addEventListener('click', function () {
      Sfx.play('click');
      var r = Studio.refine(studio.res.p, studio.ref);
      r.source = studio.res.source; studio.ref = '';
      if (r.ok) studioSet(r); else { studio.msg = r.errors.map(U.esc).join('; '); renderModal(); }
    });
    if (g('st-prev')) g('st-prev').addEventListener('click', function () { Sfx.play('click'); var id = studio.draft.id; closeModal(); setTool(id); toast('Prévia: mova o cursor/toque no mapa para ver se cabe. Confirme no Estúdio para construir.', ''); });
    if (g('st-ok')) g('st-ok').addEventListener('click', function () {
      var r = Studio.commit(studio.res.p);
      if (!r.ok) { studio.msg = r.errors.map(U.esc).join('; '); renderModal(); return; }
      Sfx.play('coin'); studioClearDraft(); studio.res = null; studio.idea = ''; studio.msg = ''; studio.tab = 'meus';
      toast('✨ Prédio adicionado em Meus prédios' + (r.dup ? ' (já existia)' : ''), 'good');
      refreshPalette(); renderModal();
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-stbuild]'), function (b) {
      b.addEventListener('click', function () { var id = b.dataset.stbuild, it = I[id]; if (!World.unlocked(it)) { toast('🔒 Desbloqueia no nível ' + it.lvl, 'bad'); return; } studioClearDraft(); closeModal(); setCategory('meus'); setTool(id); });
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-strm]'), function (b) {
      b.addEventListener('click', function () { var r = Studio.remove(b.dataset.strm); if (!r.ok) toast(r.reason, 'bad'); else { Sfx.play('click'); refreshPalette(); } renderModal(); });
    });
    if (g('st-exp')) g('st-exp').addEventListener('click', function () { studio.io = JSON.stringify({ app: 'mundo-renda-studio', schema: Studio.SCHEMA, buildings: Studio.exportAll() }, null, 1); studio.cfgMsg = 'Copie o JSON acima.'; renderModal(); });
    if (g('st-imp')) g('st-imp').addEventListener('click', function () {
      var txt = g('st-io').value, data = null;
      studio.io = txt;
      if (txt.length > 60000) { studio.cfgMsg = 'JSON grande demais.'; renderModal(); return; }
      try { data = JSON.parse(txt); } catch (e) { studio.cfgMsg = 'JSON inválido.'; renderModal(); return; }
      var list = Array.isArray(data) ? data : data && Array.isArray(data.buildings) ? data.buildings : [];
      var res = Studio.importList(list);
      studio.cfgMsg = res.added + ' importado(s), ' + res.rejected + ' rejeitado(s) pela validação.';
      refreshPalette(); renderModal();
    });
    if (g('st-cfg')) g('st-cfg').addEventListener('click', function () {
      Studio.setConfig({ endpoint: g('st-ep').value, key: g('st-key').value, model: g('st-model').value, consent: g('st-consent').checked });
      studio.cfgMsg = 'Configuração salva neste aparelho.'; renderModal();
    });
    if (g('st-keyclr')) g('st-keyclr').addEventListener('click', function () { Studio.setConfig({ clearKey: true, consent: false }); studio.cfgMsg = 'Chave apagada.'; renderModal(); });
  }
  function refreshPalette() { if (curCat === 'meus' && !$('palette').classList.contains('hidden')) renderPalette('meus'); }

  function stat(l, v, cls) { return '<div class="stat ' + (cls || '') + '"><small>' + l + '</small><b>' + v + '</b></div>'; }
  function tog(key, label, on) { return '<label class="tog"><span>' + label + '</span><input type="checkbox" data-set="' + key + '"' + (on ? ' checked' : '') + '><i></i></label>'; }

  function wireModal() {
    var s = Game.s, body = $('modal-body');
    if (modalType === 'estudio') wireStudio();
    if ($('chart')) drawChart($('chart'));
    if ($('btn-loan')) $('btn-loan').addEventListener('click', function () { if (Sim.takeLoan(s)) { Sfx.play('coin'); toast('💳 Microcrédito de R$ 3.000 liberado!', 'good'); renderModal(); refreshHUD(true); } });
    if ($('btn-edit')) $('btn-edit').addEventListener('click', function () { openModal('editar'); });
    bind(body, '[data-pol]', function (b) {
      if (!s || s.level < DATA.POLICY_LEVEL) return;
      var kv = b.dataset.pol.split(':');
      s.policy = s.policy || {}; s.policy[kv[0]] = kv[1];
      Sim.refresh(s); renderModal(); refreshHUD(true);
      toast(DATA.POLICIES[kv[0]][kv[1]].icon + ' ' + DATA.POLICIES[kv[0]][kv[1]].name + ': ' + DATA.POLICIES[kv[0]][kv[1]].desc, 'good', 4500);
    });
    if ($('btn-share')) $('btn-share').addEventListener('click', share);
    if ($('btn-research-tree')) $('btn-research-tree').addEventListener('click', function () { openModal('pesquisa'); });
    if ($('m-save')) $('m-save').addEventListener('click', function () { Game.save(true); });
    if ($('m-load')) $('m-load').addEventListener('click', function () { Game.save(); openModal('carregar'); });
    if ($('m-help')) $('m-help').addEventListener('click', function () { openModal('ajuda'); });
    if ($('m-home')) $('m-home').addEventListener('click', function () { Game.save(); Game.toTitle(); });
    if ($('m-missions')) $('m-missions').addEventListener('click', function () { openModal('missoes'); });
    if ($('m-go')) $('m-go').addEventListener('click', function () { closeModal(); missionGo(true); });
    if ($('b-go')) $('b-go').addEventListener('click', function () {
      var bl = DATA.BRANCH_MISSIONS[s.project.branch], bm = bl && bl[s.bmission || 0];
      closeModal();
      if (bm) goTo(bm.go);
    });
    if ($('night-mode')) $('night-mode').addEventListener('change', function () { Game.setSetting('night', this.value); });
    Array.prototype.forEach.call(body.querySelectorAll('[data-set]'), function (cb) {
      cb.addEventListener('change', function () { Game.setSetting(cb.dataset.set, cb.dataset.set === 'quality' ? (cb.checked ? 'alta' : 'baixa') : cb.checked); });
    });
    if ($('quality-mode')) $('quality-mode').addEventListener('change', function () {
      var select = this;
      Game.setSetting('quality', select.value, function (ok, error) {
        if (ok) return;
        select.value = Game.settings.quality;
        toast(error || 'Não foi possível alterar a qualidade gráfica.', 'bad', 5000);
      });
    });
    if ($('color-style')) $('color-style').addEventListener('change', function () {
      var select = this;
      Game.setSetting('colorStyle', select.value, function (ok, error) {
        if (ok) return;
        select.value = Game.settings.colorStyle || 'alegre';
        toast(error || 'Não foi possível alterar o estilo de cor.', 'bad', 5000);
      });
    });
    if ($('visual-pack')) $('visual-pack').addEventListener('change', function () {
      var select = this, choice = select.value, previous = Game.settings.visualPack || 'original';
      select.disabled = true;
      toast('🎨 Carregando seis texturas em alta definição…', '', 10000);
      Game.setSetting('visualPack', choice, function (ok, error) {
        if (!ok) {
          toast(error || 'Não foi possível carregar as novas texturas.', 'bad', 5000);
          select.disabled = false; select.value = previous;
          return;
        }
        toast('✅ Paisagem atualizada!', 'good', 2500);
        renderModal();
      });
    });
    bind(body, '[data-load]', function (b) { closeModal(); Game.load(b.dataset.load); });
    bind(body, '[data-del]', function (b) {
      confirmDlg('Apagar projeto?', 'Isso não pode ser desfeito.', 'Apagar', function () {
        if (Game.s && Game.s.id === b.dataset.del) { toast('Esse projeto está aberto agora.', 'bad'); return; }
        Store.deleteGame(b.dataset.del); renderModal(); if (!Game.s) showTitle();
      });
    });
    bind(body, '[data-research]', function (b) {
      var result = Game.startResearch(b.dataset.research);
      if (!result.ok) { toast(result.reason || 'Não foi possível iniciar a pesquisa.', 'bad', 4000); return; }
      if (result.completed) toast('🔬 Pesquisa aplicada: <b>' + U.esc(result.completed.name) + '</b> · benefícios permanentes ativados!', 'good', 4000);
      else toast('🧪 Pesquisa iniciada. O conhecimento e o progresso ficam salvos no projeto.', 'good', 3000);
      renderModal();
      refreshHUD(true);
    });
    bind(body, '[data-research-pause]', function () {
      Game.pauseResearch();
      toast('⏸️ Pesquisa pausada. O progresso foi guardado.', '', 2500);
      renderModal();
      refreshHUD(true);
    });
    if (modalType === 'editar') {
      var tmp = { emoji: s.project.emoji, color: s.project.color };
      function wireEditPicker() {
        var picker = body.querySelector('.symbol-picker');
        bind(picker, '[data-symbol-category]', function (b) {
          editSymbolCategory = b.dataset.symbolCategory;
          picker.outerHTML = symbolPicker(editSymbolCategory, tmp.emoji);
          wireEditPicker();
        });
        bind(picker, '[data-emo]', function (b) {
          tmp.emoji = b.dataset.emo;
          var symbol = DATA.PROJECT_SYMBOLS.filter(function (item) { return item.emoji === tmp.emoji; })[0];
          if (symbol) editSymbolCategory = symbol.category;
          picker.outerHTML = symbolPicker(editSymbolCategory, tmp.emoji);
          var previewSymbol = $('ed-preview-icon');
          previewSymbol.setAttribute('data-emoji', tmp.emoji);
          previewSymbol.setAttribute('aria-label', 'Símbolo escolhido: ' + emojiLabel(tmp.emoji));
          previewSymbol.innerHTML = symbolIcon(symbol || { label: '' });
          wireEditPicker();
        });
      }
      wireEditPicker();
      $('ed-name').addEventListener('input', function () {
        $('ed-preview-name').textContent = this.value || 'Meu Projeto';
      });
      bind(body, '[data-col]', function (b) {
        tmp.color = b.dataset.col;
        Array.prototype.forEach.call(body.querySelectorAll('[data-col]'), function (x) {
          var selected = x === b;
          x.classList.toggle('on', selected);
          x.setAttribute('aria-pressed', selected);
        });
        $('ed-preview').style.setProperty('--project-color', tmp.color);
      });
      $('ed-ok').addEventListener('click', function () {
        var nm = $('ed-name').value.trim();
        if (nm) s.project.name = nm;
        s.project.emoji = tmp.emoji; s.project.color = tmp.color;
        Game.applyBrand(); World.touch(); refreshHUD(true); closeModal(); toast('✏️ Projeto atualizado!', 'good');
      });
    }
  }

  function drawChart(cv) {
    var s = Game.s, hst = s.history.slice(-30);
    var wd = cv.clientWidth || 300, ht = cv.clientHeight || 140, d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = wd * d; cv.height = ht * d;
    var g = cv.getContext('2d'); g.scale(d, d);
    g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(0, 0, wd, ht);
    if (hst.length < 2) { g.fillStyle = '#9fb8ab'; g.font = '12px sans-serif, MREmoji'; g.textAlign = 'center'; g.fillText('Os dados aparecem depois de alguns dias.', wd / 2, ht / 2); return; }
    var max = 1, min = 0;
    hst.forEach(function (h) { max = Math.max(max, h.rev, h.wag); min = Math.min(min, h.pro); });
    var pad = 6, sy = (ht - pad * 2) / (max - min), y0 = ht - pad + min * sy, bw = (wd - pad * 2) / hst.length;
    g.strokeStyle = 'rgba(255,255,255,0.2)'; g.beginPath(); g.moveTo(0, y0); g.lineTo(wd, y0); g.stroke();
    hst.forEach(function (h, n) { g.fillStyle = 'rgba(60,207,122,0.55)'; g.fillRect(pad + n * bw + 1, y0 - h.rev * sy, Math.max(1, bw - 2), h.rev * sy); });
    function line(key, col) {
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
      hst.forEach(function (h, n) { var x = pad + n * bw + bw / 2, y = y0 - h[key] * sy; if (n) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    line('wag', '#ffc94a'); line('pro', '#6ab8ff');
  }

  function share() {
    var s = Game.s, st = s.stats;
    var txt = s.project.emoji + ' ' + s.project.name + ' — Mundo Renda\n' +
      'Dia ' + s.day + ' · Nível ' + s.level + ' (' + DATA.LEVEL_NAMES[s.level - 1] + ')\n' +
      '👷 ' + (Sim.report() ? Sim.report().employed : 0) + ' pessoas trabalhando\n' +
      '🤝 ' + U.money(st.totalWages) + ' de renda distribuída\n' +
      '😊 Bem-estar ' + Math.round(st.well) + '%';
    try {
      if (window.AndroidBridge && window.AndroidBridge.share) { window.AndroidBridge.share(txt); return; }
      if (navigator.share) { navigator.share({ text: txt }); return; }
    } catch (e) { /* ignora */ }
    toast('Resumo copiado para mostrar a quem quiser!', 'good');
    try { navigator.clipboard.writeText(txt); } catch (e2) { /* ignora */ }
  }

  function helpHTML() {
    return '<div class="help">' +
      '<h4>🎯 Objetivo</h4><p>Criar um projeto de geração de trabalho e renda do seu jeito: gerar empregos, distribuir renda para a comunidade e manter as pessoas felizes, construindo livremente num mundo aberto.</p>' +
      '<h4>🖐️ Controles</h4><ul><li><b>Mover o mapa:</b> arraste com um dedo (modo Selecionar) ou com dois dedos.</li><li><b>Zoom:</b> pinça com dois dedos ou botões ＋/－.</li>' +
      '<li><b>Vista 3D:</b> toque em 3D no topo; arraste para mover, pince para aproximar e use ↶/↷ para girar (Q/E no teclado).</li>' +
      '<li><b>Construir:</b> escolha uma categoria na barra de baixo, toque num item e depois no mapa.</li><li><b>Estradas:</b> arraste o dedo para traçar. Sobre a água viram pontes.</li>' +
      '<li><b>Árvores, flores e terreno:</b> arraste para pintar.</li><li><b>Detalhes:</b> no modo 👆 Selecionar, toque numa construção para melhorar, mover ou demolir.</li>' +
      '<li><b>↩️ Desfazer</b> devolve o dinheiro. <b>🚶 Passear</b> deixa você caminhar pela comunidade.</li><li>Use o minimapa para ir rápido a qualquer lugar.</li></ul>' +
      '<h4>🏷️ Sinais no mapa</h4><ul><li>🛣️ <b>sem estrada</b>: a construção não está ligada ao Centro.</li><li>⛔ <b>falta insumo</b>: o beneficiamento não tem matéria-prima.</li>' +
      '<li>📦 no Centro: <b>estoque cheio</b> ou produtos estragando. 👷 no Centro: <b>faltam trabalhadores</b> (toque no 👷 do topo).</li>' +
      '<li>Losangos verdes: <b>lotes livres ligados à estrada</b> para a construção escolhida. 📍 (ou C) centraliza o mapa no projeto.</li>' +
      '<li>De vez em quando surge uma <b>decisão</b> no topo da tela; se ninguém escolher até o fim do dia seguinte, vale a opção padrão.</li></ul>' +
      '<h4>⚙️ Como funciona</h4><ul><li>Tudo precisa estar <b>ao lado de uma estrada ligada ao Centro Comunitário</b>.</li>' +
      '<li><b>Casas</b> trazem moradores; parte deles trabalha (<b>creches</b> aumentam essa parte).</li>' +
      '<li><b>Produção</b> gera produtos que vão para o estoque. <b>Beneficiamento</b> (cozinha, padaria, triagem, doces) transforma produtos em itens mais valiosos.</li>' +
      '<li><b>Pontos de venda</b> (feira, loja, entregas) transformam estoque em dinheiro. O Centro também vende um pouco.</li>' +
      '<li>Cada dia: <b>lucro = vendas + rendas − salários − manutenção</b>. Todo salário pago é <b>renda distribuída</b> para a comunidade.</li>' +
      '<li><b>Bem-estar</b> sobe com decoração perto das casas, emprego e serviços (saúde, escola, creche). Ele melhora os preços e atrai moradores.</li>' +
      '<li>Empregos e vendas geram <b>pontos de impacto</b>, que sobem seu nível e liberam novas construções.</li></ul>' +
      '<h4>💡 Dicas</h4><ul>' + DATA.TIPS.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>';
  }

  /* ---------------- Diálogos e avisos ---------------- */
  function confirmDlg(title, text, ok, cb) {
    $('dlg-title').textContent = title;
    $('dlg-text').textContent = text;
    $('dlg-ok').textContent = ok || 'OK';
    dialogCb = cb;
    $('dialog').classList.remove('hidden');
  }
  function closeDialog(yes) {
    $('dialog').classList.add('hidden');
    var cb = dialogCb; dialogCb = null;
    if (yes && cb) cb();
  }
  function toast(msg, type, ms) {
    var t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.innerHTML = msg;
    var box = $('toasts');
    box.appendChild(t);
    while (box.children.length > 2) box.removeChild(box.firstChild);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 400); }, ms || 2600);
  }

  // botão "voltar" do Android: fecha a camada de cima; retorna true se tratou
  function back() {
    if (!$('dialog').classList.contains('hidden')) { closeDialog(false); return true; }
    if (!$('modal').classList.contains('hidden')) { closeModal(); return true; }
    if (!$('wizard').classList.contains('hidden')) { if (wz && wz.step) { wz.step--; renderWizard(); } else showTitle(); return true; }
    if (Game.walk) { Game.setWalk(false); return true; }
    if (!$('card').classList.contains('hidden')) { closeBuilding(); return true; }
    if (Game.ui && (Game.ui.tool || Game.ui.moving >= 0)) { Game.ui.moving = -1; setTool(null); return true; }
    if (Game.s) { confirmDlg('Sair do jogo?', 'Seu projeto será salvo.', 'Sair', function () { Game.save(); Game.exitApp(); }); return true; }
    confirmDlg('Sair do jogo?', '', 'Sair', function () { Game.exitApp(); });
    return true;
  }

  /* ---------------- Passeio ---------------- */
  function initJoystick() {
    var joy = $('joy'), knob = $('joy-knob'), active = null;
    function upd(e) {
      var r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = e.clientX - cx, dy = e.clientY - cy, m = Math.sqrt(dx * dx + dy * dy), max = r.width / 2 - 10;
      if (m > max) { dx = dx / m * max; dy = dy / m * max; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      Game.walkVec.x = dx / max; Game.walkVec.y = dy / max;
    }
    var end = function (e) { if (e && active !== null && e.pointerId !== active) return; active = null; knob.style.transform = ''; Game.walkVec.x = 0; Game.walkVec.y = 0; };
    U.pointer(joy, {
      down: function (e) { e.preventDefault(); active = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch (er) { /* ignora */ } upd(e); },
      move: function (e) { if (active === e.pointerId) upd(e); },
      up: end, cancel: end
    });
  }
  function showWalk(on) {
    $('walk').classList.toggle('hidden', !on);
    $('bottom').classList.toggle('hidden', on);
    $('side').classList.toggle('hidden', on);
    $('mission').classList.toggle('dim', on);
    if (on) { setTool(null); closeBuilding(); }
  }
  function walkInfo(html) { var el = $('walk-info'); if (el._h !== html) { el._h = html; el.innerHTML = html; el.classList.toggle('hidden', !html); } }

  return {
    init: init, showTitle: showTitle, showHUD: showHUD, setCategory: setCategory, setTool: setTool, setHintExtra: setHintExtra,
    openBuilding: openBuilding, closeBuilding: closeBuilding, renderCard: renderCard, refreshHUD: refreshHUD, openModal: openModal,
    closeModal: closeModal, toast: toast, confirm: confirmDlg, back: back, showWalk: showWalk, walkInfo: walkInfo,
    missionGo: missionGo, jobsInfo: jobsInfo, lossText: lossText, diagnose: diagnose, showDecision: showDecision, dawn: dawn,
    refreshPalette: function () { if (curCat && curCat !== 'info' && curCat !== 'demolir' && !$('palette').classList.contains('hidden')) renderPalette(curCat); },
    cardOpen: function () { return cardK; }
  };
})();
