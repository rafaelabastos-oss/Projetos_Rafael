# Validação do modelo com dados reais

Gerado por `scripts/validar_modelo.py` em 2026-12-08. Resultados completos, por
origem, em `docs/validacao_resultados.json`. Para refazer:

```bash
python scripts/validar_modelo.py --refresh
```

## Resumo

- **Calibração.** O modelo novo (GARCH escolhido por BIC, inovações t) acerta a faixa de 90%
  em 89,8% das origens com horizonte de 21 pregões e em 90,3% com 63 pregões. O teste de Kupiec
  não rejeita a calibração (p = 0,88 e 0,89), e a distribuição do PIT é compatível com a uniforme
  (p = 0,82). No modelo original, o PIT é rejeitado (p = 0,046): a faixa de 90% acerta em média,
  mas o formato da distribuição está errado.
- **Precisão probabilística (CRPS).** Na média por data, o modelo novo é 1,8% melhor que o
  original em 21 pregões e 4,4% melhor em 63 pregões. Ele é melhor em cerca de 70% das datas, mas
  com 10 anos de dados a diferença **não é estatisticamente significativa** a 5% (p ≈ 0,10).
  Contra o modelo de volatilidade constante (GBM) a melhora em 21 pregões é significativa
  (p = 0,003).
- **Direção.** Nenhum método acerta o sinal do retorno mais vezes que o acaso: o acerto fica
  entre 46% e 51%, com intervalos de confiança que contêm 50%. **O app não pode sugerir que
  prevê alta ou queda.** O que o modelo entrega é a largura e o formato da incerteza.
- **Ajuste macro experimental.** Não muda o CRPS (diferença de 0,0%, p = 0,86). Fica desligado
  por padrão e marcado como experimental.
- **Inovação padrão: t de Student.** As três opções (t, t assimétrica e bootstrap FHS) empatam
  na prática: as diferenças ficam em 0,1% a 0,2% e não são significativas. A t teve o menor CRPS
  médio nos dois horizontes juntos e o PIT mais próximo do uniforme, e é a opção padrão.
- **Memória e tempo.** Uma previsão de 252 pregões usa **2.4 MB**
  no pico com 20,000 trajetórias, contra
  **96.4 MB** do original com 10,000.
  O tempo é parecido (0.84 s contra 0.72 s),
  mesmo com o dobro de trajetórias e o ajuste de três modelos candidatos.

## Como foi feito

| Item | Escolha |
|---|---|
| Ativos | PETR4, VALE3, ITUB4, MXRF11 e BOVA11 |
| Dados | Fechamento diário, 2016-12-07 a 2026-12-08, Yahoo Finance via yfinance (só para desenvolvimento) |
| Alvo | Log-retorno do **preço de fechamento** (o preço que o usuário vê) em 21 e 63 pregões |
| Origens | Origem móvel a partir de 500 pregões de treino, com passo igual ao horizonte (alvos sem sobreposição): 94 origens por ativo em 21 pregões e 31 em 63 |
| Reestimação | Em cada origem o modelo é ajustado só com dados até aquela data. O tipo de GARCH é escolhido pelo BIC na primeira origem; depois só os parâmetros são reestimados |
| Simulações | 4,000 trajetórias por origem |
| Taxa livre de risco | Selic meta do BCB (série 432) na data da origem |
| Máquina | x86_64, 4 CPUs, Python 3.13.18; rodada completa em 35.8 s |

Métodos comparados:

- **original**: o modelo do código anterior (`legacy/monte_carlo_garch_original.py`), reproduzido
  sem correções:
  - GARCH(1,1) normal sobre o fechamento ajustado;
  - uma única sequência de variâncias esperadas para todas as trajetórias;
  - ν estimado pela curtose;
  - −0,5σ² aplicado sobre uma média que já era de log-retornos.
- **original (alvo ajustado)**: o mesmo modelo, avaliado no fechamento ajustado, que era a série
  exibida como preço pelo app antigo.
- **gbm**: volatilidade constante com inovações normais (referência simples).
- **ewma-t**: EWMA (λ = 0,94) com inovações t (referência RiskMetrics).
- **novo-t**, **novo-skewt**, **novo-fhs**: o modelo novo com cada tipo de inovação.
- **novo-t + macro experimental**: o modelo novo com o deslocamento de drift pela regra macro
  herdada do app antigo.

Métricas:

- **Cobertura 90%**: fração das origens em que o valor realizado caiu dentro da faixa de 5% a
  95%. O ideal é 90%.
- **Kupiec p**: teste da cobertura. Abaixo de 0,05, a cobertura é incompatível com 90%.
- **Exceções VaR 95%**: fração das origens com resultado abaixo do quantil de 5%. O ideal é 5%.
- **Christoffersen p**: testa se as exceções se agrupam no tempo. Abaixo de 0,05 indica
  agrupamento.
- **CRPS**: erro da distribuição inteira, na escala do log-retorno. Quanto menor, melhor.
- **Pinball**: perda média nos quantis 5%, 25%, 50%, 75% e 95%.
- **PIT (KS p)**: testa se a posição do valor realizado dentro da distribuição simulada é
  uniforme. Abaixo de 0,05, o formato da distribuição está errado.

## Resultados — 21 pregões (cerca de 1 mês), todos os ativos juntos

| Método | Origens | Cobertura 90% | Kupiec p (90%) | Exceções VaR 95% | Kupiec p (VaR) | CRPS médio | Pinball médio | PIT uniforme (KS p) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| original | 470 | 91,5% | 0,271 | 4,5% | 0,590 | 0,0441 | 0,0197 | 0,046 |
| original (alvo ajustado) | 470 | 91,5% | 0,271 | 4,0% | 0,325 | 0,0444 | 0,0198 | 0,020 |
| gbm | 470 | 93,8% | 0,003 | 3,2% | 0,055 | 0,0443 | 0,0198 | <0,001 |
| ewma-t | 470 | 86,2% | 0,008 | 6,8% | 0,087 | 0,0434 | 0,0195 | 0,428 |
| novo-t | 470 | 89,8% | 0,878 | 5,5% | 0,603 | 0,0431 | 0,0192 | 0,823 |
| novo-skewt | 470 | 89,6% | 0,760 | 6,0% | 0,355 | 0,0432 | 0,0192 | 0,922 |
| novo-fhs | 470 | 89,6% | 0,760 | 5,5% | 0,603 | 0,0430 | 0,0192 | 0,349 |
| novo-t + macro experimental | 470 | 89,4% | 0,648 | 6,0% | 0,355 | 0,0431 | 0,0192 | 0,559 |

## Resultados — 63 pregões (cerca de 3 meses), todos os ativos juntos

| Método | Origens | Cobertura 90% | Kupiec p (90%) | Exceções VaR 95% | Kupiec p (VaR) | CRPS médio | Pinball médio | PIT uniforme (KS p) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| original | 155 | 92,3% | 0,331 | 5,8% | 0,653 | 0,0859 | 0,0383 | 0,647 |
| gbm | 155 | 92,9% | 0,206 | 3,9% | 0,503 | 0,0843 | 0,0375 | 0,259 |
| novo-t | 155 | 90,3% | 0,893 | 5,8% | 0,653 | 0,0817 | 0,0362 | 0,555 |
| novo-skewt | 155 | 89,7% | 0,894 | 5,8% | 0,653 | 0,0821 | 0,0365 | 0,575 |
| novo-fhs | 155 | 89,0% | 0,692 | 5,8% | 0,653 | 0,0821 | 0,0364 | 0,598 |

Com 31 origens por ativo, os testes em 63 pregões têm pouco poder: servem como verificação de
consistência, não como prova.

## Comparações pareadas (CRPS)

Para cada data de origem, tira-se a média da diferença de CRPS entre os cinco ativos (origens da
mesma data são correlacionadas) e aplica-se um teste t sobre essas médias. Diferença negativa
significa que A foi melhor.

| Comparação (A x B) | Datas | Diferença de CRPS (A − B) | Relativa | p-valor | Datas em que A foi melhor |
|---|---:|---:|---:|---:|---:|
| novo-t x original (21 pregões) | 106 | -0,00081 | -1,8% | 0,096 | 69,8% |
| novo-t x gbm (21 pregões) | 106 | -0,00100 | -2,2% | 0,003 | 72,6% |
| novo-t x ewma-t (21 pregões) | 106 | -0,00029 | -0,7% | 0,381 | 46,2% |
| novo-fhs x novo-t (21 pregões) | 106 | -0,00005 | -0,1% | 0,634 | 55,7% |
| novo-skewt x novo-t (21 pregões) | 106 | +0,00010 | +0,2% | 0,274 | 47,2% |
| novo-t + macro experimental x novo-t (21 pregões) | 106 | -0,00001 | -0,0% | 0,860 | 47,2% |
| novo-t x original (63 pregões) | 34 | -0,00375 | -4,4% | 0,102 | 70,6% |
| novo-t x gbm (63 pregões) | 34 | -0,00208 | -2,5% | 0,084 | 70,6% |

## Por ativo — 21 pregões

| Ativo | Método | Origens | Cobertura 90% | Kupiec p | Exceções VaR 95% | Christoffersen p | CRPS |
|---|---|---:|---:|---:|---:|---:|---:|
| PETR4 | original | 94 | 94,7% | 0,100 | 3,2% | 0,716 | 0,0624 |
| PETR4 | gbm | 94 | 94,7% | 0,100 | 3,2% | 0,716 | 0,0623 |
| PETR4 | ewma-t | 94 | 86,2% | 0,239 | 4,3% | 0,605 | 0,0604 |
| PETR4 | novo-t | 94 | 93,6% | 0,214 | 3,2% | 0,716 | 0,0600 |
| VALE3 | original | 94 | 91,5% | 0,622 | 6,4% | 0,366 | 0,0547 |
| VALE3 | gbm | 94 | 95,7% | 0,038 | 3,2% | 0,655 | 0,0548 |
| VALE3 | ewma-t | 94 | 84,0% | 0,074 | 10,6% | 0,935 | 0,0545 |
| VALE3 | novo-t | 94 | 90,4% | 0,890 | 6,4% | 0,366 | 0,0539 |
| ITUB4 | original | 94 | 89,4% | 0,838 | 4,3% | 0,549 | 0,0483 |
| ITUB4 | gbm | 94 | 90,4% | 0,890 | 3,2% | 0,716 | 0,0481 |
| ITUB4 | ewma-t | 94 | 85,1% | 0,137 | 7,4% | 0,285 | 0,0485 |
| ITUB4 | novo-t | 94 | 87,2% | 0,389 | 6,4% | 0,407 | 0,0478 |
| MXRF11 | original | 94 | 92,6% | 0,390 | 3,2% | 0,034 | 0,0180 |
| MXRF11 | gbm | 94 | 93,6% | 0,214 | 3,2% | 0,034 | 0,0184 |
| MXRF11 | ewma-t | 94 | 88,3% | 0,591 | 6,4% | 0,407 | 0,0167 |
| MXRF11 | novo-t | 94 | 88,3% | 0,591 | 6,4% | 0,407 | 0,0167 |
| BOVA11 | original | 94 | 89,4% | 0,838 | 5,3% | 0,501 | 0,0373 |
| BOVA11 | gbm | 94 | 94,7% | 0,100 | 3,2% | 0,716 | 0,0380 |
| BOVA11 | ewma-t | 94 | 87,2% | 0,389 | 5,3% | 0,501 | 0,0371 |
| BOVA11 | novo-t | 94 | 89,4% | 0,838 | 5,3% | 0,501 | 0,0369 |

Pontos de atenção:

- **VALE3, GBM**: cobertura acima do esperado (Kupiec p = 0,038). Com volatilidade constante, a
  faixa fica larga demais nos períodos calmos.
- **MXRF11, original e GBM**: exceções agrupadas (Christoffersen p = 0,034). O modelo novo não
  mostra esse agrupamento (p = 0,41), porque a volatilidade reage aos choques.
- **ITUB4, modelo novo**: cobertura de 87,2%, um pouco abaixo de 90%, mas sem rejeição
  (p = 0,39).

## Direção (sinal da mediana × sinal realizado)

| Método | Acerto do sinal da mediana | IC 95% (Wilson) |
|---|---:|---:|
| original | 49,6% | 45,1% a 54,1% |
| original (alvo ajustado) | 55,5% | 51,0% a 60,0% |
| gbm | 48,5% | 44,0% a 53,0% |
| ewma-t | 48,9% | 44,4% a 53,4% |
| novo-t | 49,4% | 44,9% a 53,9% |
| novo-skewt | 46,2% | 41,7% a 50,7% |
| novo-fhs | 49,4% | 44,9% a 53,9% |
| novo-t + macro experimental | 50,9% | 46,3% a 55,3% |

Todos os intervalos contêm 50%, exceto o do original avaliado no fechamento ajustado. Esse acerto
de 55,5% vem do alvo ajustado, que embute os proventos e por isso sobe com mais frequência que o
preço. Não é capacidade de previsão. Conclusão: a interface não mostra "tendência de alta" nem
"tendência de queda" e não destaca o cenário otimista ou pessimista como previsão.

## Decisões tomadas a partir desta validação

1. **Inovação padrão = t de Student** (`DEFAULT_INNOVATIONS = "t"` em
   `macroforecast_core/forecast.py`). A t assimétrica e o FHS continuam disponíveis como opção
   avançada.
2. **Ajuste macro e notícias: desligados por padrão** e marcados como experimentais. O ajuste
   macro não melhorou nenhuma métrica. Para as notícias não há arquivo histórico que permita
   validá-las.
3. **Cenários otimista e pessimista** = base ± 1 desvio-padrão a posteriori do drift. Mostram a
   incerteza sobre a tendência, não uma previsão.
4. **Faixas de 50% e 90%** são o principal resultado mostrado no app, com a cobertura medida
   neste backtest disponível na tela "Sobre o modelo".
5. **Nenhuma alegação de acurácia direcional** no app, na loja ou nos textos de divulgação.

## Limitações

- São 5 ativos líquidos e 10 anos, um período que inclui a crise de 2020. Ativos pouco líquidos
  (muitos FIIs e BDRs) podem se comportar pior; o app avisa quando o histórico tem menos de 3
  anos e não roda com menos de 2.
- Os dados do Yahoo Finance não têm licença comercial. A publicação precisa de um provedor
  licenciado (ver `providers_live.BrapiProvider`), e o backtest deve ser refeito com os dados
  desse provedor.
- O CRPS do original e o do novo diferem pouco em termos absolutos. O principal ganho do modelo
  novo está na calibração (PIT), na ausência de viés de drift, no tratamento de proventos e no
  uso de memória, não em "acertar mais".
- O teste t pareado supõe independência entre datas. Os alvos não se sobrepõem, mas a
  volatilidade tem memória, então os p-valores são aproximados.
