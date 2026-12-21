/* Mundo Renda - salvamento. No Android usa arquivos do app (AndroidBridge); no navegador usa localStorage. */
'use strict';

var Store = (function () {
  var bridge = window.AndroidBridge || null;

  function get(key) {
    try {
      if (bridge) { var v = bridge.load(key); return v === undefined || v === '' ? null : v; }
      return window.localStorage.getItem(key);
    } catch (e) { return null; }
  }
  function set(key, val) {
    try {
      if (bridge) return bridge.save(key, val);
      window.localStorage.setItem(key, val);
      return true;
    } catch (e) { return false; }
  }
  function del(key) {
    try { if (bridge) bridge.remove(key); else window.localStorage.removeItem(key); } catch (e) { /* ignora */ }
  }
  function getJSON(key, def) {
    var v = get(key);
    if (!v) return def;
    try { return JSON.parse(v); } catch (e) { return def; }
  }
  function setJSON(key, obj) { return set(key, JSON.stringify(obj)); }

  // índice dos projetos salvos
  function listRaw() { return getJSON('mr_index', []); }
  var recovered = false, recoveredCount = 0;

  // Reconstrói entradas que existem como mr_save_* mas sumiram do índice (corte antigo em 12).
  // Nunca apaga nenhum save; só acrescenta o que estiver faltando.
  function entryFromSave(id, data) {
    var s = data && data.s;
    if (!s || !s.project) return null;
    return {
      id: id, name: s.project.name, emoji: s.project.emoji, color: s.project.color,
      day: s.day, money: Math.round(s.money), level: s.level, mode: s.mode,
      updated: s.created || Date.now()
    };
  }
  function recover() {
    if (bridge || recovered) return listRaw();
    recovered = true;
    var idx = listRaw(), have = {}, added = 0;
    idx.forEach(function (e) { if (e && e.id) have[e.id] = 1; });
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var key = window.localStorage.key(i);
        if (!key || key.indexOf('mr_save_') !== 0) continue;
        var id = key.slice(8);
        if (have[id]) continue;
        var e = entryFromSave(id, getJSON(key, null));
        if (e) { idx.push(e); have[id] = 1; added++; }
      }
    } catch (e) { /* localStorage indisponível: mantém o índice como está */ }
    if (added) {
      idx.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
      setJSON('mr_index', idx);
      recoveredCount = added;
    }
    return idx;
  }
  function list() { return recover(); }
  function saveGame(s, worldData) {
    var data = { v: 1, s: s, world: worldData };
    var ok = setJSON('mr_save_' + s.id, data);
    var idx = list().filter(function (e) { return e.id !== s.id; });
    idx.unshift({ id: s.id, name: s.project.name, emoji: s.project.emoji, color: s.project.color, day: s.day, money: Math.round(s.money),
      level: s.level, mode: s.mode, updated: Date.now() });
    setJSON('mr_index', idx);
    return ok !== false;
  }
  function loadGame(id) { return getJSON('mr_save_' + id, null); }
  function deleteGame(id) {
    del('mr_save_' + id);
    setJSON('mr_index', list().filter(function (e) { return e.id !== id; }));
  }

  return { get: get, set: set, del: del, getJSON: getJSON, setJSON: setJSON, list: list, saveGame: saveGame, loadGame: loadGame, deleteGame: deleteGame, native: !!bridge, recoveredCount: function () { return recoveredCount; } };
})();
