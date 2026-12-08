# Prompt semanal — plugins do Claude Code

Este arquivo reúne três coisas. Primeiro, o texto do carrossel "5 plugins para o Claude Code", de Fabiano Carvalho. Depois, o que cada ferramenta faz de fato, conferido nos repositórios em 08/12/2026. Por fim, o prompt para rodar uma vez por semana neste repositório.

---

## 1. O carrossel em texto

**#1 Ponytail** (GitHub)
Otimiza a saída do Claude Code e reduz o uso em 50% ou mais sem perder precisão.
> `> claude code` · `> Instalando o ponytail...` · `✓ Ponytail instalado` · `✓ Uso reduzido em 50%+` · selo "−50% Uso"

**#2 Unslop** (GitHub)
Transforma os seus apps feios feitos no vibe coding em designs polidos e profissionais que parecem de verdade.
> Antes (Vibe Code): "Bem-vindo ao Meu App". Depois (Unslop): "Transforme Ideias em Produtos de Verdade"

**#3 Elephant Goldfish** (Google)
Impede a sua IA de escrever código bugado e desleixado. Até os engenheiros do próprio Google usam todo dia.
> `- const data = fetchData()` / `- return data` → `+ const data = await fetchData()` / `+ return data ?? []`

**#4 Agent Reach** (GitHub)
Deixa você raspar dados da internet inteira, inclusive plataformas fechadas como LinkedIn, Instagram, X e Reddit, sem gastar um centavo.

**#5 Claude Code Setup** (Anthropic)
Um plugin oficial da Anthropic que escaneia o seu código inteiro e recomenda os melhores hooks, skills, subagentes e servidores MCP pro seu projeto.
> ✓ Hooks recomendados · ✓ Skills sugeridas · ✓ Subagentes relevantes · ✓ Servidores MCP

---

## 2. O que cada um é de verdade (conferido em 08/12/2026)

| # | Ferramenta | Repositório e licença | O que faz de fato | Ressalva ao carrossel |
|---|---|---|---|---|
| 1 | **Ponytail** 5.3.3 | `DietrichGebert/ponytail` · MIT | Coloca o agente em "modo dev sênior preguiçoso": a menor mudança que resolve, só biblioteca padrão, sem abstrações que ninguém pediu. Traz as skills `/ponytail`, `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain` e `/ponytail-help`. | O "−50%" vem do próprio autor (README v5: −53% de código, −45% de tokens, −26% de custo). Um teste independente da JetBrains, com 80 tarefas, mediu −15% de código, −10,3% de custo e −11% de tempo. Conte com 10–20%. |
| 2 | **Unslop** | `heydamir/unslop` · CC-BY-4.0 | Uma skill, `/unslop`. Ela audita a tela, propõe uma direção visual e corrige espaçamento, cor, ícones, texto, tipografia e layout, uma camada por vez. Funciona em HTML, CSS, React e Tailwind. | Tem um único autor e é recente. Teste numa tela antes de aplicar no projeto inteiro. A licença exige manter o crédito ao autor. |
| 3 | **Elephant-Goldfish Model (EGM)** 0.2.0 | `google/elephant-goldfish-model` · Apache-2.0 | Revisa **documentos de projeto**. O "elefante" guarda o contexto e redige a especificação. Os "peixinhos" são subagentes sem memória da conversa que leem só o documento e o código citado, para achar premissas escondidas. Skills `/egm:egm-brainstorm`, `egm-draft`, `egm-review`, `egm-lite`, `egm-drift-report` e outras. | Não revisa código linha a linha. O diff do slide é ilustrativo. O próprio README avisa: "An EGM review does not replace code review or tests". O pacote diz ainda "Not an officially supported Google product". |
| 4 | **Agent Reach** 1.6.1 | `Panniantong/Agent-Reach` · MIT | Não é plugin: é uma CLI em Python com uma skill. **Só leitura** (busca, ler post, comentários, legendas, vagas), sem postar, curtir ou mandar mensagem. Os canais padrão são públicos e não pedem login: web, GitHub, YouTube, V2EX e Bilibili. | LinkedIn sem login lê só **vagas públicas**. Instagram, X e Facebook são "experimentais" e **copiam o login do seu Chrome**. O próprio README recomenda usar uma conta secundária, porque "platforms may restrict accounts used for automation". Raspar LinkedIn com a sua conta viola os Termos de Uso dele (item 8.2), o mesmo motivo já registrado no Radar de vagas. "Sem gastar um centavo" vale para APIs, não para o risco à conta. Atenção: o pacote `agent-reach` do PyPI **não** é este projeto. |
| 5 | **Claude Code Setup** 1.0.1 | `anthropics/claude-plugins-official` · oficial | A skill `claude-automation-recommender` lê o repositório e **recomenda** hooks, skills, subagentes e servidores MCP. Ela não altera arquivos. | Confere com o carrossel. |

### Situação da instalação neste repositório

- **Ponytail, Unslop, EGM e Claude Code Setup** estão em `.claude/settings.json` (`extraKnownMarketplaces` + `enabledPlugins`). Toda sessão do Claude Code aberta neste repositório, na nuvem ou no computador, oferece instalar os quatro ao confiar na pasta.
- **Ponytail fica ligado o tempo todo.** Um hook de início de sessão injeta as regras dele, e o estilo das respostas muda: mais curtas, menos código. Para desligar numa sessão, use `/ponytail off` ou diga "normal mode". Para religar, `/ponytail`.
- **Agent Reach** foi instalado só na sessão de nuvem de 08/12/2026, que é descartável. Os canais de LinkedIn e Instagram **não** foram ativados. Para tê-lo em toda sessão, veja a seção 4.

---

## 3. O prompt semanal

Copie o bloco abaixo e cole numa sessão do Claude Code aberta neste repositório. Ou agende como tarefa semanal.

```text
Rotina semanal de manutenção do repositório Projeto-de-SFI. Execute tudo sem pedir confirmação.
Esta rotina só OBSERVA e PROPÕE: não altere código, HTML nem documentos do projeto. O único
arquivo que você cria é o relatório do passo 7.

0. Data e base
   - Rode `date` e use a data no nome do relatório.
   - Rode `cd evteas_py && pip install -q -r requirements.txt && python -m pytest -q tests/`
     e anote quantos testes passaram ou falharam (em 08/12/2026: 59 passaram).
     Esse é o retrato da semana. Não conserte nada aqui.

1. Atualizar os plugins
   - `claude plugin marketplace update` e `claude plugin list`. Anote a versão de ponytail, unslop,
     egm e claude-code-setup e diga se alguma mudou desde o último relatório em `relatorios/`.
   - Se `agent-reach` existir: `agent-reach update` e `agent-reach doctor`.

2. Claude Code Setup — automações
   - Use a skill claude-automation-recommender no repositório inteiro.
   - No relatório, liste só as recomendações NOVAS em relação ao relatório anterior.
     Separe por tipo: hook, skill, subagente, servidor MCP.

3. Ponytail — qualidade do código
   - `/ponytail-audit` em `evteas_py/` (bugs, segurança, testes faltando, o que dá para apagar),
     do mais importante para o menos importante. No máximo 10 itens.
   - `/ponytail-debt` para listar os atalhos marcados com `shortcut:`.

4. Elephant-Goldfish — documentação x código
   - `/egm:egm-drift-report` em README.md, evteas_py/README.md e jogo-mundo-renda/README.md.
     Liste onde o documento diz uma coisa e o código faz outra.

5. Unslop — aparência das páginas
   - Use a skill unslop só no modo auditoria (sem aplicar) em `index.html` e `oficinas/*.html`.
     Para cada página: os 3 sinais de "cara de IA" mais visíveis e a direção visual proposta.

6. Agent Reach — novidades públicas (só leitura, sem login)
   - Leia as releases e os avisos de segurança dos 5 repositórios no GitHub:
     DietrichGebert/ponytail, heydamir/unslop, google/elephant-goldfish-model,
     Panniantong/Agent-Reach, anthropics/claude-plugins-official.
   - NÃO use LinkedIn, Instagram, X ou Facebook. NÃO rode `agent-reach login` nem `agent-reach add`.

7. Entregável
   - Crie `relatorios/semana-AAAA-MM-DD.md` com uma seção por passo (0 a 6). No topo, um
     "Resumo em 5 linhas" com o que merece atenção nesta semana.
   - Faça commit só desse arquivo, num branch `claude/semanal-AAAA-MM-DD`, e dê push.
     Não abra pull request.
   - Na resposta final, repita o "Resumo em 5 linhas".

Regras
- Se uma ferramenta falhar ou não estiver instalada, diga isso e siga em frente. Não invente resultado.
- Rodada sem novidade é resultado válido: escreva "sem mudanças relevantes" em vez de encher o relatório.
```

---

## 4. Instalar em outro lugar

**No seu computador** (Claude Code no terminal), dentro de qualquer projeto:

```bash
claude plugin marketplace add DietrichGebert/ponytail
claude plugin install ponytail@ponytail
claude plugin marketplace add heydamir/unslop
claude plugin install unslop@heydamir
claude plugin marketplace add google/elephant-goldfish-model
claude plugin install egm@egm
claude plugin install claude-code-setup@claude-plugins-official
```

Dentro de uma sessão do Claude Code, as mesmas instruções funcionam como `/plugin marketplace add …` e `/plugin install …`.

**Agent Reach** (precisa de `uv`; não use o pacote `agent-reach` do PyPI):

```bash
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
agent-reach setup
```

Depois da instalação, comece uma sessão nova para os plugins carregarem.
