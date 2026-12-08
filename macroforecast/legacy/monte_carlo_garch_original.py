import numpy as np
import pandas as pd
from arch import arch_model
from scipy import stats
import warnings
warnings.filterwarnings('ignore')

class MonteCarloGARCH:
    def __init__(self, n_simulacoes=10000, usar_student_t=True):
        self.n_simulacoes = n_simulacoes
        self.modelo_garch = None
        self.mu_base = None
        self.sigma_previsto = None
        self.preco_inicial = None
        self.usar_student_t = usar_student_t
        self.df_student = 10  # Graus de liberdade padrão
        
    def preparar_dados(self, dados_close):
        log_retornos = np.log(dados_close / dados_close.shift(1)).dropna() * 100
        self.mu_base = float(log_retornos.mean() / 100)
        self.preco_inicial = float(dados_close.iloc[-1])
        
        # Estimar graus de liberdade (ν) para distribuição t de Student
        # Usa kurtosis excesso para estimar
        if self.usar_student_t and len(log_retornos) > 20:
            kurtosis_exc = stats.kurtosis(log_retornos.values)
            # Relação: kurtosis_exc ≈ 6/(ν-4) para ν > 4
            # ν = 6/kurtosis_exc + 4
            if kurtosis_exc > 0.3:  # Apenas se houver caudas pesadas
                self.df_student = max(4, 6 / (kurtosis_exc + 0.001) + 4)
            else:
                self.df_student = 30  # Próximo da normal se pouca curtose
        
        return log_retornos
    
    def treinar_garch(self, log_retornos):
        modelo = arch_model(log_retornos, vol='Garch', p=1, q=1)
        self.modelo_garch = modelo.fit(disp='off')
        return self.modelo_garch
    
    def prever_volatilidade(self, n_dias):
        forecast = self.modelo_garch.forecast(horizon=n_dias, reindex=False)
        self.sigma_previsto = np.sqrt(forecast.variance.values.flatten()) / 100
        return self.sigma_previsto
    
    def simular_precos(self, mu, sigma_previsto, S0, n_dias):
        simulacoes = np.zeros((n_dias, self.n_simulacoes))
        
        # Gerar choques aleatórios: Student-t ou Normal
        if self.usar_student_t:
            # Student-t com ν estimado captura caudas pesadas
            Z = np.random.standard_t(self.df_student, size=(n_dias, self.n_simulacoes))
            # Normalizar para média 0, variância 1 (como normal padrão)
            Z = Z / np.sqrt(self.df_student / (self.df_student - 2))
        else:
            # Normal padrão (fallback)
            Z = np.random.standard_normal(size=(n_dias, self.n_simulacoes))
        
        precos_atuais = np.full(self.n_simulacoes, S0)
        
        for i in range(n_dias):
            sigma_t = sigma_previsto[i] if i < len(sigma_previsto) else sigma_previsto[-1]
            retorno_t = np.exp((mu - 0.5 * sigma_t**2) + sigma_t * Z[i, :])
            precos_atuais = precos_atuais * retorno_t
            simulacoes[i, :] = precos_atuais
        
        return simulacoes
    
    def gerar_cenarios(self, dados_close, n_dias, ajuste_otimista=None, ajuste_pessimista=None):
        log_retornos = self.preparar_dados(dados_close)
        
        self.treinar_garch(log_retornos)
        
        sigma_previsto = self.prever_volatilidade(n_dias)
        
        mu_base = self.mu_base
        volatilidade_media = float(np.mean(sigma_previsto))
        
        # Ajustes de cenário (padrão ±0.0002, mas podem ser ajustados por dados macro)
        ajuste_diario_otimista = ajuste_otimista if ajuste_otimista is not None else 0.0002
        ajuste_diario_pessimista = ajuste_pessimista if ajuste_pessimista is not None else -0.0002
        
        mu_otimista = mu_base + ajuste_diario_otimista
        mu_pessimista = mu_base + ajuste_diario_pessimista
        
        S0 = self.preco_inicial
        
        sims_base = self.simular_precos(mu_base, sigma_previsto, S0, n_dias)
        sims_otimista = self.simular_precos(mu_otimista, sigma_previsto, S0, n_dias)
        sims_pessimista = self.simular_precos(mu_pessimista, sigma_previsto, S0, n_dias)
        
        resultados = {
            'base': {
                'media': sims_base.mean(axis=1),
                'q05': np.percentile(sims_base, 5, axis=1),
                'q95': np.percentile(sims_base, 95, axis=1),
                'simulacoes': sims_base
            },
            'otimista': {
                'media': sims_otimista.mean(axis=1),
                'q05': np.percentile(sims_otimista, 5, axis=1),
                'q95': np.percentile(sims_otimista, 95, axis=1),
                'simulacoes': sims_otimista
            },
            'pessimista': {
                'media': sims_pessimista.mean(axis=1),
                'q05': np.percentile(sims_pessimista, 5, axis=1),
                'q95': np.percentile(sims_pessimista, 95, axis=1),
                'simulacoes': sims_pessimista
            },
            'mu_base': mu_base,
            'mu_otimista': mu_otimista,
            'mu_pessimista': mu_pessimista,
            'volatilidade': volatilidade_media,
            'df_student': self.df_student,
            'distribuicao': 'student-t' if self.usar_student_t else 'normal'
        }
        
        return resultados
    
    def obter_exemplos_simulacao(self, simulacoes, n_exemplos=10):
        n_total = simulacoes.shape[1]
        indices = np.random.choice(n_total, min(n_exemplos, n_total), replace=False)
        return simulacoes[:, indices]
