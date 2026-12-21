/* Mundo Renda - catálogo de conteúdo (produtos, construções, ramos, missões, eventos) */
'use strict';

var DATA = (function () {
  var WAGE = 18;            // salário por trabalhador por dia (R$)
  var DAY_SEC = 20;         // segundos reais por dia na velocidade 1x
  var START_MONEY = 6000;

  var GOODS = {
    hortalicas: { name: 'Hortaliças', icon: '🥬', price: 5, food: true },
    frutas: { name: 'Frutas', icon: '🍎', price: 7, food: true },
    ovos: { name: 'Ovos', icon: '🥚', price: 4, food: true },
    mel: { name: 'Mel', icon: '🍯', price: 18, food: true },
    paes: { name: 'Pães', icon: '🍞', price: 4, food: true },
    marmitas: { name: 'Marmitas', icon: '🍱', price: 24, food: true },
    doces: { name: 'Doces e geleias', icon: '🍓', price: 26, food: true },
    leite: { name: 'Leite', icon: '🥛', price: 8, food: true },
    queijo: { name: 'Queijos', icon: '🧀', price: 25, food: true },
    conservas: { name: 'Conservas', icon: '🫙', price: 32, food: true },
    mudas: { name: 'Mudas', icon: '🌱', price: 6, food: false },
    reciclaveis: { name: 'Recicláveis', icon: '♻️', price: 2, food: false },
    fardos: { name: 'Fardos reciclados', icon: '📦', price: 16, food: false },
    roupas: { name: 'Roupas', icon: '👕', price: 40, food: false },
    artesanato: { name: 'Artesanato', icon: '🏺', price: 30, food: false },
    moveis: { name: 'Móveis', icon: '🛋️', price: 90, food: false }
  };

  var TERRAIN = [
    { id: 'grama', name: 'Grama', color: '#7cc65a' },
    { id: 'campo', name: 'Campo', color: '#62b04c' },
    { id: 'seca', name: 'Grama seca', color: '#b9c463' },
    { id: 'areia', name: 'Areia', color: '#ead79a' },
    { id: 'terra', name: 'Terra', color: '#b98a5b' },
    { id: 'pedra', name: 'Pedregulho', color: '#9ea4a6' },
    { id: 'agua', name: 'Água', color: '#3f9fd8' }
  ];

  var T = { GRAMA: 0, CAMPO: 1, SECA: 2, AREIA: 3, TERRA: 4, PEDRA: 5, AGUA: 6 };

  var CATS = [
    { id: 'info', icon: '👆', name: 'Selecionar' },
    { id: 'comunidade', icon: '🏘️', name: 'Comunidade' },
    { id: 'producao', icon: '🌾', name: 'Produção' },
    { id: 'comercio', icon: '🛒', name: 'Comércio' },
    { id: 'meus', icon: '✨', name: 'Meus prédios' },
    { id: 'vias', icon: '🛣️', name: 'Vias' },
    { id: 'decor', icon: '🌳', name: 'Decorar' },
    { id: 'terreno', icon: '⛰️', name: 'Terreno' },
    { id: 'demolir', icon: '🧨', name: 'Demolir' },
    { id: 'desfazer', icon: '↩️', name: 'Desfazer' },
    { id: 'passear', icon: '🚶', name: 'Passear' }
  ];

  // kind: hq, house, producer, processor, service, shop, storage, infra, road, decor, natural, terrain
  var ITEMS = [
    // ---------- Comunidade ----------
    { id: 'hq', name: 'Centro Comunitário', icon: '🏛️', cat: 'comunidade', kind: 'hq', cost: 0, upkeep: 0, jobs: 1,
      store: 300, sell: { cap: 15, mult: 0.9 }, unique: true, lvl: 99,
      desc: 'Sede do seu projeto. Guarda o estoque e vende um pouco de tudo. Todas as construções precisam estar ligadas a ele por estradas.',
      draw: { p: 'hq' } },
    { id: 'casa', name: 'Casa', icon: '🏠', cat: 'comunidade', kind: 'house', cost: 300, upkeep: 1, res: 4, lvl: 1,
      desc: 'Moradia para 4 pessoas da comunidade. Quem mora aqui pode trabalhar no projeto.', draw: { p: 'house' } },
    { id: 'sobrado', name: 'Sobrado', icon: '🏘️', cat: 'comunidade', kind: 'house', cost: 800, upkeep: 3, res: 10, lvl: 3,
      desc: 'Moradia maior, para 10 pessoas.', draw: { p: 'sobrado' } },
    { id: 'poco', name: 'Poço Artesiano', icon: '💧', cat: 'comunidade', kind: 'infra', cost: 250, upkeep: 1, lvl: 1,
      eff: { type: 'agua', r: 3, v: 0.2 }, desc: '+20% de produção para hortas, pomares, viveiros e estufas num raio de 3.',
      draw: { p: 'poco' } },
    { id: 'creche', name: 'Creche Comunitária', icon: '🧸', cat: 'comunidade', kind: 'service', cost: 900, upkeep: 8, jobs: 2, lvl: 2,
      eff: { type: 'creche', r: 6, v: 6 }, desc: 'Mães e pais podem trabalhar: +6% de pessoas disponíveis para o trabalho (até 4 creches). Bem-estar +6 no raio.',
      draw: { p: 'box', h: 16, wall: '#fbe3a1', roof: 'gable', roofC: '#ef7d57', win: 2 } },
    { id: 'escola', name: 'Escola de Capacitação', icon: '🎓', cat: 'comunidade', kind: 'service', cost: 1500, upkeep: 14, jobs: 3, lvl: 3,
      eff: { type: 'escola', r: 7, v: 5 }, research: 0.35, desc: 'Cursos profissionalizantes: +6% de produtividade em todo o projeto (até 5 escolas). Bem-estar +5 no raio e conhecimento para pesquisas.',
      draw: { p: 'box', h: 24, wall: '#e9eef5', roof: 'flat', roofC: '#5b7bd5', win: 3 } },
    { id: 'saude', name: 'Posto de Saúde', icon: '🏥', cat: 'comunidade', kind: 'service', cost: 1400, upkeep: 14, jobs: 3, lvl: 4,
      eff: { type: 'saude', r: 7, v: 12 }, desc: 'Cuida da comunidade: bem-estar +12 para as casas no raio de 7.',
      draw: { p: 'box', h: 20, wall: '#ffffff', roof: 'flat', roofC: '#e05555', win: 3 } },
    { id: 'solar', name: 'Painéis Solares', icon: '☀️', cat: 'comunidade', kind: 'infra', cost: 900, upkeep: 0, lvl: 4,
      eff: { type: 'solar', r: 3, v: 0.1 }, desc: 'Energia limpa e barata: +10% de produção para construções num raio de 3.',
      draw: { p: 'solar' } },
    { id: 'banco', name: 'Banco Comunitário', icon: '🏦', cat: 'comunidade', kind: 'service', cost: 2000, upkeep: 10, jobs: 3, lvl: 5,
      eff: { type: 'banco', r: 0, v: 0.05 }, desc: 'Moeda social e crédito local: +5% no preço de todas as vendas (até 2 bancos).',
      draw: { p: 'box', h: 22, wall: '#efe6d2', roof: 'pyramid', roofC: '#3d8f6e', win: 2 } },

    // ---------- Produção ----------
    { id: 'horta', name: 'Horta Comunitária', icon: '🥬', cat: 'producao', kind: 'producer', tag: 'agro', cost: 200, upkeep: 3, jobs: 2,
      out: { hortalicas: 16 }, water: true, lvl: 1, desc: 'Canteiros de verduras e legumes. Rende mais perto de água ou poço.', draw: { p: 'horta' } },
    { id: 'galinheiro', name: 'Galinheiro', icon: '🐔', cat: 'producao', kind: 'producer', tag: 'agro', cost: 350, upkeep: 5, jobs: 2,
      out: { ovos: 20 }, lvl: 1, desc: 'Galinhas caipiras que produzem ovos todos os dias.', draw: { p: 'galinheiro' } },
    { id: 'pomar', name: 'Pomar', icon: '🍎', cat: 'producao', kind: 'producer', tag: 'agro', cost: 450, upkeep: 5, jobs: 2,
      out: { frutas: 14 }, water: true, lvl: 2, desc: 'Árvores frutíferas. Rende mais perto de água ou poço.', draw: { p: 'pomar' } },
    { id: 'viveiro', name: 'Viveiro de Mudas', icon: '🌱', cat: 'producao', kind: 'producer', tag: 'agro', cost: 400, upkeep: 4, jobs: 2,
      out: { mudas: 15 }, water: true, lvl: 2, desc: 'Produz mudas de plantas nativas e ornamentais.', draw: { p: 'viveiro' } },
    { id: 'apiario', name: 'Apiário', icon: '🐝', cat: 'producao', kind: 'producer', tag: 'agro', cost: 500, upkeep: 3, jobs: 1,
      out: { mel: 3 }, flowers: true, lvl: 3, desc: 'Abelhas produzem mel. Quanto mais flores e árvores por perto, mais mel (até o dobro).', draw: { p: 'apiario' } },
    { id: 'estufa', name: 'Estufa', icon: '🌿', cat: 'producao', kind: 'producer', tag: 'agro', cost: 1200, upkeep: 12, jobs: 3,
      out: { hortalicas: 40 }, water: true, lvl: 4, desc: 'Cultivo protegido com alta produtividade.', draw: { p: 'estufa' } },
    { id: 'coleta', name: 'Ponto de Coleta', icon: '♻️', cat: 'producao', kind: 'producer', tag: 'recicla', cost: 300, upkeep: 3, jobs: 2,
      out: { reciclaveis: 40 }, houses: true, lvl: 1, desc: 'Recolhe material reciclável. Rende mais com casas por perto (+5% por casa no raio de 5, até +50%).', draw: { p: 'coleta' } },
    { id: 'triagem', name: 'Galpão de Triagem', icon: '📦', cat: 'producao', kind: 'processor', tag: 'recicla', cost: 900, upkeep: 8, jobs: 3,
      inp: { reciclaveis: 36 }, out: { fardos: 12 }, lvl: 2, desc: 'Separa e prensa recicláveis em fardos de alto valor.',
      draw: { p: 'box', h: 18, wall: '#c9d3c0', roof: 'gable', roofC: 'brand', win: 1, wide: true } },
    { id: 'padaria', name: 'Padaria Comunitária', icon: '🍞', cat: 'producao', kind: 'processor', tag: 'cozinha', cost: 700, upkeep: 12, jobs: 3,
      inp: { ovos: 6 }, out: { paes: 45 }, lvl: 2, desc: 'Pão fresquinho todo dia. Usa ovos (a farinha entra na manutenção).',
      draw: { p: 'box', h: 18, wall: '#f6d9a8', roof: 'gable', roofC: 'brand', win: 2, chimney: true } },
    { id: 'cozinha', name: 'Cozinha Comunitária', icon: '🍲', cat: 'producao', kind: 'processor', tag: 'cozinha', cost: 800, upkeep: 8, jobs: 3,
      inp: { hortalicas: 10, ovos: 6 }, out: { marmitas: 9 }, lvl: 2, desc: 'Transforma hortaliças e ovos em marmitas saudáveis.',
      draw: { p: 'box', h: 18, wall: '#fff1d6', roof: 'gable', roofC: 'brand', win: 2, chimney: true } },
    { id: 'doceria', name: 'Fábrica de Doces', icon: '🍓', cat: 'producao', kind: 'processor', tag: 'cozinha', cost: 900, upkeep: 6, jobs: 2,
      inp: { frutas: 10 }, out: { doces: 6 }, lvl: 3, desc: 'Geleias e doces artesanais feitos com as frutas do pomar.',
      draw: { p: 'box', h: 18, wall: '#ffd9e2', roof: 'gable', roofC: 'brand', win: 2 } },
    { id: 'artesanato', name: 'Ateliê de Artesanato', icon: '🏺', cat: 'producao', kind: 'producer', tag: 'arte', cost: 600, upkeep: 6, jobs: 2,
      out: { artesanato: 4 }, lvl: 2, desc: 'Cerâmica, cestaria e bordados feitos à mão.',
      draw: { p: 'box', h: 16, wall: '#e8c39e', roof: 'gable', roofC: 'brand', win: 1 } },
    { id: 'costura', name: 'Ateliê de Costura', icon: '🧵', cat: 'producao', kind: 'producer', tag: 'moda', cost: 1000, upkeep: 20, jobs: 4,
      out: { roupas: 7 }, lvl: 3, desc: 'Confecção de roupas. O tecido entra na manutenção.',
      draw: { p: 'box', h: 22, wall: '#e6dcf5', roof: 'flat', roofC: 'brand', win: 3 } },
    { id: 'marcenaria', name: 'Marcenaria', icon: '🔨', cat: 'producao', kind: 'producer', tag: 'arte', cost: 1500, upkeep: 20, jobs: 4,
      out: { moveis: 4 }, lvl: 5, desc: 'Móveis sob medida com madeira certificada.',
      draw: { p: 'box', h: 20, wall: '#c89b6d', roof: 'gable', roofC: 'brand', win: 2, wide: true } },
    { id: 'tecnologia', name: 'Centro de Tecnologia', icon: '💻', cat: 'producao', kind: 'producer', tag: 'tech', cost: 2500, upkeep: 30, jobs: 5,
      income: 450, research: 0.75, lvl: 6, desc: 'Serviços digitais, manutenção de computadores e programação. Gera renda direta e conhecimento para pesquisas.',
      draw: { p: 'box', h: 34, wall: '#dbe7f0', roof: 'flat', roofC: 'brand', win: 4, glass: true } },
    { id: 'pousada', name: 'Pousada Ecológica', icon: '🏨', cat: 'producao', kind: 'producer', tag: 'arte', cost: 1800, upkeep: 15, jobs: 3,
      income: 100, beautyIncome: true, lvl: 4, desc: 'Turismo comunitário. Renda direta que cresce com a beleza ao redor (árvores, praças, água).',
      draw: { p: 'box', h: 22, wall: '#f3e2c4', roof: 'pyramid', roofC: 'brand', win: 3 } },

    // ---------- Comércio ----------
    { id: 'feira', name: 'Feira Livre', icon: '⛺', cat: 'comercio', kind: 'shop', cost: 500, upkeep: 5, jobs: 1, lvl: 1,
      sell: { cap: 60, mult: 1.1, food: true }, desc: 'Vende até 60 alimentos por dia com preço 10% melhor.', draw: { p: 'feira' } },
    { id: 'loja', name: 'Loja Solidária', icon: '🏪', cat: 'comercio', kind: 'shop', cost: 900, upkeep: 8, jobs: 2, lvl: 2,
      sell: { cap: 45, mult: 1.0 }, desc: 'Vende até 45 produtos de qualquer tipo por dia.',
      draw: { p: 'box', h: 18, wall: '#fff4e0', roof: 'flat', roofC: 'brand', win: 2, awning: true } },
    { id: 'armazem', name: 'Armazém', icon: '🏬', cat: 'comercio', kind: 'storage', cost: 700, upkeep: 5, jobs: 1, lvl: 2,
      store: 400, desc: '+400 de capacidade de estoque.', draw: { p: 'box', h: 20, wall: '#d7c3a5', roof: 'gable', roofC: '#8a6d4c', win: 0, wide: true } },
    { id: 'entrega', name: 'Central de Entregas', icon: '🛵', cat: 'comercio', kind: 'shop', cost: 1600, upkeep: 12, jobs: 3, lvl: 5,
      sell: { cap: 90, mult: 0.95 }, desc: 'Vendas por aplicativo e entregas: até 90 produtos por dia.',
      draw: { p: 'box', h: 18, wall: '#ffe9a8', roof: 'flat', roofC: 'brand', win: 2, awning: true } },

    // ---------- Vias ----------
    { id: 'estrada', name: 'Estrada de Terra', icon: '🟫', cat: 'vias', kind: 'road', cost: 8, upkeep: 0, lvl: 1, brush: 'line',
      desc: 'Arraste para traçar. Sobre a água vira ponte (R$ 60).' },
    { id: 'rua', name: 'Rua de Pedra', icon: '⬜', cat: 'vias', kind: 'road', cost: 20, upkeep: 0, lvl: 1, brush: 'line', beauty: 1, br: 1,
      desc: 'Calçamento bonito que valoriza o bairro. Arraste para traçar.' },
    { id: 'ponte', name: 'Ponte', icon: '🌉', cat: 'none', kind: 'road', cost: 60, upkeep: 1, lvl: 1, desc: 'Passagem sobre a água.' },

    // ---------- Decoração ----------
    { id: 'arvore', name: 'Árvore', icon: '🌳', cat: 'decor', kind: 'decor', cost: 20, beauty: 3, br: 2, lvl: 1, brush: 'paint', draw: { p: 'tree' } },
    { id: 'pinheiro', name: 'Pinheiro', icon: '🌲', cat: 'decor', kind: 'decor', cost: 20, beauty: 3, br: 2, lvl: 1, brush: 'paint', draw: { p: 'pine' } },
    { id: 'palmeira', name: 'Palmeira', icon: '🌴', cat: 'decor', kind: 'decor', cost: 30, beauty: 3, br: 2, lvl: 1, brush: 'paint', draw: { p: 'palm' } },
    { id: 'flores', name: 'Canteiro de Flores', icon: '🌷', cat: 'decor', kind: 'decor', cost: 15, beauty: 2, br: 1, lvl: 1, brush: 'paint', draw: { p: 'flowers' } },
    { id: 'cerca', name: 'Cerca Viva', icon: '🌿', cat: 'decor', kind: 'decor', cost: 10, beauty: 1, br: 1, lvl: 1, brush: 'paint', draw: { p: 'hedge' } },
    { id: 'banco_praca', name: 'Banco', icon: '💺', cat: 'decor', kind: 'decor', cost: 30, beauty: 2, br: 2, lvl: 1, draw: { p: 'bench' } },
    { id: 'poste', name: 'Poste de Luz', icon: '💡', cat: 'decor', kind: 'decor', cost: 40, beauty: 2, br: 2, lvl: 1, light: true, brush: 'paint', draw: { p: 'lamp' } },
    { id: 'praca', name: 'Praça', icon: '🏞️', cat: 'decor', kind: 'decor', cost: 150, beauty: 5, br: 3, lvl: 1, draw: { p: 'praca' } },
    { id: 'fonte', name: 'Fonte', icon: '⛲', cat: 'decor', kind: 'decor', cost: 250, beauty: 6, br: 3, lvl: 2, draw: { p: 'fonte' } },
    { id: 'parquinho', name: 'Parquinho', icon: '🎠', cat: 'decor', kind: 'decor', cost: 300, beauty: 7, br: 3, lvl: 2, draw: { p: 'parquinho' } },
    { id: 'mural', name: 'Mural de Arte', icon: '🎨', cat: 'decor', kind: 'decor', cost: 200, beauty: 6, br: 3, lvl: 3, draw: { p: 'mural' } },
    { id: 'estatua', name: 'Monumento', icon: '🗿', cat: 'decor', kind: 'decor', cost: 500, beauty: 9, br: 4, lvl: 4, draw: { p: 'estatua' } },

    // ---------- Terreno ----------
    { id: 't_grama', name: 'Grama', icon: '🟩', cat: 'terreno', kind: 'terrain', cost: 2, terrain: 0, brush: 'paint', lvl: 1, desc: 'Pinte o chão com grama.' },
    { id: 't_campo', name: 'Campo', icon: '🍀', cat: 'terreno', kind: 'terrain', cost: 2, terrain: 1, brush: 'paint', lvl: 1, desc: 'Grama mais escura.' },
    { id: 't_terra', name: 'Terra', icon: '🟤', cat: 'terreno', kind: 'terrain', cost: 2, terrain: 4, brush: 'paint', lvl: 1, desc: 'Chão de terra.' },
    { id: 't_areia', name: 'Areia', icon: '🟨', cat: 'terreno', kind: 'terrain', cost: 2, terrain: 3, brush: 'paint', lvl: 1, desc: 'Chão de areia.' },
    { id: 't_pedra', name: 'Pedregulho', icon: '⬛', cat: 'terreno', kind: 'terrain', cost: 2, terrain: 5, brush: 'paint', lvl: 1, desc: 'Chão de pedra.' },
    { id: 't_agua', name: 'Cavar Lago', icon: '🌊', cat: 'terreno', kind: 'terrain', cost: 30, terrain: 6, brush: 'paint', lvl: 1, beauty: 2, br: 2, desc: 'Cria água em terreno livre. Água deixa o bairro mais bonito e ajuda as hortas.' },
    { id: 't_aterrar', name: 'Aterrar', icon: '🏝️', cat: 'terreno', kind: 'terrain', cost: 30, terrain: 0, fill: true, brush: 'paint', lvl: 1, desc: 'Transforma água em terra firme.' },
    { id: 't_limpar', name: 'Limpar Mato', icon: '✂️', cat: 'terreno', kind: 'clear', cost: 5, brush: 'paint', lvl: 1, desc: 'Remove árvores, arbustos e pedras naturais.' },

    // ---------- Natureza (gerada pelo mundo) ----------
    { id: 'n_arvore', name: 'Árvore nativa', icon: '🌳', cat: 'none', kind: 'natural', beauty: 1, br: 1, draw: { p: 'tree' } },
    { id: 'n_pinheiro', name: 'Pinheiro nativo', icon: '🌲', cat: 'none', kind: 'natural', beauty: 1, br: 1, draw: { p: 'pine' } },
    { id: 'n_palmeira', name: 'Coqueiro', icon: '🌴', cat: 'none', kind: 'natural', beauty: 1, br: 1, draw: { p: 'palm' } },
    { id: 'n_arbusto', name: 'Arbusto', icon: '🌿', cat: 'none', kind: 'natural', beauty: 0, br: 0, draw: { p: 'bush' } },
    { id: 'n_pedra', name: 'Rocha', icon: '⛰️', cat: 'none', kind: 'natural', beauty: 0, br: 0, draw: { p: 'rock' } },
    { id: 'n_flores', name: 'Flores do campo', icon: '🌼', cat: 'none', kind: 'natural', beauty: 1, br: 1, draw: { p: 'wildflowers' } },

    // ---------- Novos itens (sempre no fim da lista para manter os saves compatíveis) ----------
    { id: 'ipe', name: 'Ipê Florido', icon: '🌸', cat: 'decor', kind: 'decor', cost: 35, beauty: 4, br: 2, lvl: 1, brush: 'paint', draw: { p: 'ipe' } },
    { id: 'catavento', name: 'Cata-vento', icon: '🌀', cat: 'decor', kind: 'decor', cost: 180, beauty: 4, br: 2, lvl: 2, draw: { p: 'windmill' } },
    { id: 'coreto', name: 'Coreto', icon: '🎶', cat: 'decor', kind: 'decor', cost: 400, beauty: 8, br: 3, lvl: 3, draw: { p: 'coreto' } },
    { id: 'n_ipe', name: 'Ipê nativo', icon: '🌸', cat: 'none', kind: 'natural', beauty: 2, br: 1, draw: { p: 'ipe' } },
    { id: 'laboratorio', name: 'Laboratório Comunitário', icon: '🔬', cat: 'producao', kind: 'producer', tag: 'pesquisa',
      cost: 1800, upkeep: 16, jobs: 3, research: 1.6, lvl: 5,
      desc: 'Pesquisa aplicada, tecnologia social e soluções feitas pela comunidade. Gera até 1,6 ponto de conhecimento por dia; vários laboratórios ampliam o ritmo.',
      draw: { p: 'box', h: 24, wall: '#dce8ee', roof: 'flat', roofC: '#38849a', win: 3, glass: true } },
    { id: 'escola-tecnica', name: 'Escola Técnica Comunitária', icon: '🧑‍🏫', cat: 'comunidade', kind: 'producer', tag: 'pesquisa',
      cost: 2200, upkeep: 22, jobs: 3, research: 0.65, income: 80, lvl: 4,
      desc: 'Cursos práticos de manutenção, gestão e ofícios locais. Gera conhecimento e renda de serviços de formação.',
      draw: { p: 'box', h: 25, wall: '#f2e7c9', roof: 'gable', roofC: '#4485bd', win: 3 } },
    { id: 'extensao-rural', name: 'Centro de Extensão Rural', icon: '🌱', cat: 'comunidade', kind: 'producer', tag: 'pesquisa',
      cost: 3600, upkeep: 32, jobs: 4, research: 1.05, income: 150, lvl: 5,
      desc: 'Leva conhecimento técnico às propriedades e conecta produtores a projetos de pesquisa aplicada.',
      draw: { p: 'box', h: 27, wall: '#e8e1c4', roof: 'gable', roofC: '#54834d', win: 3, awning: true } },
    { id: 'instituto-agro', name: 'Instituto Agroecológico', icon: '🌾', cat: 'producao', kind: 'producer', tag: 'pesquisa',
      cost: 5200, upkeep: 42, jobs: 5, research: 1.35, income: 190, lvl: 6,
      desc: 'Forma especialistas em solo, sementes e produção regenerativa; mantém projetos técnicos para a região.',
      draw: { p: 'box', h: 30, wall: '#e4ead6', roof: 'flat', roofC: '#398c62', win: 4, glass: true } },
    { id: 'oficina-maker', name: 'Oficina Maker Comunitária', icon: '🛠️', cat: 'producao', kind: 'producer', tag: 'pesquisa',
      cost: 6800, upkeep: 50, jobs: 5, research: 1.55, income: 260, lvl: 7,
      desc: 'Cursos de prototipagem e reparo adaptam ferramentas às necessidades locais e geram serviços.',
      draw: { p: 'box', h: 29, wall: '#d9e3eb', roof: 'gable', roofC: '#687c98', win: 3, wide: true } },
    { id: 'faculdade-comunitaria', name: 'Faculdade Comunitária', icon: '📚', cat: 'comunidade', kind: 'producer', tag: 'pesquisa',
      cost: 9200, upkeep: 72, jobs: 6, research: 2.0, income: 320, lvl: 8,
      desc: 'Cursos superiores regionais em gestão, alimentos e sustentabilidade. Amplia a pesquisa e oferece serviços especializados.',
      draw: { p: 'box', h: 35, wall: '#edf0f2', roof: 'flat', roofC: '#4b78b7', win: 4, glass: true } },
    { id: 'universidade-regional', name: 'Universidade Comunitária Regional', icon: '🏛️', cat: 'comunidade', kind: 'producer', tag: 'pesquisa',
      cost: 15000, upkeep: 110, jobs: 8, research: 2.8, income: 480, lvl: 10,
      desc: 'Integra ensino superior, pesquisa aplicada e cooperação entre comunidades; oferece a maior capacidade científica local.',
      draw: { p: 'box', h: 42, wall: '#f2eadc', roof: 'flat', roofC: '#4976a8', win: 5, glass: true } }
  ];

  // Novos conteúdos permanecem no fim para preservar os índices legados dos saves.
  ITEMS.push(
    { id: 'capril', name: 'Capril Comunitário', icon: '🐐', cat: 'producao', kind: 'producer', tag: 'agro',
      cost: 1100, upkeep: 7, jobs: 2, out: { leite: 14 }, lvl: 4,
      desc: 'Criação de pequeno porte com produção diária de leite. A saída pode ser vendida fresca ou beneficiada.',
      draw: { p: 'box', h: 20, wall: '#e5d5b6', roof: 'gable', roofC: '#8b7150', win: 2, wide: true } },
    { id: 'queijaria', name: 'Queijaria Comunitária', icon: '🧀', cat: 'producao', kind: 'processor', tag: 'cozinha',
      cost: 1600, upkeep: 14, jobs: 3, inp: { leite: 8 }, out: { queijo: 5 }, lvl: 5,
      desc: 'Transforma até 8 leites em 5 queijos por nível e dia. O beneficiamento depende do estoque de leite.',
      draw: { p: 'box', h: 22, wall: '#f3e7c9', roof: 'gable', roofC: '#d49b44', win: 3, chimney: true } },
    { id: 'conservas', name: 'Cozinha de Conservas', icon: '🫙', cat: 'producao', kind: 'processor', tag: 'cozinha',
      cost: 1450, upkeep: 11, jobs: 3, inp: { frutas: 6, hortalicas: 4 }, out: { conservas: 6 }, lvl: 4,
      desc: 'Conserva até 6 frutas e 4 hortaliças em 6 unidades por nível e dia; exige os dois insumos.',
      draw: { p: 'box', h: 20, wall: '#f4d8c6', roof: 'gable', roofC: '#bb6949', win: 2, chimney: true } },
    { id: 'mercado-agro', name: 'Mercado de Produtos Frescos', icon: '🧺', cat: 'comercio', kind: 'shop',
      cost: 1250, upkeep: 10, jobs: 2, lvl: 4,
      sell: { cap: 90, mult: 1.08, goods: ['hortalicas', 'frutas', 'ovos', 'mel', 'leite'] },
      desc: 'Canal de maior capacidade para hortaliças, frutas, ovos, mel e leite. Não vende produtos beneficiados nem artesanato.',
      draw: { p: 'box', h: 19, wall: '#f2e5c7', roof: 'flat', roofC: '#6f9f56', win: 3, awning: true } },
    { id: 'cooperativa-regional', name: 'Cooperativa Regional', icon: '🤝', cat: 'comercio', kind: 'shop',
      cost: 2600, upkeep: 18, jobs: 4, lvl: 6,
      sell: { cap: 70, mult: 1.14, goods: ['mudas', 'reciclaveis', 'fardos', 'roupas', 'artesanato', 'moveis'] },
      desc: 'Comercializa mudas e produtos de ofício/circularidade em rede regional, com margem melhor e capacidade limitada.',
      draw: { p: 'box', h: 24, wall: '#d9e8d1', roof: 'gable', roofC: '#477e5c', win: 3, awning: true, wide: true } },
    { id: 'mercado-alimentos', name: 'Mercado Comunitário de Alimentos', icon: '🥗', cat: 'comercio', kind: 'shop',
      cost: 1550, upkeep: 12, jobs: 3, lvl: 5, sell: { cap: 78, mult: 1.02, food: true },
      desc: 'Vende todos os alimentos, frescos ou beneficiados. Tem maior alcance de catálogo que o mercado fresco, mas margem menor.',
      draw: { p: 'box', h: 22, wall: '#f4e3bd', roof: 'flat', roofC: '#5d9362', win: 3, awning: true, wide: true } },
    { id: 'banca-artesanal', name: 'Banca de Artesanato Regional', icon: '🏺', cat: 'comercio', kind: 'shop',
      cost: 850, upkeep: 6, jobs: 1, lvl: 3, sell: { cap: 34, mult: 1.18, goods: ['roupas', 'artesanato', 'moveis'] },
      desc: 'Canal pequeno de maior valor para roupas, artesanato e móveis; não concorre por alimentos nem recicláveis.',
      draw: { p: 'box', h: 16, wall: '#e8c39e', roof: 'gable', roofC: '#8f6849', win: 2, awning: true } },
    { id: 'armazem-frio', name: 'Câmara Fria Cooperativa', icon: '❄️', cat: 'comercio', kind: 'storage',
      cost: 1900, upkeep: 15, jobs: 2, store: 650, lvl: 5,
      desc: 'Amplia em 650 espaços a capacidade compartilhada de estoque para organizar excedentes e preparar vendas.',
      draw: { p: 'box', h: 23, wall: '#d7e9ed', roof: 'flat', roofC: '#6395a8', win: 2, wide: true } },
    { id: 'posto-seguranca', name: 'Posto de Segurança Comunitária', icon: '🛡️', cat: 'comunidade', kind: 'service',
      cost: 1350, upkeep: 12, jobs: 2, lvl: 4, eff: { type: 'seguranca', r: 6, v: 5 },
      desc: 'Presença comunitária eleva em 5 pontos o bem-estar das moradias conectadas num raio de 6; o alcance cresce nos níveis 3 e 5.',
      draw: { p: 'box', h: 19, wall: '#e5e9ef', roof: 'flat', roofC: '#466c9b', win: 2 } },
    { id: 'terminal-rural', name: 'Terminal de Transporte Rural', icon: '🚌', cat: 'comunidade', kind: 'service',
      cost: 1800, upkeep: 14, jobs: 3, lvl: 5, eff: { type: 'transporte', r: 0, v: 0.03 },
      desc: 'Conexões coletivas ampliam em 3% a força de trabalho disponível por terminal conectado, até 3 terminais; limitado pelo teto normal de mão de obra.',
      draw: { p: 'box', h: 22, wall: '#f0d7a4', roof: 'flat', roofC: '#c47b3d', win: 3, wide: true } }
  );

  var RESEARCH_TRACKS = [
    { id: 'agro', name: 'Agroecologia', icon: '🌱', desc: 'Fortalece alimentos, sementes e produção regenerativa.' },
    { id: 'circular', name: 'Economia circular', icon: '♻️', desc: 'Melhora triagem, beneficiamento e uso do estoque.' },
    { id: 'social', name: 'Tecnologia social', icon: '🤝', desc: 'Investe nas pessoas, no trabalho e no bem-estar coletivo.' },
    { id: 'digital', name: 'Gestão inteligente', icon: '💡', desc: 'Aprimora produção, dados e canais de venda.' }
  ];

  var RESEARCH = [
    { id: 'sementes-vivas', track: 'agro', tier: 1, name: 'Banco comunitário de sementes', icon: '🌾', points: 8, cost: 350, effects: { tag: 'agro', bonus: 0.05 },
      desc: 'Seleção, troca e armazenamento de sementes crioulas. +5% de produção agroecológica.' },
    { id: 'agua-precisa', track: 'agro', tier: 2, requires: 'sementes-vivas', name: 'Irrigação de precisão', icon: '💧', points: 15, cost: 700, effects: { tag: 'agro', bonus: 0.07 },
      desc: 'Rega inteligente diminui perdas e reforça o cultivo. +7% de produção agroecológica.' },
    { id: 'solo-vivo', track: 'agro', tier: 3, requires: 'agua-precisa', name: 'Solo vivo e agrofloresta', icon: '🌳', points: 25, cost: 1200, effects: { tag: 'agro', bonus: 0.09 },
      desc: 'Integra árvores, cobertura vegetal e cultivos. +9% de produção agroecológica.' },
    { id: 'colheita-climatica', track: 'agro', tier: 4, requires: 'solo-vivo', name: 'Colheita resiliente ao clima', icon: '🌦️', points: 38, cost: 2100, effects: { tag: 'agro', bonus: 0.12 },
      desc: 'Planejamento de talhões e diversificação reduzem perdas sazonais. +12% de produção agroecológica.' },
    { id: 'design-circular', track: 'circular', tier: 1, name: 'Design sem desperdício', icon: '♻️', points: 8, cost: 350, effects: { recycling: 0.07 },
      desc: 'Separação na origem melhora a coleta. +7% de rendimento nas cadeias de reciclagem.' },
    { id: 'processo-limpo', track: 'circular', tier: 2, requires: 'design-circular', name: 'Beneficiamento eficiente', icon: '⚙️', points: 15, cost: 700, effects: { processor: 0.08 },
      desc: 'Fluxos e equipamentos mais eficientes. +8% na escala de beneficiamento.' },
    { id: 'logistica-reversa', track: 'circular', tier: 3, requires: 'processo-limpo', name: 'Logística reversa', icon: '🚚', points: 25, cost: 1200, effects: { recycling: 0.10, storage: 60 },
      desc: 'Materiais retornam à cadeia. +10% de reciclagem e 60 espaços extras de estoque.' },
    { id: 'zero-residuo', track: 'circular', tier: 4, requires: 'logistica-reversa', name: 'Polo de resíduo zero', icon: '🌎', points: 38, cost: 2100, effects: { recycling: 0.13, processor: 0.08, storage: 100 },
      desc: 'Fecha ciclos de produção. +13% de reciclagem, +8% de beneficiamento e 100 espaços de estoque.' },
    { id: 'formacao-tecnica', track: 'social', tier: 1, name: 'Formação técnica popular', icon: '🎓', points: 8, cost: 350, effects: { productivity: 0.04 },
      desc: 'Aprendizagem entre pares transforma capacitação em renda. +4% de produtividade geral.' },
    { id: 'rede-de-cuidado', track: 'social', tier: 2, requires: 'formacao-tecnica', name: 'Rede comunitária de cuidado', icon: '🫶', points: 15, cost: 700, effects: { well: 4 },
      desc: 'Cooperação, saúde preventiva e cuidado ampliam o bem-estar em 4 pontos.' },
    { id: 'gestao-democratica', track: 'social', tier: 3, requires: 'rede-de-cuidado', name: 'Gestão cooperativa democrática', icon: '🗳️', points: 25, cost: 1200, effects: { workforce: 0.035, price: 0.035 },
      desc: 'Decisão participativa amplia a força de trabalho disponível e valoriza vendas em 3,5%.' },
    { id: 'territorio-inclusivo', track: 'social', tier: 4, requires: 'gestao-democratica', name: 'Território inclusivo', icon: '🏘️', points: 38, cost: 2100, effects: { well: 6, workforce: 0.035 },
      desc: 'Acessibilidade e inclusão elevam o bem-estar em 6 pontos e liberam mais 3,5% de trabalhadores.' },
    { id: 'automacao-apropriada', track: 'digital', tier: 1, name: 'Automação apropriada', icon: '🦾', points: 8, cost: 350, effects: { productivity: 0.05 },
      desc: 'Ferramentas abertas aliviam tarefas repetitivas. +5% de produtividade geral.' },
    { id: 'gestao-por-dados', track: 'digital', tier: 2, requires: 'automacao-apropriada', name: 'Gestão por dados', icon: '📊', points: 15, cost: 700, effects: { productivity: 0.06, research: 0.10 },
      desc: 'Indicadores melhoram decisões e aceleram a aprendizagem. +6% de produtividade e +10% de pesquisa.' },
    { id: 'mercado-em-rede', track: 'digital', tier: 3, requires: 'gestao-por-dados', name: 'Mercado solidário em rede', icon: '📱', points: 25, cost: 1200, effects: { sales: 0.10, price: 0.04 },
      desc: 'Catálogo unificado conecta produtoras e compradores. +10% de capacidade de venda e +4% de valor.' },
    { id: 'centro-inovacao', track: 'digital', tier: 4, requires: 'mercado-em-rede', name: 'Centro de inovação aberta', icon: '🧠', points: 38, cost: 2100, effects: { productivity: 0.08, research: 0.15 },
      desc: 'Tecnologia compartilhada combina saber local e inovação. +8% de produtividade e +15% de pesquisa.' },
    { id: 'agro-analise-solo', track: 'agro', tier: 5, requires: 'colheita-climatica', name: 'Análise comunitária do solo', icon: '🧪', points: 52, cost: 2800, effects: { tag: 'agro', bonus: 0.04 },
      desc: 'Análises locais ajustam o manejo a cada área. +4% de produção agroecológica.' },
    { id: 'manejo-biologico', track: 'agro', tier: 6, requires: 'agro-analise-solo', name: 'Manejo biológico integrado', icon: '🐞', points: 64, cost: 3800, effects: { tag: 'agro', bonus: 0.04 },
      desc: 'Práticas preventivas reduzem perdas sem depender de insumos externos. +4% de produção agroecológica.' },
    { id: 'sementes-adaptadas', track: 'agro', tier: 7, requires: 'manejo-biologico', name: 'Melhoramento participativo de sementes', icon: '🌻', points: 76, cost: 5000, effects: { tag: 'agro', bonus: 0.045 },
      desc: 'Famílias produtoras selecionam variedades adaptadas ao território. +4,5% de produção agroecológica.' },
    { id: 'sistemas-regenerativos', track: 'agro', tier: 8, requires: 'sementes-adaptadas', name: 'Sistemas regenerativos regionais', icon: '🌳', points: 90, cost: 6500, effects: { tag: 'agro', bonus: 0.05 },
      desc: 'Integra cultivos, árvores e proteção do solo em escala regional. +5% de produção agroecológica.' },
    { id: 'reuso-agua', track: 'circular', tier: 5, requires: 'zero-residuo', name: 'Reuso seguro da água', icon: '💧', points: 52, cost: 2800, effects: { processor: 0.04, storage: 40 },
      desc: 'Melhor controle de fluxos reduz perdas no beneficiamento e amplia o estoque em 40 espaços.' },
    { id: 'rastreio-circular', track: 'circular', tier: 6, requires: 'reuso-agua', name: 'Rastreabilidade de materiais', icon: '🔁', points: 64, cost: 3800, effects: { recycling: 0.05 },
      desc: 'Cooperativas acompanham materiais recuperáveis. +5% de rendimento na cadeia de reciclagem.' },
    { id: 'compostagem-comunitaria', track: 'circular', tier: 7, requires: 'rastreio-circular', name: 'Compostagem comunitária', icon: '🍂', points: 76, cost: 5000, effects: { recycling: 0.05, storage: 60 },
      desc: 'Resíduos orgânicos voltam ao ciclo produtivo. +5% de reciclagem e 60 espaços de estoque.' },
    { id: 'cadeias-locais', track: 'circular', tier: 8, requires: 'compostagem-comunitaria', name: 'Cadeias locais de baixo desperdício', icon: '📦', points: 90, cost: 6500, effects: { processor: 0.05, sales: 0.04 },
      desc: 'Coordenação entre produção e venda melhora o beneficiamento e a capacidade de venda em 4%.' },
    { id: 'saude-trabalho', track: 'social', tier: 5, requires: 'territorio-inclusivo', name: 'Saúde e segurança do trabalho', icon: '🩺', points: 52, cost: 2800, effects: { well: 2 },
      desc: 'Prevenção e ambientes de trabalho mais seguros elevam o bem-estar em 2 pontos.' },
    { id: 'inclusao-digital', track: 'social', tier: 6, requires: 'saude-trabalho', name: 'Inclusão digital e acessibilidade', icon: '♿', points: 64, cost: 3800, effects: { workforce: 0.02 },
      desc: 'Formação acessível aproxima mais moradores das atividades. +2% de força de trabalho disponível.' },
    { id: 'juventude-rural', track: 'social', tier: 7, requires: 'inclusao-digital', name: 'Juventude e sucessão rural', icon: '🌟', points: 76, cost: 5000, effects: { well: 2, workforce: 0.02 },
      desc: 'Novos percursos de formação apoiam a permanência e participação dos jovens. +2 de bem-estar e +2% de força de trabalho.' },
    { id: 'governanca-rede', track: 'social', tier: 8, requires: 'juventude-rural', name: 'Governança de redes comunitárias', icon: '🤝', points: 90, cost: 6500, effects: { price: 0.02, well: 2 },
      desc: 'Acordos transparentes fortalecem a cooperação regional. +2% no valor das vendas e +2 de bem-estar.' },
    { id: 'dados-abertos', track: 'digital', tier: 5, requires: 'centro-inovacao', name: 'Dados abertos para a comunidade', icon: '📡', points: 52, cost: 2800, effects: { research: 0.08 },
      desc: 'Indicadores compartilhados aceleram a aprendizagem coletiva. +8% de geração de conhecimento.' },
    { id: 'manutencao-preditiva', track: 'digital', tier: 6, requires: 'dados-abertos', name: 'Manutenção preventiva colaborativa', icon: '🔧', points: 64, cost: 3800, effects: { productivity: 0.035 },
      desc: 'Reparos planejados reduzem interrupções nas operações. +3,5% de produtividade.' },
    { id: 'automacao-cooperativa', track: 'digital', tier: 7, requires: 'manutencao-preditiva', name: 'Automação cooperativa apropriada', icon: '⚙️', points: 76, cost: 5000, effects: { productivity: 0.035 },
      desc: 'Equipamentos compartilhados apoiam tarefas repetitivas. +3,5% de produtividade.' },
    { id: 'plataforma-regional', track: 'digital', tier: 8, requires: 'automacao-cooperativa', name: 'Plataforma regional de serviços', icon: '🌐', points: 90, cost: 6500, effects: { sales: 0.05, price: 0.02 },
      desc: 'Redes locais coordenam serviços e mercados. +5% de capacidade de venda e +2% no valor.' }
  ];
  var RESEARCH_BY_ID = {};
  RESEARCH.forEach(function (technology) { RESEARCH_BY_ID[technology.id] = technology; });

  var BY_ID = {};
  ITEMS.forEach(function (it, n) { it.num = n; BY_ID[it.id] = it; });

  var BRANCHES = [
    { id: 'agro', name: 'Agricultura Familiar', icon: '🥬', tag: 'agro', starters: ['horta', 'galinheiro', 'pomar'],
      desc: 'Hortas, pomares, galinheiros e apiários. Comida boa e renda no campo.' },
    { id: 'recicla', name: 'Cooperativa de Reciclagem', icon: '♻️', tag: 'recicla', starters: ['coleta', 'triagem'],
      desc: 'Coleta, triagem e venda de recicláveis. Renda e cidade limpa.' },
    { id: 'cozinha', name: 'Cozinha e Panificação', icon: '🍞', tag: 'cozinha', starters: ['padaria', 'cozinha', 'galinheiro', 'horta'],
      desc: 'Padaria, marmitas e doces caseiros com ingredientes locais.' },
    { id: 'moda', name: 'Costura e Moda', icon: '🧵', tag: 'moda', starters: ['costura'],
      desc: 'Ateliês de costura e confecção de roupas.' },
    { id: 'arte', name: 'Artesanato e Turismo', icon: '🏺', tag: 'arte', starters: ['artesanato', 'pousada'],
      desc: 'Arte local, ateliês e turismo comunitário.' },
    { id: 'tech', name: 'Tecnologia e Serviços', icon: '💻', tag: 'tech', starters: ['tecnologia'],
      desc: 'Inclusão digital, serviços e programação.' },
    { id: 'livre', name: 'Personalizado', icon: '✨', tag: null, starters: [],
      desc: 'Invente o seu ramo! Sem foco único: +10% de produção em tudo.' }
  ];
  var BRANCH_BONUS = 0.25, FREE_BONUS = 0.10;

  var PRESETS = [
    { id: 'rio', name: 'Vale do Rio', icon: '🏞️', desc: 'Um rio corta o vale, com matas e colinas.' },
    { id: 'litoral', name: 'Litoral', icon: '🏖️', desc: 'Praia, coqueiros e mar de um lado do mapa.' },
    { id: 'lagos', name: 'Terra dos Lagos', icon: '💧', desc: 'Vários lagos e muito verde.' },
    { id: 'cerrado', name: 'Cerrado', icon: '🌾', desc: 'Clima seco, chão de terra e um riacho.' }
  ];

  var COLORS = ['#e4572e', '#f3a712', '#29bf12', '#2e86de', '#8e44ad', '#e84393', '#16a085', '#34495e',
    '#b84a62', '#7b61a8', '#c47b2a', '#398c78', '#587aa8', '#758c3a', '#9a5f46', '#52636d'];
  var COLOR_NAMES = ['Terracota', 'Âmbar', 'Folha', 'Azul', 'Violeta', 'Rosa', 'Turquesa', 'Grafite',
    'Framboesa', 'Lavanda', 'Barro', 'Jade', 'Azul ardósia', 'Oliva', 'Cobre', 'Aço'];
  var PROJECT_SYMBOLS = [
    { emoji: '🌱', label: 'Broto', category: 'Natureza' },
    { emoji: '🌳', label: 'Árvore', category: 'Natureza' },
    { emoji: '🌻', label: 'Girassol', category: 'Natureza' },
    { emoji: '🌼', label: 'Flor', category: 'Natureza' },
    { emoji: '🌿', label: 'Folhas', category: 'Natureza' },
    { emoji: '🌾', label: 'Colheita', category: 'Natureza' },
    { emoji: '🍀', label: 'Trevo', category: 'Natureza' },
    { emoji: '🌵', label: 'Mandacaru', category: 'Natureza' },
    { emoji: '🤝', label: 'União', category: 'Comunidade' },
    { emoji: '🏡', label: 'Lar', category: 'Comunidade' },
    { emoji: '🐝', label: 'Comunidade', category: 'Comunidade' },
    { emoji: '❤️', label: 'Cuidado', category: 'Comunidade' },
    { emoji: '🫶', label: 'Acolhimento', category: 'Comunidade' },
    { emoji: '💚', label: 'Cuidado', category: 'Comunidade' },
    { emoji: '👨‍👩‍👧‍👦', label: 'Família', category: 'Comunidade' },
    { emoji: '🏘️', label: 'Vizinhança', category: 'Comunidade' },
    { emoji: '🧑‍🤝‍🧑', label: 'Coletivo', category: 'Comunidade' },
    { emoji: '🧺', label: 'Colheita', category: 'Produção' },
    { emoji: '🥬', label: 'Horta', category: 'Produção' },
    { emoji: '🍞', label: 'Pão', category: 'Produção' },
    { emoji: '🍯', label: 'Mel', category: 'Produção' },
    { emoji: '🐔', label: 'Galinheiro', category: 'Produção' },
    { emoji: '🧵', label: 'Costura', category: 'Produção' },
    { emoji: '🏺', label: 'Artesanato', category: 'Produção' },
    { emoji: '🪴', label: 'Viveiro', category: 'Produção' },
    { emoji: '🛒', label: 'Comércio', category: 'Comércio' },
    { emoji: '🏪', label: 'Loja', category: 'Comércio' },
    { emoji: '🏬', label: 'Armazém', category: 'Comércio' },
    { emoji: '🧁', label: 'Doces', category: 'Comércio' },
    { emoji: '📦', label: 'Entregas', category: 'Comércio' },
    { emoji: '💰', label: 'Renda', category: 'Comércio' },
    { emoji: '🎓', label: 'Educação', category: 'Educação e cuidado' },
    { emoji: '🧸', label: 'Infância', category: 'Educação e cuidado' },
    { emoji: '🏥', label: 'Saúde', category: 'Educação e cuidado' },
    { emoji: '📚', label: 'Aprendizado', category: 'Educação e cuidado' },
    { emoji: '🩺', label: 'Bem-estar', category: 'Educação e cuidado' },
    { emoji: '🛠️', label: 'Trabalho', category: 'Construção e energia' },
    { emoji: '🔨', label: 'Ofício', category: 'Construção e energia' },
    { emoji: '☀️', label: 'Energia solar', category: 'Construção e energia' },
    { emoji: '🔆', label: 'Energia', category: 'Construção e energia' },
    { emoji: '💧', label: 'Água', category: 'Construção e energia' },
    { emoji: '🧱', label: 'Construção', category: 'Construção e energia' },
    { emoji: '♻️', label: 'Reciclagem', category: 'Construção e energia' },
    { emoji: '⭐', label: 'Estrela', category: 'Objetivos e esperança' },
    { emoji: '🎯', label: 'Meta', category: 'Objetivos e esperança' },
    { emoji: '🌈', label: 'Esperança', category: 'Objetivos e esperança' },
    { emoji: '✨', label: 'Inspiração', category: 'Objetivos e esperança' },
    { emoji: '🕊️', label: 'Paz', category: 'Objetivos e esperança' },
    { emoji: '🚀', label: 'Futuro', category: 'Objetivos e esperança' }
  ];
  var EMOJIS = PROJECT_SYMBOLS.map(function (symbol) { return symbol.emoji; });

  var LEVELS = [0, 100, 320, 800, 1600, 3000, 5000, 8000, 12000, 18000];
  var LEVEL_NAMES = ['Semente', 'Broto', 'Muda', 'Raiz Forte', 'Árvore Jovem', 'Referência', 'Rede Solidária', 'Polo Regional', 'Inspiração', 'Lenda'];

  var MISSIONS = [
    { id: 'hq', title: 'Funde seu projeto', desc: 'Construa o Centro Comunitário.', hint: 'Toque em um terreno livre no mapa.', goal: 1, stat: 'hq', reward: 0 },
    { id: 'road', title: 'Abra caminhos', desc: 'Faça 6 trechos de estrada ligados ao Centro.', hint: 'Toque em 🛣️ Vias e arraste o dedo começando ao lado do Centro.', goal: 6, stat: 'roads', reward: 150 },
    { id: 'casas', title: 'Lar doce lar', desc: 'Construa 3 casas ao lado das estradas.', hint: 'Em 🏘️ Comunidade escolha Casa e toque ao lado de uma estrada.', goal: 3, stat: 'houses', reward: 300 },
    { id: 'prod', title: 'Mãos à obra', desc: 'Construa 2 unidades de produção ligadas à estrada.', hint: 'Abra 🌾 Produção. Hortas e galinheiros são baratos para começar.', goal: 2, stat: 'producers', reward: 300 },
    { id: 'venda', title: 'Hora de vender', desc: 'Construa uma Feira Livre (a Loja Solidária abre no nível 2).', hint: 'Toque nesta missão: ela abre 🛒 Comércio com a Feira Livre pronta. Sem ponto de venda, a produção encalha.', goal: 1, stat: 'shops', reward: 400 },
    { id: 'emp6', title: 'Primeiros empregos', desc: 'Tenha 6 pessoas trabalhando.', hint: 'Mais casas = mais gente disponível. Mais construções = mais vagas.', goal: 6, stat: 'employed', reward: 500 },
    { id: 'decor', title: 'Bairro bonito', desc: 'Coloque 10 decorações.', hint: 'Árvores, flores e bancos (🌳 Decorar) aumentam o bem-estar.', goal: 10, stat: 'decor', reward: 300 },
    { id: 'lucro', title: 'No azul', desc: 'Feche um dia com lucro de R$ 100.', hint: 'Lucro = vendas - salários - manutenção. Veja o painel do projeto.', goal: 100, stat: 'profit', reward: 600 },
    { id: 'cadeia', title: 'Cadeia produtiva', desc: 'Construa uma unidade de beneficiamento.', hint: 'Cozinha, Padaria, Triagem ou Fábrica de Doces transformam produtos em itens de maior valor.', goal: 1, stat: 'processors', reward: 800 },
    { id: 'emp15', title: 'Gerando oportunidades', desc: 'Tenha 15 pessoas trabalhando.', hint: 'Creches liberam mais pessoas para trabalhar.', goal: 15, stat: 'employed', reward: 1000 },
    { id: 'bem70', title: 'Comunidade feliz', desc: 'Alcance 70% de bem-estar.', hint: 'Decoração perto das casas, emprego e serviços (creche, escola, saúde).', goal: 70, stat: 'well', reward: 800 },
    { id: 'escola', title: 'Capacitação', desc: 'Construa uma Escola de Capacitação.', hint: 'Cada escola aumenta a produtividade de todo o projeto.', goal: 1, stat: 'escola', reward: 1000 },
    { id: 'fat600', title: 'Negócio sustentável', desc: 'Fature R$ 600 em um único dia.', hint: 'Garanta pontos de venda suficientes e produtos de maior valor.', goal: 600, stat: 'revenue', reward: 1500 },
    { id: 'emp30', title: 'Projeto que transforma', desc: 'Tenha 30 pessoas trabalhando.', hint: 'Sobrados abrigam 10 pessoas.', goal: 30, stat: 'employed', reward: 2000 },
    { id: 'renda10k', title: 'Renda que circula', desc: 'Distribua R$ 10.000 em salários no total.', hint: 'Todo salário pago é renda para a comunidade.', goal: 10000, stat: 'totalWages', reward: 2500 },
    { id: 'lvl6', title: 'Referência regional', desc: 'Alcance o nível 6 de impacto.', hint: 'Empregos e vendas geram pontos de impacto.', goal: 6, stat: 'level', reward: 3000 },
    { id: 'emp60', title: 'Polo de trabalho e renda', desc: 'Tenha 60 pessoas trabalhando.', hint: 'Melhore construções até o nível 5 para abrir mais vagas e capacidade.', goal: 60, stat: 'employed', reward: 5000 },
    { id: 'lvl10', title: 'Lenda da economia solidária', desc: 'Alcance o nível 10.', hint: 'Você chegou longe. Continue construindo do seu jeito!', goal: 10, stat: 'level', reward: 10000 },
    { id: 'pesquisa3', title: 'Ciência para a comunidade', desc: 'Conclua três pesquisas aplicadas.', hint: 'Abra o painel do projeto, entre em Pesquisa e invista num laboratório ou centro tecnológico.', goal: 3, stat: 'research', reward: 5000 },
    { id: 'pesquisa8', title: 'Conhecimento em rede', desc: 'Conclua oito pesquisas comunitárias.', hint: 'Combine diferentes linhas de pesquisa para ampliar o impacto.', goal: 8, stat: 'research', reward: 14000 },
    { id: 'pesquisa12', title: 'Inovação compartilhada', desc: 'Conclua doze pesquisas comunitárias.', hint: 'Escolas, centros de tecnologia e laboratórios produzem conhecimento todos os dias.', goal: 12, stat: 'research', reward: 28000 },
    { id: 'pesquisa16', title: 'Referência em inovação solidária', desc: 'Conclua 16 pesquisas comunitárias.', hint: 'As quatro linhas já avançaram; continue com cursos e projetos aplicados de nível regional.', goal: 16, stat: 'research', reward: 60000 },
    { id: 'pesquisa20', title: 'Formação técnica regional', desc: 'Conclua 20 pesquisas e cursos aplicados.', hint: 'Escolas técnicas e centros de extensão ampliam a formação profissional.', goal: 20, stat: 'research', reward: 12000 },
    { id: 'pesquisa24', title: 'Ciência em cooperação', desc: 'Conclua 24 pesquisas comunitárias.', hint: 'Institutos, oficinas e cooperativas podem aprofundar diferentes especializações.', goal: 24, stat: 'research', reward: 18000 },
    { id: 'pesquisa28', title: 'Polo de conhecimento', desc: 'Conclua 28 pesquisas comunitárias.', hint: 'Faculdades e universidades regionais sustentam projetos de longo prazo.', goal: 28, stat: 'research', reward: 26000 },
    { id: 'pesquisa32', title: 'Universidade viva', desc: 'Conclua as 32 pesquisas das quatro linhas.', hint: 'Continue desenvolvendo a comunidade: a pesquisa aplicada não encerra a partida.', goal: 32, stat: 'research', reward: 40000 }
  ];

  // v1.5.0: fila principal reordenada. A pesquisa entra logo depois da Escola e o nível 10 fica por último.
  // MISSIONS_1_4 guarda a ordem antiga para migrar saves sem pagar recompensa duas vezes.
  var MISSIONS_1_4 = MISSIONS.slice();
  var MISSION_BY_ID = {};
  MISSIONS.forEach(function (m) { MISSION_BY_ID[m.id] = m; });
  var MISSION_QUEUE = ['hq', 'road', 'casas', 'prod', 'venda', 'emp6', 'decor', 'lucro', 'cadeia', 'emp15', 'bem70', 'escola',
    'pesquisa3', 'fat600', 'emp30', 'pesquisa8', 'renda10k', 'lvl6', 'emp60', 'pesquisa12', 'pesquisa16', 'pesquisa20',
    'pesquisa24', 'pesquisa28', 'pesquisa32', 'lvl10'];
  MISSIONS = MISSION_QUEUE.map(function (id) { return MISSION_BY_ID[id]; });

  // Metas que podem ficar mais leves no começo sem endurecer a economia.
  function missionGoal(s, m) {
    if (!m) return 0;
    if (m.id === 'bem70') return (s && s.missionsDone && s.missionsDone.indexOf('escola') >= 0) ? 70 : 65;
    return m.goal;
  }
  function missionCurrent(s) { return s ? MISSIONS[s.mission] : null; }

  // Pesquisa e marcos de nível são trilhas paralelas: aparecem na lista e pagam recompensa,
  // mas não seguram a missão atual. Assim nenhuma missão principal vira parede.
  function isParallelMission(m) { return !!m && (m.id.indexOf('pesquisa') === 0 || m.id === 'lvl6' || m.id === 'lvl10'); }
  function nextMissionIndex(done) {
    for (var idx = 0; idx < MISSIONS.length; idx++) {
      var m = MISSIONS[idx];
      if (done.indexOf(m.id) >= 0) continue;
      if (isParallelMission(m)) continue;
      return idx;
    }
    return -1;
  }

  // Converte o índice antigo (1.4.0) para a lista de ids já cumpridos e acha a nova missão atual.
  function migrateMissions(s) {
    if (!s) return;
    if (!Array.isArray(s.missionsDone)) {
      var n = Math.max(0, Math.min(MISSIONS_1_4.length, s.mission || 0));
      s.missionsDone = MISSIONS_1_4.slice(0, n).map(function (m) { return m.id; });
    }
    s.mission = nextMissionIndex(s.missionsDone);
    if (s.missionDay == null) s.missionDay = s.day || 1;
  }

  // v1.1: atalho de cada missão (toque na faixa da missão). tools: em ordem de preferência; modal: abre um painel.
  var MISSION_GO = {
    road: { cat: 'vias', tools: ['estrada'] },
    casas: { cat: 'comunidade', tools: ['casa'] },
    prod: { cat: 'producao', tools: ['horta', 'galinheiro', 'pomar', 'coleta'] },
    venda: { cat: 'comercio', tools: ['feira', 'loja'] },
    emp6: { cat: 'comunidade', tools: ['casa'] },
    decor: { cat: 'decor', tools: ['arvore', 'flores', 'banco_praca'] },
    lucro: { modal: 'projeto' },
    cadeia: { cat: 'producao', tools: ['padaria', 'cozinha', 'doceria', 'triagem'] },
    emp15: { cat: 'comunidade', tools: ['creche', 'casa'] },
    bem70: { cat: 'decor', tools: ['flores', 'arvore', 'praca'] },
    escola: { cat: 'comunidade', tools: ['escola'] },
    fat600: { cat: 'comercio', tools: ['loja', 'feira'] },
    emp30: { cat: 'comunidade', tools: ['sobrado', 'casa'] },
    renda10k: { modal: 'projeto' }, lvl6: { modal: 'projeto' }, emp60: { modal: 'projeto' }, lvl10: { modal: 'projeto' },
    pesquisa3: { modal: 'pesquisa' }, pesquisa8: { modal: 'pesquisa' }, pesquisa12: { modal: 'pesquisa' }, pesquisa16: { modal: 'pesquisa' },
    pesquisa20: { modal: 'pesquisa' }, pesquisa24: { modal: 'pesquisa' }, pesquisa28: { modal: 'pesquisa' }, pesquisa32: { modal: 'pesquisa' }
  };

  // v1.2: eventos com decisão. need: quando podem acontecer; def: escolha aplicada se ninguém decidir até o fim do dia seguinte.
  // Efeitos: money (R$), eff/mult/add/days (prod, agro, proc, sell, price, upkeep, well), eff2... (segundo efeito), loan [valor, parcela, dias].
  var DECISIONS = [
    { id: 'compra', icon: '🧺', title: 'Compra coletiva de insumos', need: 'producers2',
      text: 'Três cooperativas vizinhas propõem comprar sementes, ração e embalagens juntas, com desconto.',
      options: [{ label: 'Participar (−R$ 300)', money: -300, eff: 'upkeep', mult: 0.6, days: 10, result: 'Manutenção 40% menor por 10 dias.' },
        { label: 'Recusar', def: true, result: 'Tudo segue como antes.' }] },
    { id: 'temporal', icon: '⛈️', title: 'Previsão de temporal', need: 'agro',
      text: 'A Defesa Civil avisa que vem chuva forte. Dá para cobrir as hortas e reforçar os galinheiros.',
      options: [{ label: 'Proteger a produção (−R$ 200)', money: -200, result: 'A produção agrícola passou ilesa pelo temporal.' },
        { label: 'Arriscar', def: true, eff: 'agro', mult: 0.7, days: 3, result: 'O temporal derrubou a produção agrícola: −30% por 3 dias.' }] },
    { id: 'restaurante', icon: '🍽️', title: 'Pedido de um restaurante da cidade', need: 'food',
      text: 'Um restaurante quer comprar alimentos do projeto por cinco dias, pagando mais, com entregas diárias puxadas.',
      options: [{ label: 'Fechar o contrato', eff: 'price', mult: 1.25, days: 5, eff2: 'well', add2: -4, days2: 5, result: 'Preços +25% por 5 dias; a equipe cansa um pouco (bem-estar −4).' },
        { label: 'Recusar', def: true, result: 'O restaurante procurou outro fornecedor.' }] },
    { id: 'mutirao', icon: '🤝', title: 'Mutirão comunitário', need: 'houses3',
      text: 'Moradores sugerem um dia de mutirão para pintar casas e limpar a praça.',
      options: [{ label: 'Fazer o mutirão', eff: 'prod', mult: 0.8, days: 1, eff2: 'well', add2: 8, days2: 6, result: 'Produção −20% hoje; bem-estar +8 por 6 dias.' },
        { label: 'Manter a rotina', def: true, result: 'O mutirão ficou para outra vez.' }] },
    { id: 'credito', icon: '🏦', title: 'Microcrédito solidário', need: 'creditOk',
      text: 'Um banco comunitário oferece R$ 2.000 com parcelas menores a projetos bem avaliados pela comunidade (bem-estar ≥ 60%).',
      options: [{ label: 'Contratar (R$ 2.000 em 90 × R$ 25)', loan: [2000, 25, 90], result: 'Crédito liberado: +R$ 2.000, parcelas de R$ 25 por 90 dias.' },
        { label: 'Dispensar', def: true, result: 'Nenhuma dívida nova.' }] },
    { id: 'proposta', icon: '📝', title: 'Edital com proposta escrita', need: 'active',
      text: 'Uma fundação abriu um edital. Escrever a proposta tira gente da produção por três dias.',
      options: [{ label: 'Escrever a proposta', money: 900, eff: 'prod', mult: 0.9, days: 3, result: 'Proposta aprovada: +R$ 900, com produção −10% por 3 dias.' },
        { label: 'Deixar passar', def: true, result: 'Fica para o próximo edital.' }] },
    { id: 'praga', icon: '🐛', title: 'Praga na horta', need: 'agro',
      text: 'Pulgões apareceram nas plantações. O controle biológico com joaninhas resolve, mas custa.',
      options: [{ label: 'Controle biológico (−R$ 150)', money: -150, result: 'As joaninhas resolveram: nenhuma perda.' },
        { label: 'Esperar passar', def: true, eff: 'agro', mult: 0.75, days: 4, result: 'A praga reduziu a produção agrícola: −25% por 4 dias.' }] },
    { id: 'voluntaria', icon: '🧑‍🏫', title: 'Voluntária especialista', need: 'jobs',
      text: 'Uma engenheira de produção aposentada quer passar uma semana ajudando a organizar o trabalho.',
      options: [{ label: 'Receber (−R$ 100 de hospedagem)', money: -100, eff: 'prod', mult: 1.12, days: 6, result: 'Produtividade +12% por 6 dias.' },
        { label: 'Agradecer e recusar', def: true, result: 'Quem sabe numa próxima.' }] },
    { id: 'turistas', icon: '🚌', title: 'Excursão de turistas', need: 'shops',
      text: 'Um ônibus de turistas vai passar pelo bairro. Dá para estender o horário dos pontos de venda.',
      options: [{ label: 'Estender o horário', eff: 'sell', mult: 1.4, days: 2, eff2: 'well', add2: -3, days2: 2, result: 'Vendas +40% por 2 dias; equipe mais cansada (bem-estar −3).' },
        { label: 'Manter o horário', def: true, result: 'Os turistas passaram direto.' }] },
    { id: 'fornecedor', icon: '🚚', title: 'Atraso do fornecedor', need: 'processors',
      text: 'O fornecedor de embalagens atrasou. Outro entrega amanhã, mais caro.',
      options: [{ label: 'Comprar do outro (−R$ 250)', money: -250, result: 'O beneficiamento seguiu normal.' },
        { label: 'Esperar', def: true, eff: 'proc', mult: 0.7, days: 3, result: 'Beneficiamento −30% por 3 dias.' }] },
    { id: 'merenda', icon: '🏫', title: 'Merenda da escola municipal', need: 'food',
      text: 'A escola quer comprar alimentos para a merenda e paga à vista, mas a feira fica desabastecida.',
      options: [{ label: 'Vender para a escola (+R$ 450)', money: 450, eff: 'sell', mult: 0.75, days: 3, result: '+R$ 450 agora; vendas −25% por 3 dias.' },
        { label: 'Manter as vendas na feira', def: true, result: 'A feira seguiu abastecida.' }] },
    { id: 'curso_gestao', icon: '🎓', title: 'Curso de gestão cooperativa', need: 'jobs',
      text: 'Uma universidade oferece um curso de gestão para a equipe, com taxa de inscrição.',
      options: [{ label: 'Inscrever a equipe (−R$ 400)', money: -400, eff: 'prod', mult: 1.15, days: 8, result: 'Produtividade +15% por 8 dias.' },
        { label: 'Recusar', def: true, result: 'O curso ficou para depois.' }] },
    { id: 'conserto', icon: '🔧', title: 'Máquina com defeito', need: 'producers2',
      text: 'Uma máquina começou a falhar. Dá para consertar agora ou ir improvisando.',
      options: [{ label: 'Consertar agora (−R$ 300)', money: -300, result: 'Tudo funcionando de novo.' },
        { label: 'Improvisar', def: true, eff: 'prod', mult: 0.85, days: 4, result: 'Produção −15% por 4 dias.' }] }
  ];
  var DECISIONS_BY_ID = {};
  DECISIONS.forEach(function (d) { DECISIONS_BY_ID[d.id] = d; });

  // v1.3: alavancas de gestão (a partir do nível 3). O padrão (justo/básico) é exatamente o comportamento antigo.
  var POLICY_LEVEL = 3;
  var POLICIES = {
    price: {
      popular: { name: 'Popular', icon: '🫶', p: -0.10, cap: 1.15, well: 2, desc: 'preço −10%, vende +15% e a comunidade agradece (bem-estar +2)' },
      justo: { name: 'Justo', icon: '⚖️', p: 0, cap: 1, well: 0, desc: 'preço de referência (padrão)' },
      premium: { name: 'Premium', icon: '💎', p: 0.15, cap: 0.775, well: -2, desc: 'preço +15%, vende 22% menos (bem-estar −2)' }
    },
    wage: {
      enxuto: { name: 'Enxuto', icon: '🪙', wage: 16, prod: 0.97, well: -6, desc: 'R$ 16/dia: custo menor, equipe desanimada (produção −3%, bem-estar −6)' },
      basico: { name: 'Básico', icon: '🤝', wage: 18, prod: 1, well: 0, desc: 'R$ 18/dia (padrão)' },
      justo: { name: 'Justo', icon: '💚', wage: 21, prod: 1.05, well: 6, desc: 'R$ 21/dia: produção +5% e bem-estar +6' }
    }
  };

  // v1.3: três missões próprias de cada vertente, em paralelo à fila principal, a partir do nível 3
  var BRANCH_MISSIONS = {
    agro: [
      { title: 'Cinturão verde', desc: 'Tenha 4 unidades da agricultura familiar.', stat: 'tag:agro', goal: 4, reward: 800, go: { cat: 'producao', tools: ['horta', 'pomar', 'galinheiro', 'apiario'] } },
      { title: 'Mel e polinização', desc: 'Construa um Apiário.', stat: 'count:apiario', goal: 1, reward: 1200, go: { cat: 'producao', tools: ['apiario'] } },
      { title: 'Feira forte', desc: 'Fature R$ 900 em um único dia.', stat: 'revenue', goal: 900, reward: 2000, go: { cat: 'comercio', tools: ['loja', 'feira'] } }],
    recicla: [
      { title: 'Pontos de coleta', desc: 'Tenha 3 Pontos de Coleta.', stat: 'count:coleta', goal: 3, reward: 800, go: { cat: 'producao', tools: ['coleta'] } },
      { title: 'Triagem organizada', desc: 'Tenha 2 Galpões de Triagem.', stat: 'count:triagem', goal: 2, reward: 1200, go: { cat: 'producao', tools: ['triagem'] } },
      { title: 'Cidade limpa, gente trabalhando', desc: 'Tenha 20 pessoas trabalhando.', stat: 'employed', goal: 20, reward: 2000, go: { cat: 'comunidade', tools: ['casa', 'creche'] } }],
    cozinha: [
      { title: 'Forno aceso', desc: 'Construa uma Padaria Comunitária.', stat: 'count:padaria', goal: 1, reward: 800, go: { cat: 'producao', tools: ['padaria'] } },
      { title: 'Marmita solidária', desc: 'Tenha 3 unidades da cozinha e panificação.', stat: 'tag:cozinha', goal: 3, reward: 1200, go: { cat: 'producao', tools: ['cozinha', 'doceria', 'padaria'] } },
      { title: 'Sabor da comunidade', desc: 'Fature R$ 900 em um único dia.', stat: 'revenue', goal: 900, reward: 2000, go: { cat: 'comercio', tools: ['loja', 'feira'] } }],
    moda: [
      { title: 'Primeiras máquinas', desc: 'Construa um Ateliê de Costura.', stat: 'count:costura', goal: 1, reward: 800, go: { cat: 'producao', tools: ['costura'] } },
      { title: 'Coleção da comunidade', desc: 'Tenha 3 Ateliês de Costura.', stat: 'count:costura', goal: 3, reward: 1200, go: { cat: 'producao', tools: ['costura'] } },
      { title: 'Moda que emprega', desc: 'Tenha 20 pessoas trabalhando.', stat: 'employed', goal: 20, reward: 2000, go: { cat: 'comunidade', tools: ['casa', 'creche'] } }],
    arte: [
      { title: 'Mãos que criam', desc: 'Construa um Ateliê de Artesanato.', stat: 'count:artesanato', goal: 1, reward: 800, go: { cat: 'producao', tools: ['artesanato'] } },
      { title: 'Turismo comunitário', desc: 'Construa uma Pousada Ecológica.', stat: 'count:pousada', goal: 1, reward: 1500, go: { cat: 'producao', tools: ['pousada'] } },
      { title: 'Bairro cartão-postal', desc: 'Alcance 75% de bem-estar.', stat: 'well', goal: 75, reward: 2000, go: { cat: 'decor', tools: ['flores', 'arvore', 'praca'] } }],
    tech: [
      { title: 'Inclusão digital', desc: 'Construa um Centro de Tecnologia.', stat: 'count:tecnologia', goal: 1, reward: 1200, go: { cat: 'producao', tools: ['tecnologia'] } },
      { title: 'Escola conectada', desc: 'Construa uma Escola de Capacitação.', stat: 'escola', goal: 1, reward: 1000, go: { cat: 'comunidade', tools: ['escola'] } },
      { title: 'Serviços que crescem', desc: 'Fature R$ 1.200 em um único dia.', stat: 'revenue', goal: 1200, reward: 2500, go: { cat: 'comercio', tools: ['loja', 'feira'] } }],
    livre: [
      { title: 'Diversificar', desc: 'Tenha unidades de 3 ramos diferentes.', stat: 'tags', goal: 3, reward: 800, go: { cat: 'producao', tools: ['horta', 'coleta', 'artesanato'] } },
      { title: 'Cadeia completa', desc: 'Tenha 2 unidades de beneficiamento.', stat: 'processors', goal: 2, reward: 1200, go: { cat: 'producao', tools: ['padaria', 'cozinha', 'triagem', 'doceria'] } },
      { title: 'Projeto de referência', desc: 'Alcance 75% de bem-estar.', stat: 'well', goal: 75, reward: 2000, go: { cat: 'decor', tools: ['flores', 'arvore', 'praca'] } }]
  };

  var EVENTS = [
    { id: 'edital', icon: '📜', text: 'Edital aprovado! O projeto recebeu R$ 1.500 de fomento.', money: 1500 },
    { id: 'doacao', icon: '🎁', text: 'Doação de ferramentas e equipamentos: +R$ 600.', money: 600 },
    { id: 'chuva', icon: '🌧️', text: 'Chuva forte: produção agrícola -40% por 2 dias.', eff: 'agro', mult: 0.6, days: 2 },
    { id: 'seca', icon: '☀️', text: 'Estiagem: produção agrícola -25% por 3 dias.', eff: 'agro', mult: 0.75, days: 3 },
    { id: 'feira', icon: '🎪', text: 'Feira regional na cidade: vendas +50% por 3 dias!', eff: 'sell', mult: 1.5, days: 3 },
    { id: 'curso', icon: '📚', text: 'Curso gratuito de gestão: +15% de produtividade por 5 dias.', eff: 'prod', mult: 1.15, days: 5 },
    { id: 'reportagem', icon: '📸', text: 'Reportagem sobre o projeto! Bem-estar +8 por 5 dias.', eff: 'well', add: 8, days: 5 },
    { id: 'quebra', icon: '🔧', text: 'Um equipamento quebrou. Conserto: -R$ 300.', money: -300 }
  ];

  var PHRASES = [
    'Consegui meu primeiro emprego aqui!', 'A horta mudou a vida da minha família.', 'Agora tenho renda própria!',
    'Que bairro bonito ficou!', 'Juntos somos mais fortes.', 'Bom dia, vizinho!', 'Hoje a feira está cheia!',
    'Fiz um curso e fui promovida!', 'Meus filhos ficam na creche enquanto trabalho.', 'Economia solidária funciona!',
    'Vendi tudo hoje!', 'Precisamos de mais casas por aqui.', 'Adoro passear na praça.', 'Esse projeto é nosso!'
  ];

  var TIPS = [
    'Construções precisam estar ao lado de uma estrada ligada ao Centro Comunitário.',
    'Casas trazem moradores. Parte deles pode trabalhar (creches aumentam essa parte).',
    'Sem pontos de venda, os produtos ficam parados no estoque.',
    'Beneficiar produtos (marmitas, doces, fardos) rende muito mais que vender cru.',
    'Toque numa construção para ver detalhes, melhorar, mover ou demolir.',
    'Use dois dedos para mover o mapa e aproximar. Com o modo Selecionar, um dedo também move.',
    'Errou? Toque em ↩️ Desfazer: o dinheiro volta.',
    'Pegue microcrédito no painel do projeto se o caixa apertar.'
  ];

  return {
    WAGE: WAGE, DAY_SEC: DAY_SEC, START_MONEY: START_MONEY, GOODS: GOODS, TERRAIN: TERRAIN, T: T, CATS: CATS,
    ITEMS: ITEMS, BY_ID: BY_ID, RESEARCH_TRACKS: RESEARCH_TRACKS, RESEARCH: RESEARCH, RESEARCH_BY_ID: RESEARCH_BY_ID,
    BRANCHES: BRANCHES, BRANCH_BONUS: BRANCH_BONUS, FREE_BONUS: FREE_BONUS,
    PRESETS: PRESETS, COLORS: COLORS, COLOR_NAMES: COLOR_NAMES, EMOJIS: EMOJIS, PROJECT_SYMBOLS: PROJECT_SYMBOLS,
    LEVELS: LEVELS, LEVEL_NAMES: LEVEL_NAMES,
    MISSIONS: MISSIONS, MISSION_BY_ID: MISSION_BY_ID, MISSION_QUEUE: MISSION_QUEUE, missionGoal: missionGoal, missionCurrent: missionCurrent, nextMissionIndex: nextMissionIndex, isParallelMission: isParallelMission, migrateMissions: migrateMissions,
    EVENTS: EVENTS, PHRASES: PHRASES, TIPS: TIPS, MISSION_GO: MISSION_GO, VERSION: '1.6.0', POLICIES: POLICIES, POLICY_LEVEL: POLICY_LEVEL, BRANCH_MISSIONS: BRANCH_MISSIONS, DECISIONS: DECISIONS, DECISIONS_BY_ID: DECISIONS_BY_ID
  };
})();
