/* Mundo Renda - estado do jogo, laço principal, salvar/carregar, passeio e integração com o Android */
'use strict';

var Game = (function () {
  var G = {
    s: null,
    ui: { tool: null, hover: -1, hoverOk: false, linePath: [], selected: -1, moving: -1 },
    settings: { sv: 2, sound: true, music: true, ambience: true, vibrate: true, daynight: true, alerts: true, grid: true, quality: 'alta', badges: true, weather: true, view3d: false, colorStyle: 'alegre', night: 'suave', fastNight: true, dawnCard: true, pauseOnAlert: false },
    walk: false, walkVec: { x: 0, y: 0 }
  };
  var perfT = 0, perfN = 0, perfSkip = 2;
  var last = 0, saveTimer = 0, titleBase = null, titleT = 0, hero = null, chatT = 0, dirtySave = false, errors = 0;

  function boot() {
    var st = Store.getJSON('mr_settings', null);
    // configurações da v1: 'music' era a música sintetizada (desligada por padrão); a trilha nova começa ligada
    if (st && !st.sv) { delete st.music; st.sv = 2; Store.setJSON('mr_settings', st); }
    if (st) for (var k in st) G.settings[k] = st[k];
    if (G.settings.colorStyle !== 'alegre' && G.settings.colorStyle !== 'natural' &&
      G.settings.colorStyle !== 'classico') G.settings.colorStyle = 'alegre';
    var cv = U.el('game');
    Render.init(cv);
    Input.init(cv);
    UI.init();
    bindViewButtons();
    if (G.settings.view3d && !Render.set3D(true)) {
      onGraphicsFailure(World3D.failureReason());
    }
    refreshViewButtons();
    if (G.settings.visualPack && G.settings.visualPack !== 'original') {
      Tex.setPack(G.settings.visualPack, function (ok, error) {
        if (!ok) {
          G.settings.visualPack = '';
          Store.setJSON('mr_settings', G.settings);
          UI.toast(error || 'Não foi possível restaurar a paisagem visual.', 'bad', 6000);
        }
      });
    }
    window.addEventListener('resize', function () { Render.resize(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) save(); else perfSkip = 1; });
    window.onAndroidBack = function () { return UI.back(); };
    window.onAppPause = function () { save(); Music.setHidden(true); };
    window.onAppResume = function () { perfSkip = 1; Music.setHidden(false); };
    Music.init();
    U.el('walk-info').addEventListener('click', function () { if (G.walkTarget >= 0) UI.openBuilding(G.walkTarget); });
    startTitle();
    requestAnimationFrame(loop);
    // fonte de emojis embutida: o canvas não redesenha sozinho quando ela chega, então limpa os caches das placas
    if (document.fonts && document.fonts.load) {
      document.fonts.load('16px MREmoji', '🥬🏪').then(function () { Sprites.clearCache(); if (UI.refreshPalette) UI.refreshPalette(); }, function () { /* segue com os emojis do sistema */ });
    }
    var ld = U.el('loading');
    ld.classList.add('out');
    setTimeout(function () { ld.style.display = 'none'; }, 600);
  }

  window.addEventListener('error', function (e) {
    if (errors++ < 3 && typeof UI !== 'undefined') UI.toast('⚠️ ' + U.esc(String(e.message || e)), 'bad', 5000);
  });

  function refreshViewButtons() {
    var active = World3D.enabled(), gameButton = U.el('view-mode'), titleButton = U.el('view-mode-title');
    gameButton.textContent = active ? '▦ 2D' : '🌐 3D';
    gameButton.classList.toggle('active', active);
    gameButton.setAttribute('aria-label', active ? 'Voltar para a visualização 2D' : 'Ativar visualização 3D');
    titleButton.innerHTML = active ? '<span class="bi">▦</span><span class="bt">Voltar ao mapa 2D</span>' : '<span class="bi">🌐</span><span class="bt">Ativar mapa 3D</span>';
    titleButton.classList.toggle('active', active);
  }
  function onGraphicsFailure(reason) {
    G.settings.view3d = false;
    Store.setJSON('mr_settings', G.settings);
    refreshViewButtons();
    var detail = reason ? ' (' + U.esc(String(reason).slice(0, 220)) + ')' : '';
    UI.toast('Não foi possível iniciar o mapa 3D' + detail + '. O mapa 2D continua disponível.', 'bad', 8000);
  }
  G.onGraphicsFailure = onGraphicsFailure;
  function bindViewButtons() {
    [U.el('view-mode'), U.el('view-mode-title')].forEach(function (button) {
      button.addEventListener('click', function () {
        var on = !World3D.enabled();
        if (!Render.set3D(on)) {
          onGraphicsFailure(World3D.failureReason());
          return;
        }
        Game.setSetting('view3d', on);
        refreshViewButtons();
        UI.toast(on ? '🌐 Modo 3D alinhado ao mapa 2D. Arraste para mover e use dois dedos para aproximar.' : '▦ Mapa 2D ativado.', 'good', 4000);
      });
    });
    refreshViewButtons();
  }

  function startTitle() {
    G.s = null; G.walk = false; hero = null; Render.setHero(null);
    G.walkVec.x = G.walkVec.y = 0;
    UI.showWalk(false);
    G.ui.tool = null; G.ui.selected = -1; G.ui.moving = -1;
    Sprites.setBrand('#2e86de'); Sprites.clearCache();
    var c = World.buildDemo(Math.floor(Math.random() * 9999));
    Render.resetWalkers();
    Render.centerOn(c.i, c.j, 1.25);
    titleBase = { x: Render.cam.x, y: Render.cam.y };
    UI.showTitle();
  }

  function newState(o) {
    return {
      v: 1, id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      project: { name: o.name, emoji: o.emoji, color: o.color, branch: o.branch, branchName: o.branchName },
      mode: o.mode, seed: o.seed, preset: o.preset, day: 1, t: 0.3, money: o.mode === 'criativo' ? 0 : DATA.START_MONEY,
      pop: 0, level: 1, pts: 0, stock: {}, mission: 0, missionsDone: [], missionDoneDay: 0, missionDoneCount: 0,
      stats: { revenue: 0, wages: 0, upkeep: 0, profit: 0, totalWages: 0, totalRevenue: 0, well: 50, lost: 0, sold: {}, produced: {}, bestProfit: 0, bestRevenue: 0 },
      history: [], events: [], nextEvent: 12, lastEvent: null, loan: null, speed: 1, created: Date.now()
    };
  }

  function newGame(o) {
    var s = newState(o);
    G.s = s;
    World.generate(s.seed, s.preset);
    applyBrand(); Sprites.clearCache(); Render.resetWalkers();
    var c = World.findLand(World.w.W / 2 | 0, World.w.H / 2 | 0);
    Render.centerOn(c.i, c.j, 1.2);
    Sim.refresh(s);
    UI.showHUD();
    UI.setTool('hq');
    UI.toast('🏛️ Toque num lugar livre do mapa para fundar o <b>Centro Comunitário</b>. As ⭐ marcam bons lugares: terra livre em volta e água por perto.', 'good', 7000);
    save();
  }

  function onHQ() {
    UI.toast('🎉 ' + U.esc(G.s.project.name) + ' foi fundado! Agora abra estradas a partir do Centro.', 'good', 5000);
    checkMissions();
    UI.setCategory('vias');
    UI.setTool('estrada');
  }

  function applyBrand() {
    if (!G.s) return;
    Sprites.setBrand(G.s.project.color);
    Sprites.clearCache();
    document.documentElement.style.setProperty('--brand', G.s.project.color);
  }

  function onMapChanged() {
    var s = G.s;
    if (!s) return;
    Sim.refresh(s);
    checkMissions();
    UI.refreshHUD(true);
    UI.refreshPalette();
    if (UI.cardOpen() >= 0) UI.renderCard();
    dirtySave = true;
  }

  // v1.5.0: missões fora de ordem. A missão atual completa na hora; no fim do dia,
  // metas já atingidas também contam, no máximo 2 por dia para não virar cascata.
  // quiet: o dia acabou de subir de nível (que já tem confete e som), então só o aviso.
  function checkMissions(quiet, endOfDay) {
    var s = G.s;
    if (!s) return;
    if (!Array.isArray(s.missionsDone)) DATA.migrateMissions(s);
    var done = s.missionsDone, titles = [], sum = 0, added = 0, oldMission = s.mission;
    if (s.missionDoneDay !== s.day) { s.missionDoneDay = s.day; s.missionDoneCount = 0; }
    var maxNew = endOfDay ? 2 : 1;
    for (var n = 0; n < DATA.MISSIONS.length && added < maxNew; n++) {
      if (s.missionDoneCount >= 2) break;
      var m = DATA.MISSIONS[n];
      if (done.indexOf(m.id) >= 0) continue;
      if (!endOfDay && n !== oldMission) continue;
      var goal = DATA.missionGoal(s, m);
      if (Sim.missionStat(s, m.stat) < goal) continue;
      done.push(m.id);
      s.missionDoneCount++;
      if (n === oldMission) s.missionDay = s.day;
      if (s.mode !== 'criativo' && m.reward) { s.money += m.reward; sum += m.reward; }
      titles.push(m.title);
      added++;
    }
    var idx = DATA.nextMissionIndex(done);
    s.mission = idx;
    if (idx !== oldMission) s.missionDay = s.day;
    // v1.3: trilha paralela da vertente (a partir do nível 3)
    var bl = s && DATA.BRANCH_MISSIONS[s.project.branch];
    if (bl && s.level >= DATA.POLICY_LEVEL) {
      s.bmission = s.bmission || 0;
      var guard = 0;
      while (guard++ < 10) {
        var bm = bl[s.bmission];
        if (!bm || Sim.missionStat(s, bm.stat) < bm.goal) break;
        s.bmission++;
        if (s.mode !== 'criativo' && bm.reward) { s.money += bm.reward; sum += bm.reward; }
        titles.push('🧭 ' + bm.title);
      }
    }
    if (!titles.length) return;
    // várias missões de uma vez: um aviso, um confete e um som
    UI.toast('🎯 ' + (titles.length > 1 ? 'Missões cumpridas: ' : 'Missão cumprida: ') + '<b>' + titles.join(', ') + '</b>' + (sum ? ' · +' + U.money(sum) : ''), 'good', 3500 + 600 * (titles.length - 1));
    if (!quiet) {
      if (typeof Fx !== 'undefined') Fx.confetti();
      Sfx.play('mission');
    }
  }

  function endDay() {
    var s = G.s, res = Sim.endDay(s);
    Render.dayFloats(res.report);
    if (res.leveled) {
      var news = DATA.ITEMS.filter(function (it) { return it.lvl === s.level && it.cat !== 'none'; }).map(function (it) { return it.icon; }).join(' ');
      UI.toast('⭐ Nível ' + s.level + ': <b>' + DATA.LEVEL_NAMES[s.level - 1] + '</b>!' + (news && s.mode !== 'criativo' ? ' Novidades: ' + news : '') +
        (s.level === DATA.POLICY_LEVEL ? ' · Liberados: <b>gestão de preço e salário</b> (painel do projeto) e <b>missões da vertente</b> (🎯).' : ''), 'good', 7000);
      Sfx.play('level');
      if (typeof Fx !== 'undefined') Fx.confetti();
      UI.refreshPalette();
    }
    if (res.autoDecision) { UI.toast('⏱️ ' + res.autoDecision.d.icon + ' Sem escolha a tempo: ' + res.autoDecision.o.result, 'event', 6000); UI.showDecision(); }
    if (res.event && res.event.decision) {
      UI.showDecision();
      Sfx.play('event');
      if (G.settings.pauseOnAlert && s.speed > 0) { pausedSpeed = s.speed; setSpeed(0); }
    } else if (res.event) {
      UI.toast(res.event.icon + ' ' + res.event.text, 'event', 6000);
      Sfx.play('event');
    } else if (res.report.profit > 0) Sfx.play('coin');
    if (!(res.event && res.event.decision)) UI.dawn(res.report);
    if (s.mode !== 'criativo' && s.money < 0 && s.day % 3 === 0) {
      UI.toast('💸 O caixa está negativo! Pegue microcrédito no painel do projeto ou reduza custos.', 'bad', 5000);
    }
    checkMissions(res.leveled, true);
    dayAlerts(s, res.report);
    if (s.mode !== 'criativo' && res.report.researchRate > 0 && !(Sim.researchState(s).active) && s.day % 3 === 0) {
      UI.toast('🔬 Há conhecimento parado: escolha uma pesquisa no painel do projeto.', 'event', 5000);
    }
    UI.refreshHUD(true);
    if (s.day % 2 === 0) save();
  }

  // v1.1: a madrugada (21h–5h) passa 3× mais rápido; a simulação é a mesma (só roda no fim do dia)
  // v1.2: retoma a velocidade quando a decisão que pausou o jogo é tomada
  var pausedSpeed = 0;
  function onDecision() {
    if (pausedSpeed && G.s && G.s.speed === 0) setSpeed(pausedSpeed);
    pausedSpeed = 0;
  }

  // v1.2: ?debug=1 mostra quadros por segundo, tempo de quadro (média e p95) e objetos no mapa
  var dbg = /[?&]debug=1/.test(location.search) ? { el: null, t: 0, d: [] } : null;
  function debugTick(dt) {
    if (!dbg) return;
    if (!dbg.el) { dbg.el = document.createElement('div'); dbg.el.id = 'dbg'; document.body.appendChild(dbg.el); }
    dbg.d.push(dt * 1000); if (dbg.d.length > 240) dbg.d.shift();
    dbg.t += dt;
    if (dbg.t < 0.5) return;
    dbg.t = 0;
    var a = dbg.d.slice().sort(function (x, y) { return x - y; }), avg = a.reduce(function (x, y) { return x + y; }, 0) / a.length;
    var objs = 0, ob = World.w.obj; for (var k = 0; k < ob.length; k++) if (ob[k]) objs++;
    dbg.el.textContent = Math.round(1000 / avg) + ' fps · ' + avg.toFixed(1) + ' ms (p95 ' + a[Math.floor(a.length * 0.95)].toFixed(1) + ') · ' + objs + ' objetos · ' +
      (G.settings.quality || 'alta') + (G.settings.view3d ? ' · 3D' : ' · 2D');
  }

  function nightRush(t) {
    if (!G.settings.daynight || G.settings.fastNight === false) return 1;
    var h = (t % 1) * 24;
    return h >= 21 || h < 5 ? 3 : 1;
  }

  // v1.1: avisa no mesmo dia quando produtos estragam e quando o projeto empaca na missão com prejuízo
  function dayAlerts(s, r) {
    if (s.mode === 'criativo' || !r) return;
    var lostNow = r.lost > 0.5;
    if (lostNow) {
      s.lostDays = (s.lostDays || 0) + 1;
      if (s.lostDays === 1 || s.lostDays % 4 === 0) UI.toast(UI.lossText(r), 'bad', 7000);
      if (s.lostDays === 1 && G.settings.pauseOnAlert && s.speed > 0) { pausedSpeed = s.speed; setSpeed(0); }
    } else s.lostDays = 0;
    if (s.missionDay == null) s.missionDay = s.day;
    var since = s.day - s.missionDay;
    if (DATA.MISSIONS[s.mission] && r.profit < 0 && since >= 2 && since % 3 === 2 && !(lostNow && s.lostDays === 1)) {
      var why = UI.diagnose(r);
      if (why) UI.toast('🧭 ' + why + ' <b>Toque na missão</b> para ir direto.', 'event', 7000);
    }
  }

  function loop(t) {
    var dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016);
    last = t;
    var s = G.s;
    if (s) {
      if (s.speed > 0 && World.w.hq >= 0) {
        s.t += dt * s.speed / DATA.DAY_SEC * nightRush(s.t);
        if (s.t >= 1) { s.t -= 1; endDay(); }
      }
      if (G.walk) updateHero(dt);
      saveTimer += dt;
      if (saveTimer > (dirtySave ? 6 : 30)) { saveTimer = 0; save(); }
    } else if (titleBase) {
      titleT += dt;
      Render.cam.x = titleBase.x + Math.sin(titleT * 0.06) * 260;
      Render.cam.y = titleBase.y + Math.sin(titleT * 0.045) * 120;
    }
    Render.draw(dt);
    debugTick(dt);
    Music.update(dt);
    if (s) UI.refreshHUD();
    // monitora o FPS a cada 4 s (ignora as primeiras janelas)
    perfT += dt; perfN++;
    if (perfT >= 4) {
      if (perfSkip > 0) perfSkip--;
      else if (perfN / perfT < 34) Render.downscale();
      perfT = 0; perfN = 0;
    }
    requestAnimationFrame(loop);
  }

  /* ---------------- Passeio ---------------- */
  var WALKABLE = { flores: 1, n_flores: 1, praca: 1, poste: 1, banco_praca: 1 };
  function walkable(i, j) {
    if (!World.inside(i, j)) return false;
    var k = World.idx(i, j), o = World.w.obj[k];
    if (World.w.ter[k] === DATA.T.AGUA) return !!(o && o.id === 'ponte');
    if (!o) return true;
    return DATA.BY_ID[o.id].kind === 'road' || !!WALKABLE[o.id];
  }
  function setWalk(on) {
    var s = G.s;
    if (!s) return;
    if (on) {
      var start = World.w.hq >= 0 ? World.w.hq : Render.screenToTile(innerWidth / 2, innerHeight / 2);
      var si = World.iOf(start), sj = World.jOf(start), found = null;
      for (var r = 0; r < 8 && !found; r++) for (var dj = -r; dj <= r && !found; dj++) for (var di = -r; di <= r && !found; di++) {
        if (walkable(si + di, sj + dj)) found = { i: si + di, j: sj + dj };
      }
      if (!found) { UI.toast('Não há onde caminhar aqui.', 'bad'); return; }
      hero = { i: found.i, j: found.j, hero: true, shirt: s.project.color, cap: '#ffffff', ph: 0, sp: 1, say: null, sayT: 0 };
      G.walk = true; G.walkTarget = -1;
      Render.setHero(hero);
      Render.cam.z = 1.9;
      UI.showWalk(true);
      UI.toast('🚶 Use o controle para passear pela comunidade. Chegue perto das pessoas e das construções!', '', 4000);
    } else {
      G.walk = false; hero = null; Render.setHero(null);
      G.walkVec.x = G.walkVec.y = 0;
      UI.showWalk(false);
    }
  }
  function updateHero(dt) {
    var v = G.walkVec, m = Math.sqrt(v.x * v.x + v.y * v.y);
    if (m > 0.12) {
      var spd = 95 * Math.min(1, m) * dt;
      var dx = v.x / m * spd, dy = v.y / m * spd;
      var di = (dx / 32 + dy / 16) / 2, dj = (dy / 16 - dx / 32) / 2;
      if (walkable(Math.round(hero.i + di), Math.round(hero.j))) hero.i += di;
      if (walkable(Math.round(hero.i), Math.round(hero.j + dj))) hero.j += dj;
      hero.ph += dt * 12;
      hero.dir = Math.abs(di) > Math.abs(dj) ? [di > 0 ? 1 : -1, 0] : [0, dj > 0 ? 1 : -1];
    }
    var p = Render.tileCenter(hero.i, hero.j);
    Render.cam.x += (p.x - Render.cam.x) * Math.min(1, dt * 6);
    Render.cam.y += (p.y - Render.cam.y) * Math.min(1, dt * 6);
    Render.clampCam();
    // conversa com moradores
    chatT -= dt;
    var ws = Render.walkers();
    for (var n = 0; n < ws.length && chatT <= 0; n++) {
      var a = ws[n];
      if (a.veh) continue;                       // veículos não conversam (e não desenham balão)
      var d = Math.abs(a.i - hero.i) + Math.abs(a.j - hero.j);
      if (d < 1.6 && !(a.sayT > 0)) { a.say = DATA.PHRASES[Math.floor(Math.random() * DATA.PHRASES.length)]; a.sayT = 3.5; chatT = 3; }
    }
    // construção mais próxima
    var best = -1, bd = 2.3, hi = Math.round(hero.i), hj = Math.round(hero.j);
    for (var dj = -2; dj <= 2; dj++) for (var di2 = -2; di2 <= 2; di2++) {
      var ii = hi + di2, jj = hj + dj;
      if (!World.inside(ii, jj)) continue;
      var k = World.idx(ii, jj), o = World.w.obj[k];
      if (!o || !World.isBuilding(o)) continue;
      var dd = Math.abs(ii - hero.i) + Math.abs(jj - hero.j);
      if (dd < bd) { bd = dd; best = k; }
    }
    G.walkTarget = best;
    if (best >= 0) {
      var it = DATA.BY_ID[World.w.obj[best].id], st = Sim.status(best) || {};
      var line = st.alert === 'road' ? 'Precisa de estrada' : st.alert === 'staff0' ? 'Sem trabalhadores' : st.alert === 'staff' ? 'Faltam trabalhadores' : st.alert === 'input' ? 'Faltam insumos' : 'Funcionando bem';
      UI.walkInfo('<span>' + it.icon + '</span><div><b>' + it.name + '</b><small>' + line + ' · toque para detalhes</small></div>');
    } else UI.walkInfo('');
  }

  /* ---------------- Salvar / carregar ---------------- */
  function save(manual) {
    var s = G.s;
    if (!s) return;
    dirtySave = false;
    s.cam = { x: Render.cam.x, y: Render.cam.y, z: Render.cam.z };
    s.updated = Date.now();
    var ok = Store.saveGame(s, World.serialize());
    if (manual) UI.toast(ok ? '💾 Projeto salvo!' : 'Não foi possível salvar.', ok ? 'good' : 'bad');
  }

  function load(id) {
    var d = Store.loadGame(id);
    if (!d || !d.s || !d.world) { UI.toast('Não foi possível abrir este projeto.', 'bad'); return; }
    var s = d.s, def = newState({ name: '', emoji: '🌱', color: '#2e86de', branch: 'agro', branchName: '', mode: 'desafio', seed: 1, preset: 'rio' });
    DATA.migrateMissions(s);
    for (var k in def) if (s[k] === undefined) s[k] = def[k];
    for (var k2 in def.stats) if (s.stats[k2] === undefined) s.stats[k2] = def.stats[k2];
    G.s = s; G.walk = false; hero = null; Render.setHero(null);
    G.ui.tool = null; G.ui.selected = -1; G.ui.moving = -1;
    UI.showWalk(false);
    World.deserialize(d.world);
    applyBrand(); Render.resetWalkers();
    if (s.cam) { Render.cam.x = s.cam.x; Render.cam.y = s.cam.y; Render.cam.z = s.cam.z; Render.clampCam(); }
    Sim.refresh(s);
    checkMissions(true, true);
    UI.showHUD();
    if (World.w.hq < 0) UI.setTool('hq');
    UI.toast('Bem-vindo de volta ao ' + s.project.emoji + ' <b>' + U.esc(s.project.name) + '</b>!', 'good');
  }

  function undo(silent) {
    var a = World.undo();
    if (!a) { if (!silent) { UI.toast('Nada para desfazer.', ''); Sfx.play('error'); } return; }
    if (G.s.mode !== 'criativo') G.s.money += a.money;
    Sfx.play('click');
    onMapChanged();
    if (!silent) UI.toast('↩️ Desfeito' + (a.money > 0 && G.s.mode !== 'criativo' ? ' · +' + U.money(a.money) : ''), '');
    if (World.w.hq < 0) UI.setTool('hq');
  }

  function setSpeed(n) { if (G.s) { G.s.speed = n; UI.refreshHUD(true); } }

  function setSetting(key, val, callback) {
    function complete(ok, error) {
      if (typeof callback === 'function') callback(ok, error);
    }
    if (key === 'visualPack') {
      var previousPack = G.settings.visualPack || 'original';
      if (typeof Tex === 'undefined' || !Tex.setPack) {
        complete(false, 'O carregador de paisagens visuais não está disponível.');
        return;
      }
      if (key === 'colorStyle') {
        if (val !== 'alegre' && val !== 'natural' && val !== 'classico') {
          complete(false, 'Estilo de cor inválido.');
          return;
        }
      }
      Tex.setPack(val, function (ok, error) {
        if (!ok) {
          G.settings.visualPack = previousPack === 'original' ? '' : previousPack;
          Store.setJSON('mr_settings', G.settings);
          complete(false, error || 'Não foi possível carregar a paisagem escolhida.');
          return;
        }
        G.settings.visualPack = val === 'original' ? '' : val;
        Store.setJSON('mr_settings', G.settings);
        complete(true);
      });
      return;
    }
    G.settings[key] = val;
    Store.setJSON('mr_settings', G.settings);
    if (key === 'music' || key === 'ambience') Sfx.unlock();
    if (key === 'quality') { Render.resetScale(); Sprites.clearCache(); }
    if (key === 'view3d') {
      if (!Render.set3D(val)) {
        G.settings.view3d = false;
        Store.setJSON('mr_settings', G.settings);
        var viewError = 'Este dispositivo não oferece suporte ao modo 3D. O mapa 2D continua disponível.';
        UI.toast(viewError, 'bad', 6000);
        complete(false, viewError);
        return;
      }
      refreshViewButtons();
    }
    complete(true);
  }

  function toTitle() { UI.closeModal(); startTitle(); }

  function exitApp() {
    save();
    if (window.AndroidBridge && window.AndroidBridge.exitApp) window.AndroidBridge.exitApp();
    else toTitle();
  }

  G.boot = boot; G.newGame = newGame; G.onHQ = onHQ; G.onMapChanged = onMapChanged; G.applyBrand = applyBrand;
  G.save = save; G.load = load; G.undo = undo; G.setSpeed = setSpeed; G.setSetting = setSetting; G.toTitle = toTitle;
  G.exitApp = exitApp; G.setWalk = setWalk; G.endDay = endDay; G.checkMissions = checkMissions; G.onDecision = onDecision;
  return G;
})();

window.addEventListener('load', function () { Game.boot(); });
