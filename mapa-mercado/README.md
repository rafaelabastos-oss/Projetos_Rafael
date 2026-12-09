# Radar do Pescado e Rota do Pescado — PEA Pescarte

Duas páginas estáticas sobre o mercado do pescado nos 10 municípios dos PGTRs, feitas a partir da pesquisa de campo **BD_Mapeamento_Victor** (dados agregados por município).

| Página | Endereço | O que mostra |
| --- | --- | --- |
| Radar do Pescado (mapa de mercado) | [`index.html`](index.html) | Municípios coloridos pela resposta escolhida, ficha de mercado de cada município, ranking, linhas de venda até destinos nomeados e áreas dos PGTRs |
| Rota do Pescado (fluxo) | [`fluxo.html`](fluxo.html) | Diagrama origem → município → destino, mapa de fluxos de entrada e saída e cadeia do pescado em seis etapas |

## Dados

| Arquivo | Conteúdo |
| --- | --- |
| `data/mercado.json` | 836 registros da pesquisa, 15 perguntas, 10 municípios com código IBGE, contexto (IBGE) e destinos de referência |
| `data/fluxo_pescado.json` | Fluxo calculado a partir de `mercado.json`: 23 nós, 90 ligações, fluxos com local e a cadeia |
| `data/base.json` | Contornos simplificados (IBGE) usados como mapa-base de reserva |
| `data/mercado_pescado_registros.csv` | A base da pesquisa em tabela (separador `;`) |

Para refazer os dados quando a planilha mudar:

```bash
python3 scripts/gerar_mercado_json.py --xlsx BD_Mapeamento_Victor.xlsx --saida /tmp/mercado
cp /tmp/mercado/mercado_pescado_mapa.json data/mercado.json
cp /tmp/mercado/mercado_pescado_registros.csv data/
python3 scripts/gerar_fluxo_json.py --base data/mercado.json --saida data/fluxo_pescado.json
```

## Como ler

- Os percentuais são de respostas ou indicações da pesquisa, sempre com o n. Não representam volume, toneladas nem receita.
- De quem compra (IC_1) e para onde vende (TM_5) são perguntas diferentes, com bases diferentes. Como a base é agregada por município, não há cruzamento origem × destino por estabelecimento.
- Só ganha linha no mapa o destino que a pesquisa nomeia: 18 linhas de saída (24 de 271 indicações) e 5 de entrada a partir da CEASA (13 de 956).
- A data da coleta da pesquisa ainda está a confirmar.
- As posições e o status do terreno das áreas e PGTRs foram copiados do mapa do Painel PGTRs em 09/12/2026.

Mapa-base: © OpenStreetMap, com contornos do IBGE por baixo caso os tiles não carreguem.
