#!/usr/bin/env python3
"""Gera a base do Mapa de Mercado do Pescado a partir de BD_Mapeamento_Victor.xlsx.

Uso:
    python3 scripts/gerar_mercado_json.py --xlsx docs/fontes/BD_Mapeamento_Victor.xlsx --saida public/data/mercado

Saídas (na pasta --saida):
    mercado_pescado_mapa.json      base única do mapa (municípios, indicadores, destinos, registros)
    mercado_pescado_registros.csv  os mesmos registros em tabela (separador ;, UTF-8 com BOM)

Regras:
    - Cada aba tem blocos por município: categoria, frequência, porcentagem válida e linha "Total".
    - pct_valido é recalculado = frequência / base_valida x 100 (base = linha Total, ou soma se não houver Total).
    - A porcentagem da planilha (fração em algumas abas, percentual em outras) é só conferida, nunca usada.
    - Rótulos são limpos de espaços e vírgulas finais; o original fica em categoria_original.
    - Sinalizações: base_pequena_n<10, sem_linha_total, rotulo_1O_dias_validar, pct_planilha_diverge, total_diverge_soma.
Requer: openpyxl.
"""
import argparse, csv, json, os, re
from datetime import date
import openpyxl

MUNICIPIOS = {
    # nome: (cod_ibge, mesorregião, região imediata, lat sede, lng sede, pop 2022, PIB 2023 R$ mi, índice de mercado 0-100)
    "Armação dos Búzios": ("3300233", "Baixadas Litorâneas", "Cabo Frio", -22.7469, -41.8817, 40006, 5019.621, 34.8),
    "Arraial do Cabo": ("3300258", "Baixadas Litorâneas", "Cabo Frio", -22.9663, -42.0278, 30986, 9335.374, 37.2),
    "Cabo Frio": ("3300704", "Baixadas Litorâneas", "Cabo Frio", -22.8894, -42.0286, 222161, 16964.472, 76.9),
    "Campos dos Goytacazes": ("3301009", "Norte Fluminense", "Campos dos Goytacazes", -21.7622, -41.3181, 483540, 42953.469, 100.0),
    "Carapebus": ("3300936", "Norte Fluminense", "Macaé - Rio das Ostras", -22.1829, -41.6636, 13847, 1045.633, 0.0),
    "Macaé": ("3302403", "Norte Fluminense", "Macaé - Rio das Ostras", -22.3768, -41.7848, 246391, 22394.86, 81.6),
    "Quissamã": ("3304151", "Norte Fluminense", "Macaé - Rio das Ostras", -22.1034, -41.4696, 22393, 5669.644, 26.3),
    "Rio das Ostras": ("3304524", "Baixadas Litorâneas", "Macaé - Rio das Ostras", -22.5269, -41.9450, 156491, 10599.898, 65.9),
    "São Francisco de Itabapoana": ("3304755", "Norte Fluminense", "Campos dos Goytacazes", -21.4705, -41.1093, 45059, 1481.367, 23.7),
    "São João da Barra": ("3305000", "Norte Fluminense", "Campos dos Goytacazes", -21.6386, -41.0519, 36573, 13986.152, 44.3),
}
CONSUMO_PER_CAPITA_KG = 8.2
FORA_DA_AREA = "Outro município"

# PGTRs por município (cópia do Painel em 29/10/2026) — só para conferir contagens; o app lê os PGTRs do banco.
PGTRS = [
    (2, "UBP - Unidade de Beneficiamento de Pescado — Cabo Frio", "Cabo Frio", "Unidade de Beneficiamento de Pescado", "Formalizada com ressalva"),
    (3, "UBP - Unidade de Beneficiamento de Pescado — Campos dos Goytacazes", "Campos dos Goytacazes", "Unidade de Beneficiamento de Pescado", "Formalizada com ressalva"),
    (4, "UBP - Unidade de Beneficiamento de Pescado — São Francisco de Itabapoana", "São Francisco de Itabapoana", "Unidade de Beneficiamento de Pescado", "Plenamente formalizada"),
    (5, "UBP - Unidade de Beneficiamento de Pescado — Macaé", "Macaé", "Unidade de Beneficiamento de Pescado", "Processo em tramitação"),
    (6, "UBM - Unidade de Beneficiamento de Moluscos — Arraial do Cabo", "Arraial do Cabo", "Unidade de Beneficiamento de Moluscos", "Em negociação"),
    (7, "UPP - Unidade de Processamento de Pescado — São João da Barra", "São João da Barra", "Unidade de Processamento de Pescado", "Formalizada com ressalva"),
    (8, "UPP - Unidade de Processamento de Pescado — Rio das Ostras", "Rio das Ostras", "Unidade de Processamento de Pescado", "Processo em tramitação"),
    (9, "UPP - Unidade de Processamento de Pescado — Armação dos Búzios", "Armação dos Búzios", "Unidade de Processamento de Pescado", "Em negociação"),
    (10, "UPP - Unidade de Processamento de Pescado — Arraial do Cabo", "Arraial do Cabo", "Unidade de Processamento de Pescado", "Em negociação"),
    (11, "UPA - Unidade de Produção Aquícola — São João da Barra", "São João da Barra", "Unidade de Produção Aquícola", "Em negociação"),
    (12, "UPA - Unidade de Produção Aquícola — Rio das Ostras", "Rio das Ostras", "Unidade de Produção Aquícola", "Processo em tramitação"),
    (13, "UPA - Unidade de Produção Aquícola — Arraial do Cabo", "Arraial do Cabo", "Unidade de Produção Aquícola", "Em negociação"),
    (14, "UPA - Unidade de Produção Aquícola — Campos dos Goytacazes", "Campos dos Goytacazes", "Unidade de Produção Aquícola", "Formalizada com ressalva"),
    (15, "UPA - Unidade de Produção Aquícola — Carapebus", "Carapebus", "Unidade de Produção Aquícola", "Formalizada com ressalva"),
    (16, "UPA - Unidade de Produção Aquícola — Quissamã", "Quissamã", "Unidade de Produção Aquícola", "Plenamente formalizada"),
    (17, "UPM - Unidade de Produção de Moluscos — Armação dos Búzios", "Armação dos Búzios", "Unidade de Produção de Moluscos (Maricultura)", "Em negociação"),
    (18, "UPM - Unidade de Produção de Moluscos 1 — Arraial do Cabo", "Arraial do Cabo", "Unidade de Produção de Moluscos (Maricultura)", "Plenamente formalizada"),
    (19, "UPM - Unidade de Produção de Moluscos 2 — Arraial do Cabo", "Arraial do Cabo", "Unidade de Produção de Moluscos (Maricultura)", "Formalizada com ressalva"),
    (20, "UPS - Unidade de Produção de Sementes — Armação dos Búzios", "Armação dos Búzios", "Unidade de Produção de Sementes", "Em negociação"),
    (21, "UPALE - Unidade de Produção de Alevinos — Carapebus", "Carapebus", "Unidade de Produção de Alevinos", "Formalizada com ressalva"),
    (22, "UPRFC - Unidade de Produção de ração, farinha e tratamento de conchas — Campos dos Goytacazes", "Campos dos Goytacazes", "Unidade de Produção de Ração, Farinha e Tratamento de conchas", "Formalizada com ressalva"),
]

EIXO = {"IGC_1": "Perfil do comércio", "IC_1": "Abastecimento", "IC_5": "Abastecimento", "IC_3": "Abastecimento",
        "IC_4": "Abastecimento", "NC_1": "Produto", "NC_7": "Produto", "TM_1": "Aquicultura", "TM_2": "Aquicultura",
        "NC_3": "Demanda", "OF_6": "Demanda", "EF_3": "Relação comercial", "SF_1": "Relação comercial",
        "SF_3": "Relação comercial", "TM_5": "Destino da venda"}
ROTULO = {"IGC_1": "Tipo de comércio", "IC_1": "De quem compra o pescado", "IC_5": "Forma de chegada do pescado",
          "IC_3": "Transporte até o estabelecimento", "IC_4": "Distância para buscar o pescado",
          "NC_1": "Pescados mais comercializados", "NC_7": "Faz beneficiamento no local",
          "TM_1": "Compra peixe de aquicultura", "TM_2": "Espécies compradas de aquicultores/atravessadores",
          "NC_3": "Período de maior procura", "OF_6": "Importância do pescado frente a outras proteínas",
          "EF_3": "Dependência do atravessador", "SF_1": "Fornecedor dá prazo de pagamento",
          "SF_3": "Prazo de pagamento", "TM_5": "Destino do pescado na venda"}
MULTIPLA = {"NC_1": "menções (múltipla escolha)", "IC_1": "indicações (múltipla escolha)", "TM_2": "menções",
            "TM_5": "indicações (confirmar se múltipla)"}
ORDEM = {"EF_3": ["Sou totalmente dependente", "Sou muito dependente", "Sou dependente ocasionalmente",
                  "Sou dependente, mas com alternativas disponíveis", "Não sou dependente"],
         "IC_4": ["Menos de 1 Km", "Entre 1 e 5 Km", "Entre 6 e 10 Km", "Entre 11 e 15 Km", "Entre 16 e 30 Km",
                  "Entre 31 e 50 Km", "Entre 51 e 100 Km", "Acima de 101 Km"],
         "SF_3": ["1O dias", "15 dias", "30 dias", "45 dias"]}
NOTA = {"NC_3": "Aba NC_3 traz a pergunta rotulada NC_23.",
        "OF_6": "Aba OF_6 traz a pergunta rotulada OFP_6; só 3 municípios, base 1–5 — não usar como tema de coroplético.",
        "SF_3": "Rótulo original '1O dias' (letra O) preservado; provável '10 dias', validar na base primária."}
DESTINOS = [
    dict(chave="CEASA-RJ", nome="CEASA-RJ (Irajá, Rio de Janeiro)", lat=-22.8270, lng=-43.3420, precisao="local"),
    dict(chave="Mercado de São Pedro - Niterói RJ", nome="Mercado de São Pedro (Niterói)", lat=-22.8958, lng=-43.1242, precisao="local"),
    dict(chave="CEAGESP-SP", nome="CEAGESP (São Paulo)", lat=-23.5205, lng=-46.7393, precisao="local"),
    dict(chave="Espírito Santo", nome="Espírito Santo", lat=-20.3155, lng=-40.3128, precisao="estado — ponto de referência na capital, sem local exato"),
    dict(chave="Santa Catarina - SC", nome="Santa Catarina", lat=-27.5954, lng=-48.5480, precisao="estado — ponto de referência na capital, sem local exato"),
    dict(chave="Bahia", nome="Bahia", lat=-12.9714, lng=-38.5014, precisao="estado — ponto de referência na capital, sem local exato"),
]
DESTINOS_SEM_LINHA = ["Frigoríficos no próprio município", "Frigoríficos em outro município",
                      "Entrego ao atravessador/intermediário", "Outros destinos"]


def ler_aba(ws):
    grid = [list(r) for r in ws.iter_rows(values_only=True)]
    hi = hj = None
    for i, r in enumerate(grid):
        for j, c in enumerate(r):
            if isinstance(c, str) and c.strip() == "Municípios":
                hi, hj = i, j
                break
        if hi is not None:
            break
    if hi is None:
        raise ValueError(f"Aba {ws.title}: cabeçalho 'Municípios' não encontrado")
    pergunta = None
    for i in range(hi - 1, -1, -1):
        v = grid[i][hj] if hj < len(grid[i]) else None
        if isinstance(v, str) and v.strip():
            pergunta = v.strip()
            break
    cab = grid[hi]
    fcol = next(k for k, v in enumerate(cab) if isinstance(v, str) and v.strip() == "Frequência")
    pcol = next(k for k, v in enumerate(cab) if isinstance(v, str) and v.strip().startswith("Porcentagem"))
    nomes = set(MUNICIPIOS) | {FORA_DA_AREA}
    blocos, atual, bloco = [], None, []
    for r in grid[hi + 1:]:
        g = lambda k: r[k] if k < len(r) else None
        m, c, f, p = g(hj), g(hj + 1), g(fcol), g(pcol)
        if isinstance(m, str) and m.strip():
            ms = m.strip()
            if ms in nomes:
                if atual and bloco:
                    blocos.append((atual, bloco))
                atual, bloco = ms, []
            elif not ms.lower().startswith("total"):
                if atual and bloco:
                    blocos.append((atual, bloco))
                atual, bloco = None, []
                continue
        if atual is None or c is None:
            continue
        if isinstance(c, str) and c.strip().lower() == "total":
            bloco.append(("__TOTAL__", f, p))
        else:
            bloco.append((str(c), f, p))
    if atual and bloco:
        blocos.append((atual, bloco))
    return pergunta, blocos


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--xlsx", required=True)
    ap.add_argument("--saida", required=True)
    a = ap.parse_args()
    os.makedirs(a.saida, exist_ok=True)
    wb = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=True)
    registros, indicadores = [], []
    for ws in wb.worksheets:
        aba = ws.title.strip()
        pergunta, blocos = ler_aba(ws)
        m = re.match(r"^([A-Z]+_\d+)", pergunta or "")
        codigo = m.group(1) if m else aba
        todas_p = [p for _, b in blocos for (_, _, p) in b if isinstance(p, (int, float))]
        fracao = bool(todas_p) and max(todas_p) <= 1.0001
        n = 0
        for muni, b in blocos:
            total = next((f for c, f, p in b if c == "__TOTAL__"), None)
            itens = [x for x in b if x[0] != "__TOTAL__" and isinstance(x[1], (int, float))]
            soma = sum(f for _, f, _ in itens)
            base = total if isinstance(total, (int, float)) else soma
            for c, f, p in itens:
                cat = re.sub(r"\s+", " ", c).strip().rstrip(",").strip()
                pct = round(f / base * 100, 1) if base else None
                p_plan = None if p is None else round(p * 100 if fracao else p, 1)
                sin = []
                if p_plan is not None and pct is not None and abs(p_plan - pct) > 0.6:
                    sin.append("pct_planilha_diverge")
                if isinstance(total, (int, float)) and abs(total - soma) > 0.01:
                    sin.append("total_diverge_soma")
                if total is None:
                    sin.append("sem_linha_total")
                if cat == "1O dias":
                    sin.append("rotulo_1O_dias_validar")
                if base and base < 10:
                    sin.append("base_pequena_n<10")
                reg = dict(aba=aba, indicador=codigo, pergunta=pergunta, municipio=muni,
                           cod_ibge=MUNICIPIOS[muni][0] if muni in MUNICIPIOS else None,
                           categoria_original=c, categoria=cat, frequencia=f, base_valida=base, pct_valido=pct,
                           pct_planilha=p_plan, divergencia_pp=None if p_plan is None or pct is None else round(p_plan - pct, 1),
                           sinalizacoes=sin)
                registros.append(reg)
                n += 1
        indicadores.append(dict(aba=aba, codigo=codigo, rotulo=ROTULO.get(aba, aba), pergunta=pergunta,
                                eixo=EIXO.get(aba), unidade=MULTIPLA.get(aba, "respostas (resposta única)"),
                                resposta_multipla=aba in MULTIPLA,
                                escala_original_planilha="fração" if fracao else "percentual",
                                ordem_categorias=ORDEM.get(aba), municipios_com_dado=len(blocos), registros=n,
                                nota=NOTA.get(aba)))
    n_igc = {r["municipio"]: r["base_valida"] for r in registros if r["aba"] == "IGC_1"}
    municipios = []
    for nome, (cod, meso, rimed, lat, lng, pop, pib, idx) in MUNICIPIOS.items():
        municipios.append(dict(cod_ibge=cod, nome=nome, mesorregiao=meso, regiao_imediata=rimed, sede_lat=lat,
                               sede_lng=lng, n_estabelecimentos_IGC_1=n_igc.get(nome),
                               pgtrs=[dict(id=i, titulo=t, tipologia=tp, situacao_terreno=st)
                                      for i, t, m, tp, st in PGTRS if m == nome],
                               contexto=dict(populacao_2022=pop, pib_2023_mi_brl=pib,
                                             demanda_proxy_t_ano=round(pop * CONSUMO_PER_CAPITA_KG / 1000, 1),
                                             indice_mercado_0_100=idx)))
    enxutos = []
    for r in registros:
        x = dict(aba=r["aba"], municipio=r["municipio"], cod_ibge=r["cod_ibge"], categoria=r["categoria"],
                 frequencia=r["frequencia"], base_valida=r["base_valida"], pct_valido=r["pct_valido"])
        if r["categoria_original"].strip() != r["categoria"]:
            x["categoria_original"] = r["categoria_original"]
        if r["sinalizacoes"]:
            x["sinalizacoes"] = r["sinalizacoes"]
        enxutos.append(x)
    saida = dict(
        meta=dict(titulo="Mapeamento de mercado do pescado — área dos PGTRs Pescarte",
                  fonte_pesquisa="BD_Mapeamento_Victor.xlsx — abas de frequência por município (dados agregados, não microdados)",
                  fonte_contexto="População Censo 2022 e PIB municipal 2023 (IBGE, conferir); demanda proxy = população × 8,2 kg/hab/ano, NÃO é demanda real; índice de mercado 0–100 relativo entre os 10 municípios",
                  fonte_pgtrs="Cópia do Painel em 29/10/2026 — no app, ler PGTRs do banco do Painel",
                  regras=["pct_valido = frequencia / base_valida × 100; base_valida = linha 'Total' do bloco ou soma das categorias quando não há Total",
                          "Não somar perguntas diferentes nem tratar menções como pessoas",
                          "'Outro município' não tem geometria: não vai ao mapa; aparece só em nota",
                          "Sinalizações: base_pequena_n<10, sem_linha_total, rotulo_1O_dias_validar"],
                  data_coleta="a confirmar", gerado_em=date.today().isoformat(), registros=len(enxutos),
                  nota_registros="Campos por registro: aba, municipio, cod_ibge (null = Outro município), categoria, frequencia, base_valida, pct_valido, [categoria_original], [sinalizacoes]. Texto da pergunta em indicadores[]."),
        municipios=municipios, indicadores=indicadores, destinos_referencia=DESTINOS,
        destinos_sem_linha=DESTINOS_SEM_LINHA, registros=enxutos)
    with open(os.path.join(a.saida, "mercado_pescado_mapa.json"), "w", encoding="utf-8") as fh:
        json.dump(saida, fh, ensure_ascii=False, indent=1)
    cols = ["aba", "indicador", "pergunta", "municipio", "cod_ibge", "categoria_original", "categoria", "frequencia",
            "base_valida", "pct_valido", "pct_planilha", "divergencia_pp", "sinalizacoes"]
    with open(os.path.join(a.saida, "mercado_pescado_registros.csv"), "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, delimiter=";")
        w.writeheader()
        for r in registros:
            w.writerow({**{k: r[k] for k in cols}, "sinalizacoes": ";".join(r["sinalizacoes"])})
    alertas = sum(1 for r in registros if "pct_planilha_diverge" in r["sinalizacoes"] or "total_diverge_soma" in r["sinalizacoes"])
    print(f"{len(registros)} registros, {len(indicadores)} perguntas, {alertas} divergências com a planilha")


if __name__ == "__main__":
    main()
