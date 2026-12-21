/* Mundo Renda - simulação econômica e social (um ciclo por dia de jogo) */
'use strict';

var Sim = (function () {
  var I = DATA.BY_ID, G = DATA.GOODS, w = World.w;
  var status = {};       // estado de cada construção (por índice do ladrilho)
  var lastReport = null;

  function activeMult(s, eff) {
    var m = 1;
    (s.events || []).forEach(function (e) { if (e.eff === eff && e.mult) m *= e.mult; });
    return m;
  }
  function activeAdd(s, eff) {
    var a = 0;
    (s.events || []).forEach(function (e) { if (e.eff === eff && e.add) a += e.add; });
    return a;
  }

  // v1.3: política de preço e de salário (padrão: justo/básico = sem efeito)
  function policy(s) {
    var p = s.policy || {};
    return { price: DATA.POLICIES.price[p.price] || DATA.POLICIES.price.justo, wage: DATA.POLICIES.wage[p.wage] || DATA.POLICIES.wage.basico };
  }

  function branchMult(s, it) {
    if (s.project.branch === 'livre') return 1 + DATA.FREE_BONUS;
    var br = World.branchOf(s);
    return (it.tag && br && br.tag === it.tag) ? 1 + DATA.BRANCH_BONUS : 1;
  }

  function stockTotal(st) { var t = 0; for (var g in st) t += st[g]; return t; }

  function researchState(s) {
    var state = s.research;
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      state = s.research = { points: 0, active: null, progress: {}, completed: [] };
    }
    if (!state.progress || typeof state.progress !== 'object' || Array.isArray(state.progress)) state.progress = {};
    if (!Array.isArray(state.completed)) state.completed = [];
    state.completed = state.completed.filter(function (id, n, all) {
      return !!DATA.RESEARCH_BY_ID[id] && all.indexOf(id) === n;
    });
    if (!Object.prototype.hasOwnProperty.call(DATA.RESEARCH_BY_ID, state.active)) state.active = null;
    state.points = U.clamp(Number(state.points) || 0, 0, 10000);
    for (var id in state.progress) {
      state.progress[id] = U.clamp(Number(state.progress[id]) || 0, 0, 10000);
    }
    return state;
  }

  function researchBonuses(s) {
    var state = researchState(s), bonuses = {
      tags: {}, recycling: 0, processor: 0, storage: 0, productivity: 1,
      well: 0, workforce: 0, price: 0, research: 1, sales: 0
    };
    state.completed.forEach(function (id) {
      var effects = DATA.RESEARCH_BY_ID[id].effects;
      if (effects.tag) bonuses.tags[effects.tag] = (bonuses.tags[effects.tag] || 0) + effects.bonus;
      if (effects.recycling) bonuses.recycling += effects.recycling;
      if (effects.processor) bonuses.processor += effects.processor;
      if (effects.storage) bonuses.storage += effects.storage;
      if (effects.productivity) bonuses.productivity *= 1 + effects.productivity;
      if (effects.well) bonuses.well += effects.well;
      if (effects.workforce) bonuses.workforce += effects.workforce;
      if (effects.price) bonuses.price += effects.price;
      if (effects.research) bonuses.research *= 1 + effects.research;
      if (effects.sales) bonuses.sales += effects.sales;
    });
    return bonuses;
  }

  function finishResearch(s, id) {
    var state = researchState(s), technology = DATA.RESEARCH_BY_ID[id];
    if (!technology || state.completed.indexOf(id) >= 0 || (state.progress[id] || 0) < technology.points) return null;
    if (s.mode !== 'criativo' && s.money < technology.cost) return null;
    if (s.mode !== 'criativo') s.money -= technology.cost;
    state.completed.push(id);
    if (state.active === id) state.active = null;
    return technology;
  }

  function startResearch(s, id) {
    if (!s) return { ok: false, reason: 'Abra um projeto antes de iniciar uma pesquisa.' };
    var state = researchState(s), technology = DATA.RESEARCH_BY_ID[id];
    if (!technology) return { ok: false, reason: 'Esta pesquisa não existe.' };
    if (state.completed.indexOf(id) >= 0) return { ok: false, reason: 'Esta pesquisa já foi concluída.' };
    if (technology.requires && state.completed.indexOf(technology.requires) < 0) {
      return { ok: false, reason: 'Conclua primeiro a pesquisa anterior desta linha.' };
    }
    if (!(lastReport || compute(s)).researchRate) {
      return { ok: false, reason: 'Conecte uma Escola, um Centro de Tecnologia ou um Laboratório Comunitário à estrada para gerar conhecimento.' };
    }
    state.active = id;
    if ((state.progress[id] || 0) >= technology.points) {
      var completed = finishResearch(s, id);
      if (!completed) return { ok: false, reason: 'Pesquisa pronta. Acumule ' + U.money(technology.cost) + ' para aplicá-la.' };
      return { ok: true, completed: completed };
    }
    return { ok: true, technology: technology };
  }

  function pauseResearch(s) {
    var state = researchState(s);
    if (!state.active) return false;
    state.active = null;
    return true;
  }

  function advanceResearch(s, dailyRate) {
    var state = researchState(s), earned = U.clamp(Number(dailyRate) || 0, 0, 10000);
    state.points = Math.min(10000, state.points + earned);
    if (!state.active || !state.points) return null;
    var technology = DATA.RESEARCH_BY_ID[state.active];
    if (!technology) { state.active = null; return null; }
    var progress = Math.min(technology.points, state.progress[technology.id] || 0);
    var spent = Math.min(state.points, technology.points - progress);
    state.points -= spent;
    state.progress[technology.id] = progress + spent;
    if (state.progress[technology.id] < technology.points) return null;
    return finishResearch(s, technology.id);
  }

  // Calcula o resultado de um dia com o mapa atual. Não altera o estado.
  function compute(s) {
    World.recompute();
    var research = researchBonuses(s);
    var list = [], k, o, it;
    var c = { houses: 0, cap: 0, jobs: 0, creche: 0, escola: 0, banco: 0, bankUpgrade: 0, schoolUpgrade: 0,
      transit: 0, store: 0, roads: 0, decor: 0,
      producers: 0, processors: 0, shops: 0, scientists: 0 };
    for (k = 0; k < w.N; k++) {
      o = w.obj[k];
      if (w.roadConn[k]) c.roads++;
      if (!o) continue;
      it = I[o.id];
      if (it.kind === 'decor') { c.decor++; continue; }
      if (it.kind === 'natural' || it.kind === 'road') continue;
      var con = World.connected(k);
      var b = { k: k, it: it, lv: o.lv, con: con };
      list.push(b);
      if (!con) continue;
      if (it.kind === 'house') { c.houses++; c.cap += it.res * o.lv; }
      if (it.jobs) c.jobs += it.jobs * o.lv;
      if (it.store) c.store += it.store * o.lv;
      if (it.id === 'creche') c.creche++;
      if (it.id === 'escola') c.escola++;
      if (it.id === 'escola') c.schoolUpgrade += Math.max(0, o.lv - 3) * 0.02;
      if (it.id === 'banco') { c.banco++; c.bankUpgrade += Math.max(0, o.lv - 3) * 0.02; }
      if (it.eff && it.eff.type === 'transporte') c.transit++;
      if (it.research) c.scientists++;
      if (it.kind === 'producer') c.producers++;
      if (it.kind === 'processor') { c.processors++; c.producers++; }
      if (it.kind === 'shop') c.shops++;
    }

    var part = Math.min(0.85, 0.55 + 0.06 * Math.min(4, c.creche) +
      Math.min(0.09, 0.03 * c.transit) + research.workforce);
    var labor = Math.floor(s.pop * part);
    var employed = Math.min(labor, c.jobs);
    var staff = c.jobs > 0 ? employed / c.jobs : 0;
    var procMult = activeMult(s, 'proc');
    var prodMult = policy(s).wage.prod * (1 + 0.06 * Math.min(5, c.escola) + Math.min(0.10, c.schoolUpgrade)) * activeMult(s, 'prod') * research.productivity;
    var agroMult = activeMult(s, 'agro');
    var researchRate = list.reduce(function (total, building) {
      if (!building.con || !building.it.research) return total;
      return total + building.it.research * building.lv * (building.it.jobs ? staff : 1);
    }, 0) * research.research;

    var stock = {}, g;
    for (g in s.stock) stock[g] = s.stock[g];
    var produced = {}, income = 0, st = {}, outputs = [], consumed = {}, lostBy = {}, pol = policy(s);

    // produtores
    list.forEach(function (b) {
      var it = b.it, info = { con: b.con, staff: it.jobs ? staff : 1, out: {}, inc: 0, bonus: [], ratio: 1 };
      st[b.k] = info;
      if (!b.con) { if (it.kind !== 'infra') info.alert = 'road'; return; }
      if (it.jobs && staff < 0.5) info.alert = staff <= 0 ? 'staff0' : 'staff';
      if (it.kind !== 'producer') return;
      var f = b.lv * staff * prodMult * branchMult(s, it);
      if (branchMult(s, it) > 1) info.bonus.push('Ramo do projeto +' + Math.round((branchMult(s, it) - 1) * 100) + '%');
      if (it.water && w.waterB[b.k]) { f *= 1.2; info.bonus.push('Água por perto +20%'); }
      if (w.solarB[b.k]) { f *= 1.1; info.bonus.push('Energia solar +10%'); }
      if (it.tag === 'recicla' && research.recycling) f *= 1 + research.recycling;
      if (it.tag && research.tags[it.tag]) f *= 1 + research.tags[it.tag];
      if (it.flowers) { var fb = Math.min(1, w.beauty[b.k] / 15); f *= 1 + fb; if (fb > 0) info.bonus.push('Flores e árvores +' + Math.round(fb * 100) + '%'); }
      if (it.houses) { var hb = Math.min(0.5, 0.05 * w.houseN[b.k]); f *= 1 + hb; if (hb > 0) info.bonus.push('Casas por perto +' + Math.round(hb * 100) + '%'); }
      if (it.tag === 'agro' && agroMult !== 1) f *= agroMult;
      if (it.out) for (var gg in it.out) {
        var q = it.out[gg] * f;
        info.out[gg] = q;
        produced[gg] = (produced[gg] || 0) + q;
      }
      if (it.income) {
        var inc = it.income;
        if (it.beautyIncome) { var bi = Math.min(300, w.beauty[b.k] * 10); inc += bi; if (bi > 0) info.bonus.push('Beleza ao redor +' + U.money(bi)); }
        inc *= f;
        info.inc = inc; income += inc;
      }
      outputs.push(b);
    });
    for (g in produced) stock[g] = (stock[g] || 0) + produced[g];

    // beneficiamento (consome insumos do estoque)
    list.forEach(function (b) {
      var it = b.it, info = st[b.k];
      if (it.kind !== 'processor' || !b.con) return;
      var f = b.lv * staff * prodMult * procMult * branchMult(s, it);
      if (branchMult(s, it) > 1) info.bonus.push('Ramo do projeto +' + Math.round((branchMult(s, it) - 1) * 100) + '%');
      if (w.solarB[b.k]) { f *= 1.1; info.bonus.push('Energia solar +10%'); }
      var inputEfficiency = 1 / (1 + research.processor);
      var ratio = 1, gi;
      for (gi in it.inp) {
        var need = it.inp[gi] * f * inputEfficiency;
        if (need > 0) ratio = Math.min(ratio, (stock[gi] || 0) / need);
      }
      ratio = U.clamp(ratio, 0, 1);
      info.ratio = ratio;
      info.inp = {};
      for (gi in it.inp) { var used = it.inp[gi] * f * inputEfficiency * ratio; stock[gi] = (stock[gi] || 0) - used; info.inp[gi] = used; consumed[gi] = (consumed[gi] || 0) + used; }
      for (gi in it.out) {
        var q = it.out[gi] * f * ratio;
        info.out[gi] = q;
        produced[gi] = (produced[gi] || 0) + q;
        stock[gi] = (stock[gi] || 0) + q;
      }
      if (f > 0 && ratio < 0.5 && !info.alert) info.alert = 'input';
      outputs.push(b);
    });

    // vendas: primeiro as feiras (só alimentos), depois as lojas gerais
    var priceMult = (0.85 + 0.3 * (s.stats.well / 100)) *
      (1 + 0.05 * Math.min(2, c.banco) + Math.min(0.08, c.bankUpgrade)) * (1 + research.price) * activeMult(s, 'price') * (1 + pol.price.p);
    var sellMult = activeMult(s, 'sell');
    var shops = list.filter(function (b) { return b.con && b.it.sell; });
    shops.sort(function (a, b) { return (b.it.sell.food ? 1 : 0) - (a.it.sell.food ? 1 : 0); });
    var goodsByPrice = Object.keys(G).sort(function (a, b) { return G[b].price - G[a].price; });
    var revenue = 0, sold = {};
    shops.forEach(function (b) {
      var sp = b.it.sell, capLeft = sp.cap * b.lv * (b.it.jobs ? staff : 1) * sellMult * (1 + research.sales) * pol.price.cap, info = st[b.k];
      info.sold = 0; info.cap = capLeft; info.soldGoods = {}; info.salesRevenue = 0;
      for (var n = 0; n < goodsByPrice.length && capLeft > 0.01; n++) {
        var gg = goodsByPrice[n];
        if (sp.food && !G[gg].food) continue;
        if (sp.goods && sp.goods.indexOf(gg) < 0) continue;
        var have = stock[gg] || 0;
        if (have <= 0.01) continue;
        var q = Math.min(have, capLeft);
        stock[gg] = have - q; capLeft -= q;
        sold[gg] = (sold[gg] || 0) + q;
        info.sold += q;
        var saleValue = q * G[gg].price * sp.mult * priceMult;
        info.soldGoods[gg] = (info.soldGoods[gg] || 0) + q;
        info.salesRevenue += saleValue;
        revenue += saleValue;
      }
    });

    // capacidade de estoque
    c.store += research.storage;
    var lost = 0, total = stockTotal(stock);
    if (total > c.store) {
      var excess = total - c.store;
      var cheap = goodsByPrice.slice().reverse();
      for (var n2 = 0; n2 < cheap.length && excess > 0; n2++) {
        var gq = stock[cheap[n2]] || 0, rem = Math.min(gq, excess);
        stock[cheap[n2]] = gq - rem; excess -= rem; lost += rem;
        if (rem > 0) lostBy[cheap[n2]] = (lostBy[cheap[n2]] || 0) + rem;
      }
    }
    for (g in stock) if (stock[g] < 0.001) delete stock[g];

    // custos
    var wages = employed * pol.wage.wage;
    var upkeep = 0;
    for (k = 0; k < w.N; k++) {
      o = w.obj[k];
      if (o && I[o.id].upkeep) upkeep += I[o.id].upkeep * o.lv;
    }
    upkeep *= activeMult(s, 'upkeep');
    var loanPay = s.loan ? s.loan.daily : 0;
    var profit = revenue + income - wages - upkeep - loanPay;

    // bem-estar
    var wsum = 0, wres = 0;
    var empRate = labor > 0 ? employed / labor : 1;
    var wellAdd = activeAdd(s, 'well');
    list.forEach(function (b) {
      if (b.it.kind !== 'house' || !b.con) return;
      var v = 40 + Math.min(25, w.beauty[b.k]) + (w.covSaude[b.k] ? 12 : 0) + (w.covEscola[b.k] ? 5 : 0) +
        (w.covCreche[b.k] ? 6 : 0) + (w.covSeguranca[b.k] ? 5 : 0) +
        empRate * 15 + wellAdd + research.well + pol.price.well + pol.wage.well;
      v = U.clamp(v, 0, 100);
      st[b.k].well = v;
      var r = b.it.res * b.lv;
      wsum += v * r; wres += r;
    });
    var well = wres > 0 ? wsum / wres : 50;

    return {
      c: c, part: part, labor: labor, employed: employed, staff: staff, prodMult: prodMult, priceMult: priceMult,
      produced: produced, sold: sold, stock: stock, revenue: revenue, income: income, wages: wages, upkeep: upkeep,
      researchRate: researchRate,
      loanPay: loanPay, profit: profit, well: well, lost: lost, st: st, outputs: outputs, list: list, consumed: consumed, lostBy: lostBy
    };
  }

  // Avança um dia: aplica o resultado no estado do jogo.
  // v1.2: decisão pendente que ninguém escolheu até o fim do dia seguinte recebe a escolha padrão
  function resolveDecision(s, idx, auto) {
    var p = s.decision;
    if (!p) return null;
    var d = DATA.DECISIONS_BY_ID[p.id];
    s.decision = null;
    if (!d) return null;
    if (idx < 0) for (var n = 0; n < d.options.length; n++) if (d.options[n].def) idx = n;
    var o = d.options[idx];
    if (!o) return null;
    s.events = s.events || [];
    if (o.money && s.mode !== 'criativo') s.money += o.money;
    if (o.eff) s.events.push({ id: d.id, eff: o.eff, mult: o.mult, add: o.add, days: o.days || 1 });
    if (o.eff2) s.events.push({ id: d.id + '_b', eff: o.eff2, mult: o.mult2, add: o.add2, days: o.days2 || o.days || 1 });
    if (o.loan && !s.loan) { s.money += o.loan[0]; s.loan = { left: o.loan[2], daily: o.loan[1] }; }
    s.lastDecision = { id: d.id, opt: idx, day: s.day, auto: !!auto };
    return { d: d, o: o, auto: !!auto };
  }
  function decisionOk(s, r, need) {
    var c = r.c, agro = r.list.some(function (b) { return b.con && b.it.tag === 'agro'; });
    switch (need) {
      case 'producers2': return c.producers >= 2;
      case 'agro': return agro;
      case 'food': return agro && c.shops >= 1;
      case 'houses3': return c.houses >= 3;
      case 'creditOk': return !s.loan && s.stats.well >= 60;
      case 'active': return activeProject(s, r);
      case 'jobs': return r.employed >= 4;
      case 'shops': return c.shops >= 1;
      case 'processors': return c.processors >= 1;
    }
    return true;
  }

  function endDay(s) {
    var autoDecision = s.decision && s.day > s.decision.day ? resolveDecision(s, -1, true) : null;
    var r = compute(s);
    var researchCompleted = advanceResearch(s, r.researchRate);
    s.stock = r.stock;
    s.money += r.profit;
    s.stats.revenue = r.revenue + r.income;
    s.stats.wages = r.wages;
    s.stats.upkeep = r.upkeep + r.loanPay;
    s.stats.profit = r.profit;
    s.stats.totalWages += r.wages;
    s.stats.totalRevenue += r.revenue + r.income;
    s.stats.lost = r.lost;
    s.stats.sold = r.sold;
    s.stats.produced = r.produced;
    s.stats.bestProfit = Math.max(s.stats.bestProfit || 0, r.profit);
    s.stats.bestRevenue = Math.max(s.stats.bestRevenue || 0, r.revenue + r.income);
    // população se aproxima da capacidade das casas
    var cap = r.c.cap;
    if (s.pop < cap) s.pop = Math.min(cap, s.pop + Math.max(1, Math.round((cap - s.pop) * 0.3 * (0.4 + r.well / 100))));
    else if (s.pop > cap) s.pop = cap;
    s.stats.well = r.well;
    // impacto e nível
    var gained = r.employed + Math.floor(Math.max(0, r.revenue + r.income) / 50);
    s.pts += gained;
    var leveled = false;
    while (s.level < DATA.LEVELS.length && s.pts >= DATA.LEVELS[s.level]) { s.level++; leveled = true; }
    // microcrédito
    if (s.loan) { s.loan.left--; if (s.loan.left <= 0) s.loan = null; }
    // eventos
    s.events = (s.events || []).filter(function (e) { e.days--; return e.days > 0; });
    var ev = null;
    if (s.mode !== 'criativo' && s.day >= s.nextEvent && World.w.hq >= 0) {
      var pool = DATA.EVENTS.filter(function (e) { return e.id !== s.lastEvent; });
      // v1.2: metade das vezes o evento vira uma decisão do jogador (se houver alguma que faça sentido agora)
      var decs = s.decision ? [] : DATA.DECISIONS.filter(function (d) { return d.id !== s.lastEvent && decisionOk(s, r, d.need); });
      if (decs.length && Math.random() < 0.5) {
        var dc = decs[Math.floor(Math.random() * decs.length)];
        s.decision = { id: dc.id, day: s.day };
        pool = [{ id: dc.id, icon: dc.icon, text: dc.title, decision: true }];
      }
      ev = pool[Math.floor(Math.random() * pool.length)];
      s.lastEvent = ev.id;
      // v1.1: fomento e doação só chegam a projeto com vendas em pelo menos 2 dos últimos 3 dias
      if (ev.money > 0 && !activeProject(s, r)) {
        ev = { id: ev.id + '_off', icon: ev.icon, text: (ev.id === 'edital' ? 'Saiu um edital de fomento, mas ele exige' : 'Uma doação de equipamentos foi oferecida, mas ela exige') +
          ' produção e vendas ativas. Volte a vender para concorrer da próxima vez.' };
      }
      if (ev.money) s.money += ev.money;
      if (ev.eff) s.events.push({ id: ev.id, eff: ev.eff, mult: ev.mult, add: ev.add, days: ev.days });
      s.nextEvent = s.day + 10 + Math.floor(Math.random() * 9);
    }
    s.history.push({ d: s.day, rev: Math.round(r.revenue + r.income), wag: r.wages, upk: Math.round(r.upkeep + r.loanPay),
      pro: Math.round(r.profit), emp: r.employed, pop: s.pop });
    if (s.history.length > 60) s.history.shift();
    s.day++;
    status = r.st;
    lastReport = r;
    return { report: r, leveled: leveled, event: ev, researchCompleted: researchCompleted, autoDecision: autoDecision };
  }

  function activeProject(s, r) {
    var n = r.revenue + r.income > 0.5 ? 1 : 0, h = s.history || [];
    for (var i = h.length - 1; i >= Math.max(0, h.length - 2); i--) if (h[i].rev > 0.5) n++;
    return n >= 2;
  }

  function refresh(s) {
    var r = compute(s);
    status = r.st;
    lastReport = r;
    return r;
  }

  function missionStat(s, stat) {
    var r = lastReport, c = r ? r.c : {};
    switch (stat) {
      case 'hq': return World.w.hq >= 0 ? 1 : 0;
      case 'roads': return c.roads || 0;
      case 'houses': return c.houses || 0;
      case 'producers': return c.producers || 0;
      case 'processors': return c.processors || 0;
      case 'shops': return c.shops || 0;
      case 'employed': return r ? r.employed : 0;
      case 'decor': return c.decor || 0;
      case 'profit': return Math.max(0, s.stats.bestProfit || 0);
      case 'well': return Math.round(s.stats.well);
      case 'escola': return c.escola || 0;
      case 'revenue': return Math.max(0, s.stats.bestRevenue || 0);
      case 'totalWages': return s.stats.totalWages;
      case 'level': return s.level;
      case 'research': return researchState(s).completed.length;
    }
    // v1.3: contagens para as missões das vertentes
    if (r && stat.indexOf('count:') === 0) { var id = stat.slice(6); return r.list.filter(function (b) { return b.con && b.it.id === id; }).length; }
    if (r && stat.indexOf('tag:') === 0) { var tg = stat.slice(4); return r.list.filter(function (b) { return b.con && b.it.tag === tg && (b.it.kind === 'producer' || b.it.kind === 'processor'); }).length; }
    if (r && stat === 'tags') { var seen = {}; r.list.forEach(function (b) { if (b.con && b.it.tag && (b.it.kind === 'producer' || b.it.kind === 'processor')) seen[b.it.tag] = 1; }); return Object.keys(seen).length; }
    return 0;
  }

  // v1.3: quanto o lucro diário muda com uma construção nova em k, usando o mesmo cálculo do dia (sem efeitos no jogo)
  function preview(s, id, k) {
    if (k < 0 || w.obj[k] && !World.isNatural(w.obj[k])) return null;
    // estoque vazio: mede o ganho do fluxo diário, sem contar a venda única do que já está parado no estoque
    var s2 = {}; for (var key in s) s2[key] = s[key];
    s2.stock = {};
    var keep = w.obj[k], base = compute(s2), withIt;
    w.obj[k] = { id: id, lv: 1 };
    try { withIt = compute(s2); } finally { w.obj[k] = keep; World.recompute(); }
    return { delta: withIt.profit - base.profit, base: base, after: withIt };
  }

  function takeLoan(s) {
    if (s.loan) return false;
    s.money += 3000;
    s.loan = { left: 90, daily: 40 };
    return true;
  }

  return {
    compute: compute, endDay: endDay, refresh: refresh, missionStat: missionStat, takeLoan: takeLoan, resolveDecision: resolveDecision, preview: preview, policy: policy,
    researchState: researchState, startResearch: startResearch, pauseResearch: pauseResearch,
    finishResearch: finishResearch,
    status: function (k) { return status[k]; }, report: function () { return lastReport; }, stockTotal: stockTotal
  };
})();
