# Prompt mestre — MacroForecast (Monte Carlo-GARCH) → app Android na Google Play

Este arquivo tem três partes:

1. **Como usar** (abaixo).
2. **O prompt**: o bloco entre `INÍCIO DO PROMPT` e `FIM DO PROMPT`. É ele que você cola no agente de IA.
3. **O que só você pode fazer**: contas, chaves, testadores e pagamentos que nenhum agente faz por você.

---

## 1. Como usar

1. Abra a pasta do projeto `MacroForecast-Monte-Carlo-com-Garch` no agente que for usar (Claude Code, Replit Agent ou outro com acesso ao código e ao terminal).
2. Preencha o bloco **PARÂMETROS** no início do prompt. Se não souber o que pôr, deixe os valores sugeridos.
3. Cole o prompt inteiro e termine com: **"Execute somente a Fase 0 e pare para eu revisar."**
4. Ao fim de cada fase, leia o resumo, confira os testes e mande: **"Pode seguir para a Fase N."**

Rodar fase por fase evita que o agente reescreva tudo de uma vez e esconda erros.

### Duas decisões que já estão embutidas no prompt

- **APK x AAB.** Desde 2021, a Google Play só aceita apps novos no formato **AAB (Android App Bundle)**. O APK continua útil para instalar direto no seu celular e testar. O prompt pede os dois.
- **Streamlit não vira app Android.** O Streamlit precisa de um servidor Python rodando. Por isso o prompt separa o projeto em três peças:
  - **núcleo de cálculo** em Python, corrigido e testado;
  - **API** (FastAPI) que roda esse núcleo na nuvem;
  - **app Android** em Flutter, que só desenha a tela e chama a API.

  O app fica leve, as chaves de API ficam no servidor e o modelo pode ser melhorado sem publicar outra versão do app.

### Principais problemas encontrados no código (detalhados no prompt)

| # | Problema | Onde | Efeito |
|---|---|---|---|
| 1 | Correção de convexidade aplicada duas vezes (`μ` já é média de log-retornos e o código ainda subtrai `0,5σ²`) | `utils/monte_carlo_garch.py:20` e `:63` | Cenário Base viesado para baixo. Com vol. diária de 2%, o viés é de −2,5% em 6 meses e −22% em 60 meses. Para esse ativo, a curva "Otimista" está onde o Base deveria estar |
| 2 | GARCH estimado com erro **normal**, mas simulado com **t de Student** de ν calculado por curtose amostral | `monte_carlo_garch.py:25-37` | Modelo inconsistente: o ν não vem da verossimilhança |
| 3 | Mesma trajetória de volatilidade em todas as simulações (usa a variância esperada) | `monte_carlo_garch.py:41-65` | Caudas subestimadas em horizontes longos |
| 4 | Matriz `dias × simulações` em float64 para 3 cenários | `monte_carlo_garch.py:47` | 60 meses × 100 mil simulações ≈ 4 GB de RAM. Quebra no servidor e é inviável no celular |
| 5 | Backtest mede MAPE da média de um modelo probabilístico, com só 6 testes | `utils/statistical_analysis.py:516` | Não diz se o intervalo de 90% está calibrado |
| 6 | Tela de "Recomendação: FAVORÁVEL — Considerar exposição ao ativo" | `statistical_analysis.py:301` | Risco regulatório (Resolução CVM 20/2021) e de reprovação na Play |
| 7 | Lista fixa de tickers com ativos que não negociam mais e nomes errados | `utils/data_handler.py` | Erros na tela e simulações vazias |
| 8 | Dependências mortas (TensorFlow, pandas-ta, scikit-learn, OpenAI, fpdf2, kaleido) | `pyproject.toml` | Instalação pesada e lenta |

---

## 2. O prompt

````markdown
==================== INÍCIO DO PROMPT ====================

# PARÂMETROS (preencha antes de executar)

- NOME_APP: MacroForecast
- PACKAGE_ID: br.com.SEUNOME.macroforecast   ← permanente; não pode mudar depois de publicado
- STACK_MOBILE: Flutter (Dart 3, Material 3)
- HOSPEDAGEM_API: Google Cloud Run, região southamerica-east1 (São Paulo)
- FONTE_PRECOS_PRODUCAO: [provedor licenciado, ex.: brapi.dev ou outro; yfinance só em desenvolvimento]
- MONETIZACAO_V1: gratuito, sem anúncios, sem login
- URL_POLITICA_PRIVACIDADE: [a definir; ex.: página no GitHub Pages]
- IDIOMA: português do Brasil; interface formal, sem emojis

# PAPEL

Atue como engenheiro(a) de software sênior com domínio de três áreas:
(1) econometria financeira (GARCH, Monte Carlo, avaliação de previsões probabilísticas);
(2) backend Python (FastAPI, Docker, Cloud Run);
(3) desenvolvimento Android com Flutter e publicação na Google Play.
Trabalhe com rigor: toda afirmação sobre desempenho, acurácia ou correção vem de comando executado
ou teste rodado nesta sessão. Nunca invente números.

# CONTEXTO DO PROJETO

Aplicativo Streamlit de simulação de preços de ativos da B3 (ações, FIIs, ETFs, BDRs) com
Monte Carlo + GARCH(1,1), cenários Base/Otimista/Pessimista, ajustes opcionais por dados macro
(API SGS e Focus do Banco Central) e por sentimento de notícias (Google News RSS, Yahoo, GDELT),
métricas de risco (VaR, ES), "termômetro de risco", "recomendação" e backtesting.

Arquivos:
- `app.py` (≈950 linhas): interface Streamlit e lógica misturadas.
- `utils/monte_carlo_garch.py`: modelo e simulação.
- `utils/statistical_analysis.py`: VaR, ES, cenários, recomendação, backtesting.
- `utils/data_handler.py`: listas fixas de tickers e download via yfinance.
- `utils/macro_data.py`: BCB SGS (Selic, IPCA, câmbio) e Focus (Olinda).
- `utils/news_service.py`, `utils/sentiment_analyzer.py`, `utils/news_adjuster.py`: notícias e sentimento.
- `utils/pdf_generator.py`: relatório PDF (a geração de PDF foi removida da interface no commit e4df8e6).
- `replit.md`: documentação desatualizada (cita PDF e só ações).

# OBJETIVO

1. Corrigir e otimizar o modelo: correção estatística, desempenho, memória, reprodutibilidade e validação.
2. Extrair um núcleo de cálculo independente de interface (`macroforecast_core`), com testes.
3. Expor o núcleo por uma API FastAPI pronta para produção.
4. Criar o app Android em Flutter que consome a API.
5. Gerar o AAB assinado e todo o material de conformidade para publicar na Google Play.

# REGRAS DE TRABALHO

- Trabalhe por FASES. Ao fim de cada fase, PARE e entregue o relatório no formato da seção
  "FORMATO DO RELATÓRIO". Não avance se algum teste falhar.
- Antes de remover qualquer código ou dependência, confirme com busca (grep) que não é usado.
- Commits pequenos e descritivos, um por assunto.
- Nenhum segredo (chave de API, token, keystore, senha) entra no repositório nem no app.
  Segredos ficam em variáveis de ambiente do backend e em arquivos listados no `.gitignore`.
- Testes não acessam a rede: use fixtures gravadas (CSV/JSON) e mocks.
- Mantenha português do Brasil em textos de interface, nomes de domínio e documentação.
- Se uma decisão depender de mim (conta, pagamento, escolha de provedor), pare e pergunte.

---

## FASE 0 — Limpeza e base do repositório

1. Remover do versionamento: `attached_assets/` (contém TCC, .docx e capturas de tela),
   `.news_cache/`, `treinamento.log`, `after_prepare_lstm.png`, `after_sim.png`,
   `gru_results_full.png`, `main.py` (placeholder), `.config/`. Criar `.gitignore` adequado.
2. Remover código morto, depois de confirmar que não é chamado: `criar_sequencias_lstm`,
   `preparar_dados_com_ibovespa`, `calcular_indicadores_tecnicos`, `adicionar_relatorios_macro`
   (`data_handler.py`), `calcular_sharpe_ratio`/`calcular_sortino_ratio` se seguirem sem uso,
   `pdf_generator.py` se não for usado, chamada ao Finnhub com `token=demo`.
3. Remover dependências mortas: `tensorflow`, `pandas-ta`, `scikit-learn`, `openai`, `fpdf2`,
   `kaleido` (confirmar cada uma). Fixar versões. Python 3.12.
4. Configurar `ruff` (lint e formatação), `mypy` (modo estrito no núcleo), `pytest` e `pytest-cov`.
5. Substituir `replit.md` por um `README.md` correto e atual.

Aceite: `ruff check .` sem erros; o app Streamlit atual continua abrindo; a instalação limpa
das dependências fica pelo menos 70% menor (meça e informe antes/depois).

---

## FASE 1 — Correção e otimização do modelo (núcleo `macroforecast_core`)

Crie o pacote `macroforecast_core/` com funções puras e tipadas (dataclasses ou pydantic):
`data.py`, `volatility.py`, `simulate.py`, `risk.py`, `backtest.py`, `macro.py`, `news.py`,
`catalog.py`. Use `logging` no lugar de `print`, sem `except` que engula erro em silêncio.
Corrija cada defeito abaixo e escreva o teste indicado.

### 1.1 Viés de drift (CRÍTICO)
`monte_carlo_garch.py:20` define `mu_base` como média de LOG-retornos e `:63` simula
`exp((mu - 0.5*sigma**2) + sigma*Z)`. A correção de convexidade é aplicada duas vezes: o
log-retorno simulado fica com média `μ − 0,5σ²` em vez de `μ`. Com σ diário de 2%, o viés é
de −0,0002 por dia: −2,5% em 6 meses e −22% em 60 meses. Isso é exatamente o tamanho do ajuste
dos cenários (±0,0002), então hoje a curva "Otimista" ocupa o lugar do Base.
- Correção: simular o log-retorno diretamente, `r_t = μ + σ_t·ε_t`, com `μ` = média condicional
  estimada pelo modelo de volatilidade (em log), sem subtrair `0,5σ²`.
- Teste `test_drift_sem_vies`: com σ constante e μ conhecido, a média simulada de
  `log(S_T/S_0)` fica a menos de 3 erros-padrão de `μ·T`.

### 1.2 Distribuição inconsistente
O GARCH é ajustado com erro normal (padrão do `arch_model`), mas a simulação usa t de Student
com ν tirado da curtose amostral (`6/k + 4`, linhas 25-32).
- Correção: estimar a distribuição na mesma verossimilhança: `dist='t'` ou `'skewt'`, usando
  `nu` (e `lambda`) ajustados. Oferecer também a Simulação Histórica Filtrada (FHS: bootstrap
  dos resíduos padronizados). Opções: `dist ∈ {"t", "skewt", "fhs"}`. O padrão é a que vencer
  o backtest da seção 1.10.
- Teste `test_inovacoes_variancia_unitaria`: média ≈ 0 e variância ≈ 1 para cada opção.

### 1.3 Volatilidade determinística
Hoje todas as trajetórias usam a mesma sequência σ_t (`forecast.variance`). Isso ignora o
agrupamento de volatilidade dentro de cada trajetória e subestima as caudas.
- Correção: simular a recursão por trajetória, vetorizada em NumPy:
  `σ²_{t+1} = ω + α·ε_t² + γ·ε_t²·1[ε_t<0] + β·σ²_t` (γ=0 no GARCH simples).
- Teste: comparar momentos e quantis com `res.forecast(method="simulation")` do pacote `arch`
  (tolerância estatística definida e justificada).

### 1.4 Seleção e diagnóstico do modelo de volatilidade
- Comparar GARCH(1,1), GJR-GARCH(1,1,1) e EGARCH(1,1) por BIC.
- Checar persistência α+β(+γ/2) < 1, Ljung-Box em z e z², teste ARCH-LM nos resíduos.
- Se não convergir ou a persistência for ≥ 0,999, usar EWMA (λ = 0,94) e avisar o usuário.
- Exigir no mínimo 500 pregões de histórico (hoje o código aceita 100). Histórico mínimo
  na interface: 2 anos.
- Teste `test_recupera_parametros`: série sintética com ω, α, β conhecidos (n = 3000) tem
  parâmetros estimados dentro da tolerância.

### 1.5 Drift e cenários
O ajuste fixo de ±0,0002 por dia (≈ ±5% a.a.) não tem base estatística.
- Modos de drift: `historico` (com encolhimento/shrinkage), `neutro_a_risco`
  (Selic − dividend yield) e `zero`.
- Cenários Otimista e Pessimista = drift ± z·EP(μ), com EP(μ) = σ/√n. Rotular na tela como
  "sensibilidade ao drift", não como probabilidade.
- Ajustes por macro e por notícias continuam como opção EXPERIMENTAL, desligados por padrão.
  Só passam a ligados por padrão se o backtest mostrar melhora no CRPS. Documentar pesos
  (60/40) e limites.
- Usar números aleatórios comuns: os três cenários usam os mesmos choques ε.
- Teste `test_cenarios_ordenados`: Otimista ≥ Base ≥ Pessimista em todos os quantis e dias.

### 1.6 Reprodutibilidade
Trocar `np.random.*` global por `np.random.default_rng(seed)`. A seed volta no resultado.
- Teste `test_reprodutivel`: mesma seed, mesmo resultado bit a bit.

### 1.7 Memória e desempenho
Hoje há matrizes `(dias × simulações)` em float64 para três cenários, mais a matriz Z:
60 meses × 100 mil ≈ 4 GB de RAM.
- Correção: laço sobre os dias mantendo só o vetor atual (N,). Calcular e guardar por dia:
  média e quantis 5/10/25/50/75/90/95. Guardar também 50 trajetórias de amostra e a
  distribuição final. Usar float32 nos choques e processar em blocos.
- Meta (1 vCPU): 50 mil trajetórias × 252 pregões em menos de 1,5 s e menos de 300 MB de RAM.
  Medir com `pytest-benchmark` e `tracemalloc` e informar antes/depois.
- Na interface, limitar a 10 mil, 25 mil ou 50 mil simulações. Explicar por que mais que isso
  não acrescenta precisão relevante (erro-padrão dos quantis).

### 1.8 Dados de preço
- O `yf.download` recente devolve colunas MultiIndex. Por isso existem gambiarras como
  `hasattr(df_student, '__len__')` em `app.py:512-516` e `:708-712`. Normalizar tudo para
  `pd.Series` de fechamento e apagar as gambiarras.
- Declarar `auto_adjust` explicitamente. Modelar o risco sobre retorno total (proventos
  importam muito em FIIs) e mostrar preços na escala de cotação. Documentar a escolha.
- Limpar NaN, zeros e datas duplicadas. Detectar ativo sem negociação recente.
- Calendário: trocar `pd.bdate_range` por calendário da B3 (`pandas_market_calendars`,
  código "BVMF") para pular feriados.
- Criar uma interface `PriceProvider` com duas implementações: `YFinanceProvider`
  (desenvolvimento) e um provedor licenciado (produção, FONTE_PRECOS_PRODUCAO).

### 1.9 Catálogo de ativos
As listas fixas em `data_handler.py` têm ativos que não negociam mais e nomes errados.
Exemplos encontrados na revisão (confirme cada um na fonte de dados):
- fora de negociação ou incorporados: BRML3, ENBR3, CIEL3, SULA11, ARZZ3, SOMA3, GNDI3, RRRP3, TWTR34;
- ticker trocado: CCRO3 → MOTV3, TRPL4 → ISAE4;
- nome errado: DXCO3 é Dexco; RAPT4 é Randon; VIVA3 é Vivara; INBR32 é Inter&Co; FBOK34 duplica META34.

Substituir por `catalog.json` versionado e gerado por script que valida cada ticker (último
pregão há menos de 10 dias). O app busca o catálogo na API.

### 1.10 Backtest de verdade (para modelo probabilístico)
O atual mede MAPE da média em 6 janelas sobrepostas de 252 dias e chama de "EXCELENTE"
se MAPE < 5%. Substituir por:
- origem móvel com janela expansível (mínimo 2 anos), pelo menos 40 origens, sem sobreposição
  de alvos (ou com correção HAC);
- cobertura do IC 90% com teste de Kupiec (POF);
- exceções do VaR 95% com testes de Kupiec e de Christoffersen (independência);
- CRPS e perda pinball; histograma PIT;
- acerto de direção com intervalo de confiança binomial;
- comparação com referências: passeio aleatório/GBM de volatilidade constante e EWMA.

Na interface, mostrar "Intervalo calibrado" ou "Intervalo não calibrado" pelo p-valor de
Kupiec (limiar 0,05), no lugar da escala baseada em MAPE.
- Teste `test_backtest_sintetico`: em dados gerados pelo próprio modelo, a cobertura fica
  perto de 90% e Kupiec não rejeita.

### 1.11 Métricas e linguagem
- VaR e ES: deixar a convenção de sinal explícita (perda positiva) e consistente.
- `vol_garch_diaria` deve ser a raiz da média das variâncias, não a média dos σ.
- Remover a "Recomendação" (FAVORÁVEL/CAUTELA/DESFAVORÁVEL, "Considerar exposição", "Evitar
  exposição"). No lugar, criar uma "Leitura do modelo" só descritiva. Exemplo:
  "Probabilidade simulada de alta acima de 10%: 34%". Nenhum verbo de compra ou venda.
  Motivos: Resolução CVM 20/2021 (análise e recomendação de valores mobiliários) e a política
  da Google Play contra alegações enganosas.

### 1.12 Macro e notícias
- A Selic padrão está fixa em 10,75% (`app.py:615`, `statistical_analysis.py:407`). Buscar
  sempre a meta Selic na série SGS 432, com cache diário. Verificar os limites atuais da API
  SGS para séries diárias (janela máxima e parâmetros de data obrigatórios).
- Notícias: a "busca massiva" faz dezenas de consultas sequenciais ao Google News RSS. É lento,
  frágil e tem risco de termos de uso em app publicado. Mover para um job no backend que roda
  1 vez por dia, com cache. Priorizar fontes oficiais ou licenciadas, como os dados abertos
  da CVM (documentos IPE / fatos relevantes) e RSS de páginas de RI. O ajuste por notícias
  só sai do modo experimental se passar no backtest.

### Entregas da Fase 1
- `macroforecast_core/` com cobertura de testes ≥ 85%.
- `app.py` (Streamlit) passa a ser só interface e chama o núcleo. Fica como demo web.
- `docs/validacao_modelo.md`: tabela antes/depois para PETR4, VALE3, ITUB4, MXRF11 e BOVA11,
  com cobertura IC 90%, p-valor de Kupiec, CRPS, tempo de execução e pico de memória.

---

## FASE 2 — API (FastAPI)

Endpoints (prefixo `/v1`):
- `GET /assets?q=&categoria=`: busca no catálogo.
- `GET /assets/{ticker}/history?anos=`: série de preços reduzida para gráfico (≤ 500 pontos).
- `POST /forecast`: corpo com `{ticker, anos_historico, horizonte_pregoes, n_simulacoes,
  dist, modo_drift, usar_macro, usar_noticias, seed}`. Resposta:
  - datas e bandas diárias (média, p05, p10, p25, p50, p75, p90, p95) por cenário;
  - 50 trajetórias de amostra, arredondadas a 2 casas;
  - histograma dos retornos finais (50 classes);
  - métricas de risco;
  - diagnóstico do modelo (modelo escolhido, parâmetros, persistência, ν, testes);
  - fonte e horário dos dados, seed e avisos.
- `GET /macro`: Selic, IPCA, câmbio e mediana do Focus.
- `GET /backtest/{ticker}`: resultado pré-calculado e guardado em cache.
- `GET /health`.

Requisitos:
- Limites: `n_simulacoes ≤ 50.000`; `horizonte_pregoes ≤ 504` (24 meses). Acima de 12 meses,
  a resposta traz aviso de que a incerteza do drift domina.
- Resposta com gzip abaixo de 200 KB. Tempo de `POST /forecast` (p95) abaixo de 3 s com o
  cache vazio.
- Cache com chave (ticker, data do último pregão, parâmetros), válido até o próximo pregão.
  Preços, macro e notícias atualizam 1 vez por dia.
- Segurança:
  - validar o token do Play Integrity API (ou Firebase App Check) enviado pelo app;
  - rate limit por instalação (`slowapi`);
  - CORS fechado; validação de entrada pelo pydantic; timeouts em toda chamada externa;
  - logs estruturados, sem guardar dados pessoais.
- Implantação:
  - Dockerfile multi-stage sobre `python:3.12-slim`;
  - Cloud Run em southamerica-east1: mínimo 0 instâncias, máximo 3, 1 GiB, concorrência 4;
  - GitHub Actions com lint, testes e build da imagem; deploy só em tag. Deixe instruções
    para eu configurar as credenciais.
- Gerar e publicar o `openapi.json`. Escrever testes de contrato.

---

## FASE 3 — App Android (Flutter)

Arquitetura:
- Flutter estável mais recente, Dart 3, Material 3, tema claro e escuro, pt-BR.
- Organização por funcionalidade; Riverpod para estado; `dio` com retry e timeout;
  `go_router`; modelos `freezed`/`json_serializable` gerados a partir do `openapi.json`.

Telas:
1. **Primeiro uso**: aviso legal com aceite obrigatório, guardado localmente.
2. **Início**: busca com autocompletar, abas Ações/FIIs/ETFs/BDRs e favoritos locais.
3. **Configurar simulação**:
   - histórico de 2 a 10 anos; horizonte de 1 a 24 meses; 10 mil, 25 mil ou 50 mil simulações;
   - distribuição (automática, t, t assimétrica, FHS) e modo de drift;
   - ajustes macro e notícias marcados como "experimental".
4. **Resultado**:
   - gráfico em leque com bandas 5–95 e 25–75, mediana, média e cenários;
   - cartões com preço atual, mediana prevista, IC 90% e probabilidade de alta ou baixa acima de 10%;
   - histograma de retornos, VaR e ES;
   - painel expansível com o diagnóstico do modelo;
   - compartilhar imagem do gráfico e CSV.
5. **Macro**: Selic, IPCA, câmbio e Focus.
6. **Metodologia e Sobre**: método explicado em linguagem simples, fontes de dados, versão,
   licenças e link para a política de privacidade.

Requisitos:
- Gráficos com `fl_chart`, reduzidos a no máximo 300 pontos por série.
- Cache offline do último resultado de cada ativo, com aviso "dados de dd/mm hh:mm".
- Mensagens de erro claras: sem internet, ativo sem dados, servidor ocupado, limite atingido.
- Acessibilidade: contraste AA, rótulos de leitor de tela e suporte a fonte ampliada.
- Única permissão: `INTERNET`. Sem anúncios e sem analytics na v1.
- Abrir a tela inicial em menos de 2 s num celular intermediário. Download abaixo de 15 MB.
- Testes:
  - unitários: formatação de moeda, datas e parsers;
  - de widget: as telas principais;
  - 1 de integração: buscar → simular → resultado, com API simulada (mock).
- Ícone adaptativo (`flutter_launcher_icons`) e splash (`flutter_native_splash`).

Build de release:
- `applicationId = PACKAGE_ID`; `versionName` semântico; `versionCode` sempre crescente.
- `minSdk 24`. `targetSdk` e `compileSdk` no nível exigido pela Play na data da publicação
  (em 2026, Android 16 / API 36; confirme no Play Console).
- Assinatura:
  - me instrua a gerar a chave de upload com `keytool` e a guardar backup;
  - `android/key.properties` e o `.jks` ficam no `.gitignore`;
  - usar a Assinatura de apps do Google Play.
- AAB para a loja:
  `flutter build appbundle --release --obfuscate --split-debug-info=build/symbols`
  → `build/app/outputs/bundle/release/app-release.aab`.
  Guarde `build/symbols` para desofuscar relatórios de falha.
- APK para teste direto no celular: `flutter build apk --release --split-per-abi`.

---

## FASE 4 — Conformidade e publicação na Google Play

Gere tudo em `store/`:
1. `politica_privacidade.md` em pt-BR, pronta para hospedar (ex.: GitHub Pages) e coerente
   com o formulário de Segurança dos dados.
2. `seguranca_dos_dados.md`: respostas do formulário Data safety.
3. `declaracao_recursos_financeiros.md`: o app só oferece informação e simulação
   educacional; não presta serviço financeiro regulado.
4. `classificacao_conteudo.md`: respostas do questionário IARC. Público-alvo: 18+.
5. `ficha_loja.md`:
   - título com até 30 caracteres; descrição curta com até 80; descrição completa com até 4000;
   - nada de "previsão garantida", "lucro" ou "acerte o mercado"; incluir o aviso legal.
6. Imagens:
   - ícone 512×512 PNG; gráfico de recursos 1024×500;
   - pelo menos 4 capturas de tela de telefone, geradas por `integration_test` ou emulador.
7. Aviso legal fixo no app e na loja: "Ferramenta educacional de simulação estatística. Não
   constitui recomendação de investimento. Simulações e resultados passados não garantem
   resultados futuros."
8. `licencas_de_dados.md`: confirmar que os termos da FONTE_PRECOS_PRODUCAO e das fontes de
   notícias permitem uso em app publicado. Registrar que yfinance e a raspagem do Google News
   são só para desenvolvimento.
9. `roteiro_publicacao.md`, passo a passo:
   - teste interno;
   - teste fechado: conta pessoal criada após nov/2023 precisa de ≥ 12 testadores por 14 dias
     seguidos antes de pedir acesso à produção;
   - produção com lançamento gradual: 10% → 50% → 100%;
   - corrigir tudo o que o relatório de pré-lançamento apontar.

---

# CRITÉRIOS DE ACEITE GERAIS

- [ ] Todos os testes passam; cobertura do núcleo ≥ 85%; `ruff` e `mypy` sem erros.
- [ ] Viés de drift corrigido e comprovado por teste.
- [ ] Backtest com cobertura do IC 90% e Kupiec documentado para 5 ativos.
- [ ] 50 mil × 252 em menos de 1,5 s e menos de 300 MB.
- [ ] Nenhum segredo no repositório nem no app.
- [ ] Nenhuma linguagem de recomendação de compra ou venda.
- [ ] AAB assinado gerado e instalado com sucesso a partir do APK de teste num aparelho real.
- [ ] Pasta `store/` completa.

# FORMATO DO RELATÓRIO (ao fim de cada fase)

1. Resumo do que mudou (até 10 linhas).
2. Arquivos criados, alterados e removidos.
3. Comandos executados e a saída relevante (testes, benchmark, build), copiados do terminal.
4. Métricas antes/depois, quando houver.
5. Pendências que dependem de mim (contas, chaves, pagamentos, decisões).
6. Riscos ou dúvidas encontrados.

# NÃO FAÇA

- Não embuta chaves (OpenAI, provedor de dados etc.) no app.
- Não use yfinance nem raspagem de notícias em produção sem licença.
- Não exiba "compre", "venda" ou "recomendação".
- Não declare acurácia sem backtest.
- Não esconda falhas de fonte de dados: mostre mensagem clara.
- Não adicione modelos mais complexos (LSTM, GRU, transformers) sem ganho medido no backtest.

==================== FIM DO PROMPT ====================
````

---

## 3. O que só você pode fazer

- [ ] **Conta de desenvolvedor Google Play.** Taxa única de US$ 25 e verificação de identidade. Para distribuir APK fora da Play, o Google anunciou para setembro de 2026 no Brasil a exigência de desenvolvedor verificado também nesse caso.
- [ ] **Escolher o `PACKAGE_ID`** (ex.: `br.com.seunome.macroforecast`). Ele não muda depois de publicado.
- [ ] **Gerar a chave de upload (keystore) e guardar backup** fora do computador. Se perder a chave, o processo de recuperação no Play Console é burocrático.
- [ ] **Fonte de preços licenciada para produção.** O yfinance usa uma API não oficial do Yahoo. Leia os termos do provedor escolhido antes de publicar.
- [ ] **Conta no Google Cloud com faturamento** para hospedar a API. Defina alertas de orçamento.
- [ ] **Recrutar 12 testadores** para o teste fechado de 14 dias (colegas do mestrado e da turma servem).
- [ ] **Hospedar a política de privacidade** numa URL pública.
- [ ] **Revisão jurídica dos textos legais**, se possível, por causa da Resolução CVM 20/2021.
