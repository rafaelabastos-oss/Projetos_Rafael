"""Contrato da API (pydantic). O app Flutter segue estes nomes; mudanças quebram o app."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from macroforecast_core.forecast import DEFAULT_INNOVATIONS

Inovacao = Literal["t", "skewt", "fhs", "normal"]
ModoDrift = Literal["historico", "neutro_a_risco", "zero"]
TICKER_PATTERN = r"^[A-Za-z0-9]{4,7}(\.SA)?$"


class _Out(BaseModel):
    model_config = ConfigDict(extra="ignore")


# --------------------------------------------------------------------------- entrada
class ForecastIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(pattern=TICKER_PATTERN, examples=["PETR4"])
    horizonte: int = Field(21, ge=1, le=504, description="Horizonte em pregões.")
    simulacoes: int = Field(20_000, ge=1_000, le=50_000)
    inovacoes: Inovacao = DEFAULT_INNOVATIONS
    modo_drift: ModoDrift = "historico"
    semente: int | None = Field(
        None,
        ge=0,
        le=2**31 - 1,
        description="Sem semente, o servidor usa uma fixa por ativo, dia e parâmetros.",
    )
    ajuste_macro_experimental: bool = False


# --------------------------------------------------------------------------- saída
class ErroDetalhe(_Out):
    codigo: str
    mensagem: str


class ErroOut(_Out):
    erro: ErroDetalhe


class AtivoOut(_Out):
    ticker: str
    codigo: str
    nome: str | None
    categoria: str | None
    ultimo_pregao: str | None = None


class AtivosOut(_Out):
    total: int
    ativos: list[AtivoOut]
    catalogo_gerado_em: str


class HistoricoOut(_Out):
    ticker: str
    fonte: str
    ultimo_pregao: str
    datas: list[str]
    precos: list[float]


class FocusValor(_Out):
    mediana: float
    data: str
    ano: int


class MacroOut(_Out):
    selic_meta_pct: float | None
    ipca_12m_pct: float | None
    ipca_ultimo_mes_pct: float | None
    cambio_usd: float | None
    data_cambio: str | None
    focus: dict[str, dict[str, FocusValor]]
    contexto: str
    contexto_pontos: int
    ajuste_experimental_anual: float
    fonte: str
    obtido_em: str


class DadosOut(_Out):
    fonte: str
    obtido_em: str
    inicio: str
    ultimo_pregao: str
    preco_atual: float
    n_pregoes: int


class ParametrosOut(_Out):
    horizonte_pregoes: int
    horizonte_rotulo: str
    simulacoes: int
    inovacoes: str
    modo_drift: str
    semente: int
    ajuste_macro_experimental: bool


class ParametrosModelo(_Out):
    mu_diario_pct: float
    omega: float
    alpha: float
    gamma: float
    beta: float
    nu: float | None
    lambda_assimetria: float | None


class ModeloOut(_Out):
    modelo: str
    distribuicao: str
    parametros: ParametrosModelo
    persistencia: float
    vol_longo_prazo_anual: float
    vol_atual_anual: float
    n_observacoes: int
    bic: float | None
    bic_candidatos: dict[str, float]
    diagnosticos: dict[str, float]
    avisos: list[str]


class DriftOut(_Out):
    modo: str
    drift_log_anual: float
    retorno_total_historico_anual: float
    erro_padrao_anual: float
    peso_historico: float
    proventos_anual: float
    taxa_livre_risco_anual: float | None
    ajuste_experimental_anual: float
    delta_cenarios_anual: float


class SerieOut(_Out):
    datas: list[str]
    precos: list[float]


class ProjecaoOut(_Out):
    datas: list[str]
    dias: list[int]
    bandas: dict[str, list[float]]
    media: list[float]


class CenarioOut(_Out):
    preco_final: float
    retorno_pct: float
    serie: list[float]


class MetricasOut(_Out):
    retorno_mediano_pct: float
    retorno_medio_pct: float
    var_95_pct: float
    es_95_pct: float
    var_99_pct: float
    es_99_pct: float
    prob_alta_pct: float
    prob_alta_10_pct: float
    prob_queda_10_pct: float
    assimetria: float


class HistogramaOut(_Out):
    limites: list[float]
    frequencia: list[float]


class RiscoOut(_Out):
    nivel: str
    descricao: str
    vol_anual: float


class ForecastOut(_Out):
    ativo: AtivoOut
    gerado_em: str
    dados: DadosOut
    parametros: ParametrosOut
    modelo: ModeloOut
    inovacoes: dict[str, float | int | str]
    drift: DriftOut
    historico: SerieOut
    projecao: ProjecaoOut
    cenarios: dict[str, CenarioOut]
    trajetorias_amostra: list[list[float]]
    metricas: MetricasOut
    histograma: HistogramaOut
    risco: RiscoOut
    leitura: list[str]
    macro: MacroOut | None
    avisos: list[str]
    aviso_legal: str
    tempo_s: float


class BacktestOut(_Out):
    ticker: str
    metodo: str
    horizonte: int
    n_origens: int
    sobreposicao: bool
    cobertura_90: float
    kupiec_p_90: float | None
    excecoes_var95: float
    kupiec_p_var95: float | None
    christoffersen_p_var95: float | None
    crps_medio: float
    pinball_medio: float
    acerto_direcao: float
    acerto_direcao_ic95: list[float | None]
    pit_histograma: list[int]
    calibrado: bool
    tempo_s: float
    modelo_escolhido: str
    aviso: str


class HealthOut(_Out):
    status: Literal["ok"]
    versao: str
    provedor_precos: str
    integridade: str
    catalogo: dict[str, str | int]


class MetaOut(_Out):
    versao: str
    aviso_legal: str
    horizontes: dict[str, int]
    limites: dict[str, int]
    inovacao_padrao: str
    descricao_modelo: list[str]
