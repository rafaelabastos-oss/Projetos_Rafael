from macroforecast_core.catalog import CATEGORIAS, catalog_metadata, find, load_catalog, search


def test_catalog_loads_and_is_clean() -> None:
    cat = load_catalog()
    assert len(cat) > 200
    tickers = [a.ticker for a in cat]
    assert len(set(tickers)) == len(tickers)
    assert all(t.endswith(".SA") for t in tickers)
    assert {a.categoria for a in cat} <= set(CATEGORIAS)
    assert all(a.ultimo_pregao for a in cat)
    meta = catalog_metadata()
    assert meta["total"] == len(cat)


def test_find_and_search() -> None:
    a = find("petr4")
    assert a is not None and a.codigo == "PETR4" and a.categoria == "acao"
    assert find("XXXX9") is None
    assert search("petr")[0].codigo.startswith("PETR")
    assert any(a.codigo == "VALE3" for a in search("vale"))
    assert all(a.categoria == "fii" for a in search("", categoria="fii", limit=500))
    assert len(search("", limit=5)) == 5
    # sem diferenciar acento
    assert search("itau") == search("itaú")
