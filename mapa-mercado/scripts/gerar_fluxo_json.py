#!/usr/bin/env python3
"""Gera fluxo_pescado.json a partir de mercado_pescado_mapa.json (pesquisa BD_Mapeamento_Victor).

Uso:
    python3 scripts/gerar_fluxo_json.py --base public/data/mercado/mercado_pescado_mapa.json --saida public/data/mercado/fluxo_pescado.json

O que sai:
    grupos_origem / grupos_destino  agrupamento das categorias de IC_1 (de quem compra) e TM_5 (destino da venda)
    nos, ligacoes                   diagrama origem -> município -> destino, em contagem de indicações (agrupado)
    ligacoes_detalhe                o mesmo, categoria a categoria (sem agrupar)
    geo                             fluxos com local identificável: entrada (IC_1 "CEASA") e saída (TM_5 com destino nomeado)
    cadeia                          seis etapas por município e no total dos 10 municípios

Regras:
    - A base é agregada por município: cada lado do diagrama é uma pergunta diferente, com base própria.
      NÃO existe cruzamento origem x destino por estabelecimento; o lado esquerdo e o direito não se somam.
    - "Outro município" (sem geometria) fica fora de nós e ligações e entra só em meta.fora_da_area.
    - Percentuais: valor / base do município naquela pergunta x 100, uma casa decimal.
"""
import argparse, json
from datetime import date

GRUPOS_ORIGEM = [
    ("captura", "Captura própria", ["Captura própria"]),
    ("desembarque", "Direto do barco, no desembarque", ["Direto na embarcação no momento do desembarque"]),
    ("atravessador", "Atravessador", ["Com o atravessador"]),
    ("frigorifico", "Frigorífico", ["Frigorífico"]),
    ("mercados", "CEASA e mercados de peixe", ["CEASA", "Em mercados de peixe"]),
    ("aquicultura", "Aquicultura (aquicultor ou cultivo próprio)", ["Aquicultor", "Produção própria como aquicultor(a)"]),
    ("outros", "Outras origens", ["Outros"]),
]
GRUPOS_DESTINO = [
    ("frig_local", "Frigorífico no próprio município", ["Frigoríficos no próprio município"]),
    ("frig_outro", "Frigorífico em outro município", ["Frigoríficos em outro município"]),
    ("atravessador", "Atravessador", ["Entrego ao atravessador/intermediário"]),
    ("atacado", "Mercados atacadistas identificados", ["CEASA-RJ", "Mercado de São Pedro - Niterói RJ", "CEAGESP-SP"]),
    ("estados", "Outros estados", ["Espírito Santo", "Santa Catarina - SC", "Bahia"]),
    ("outros", "Outros destinos", ["Outros destinos"]),
]
CADEIA = [
    ("IC_1", "De quem compra", "indicações", [(g, r, c) for g, r, c in GRUPOS_ORIGEM]),
    ("IC_3", "Transporte até o estabelecimento", "respostas", None),
    ("IC_4", "Distância para buscar", "respostas", [
        ("ate10", "Até 10 km", ["Menos de 1 Km", "Entre 1 e 5 Km", "Entre 6 e 10 Km"]),
        ("11a50", "De 11 a 50 km", ["Entre 11 e 15 Km", "Entre 16 e 30 Km", "Entre 31 e 50 Km"]),
        ("mais50", "Mais de 50 km", ["Entre 51 e 100 Km", "Acima de 101 Km"])]),
    ("IC_5", "Como o pescado chega", "respostas", None),
    ("NC_7", "Beneficia no local", "respostas", None),
    ("TM_5", "Para onde vende", "indicações", [(g, r, c) for g, r, c in GRUPOS_DESTINO]),
]
CEASA_REF = dict(nome="CEASA-RJ (Irajá) — referência", lat=-22.8270, lng=-43.3420)


def pct(v, b):
    return round(v / b * 100, 1) if b else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", required=True)
    ap.add_argument("--saida", required=True)
    a = ap.parse_args()
    D = json.load(open(a.base, encoding="utf-8"))
    mun = {m["cod_ibge"]: m for m in D["municipios"]}
    idx, fora = {}, {}
    for r in D["registros"]:
        if r["cod_ibge"] is None:
            fora.setdefault(r["aba"], r["base_valida"])
            continue
        idx.setdefault(r["aba"], {}).setdefault(r["cod_ibge"], {})[r["categoria"]] = r["frequencia"]
    base = {aba: {c: next(r["base_valida"] for r in D["registros"] if r["aba"] == aba and r["cod_ibge"] == c)
                  for c in idx[aba]} for aba in idx}

    def soma(aba, cod, cats):
        return sum(idx.get(aba, {}).get(cod, {}).get(k, 0) for k in cats)

    nos, lig, det = [], [], []
    for g, rot, cats in GRUPOS_ORIGEM:
        tot = sum(soma("IC_1", c, cats) for c in mun)
        nos.append(dict(id=f"o:{g}", etapa="origem", rotulo=rot, categorias=cats, total=tot))
    for c, m in mun.items():
        nos.append(dict(id=f"m:{c}", etapa="municipio", rotulo=m["nome"], cod_ibge=c,
                        n_estabelecimentos=m["n_estabelecimentos_IGC_1"],
                        entrada_indicacoes=base["IC_1"].get(c), saida_indicacoes=base["TM_5"].get(c)))
    for g, rot, cats in GRUPOS_DESTINO:
        tot = sum(soma("TM_5", c, cats) for c in mun)
        nos.append(dict(id=f"d:{g}", etapa="destino", rotulo=rot, categorias=cats, total=tot))
    for c in mun:
        for g, rot, cats in GRUPOS_ORIGEM:
            v = soma("IC_1", c, cats)
            if v:
                b = base["IC_1"][c]
                lig.append(dict(de=f"o:{g}", para=f"m:{c}", aba="IC_1", valor=v, base_municipio=b, pct_municipio=pct(v, b)))
        for g, rot, cats in GRUPOS_DESTINO:
            v = soma("TM_5", c, cats)
            if v:
                b = base["TM_5"][c]
                lig.append(dict(de=f"m:{c}", para=f"d:{g}", aba="TM_5", valor=v, base_municipio=b, pct_municipio=pct(v, b)))
        for aba, lado in (("IC_1", "entrada"), ("TM_5", "saida")):
            for cat, v in sorted(idx.get(aba, {}).get(c, {}).items(), key=lambda x: -x[1]):
                b = base[aba][c]
                det.append(dict(lado=lado, municipio=mun[c]["nome"], cod_ibge=c, categoria=cat, valor=v,
                                base_municipio=b, pct_municipio=pct(v, b)))
    dk = {d["chave"]: d for d in D["destinos_referencia"]}
    entrada = [dict(de=CEASA_REF["nome"], lat=CEASA_REF["lat"], lng=CEASA_REF["lng"], para=mun[c]["nome"], cod_ibge=c,
                    valor=idx["IC_1"][c]["CEASA"], base_municipio=base["IC_1"][c],
                    nota="A pesquisa diz só 'CEASA'; a unidade não foi informada. Linha desenhada até a CEASA-RJ de Irajá como referência.")
               for c in mun if idx["IC_1"].get(c, {}).get("CEASA")]
    saida = [dict(de=mun[c]["nome"], cod_ibge=c, para=dk[k]["nome"], chave=k, lat=dk[k]["lat"], lng=dk[k]["lng"],
                  precisao=dk[k]["precisao"], valor=v, base_municipio=base["TM_5"][c])
             for c in mun for k, v in idx.get("TM_5", {}).get(c, {}).items() if k in dk]
    cadeia = {"etapas": [], "por_municipio": {}, "regiao": {}}
    for aba, rot, uni, grupos in CADEIA:
        if grupos is None:
            cats = []
            for c in mun:
                for k in idx.get(aba, {}).get(c, {}):
                    if k not in cats:
                        cats.append(k)
            grupos = [(k, k, [k]) for k in cats]
        cadeia["etapas"].append(dict(aba=aba, rotulo=rot, unidade=uni, partes=[dict(id=g, rotulo=r) for g, r, _ in grupos]))
        bt = sum(base.get(aba, {}).values())
        cadeia["regiao"][aba] = dict(n=bt, partes=[dict(id=g, valor=(v := sum(soma(aba, c, cs) for c in mun)), pct=pct(v, bt)) for g, r, cs in grupos])
        for c in mun:
            b = base.get(aba, {}).get(c)
            cadeia["por_municipio"].setdefault(c, {})[aba] = None if not b else dict(
                n=b, amostra_pequena=b < 10, partes=[dict(id=g, valor=(v := soma(aba, c, cs)), pct=pct(v, b)) for g, r, cs in grupos])
    out = dict(
        meta=dict(titulo="Fluxo do pescado — origem, município e destino (pesquisa BD_Mapeamento_Victor)",
                  gerado_em=date.today().isoformat(), fonte="mercado_pescado_mapa.json",
                  regras=["Contagens de indicações por pergunta; não são toneladas, viagens nem estabelecimentos.",
                          "Entrada (IC_1) e saída (TM_5) são perguntas diferentes, com bases diferentes: não se cruzam nem se somam.",
                          "IC_1 e TM_5 admitem mais de uma indicação por estabelecimento.",
                          "'Outro município' fica fora do diagrama e do mapa."],
                  totais=dict(origem_indicacoes=sum(base["IC_1"].values()), destino_indicacoes=sum(base["TM_5"].values()),
                              municipios_com_origem=len(base["IC_1"]), municipios_com_destino=len(base["TM_5"])),
                  fora_da_area=dict(IC_1=fora.get("IC_1"), TM_5=fora.get("TM_5"))),
        grupos_origem=[dict(id=g, rotulo=r, categorias=c) for g, r, c in GRUPOS_ORIGEM],
        grupos_destino=[dict(id=g, rotulo=r, categorias=c) for g, r, c in GRUPOS_DESTINO],
        nos=nos, ligacoes=lig, ligacoes_detalhe=det, geo=dict(entrada=entrada, saida=saida), cadeia=cadeia)
    json.dump(out, open(a.saida, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    t = out["meta"]["totais"]
    print(f"{len(nos)} nós, {len(lig)} ligações, {len(det)} detalhes; origem {t['origem_indicacoes']}, destino {t['destino_indicacoes']}; "
          f"geo entrada {len(entrada)} ({sum(x['valor'] for x in entrada)}), saída {len(saida)} ({sum(x['valor'] for x in saida)})")


if __name__ == "__main__":
    main()
