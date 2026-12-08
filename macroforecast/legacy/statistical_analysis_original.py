"""
Módulo de Análise Estatística Avançada para Previsões Monte Carlo-GARCH.
Implementa métricas de nível de mestrado em Análise Preditiva.

Baseado no framework CRISP-DM e metodologias de avaliação de modelos preditivos.
"""

import numpy as np
import pandas as pd
from typing import Dict, List, Tuple, Optional
from scipy import stats


class StatisticalAnalyzer:
    """
    Analisador estatístico para simulações Monte Carlo-GARCH.
    
    Implementa métricas de avaliação de risco e performance:
    - Value at Risk (VaR)
    - Expected Shortfall (CVaR)
    - Análise de distribuição (assimetria, curtose)
    - Cenários probabilísticos (Bull/Bear/Neutro)
    - Termômetro de risco baseado em volatilidade GARCH
    """
    
    def __init__(self):
        self.metricas = {}
    
    def calcular_var(self, retornos: np.ndarray, confianca: float = 0.95) -> float:
        """
        Calcula o Value at Risk (VaR) histórico.
        
        O VaR representa a perda máxima esperada em um nível de confiança.
        Ex: VaR 95% = -5% significa que há 95% de chance de não perder mais que 5%.
        
        Args:
            retornos: Array de retornos simulados
            confianca: Nível de confiança (0.95 = 95%)
            
        Returns:
            VaR como percentual (negativo indica perda)
        """
        percentil = (1 - confianca) * 100
        var = np.percentile(retornos, percentil)
        return float(var)
    
    def calcular_expected_shortfall(self, retornos: np.ndarray, confianca: float = 0.95) -> float:
        """
        Calcula o Expected Shortfall (ES), também chamado CVaR.
        
        O ES é a média das perdas que excedem o VaR.
        É uma métrica mais conservadora que considera a "cauda" da distribuição.
        
        Args:
            retornos: Array de retornos simulados
            confianca: Nível de confiança
            
        Returns:
            Expected Shortfall como percentual
        """
        var = self.calcular_var(retornos, confianca)
        # Média dos retornos abaixo do VaR
        retornos_cauda = retornos[retornos <= var]
        if len(retornos_cauda) == 0:
            return var
        return float(np.mean(retornos_cauda))
    
    def calcular_sharpe_ratio(self, retornos: np.ndarray, taxa_livre_risco: float = 0.0) -> float:
        """
        Calcula o Sharpe Ratio (retorno ajustado ao risco).
        
        Sharpe = (Retorno Médio - Taxa Livre de Risco) / Desvio Padrão
        
        Args:
            retornos: Array de retornos
            taxa_livre_risco: Taxa livre de risco (ex: CDI diário)
            
        Returns:
            Sharpe Ratio anualizado
        """
        if np.std(retornos) == 0:
            return 0.0
        
        # Anualizar (252 dias úteis)
        retorno_medio = np.mean(retornos) * 252
        volatilidade = np.std(retornos) * np.sqrt(252)
        taxa_anual = taxa_livre_risco * 252
        
        sharpe = (retorno_medio - taxa_anual) / volatilidade
        return float(sharpe)
    
    def calcular_sortino_ratio(self, retornos: np.ndarray, taxa_livre_risco: float = 0.0) -> float:
        """
        Calcula o Sortino Ratio (considera apenas volatilidade negativa).
        
        Similar ao Sharpe, mas usa apenas desvio padrão dos retornos negativos.
        Melhor para avaliar risco de queda.
        
        Args:
            retornos: Array de retornos
            taxa_livre_risco: Taxa livre de risco
            
        Returns:
            Sortino Ratio anualizado
        """
        retornos_negativos = retornos[retornos < 0]
        if len(retornos_negativos) == 0 or np.std(retornos_negativos) == 0:
            return 0.0
        
        retorno_medio = np.mean(retornos) * 252
        downside_vol = np.std(retornos_negativos) * np.sqrt(252)
        taxa_anual = taxa_livre_risco * 252
        
        sortino = (retorno_medio - taxa_anual) / downside_vol
        return float(sortino)
    
    def calcular_distribuicao(self, retornos: np.ndarray) -> Dict[str, float]:
        """
        Calcula métricas de distribuição dos retornos.
        
        Args:
            retornos: Array de retornos
            
        Returns:
            Dict com média, desvio padrão, assimetria e curtose
        """
        return {
            'media': float(np.mean(retornos)),
            'desvio_padrao': float(np.std(retornos)),
            'assimetria': float(stats.skew(retornos)),
            'curtose': float(stats.kurtosis(retornos)),
            'minimo': float(np.min(retornos)),
            'maximo': float(np.max(retornos)),
            'mediana': float(np.median(retornos))
        }
    
    def classificar_cenario_probabilistico(
        self, 
        precos_finais: np.ndarray, 
        preco_atual: float
    ) -> Dict[str, any]:
        """
        Classifica probabilidades de cenários Bull/Bear/Neutro.
        
        - Bull (Alta): Retorno > +10%
        - Neutro: Retorno entre -10% e +10%
        - Bear (Baixa): Retorno < -10%
        
        Args:
            precos_finais: Array de preços finais das simulações
            preco_atual: Preço atual do ativo
            
        Returns:
            Dict com probabilidades e classificação
        """
        retornos = (precos_finais - preco_atual) / preco_atual * 100
        
        prob_bull = np.mean(retornos > 10) * 100
        prob_bear = np.mean(retornos < -10) * 100
        prob_neutro = 100 - prob_bull - prob_bear
        
        # Classificação geral baseada na probabilidade dominante
        if prob_bull > prob_bear and prob_bull > prob_neutro:
            classificacao = "BULL (ALTA)"
            cor = "#00aa44"
            descricao = "Tendência de alta com maior probabilidade de valorização significativa."
        elif prob_bear > prob_bull and prob_bear > prob_neutro:
            classificacao = "BEAR (BAIXA)"
            cor = "#cc0000"
            descricao = "Tendência de baixa com maior probabilidade de desvalorização."
        else:
            classificacao = "NEUTRO"
            cor = "#666666"
            descricao = "Mercado lateralizado, sem tendência clara de alta ou baixa."
        
        # Força da tendência
        diferenca = abs(prob_bull - prob_bear)
        if diferenca > 30:
            forca = "Forte"
        elif diferenca > 15:
            forca = "Moderada"
        else:
            forca = "Fraca"
        
        return {
            'prob_bull': round(prob_bull, 1),
            'prob_bear': round(prob_bear, 1),
            'prob_neutro': round(prob_neutro, 1),
            'classificacao': classificacao,
            'cor': cor,
            'descricao': descricao,
            'forca': forca,
            'retorno_medio': float(np.mean(retornos)),
            'retorno_mediano': float(np.median(retornos))
        }
    
    def calcular_termometro_risco(
        self, 
        volatilidade_garch_anual: float,
        volatilidade_historica_anual: float
    ) -> Dict[str, any]:
        """
        Calcula o termômetro de risco baseado na volatilidade GARCH.
        
        Compara volatilidade atual (GARCH) com a histórica para classificar
        o nível de risco do ativo.
        
        Níveis (baseados em volatilidade anual):
        - MUITO BAIXO: Vol < 15%
        - BAIXO: Vol 15-25%
        - MODERADO: Vol 25-40%
        - ALTO: Vol 40-60%
        - MUITO ALTO: Vol > 60%
        
        Args:
            volatilidade_garch_anual: Volatilidade ANUAL do GARCH (já multiplicada por sqrt(252))
            volatilidade_historica_anual: Volatilidade histórica ANUAL (já multiplicada por sqrt(252))
            
        Returns:
            Dict com nível de risco, cor e descrição
        """
        # IMPORTANTE: volatilidade já vem anualizada (ex: 0.35 = 35%)
        vol_anual = volatilidade_garch_anual * 100  # Converter para percentual
        vol_hist = volatilidade_historica_anual * 100
        
        # Classificação por faixas
        if vol_anual < 15:
            nivel = "MUITO BAIXO"
            cor = "#00aa44"
            score = 1
            descricao = "Ativo com baixa volatilidade, adequado para perfil conservador."
        elif vol_anual < 25:
            nivel = "BAIXO"
            cor = "#66bb6a"
            score = 2
            descricao = "Volatilidade dentro da normalidade para o mercado brasileiro."
        elif vol_anual < 40:
            nivel = "MODERADO"
            cor = "#ffb300"
            score = 3
            descricao = "Volatilidade moderada, típica de ações de crescimento."
        elif vol_anual < 60:
            nivel = "ALTO"
            cor = "#ff7043"
            score = 4
            descricao = "Alta volatilidade, requer tolerância a oscilações."
        else:
            nivel = "MUITO ALTO"
            cor = "#cc0000"
            score = 5
            descricao = "Volatilidade extrema, alto risco de perdas significativas."
        
        # Comparação com histórico
        variacao_vol = ((vol_anual - vol_hist) / vol_hist * 100) if vol_hist > 0 else 0
        if variacao_vol > 20:
            tendencia_vol = "AUMENTANDO"
            alerta = "Volatilidade em alta em relação ao histórico."
        elif variacao_vol < -20:
            tendencia_vol = "DIMINUINDO"
            alerta = "Volatilidade em queda em relação ao histórico."
        else:
            tendencia_vol = "ESTÁVEL"
            alerta = "Volatilidade dentro do padrão histórico."
        
        return {
            'nivel': nivel,
            'score': score,
            'cor': cor,
            'volatilidade_anual': round(vol_anual, 2),
            'volatilidade_historica': round(vol_hist, 2),
            'variacao': round(variacao_vol, 2),
            'tendencia': tendencia_vol,
            'descricao': descricao,
            'alerta': alerta
        }
    
    def calcular_intervalos_confianca(
        self, 
        precos: np.ndarray,
        niveis: List[float] = [0.50, 0.75, 0.90, 0.95, 0.99]
    ) -> Dict[str, Tuple[float, float]]:
        """
        Calcula intervalos de confiança para os preços previstos.
        
        Args:
            precos: Array de preços (múltiplas simulações para um ponto no tempo)
            niveis: Lista de níveis de confiança
            
        Returns:
            Dict mapeando nível para (limite_inferior, limite_superior)
        """
        intervalos = {}
        for nivel in niveis:
            alpha = 1 - nivel
            lower = np.percentile(precos, alpha/2 * 100)
            upper = np.percentile(precos, (1 - alpha/2) * 100)
            intervalos[f'{int(nivel*100)}%'] = (float(lower), float(upper))
        
        return intervalos
    
    def gerar_recomendacao_decisao(
        self,
        cenario: Dict,
        risco: Dict,
        var_95: float,
        retorno_esperado: float
    ) -> Dict[str, any]:
        """
        Gera recomendação de decisão baseada na análise completa.
        
        Combina cenário probabilístico, nível de risco e métricas
        para sugerir uma ação ao investidor.
        
        Args:
            cenario: Dict do classificar_cenario_probabilistico
            risco: Dict do calcular_termometro_risco
            var_95: Value at Risk 95%
            retorno_esperado: Retorno médio esperado
            
        Returns:
            Dict com recomendação, justificativa e alertas
        """
        pontuacao = 0
        fatores = []
        alertas = []
        
        # Fator 1: Cenário probabilístico
        if cenario['classificacao'] == "BULL (ALTA)":
            pontuacao += 2
            fatores.append("Tendência de alta identificada")
        elif cenario['classificacao'] == "BEAR (BAIXA)":
            pontuacao -= 2
            fatores.append("Tendência de baixa identificada")
            alertas.append("Maior probabilidade de desvalorização")
        
        # Fator 2: Força da tendência
        if cenario['forca'] == "Forte":
            pontuacao += 1 if cenario['classificacao'] == "BULL (ALTA)" else -1
        
        # Fator 3: Nível de risco
        if risco['score'] <= 2:
            pontuacao += 1
            fatores.append("Baixo risco de volatilidade")
        elif risco['score'] >= 4:
            pontuacao -= 1
            alertas.append("Alta volatilidade pode causar oscilações bruscas")
        
        # Fator 4: VaR
        if var_95 > -10:
            pontuacao += 1
            fatores.append("Risco de perda controlado")
        elif var_95 < -20:
            pontuacao -= 1
            alertas.append(f"VaR 95% indica risco de perda de até {abs(var_95):.1f}%")
        
        # Fator 5: Retorno esperado
        if retorno_esperado > 15:
            pontuacao += 1
            fatores.append(f"Retorno esperado atrativo de {retorno_esperado:.1f}%")
        elif retorno_esperado < 0:
            pontuacao -= 1
            alertas.append("Retorno esperado negativo")
        
        # Classificação final
        if pontuacao >= 3:
            recomendacao = "FAVORÁVEL"
            cor = "#00aa44"
            acao = "Considerar exposição ao ativo"
            descricao = "Análise indica condições favoráveis para o investimento."
        elif pontuacao >= 1:
            recomendacao = "NEUTRO COM VIÉS POSITIVO"
            cor = "#66bb6a"
            acao = "Avaliar com cautela"
            descricao = "Condições levemente favoráveis, mas com pontos de atenção."
        elif pontuacao >= -1:
            recomendacao = "NEUTRO"
            cor = "#ffb300"
            acao = "Aguardar melhores condições"
            descricao = "Cenário incerto, recomenda-se cautela na tomada de decisão."
        elif pontuacao >= -3:
            recomendacao = "CAUTELA"
            cor = "#ff7043"
            acao = "Considerar redução de exposição"
            descricao = "Sinais de alerta identificados, riscos superam potencial de ganho."
        else:
            recomendacao = "DESFAVORÁVEL"
            cor = "#cc0000"
            acao = "Evitar exposição ou considerar hedge"
            descricao = "Análise indica condições adversas para o investimento."
        
        return {
            'recomendacao': recomendacao,
            'cor': cor,
            'acao': acao,
            'descricao': descricao,
            'pontuacao': pontuacao,
            'fatores_positivos': [f for f in fatores],
            'alertas': alertas
        }
    
    def analisar_simulacao_completa(
        self,
        resultados: Dict,
        preco_atual: float,
        volatilidade_garch: float,
        volatilidade_historica: float,
        taxa_selic: float = 0.1075  # Taxa Selic atual
    ) -> Dict:
        """
        Realiza análise estatística completa da simulação Monte Carlo.
        
        Args:
            resultados: Dict com resultados da simulação (base, otimista, pessimista)
            preco_atual: Preço atual do ativo
            volatilidade_garch: Volatilidade do modelo GARCH
            volatilidade_historica: Volatilidade histórica
            taxa_selic: Taxa Selic anual (para cálculo de Sharpe)
            
        Returns:
            Dict com análise estatística completa
        """
        # Extrair preços finais do cenário base
        # NOTA: simulacoes tem forma (n_dias, n_simulacoes), então [-1, :] pega o último dia de todas simulações
        if 'simulacoes' in resultados['base']:
            sims = resultados['base']['simulacoes']
            precos_finais = sims[-1, :] if len(sims.shape) == 2 else sims
        else:
            precos_finais = np.array([resultados['base']['media'][-1]])
        
        # Calcular retornos
        if isinstance(precos_finais, np.ndarray) and len(precos_finais) > 1:
            retornos_finais = (precos_finais - preco_atual) / preco_atual
        else:
            # Se não há simulações individuais, usar a média
            preco_final_medio = resultados['base']['media'][-1]
            retornos_finais = np.array([(preco_final_medio - preco_atual) / preco_atual])
        
        # Taxa Selic diária para cálculos
        taxa_diaria = (1 + taxa_selic) ** (1/252) - 1
        
        # Métricas de risco
        var_95 = self.calcular_var(retornos_finais, 0.95) * 100
        var_99 = self.calcular_var(retornos_finais, 0.99) * 100
        es_95 = self.calcular_expected_shortfall(retornos_finais, 0.95) * 100
        
        # Distribuição
        distribuicao = self.calcular_distribuicao(retornos_finais * 100)
        
        # Cenário probabilístico
        if isinstance(precos_finais, np.ndarray) and len(precos_finais) > 1:
            cenario = self.classificar_cenario_probabilistico(precos_finais, preco_atual)
        else:
            cenario = {
                'prob_bull': 33.3,
                'prob_bear': 33.3,
                'prob_neutro': 33.4,
                'classificacao': "NEUTRO",
                'cor': "#666666",
                'descricao': "Dados insuficientes para classificação probabilística.",
                'forca': "Indeterminada",
                'retorno_medio': float(np.mean(retornos_finais) * 100),
                'retorno_mediano': float(np.median(retornos_finais) * 100)
            }
        
        # Termômetro de risco
        risco = self.calcular_termometro_risco(volatilidade_garch, volatilidade_historica)
        
        # Recomendação
        recomendacao = self.gerar_recomendacao_decisao(
            cenario, 
            risco, 
            var_95, 
            cenario['retorno_medio']
        )
        
        # Intervalos de confiança para preço final
        if isinstance(precos_finais, np.ndarray) and len(precos_finais) > 1:
            intervalos = self.calcular_intervalos_confianca(precos_finais)
        else:
            intervalos = {}
        
        # Comparação entre cenários
        comparacao_cenarios = {
            'base': {
                'preco_final': float(resultados['base']['media'][-1]),
                'variacao': float((resultados['base']['media'][-1] / preco_atual - 1) * 100)
            },
            'otimista': {
                'preco_final': float(resultados['otimista']['media'][-1]),
                'variacao': float((resultados['otimista']['media'][-1] / preco_atual - 1) * 100)
            },
            'pessimista': {
                'preco_final': float(resultados['pessimista']['media'][-1]),
                'variacao': float((resultados['pessimista']['media'][-1] / preco_atual - 1) * 100)
            }
        }
        
        return {
            'metricas_risco': {
                'var_95': round(var_95, 2),
                'var_99': round(var_99, 2),
                'expected_shortfall_95': round(es_95, 2),
                'volatilidade_anual': round(volatilidade_garch * 100, 2),
                'volatilidade_historica': round(volatilidade_historica * 100, 2)
            },
            'distribuicao': {k: round(v, 4) for k, v in distribuicao.items()},
            'cenario_probabilistico': cenario,
            'termometro_risco': risco,
            'recomendacao': recomendacao,
            'intervalos_confianca': intervalos,
            'comparacao_cenarios': comparacao_cenarios,
            'preco_atual': preco_atual,
            'taxa_selic_referencia': taxa_selic * 100
        }
    
    def realizar_backtesting(
        self,
        dados_historicos: pd.Series,
        janela_treino: int = 252,
        janela_previsao: int = 21,
        n_testes: int = 12
    ) -> Dict:
        """
        Realiza backtesting do modelo Monte Carlo-GARCH.
        
        Divide os dados históricos em períodos de treino/teste e avalia
        a acurácia das previsões.
        
        Args:
            dados_historicos: Série de preços históricos
            janela_treino: Dias usados para treinar o modelo
            janela_previsao: Dias à frente para prever
            n_testes: Número de períodos de teste
            
        Returns:
            Dict com métricas de backtesting
        """
        from utils.monte_carlo_garch import MonteCarloGARCH
        
        precos = dados_historicos.values
        n_dados = len(precos)
        
        # Verificar se há dados suficientes
        tamanho_minimo = janela_treino + janela_previsao + n_testes
        if n_dados < tamanho_minimo:
            return {
                'disponivel': False,
                'motivo': f'Dados insuficientes. Necessário: {tamanho_minimo}, Disponível: {n_dados}'
            }
        
        # Calcular pontos de início para cada teste
        intervalo = (n_dados - janela_treino - janela_previsao) // n_testes
        if intervalo < 1:
            intervalo = 1
        
        resultados_testes = []
        erros_absolutos = []
        erros_percentuais = []
        acertos_direcao = 0
        
        mc = MonteCarloGARCH(n_simulacoes=1000)  # Menos simulações para backtesting
        
        for i in range(n_testes):
            inicio_treino = i * intervalo
            fim_treino = inicio_treino + janela_treino
            fim_previsao = fim_treino + janela_previsao
            
            if fim_previsao > n_dados:
                break
            
            # Dados de treino e teste
            dados_treino = pd.Series(precos[inicio_treino:fim_treino])
            preco_inicial = precos[fim_treino - 1]
            preco_real = precos[fim_previsao - 1]
            
            try:
                # Gerar previsão
                resultado = mc.gerar_cenarios(dados_treino, janela_previsao)
                preco_previsto = resultado['base']['media'][-1]
                
                # Calcular erros
                erro_absoluto = abs(preco_previsto - preco_real)
                erro_percentual = abs((preco_previsto - preco_real) / preco_real) * 100
                
                # Verificar direção
                direcao_real = 1 if preco_real > preco_inicial else -1
                direcao_prevista = 1 if preco_previsto > preco_inicial else -1
                acertou_direcao = direcao_real == direcao_prevista
                
                if acertou_direcao:
                    acertos_direcao += 1
                
                erros_absolutos.append(erro_absoluto)
                erros_percentuais.append(erro_percentual)
                
                resultados_testes.append({
                    'periodo': i + 1,
                    'preco_inicial': preco_inicial,
                    'preco_previsto': preco_previsto,
                    'preco_real': preco_real,
                    'erro_absoluto': erro_absoluto,
                    'erro_percentual': erro_percentual,
                    'acertou_direcao': acertou_direcao
                })
            except Exception as e:
                print(f"Erro no teste {i+1}: {e}")
                continue
        
        if not resultados_testes:
            return {
                'disponivel': False,
                'motivo': 'Nenhum teste de backtesting foi concluído com sucesso'
            }
        
        # Métricas agregadas
        n_testes_realizados = len(resultados_testes)
        mae = np.mean(erros_absolutos)
        mape = np.mean(erros_percentuais)
        rmse = np.sqrt(np.mean(np.array(erros_absolutos) ** 2))
        taxa_acerto_direcao = (acertos_direcao / n_testes_realizados) * 100
        
        # Classificação de performance
        if mape < 5:
            performance = "EXCELENTE"
            cor = "#00aa44"
            descricao = "Modelo com alta precisão nas previsões."
        elif mape < 10:
            performance = "BOA"
            cor = "#66bb6a"
            descricao = "Modelo com boa precisão, adequado para análise."
        elif mape < 20:
            performance = "MODERADA"
            cor = "#ffb300"
            descricao = "Modelo com precisão aceitável, usar com cautela."
        else:
            performance = "BAIXA"
            cor = "#ff7043"
            descricao = "Modelo com baixa precisão, considerar outras análises."
        
        return {
            'disponivel': True,
            'n_testes': n_testes_realizados,
            'janela_treino': janela_treino,
            'janela_previsao': janela_previsao,
            'mae': round(mae, 2),
            'mape': round(mape, 2),
            'rmse': round(rmse, 2),
            'taxa_acerto_direcao': round(taxa_acerto_direcao, 1),
            'performance': performance,
            'cor': cor,
            'descricao': descricao,
            'resultados_detalhados': resultados_testes
        }
