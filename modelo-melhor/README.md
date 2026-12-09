# ⚡ Melhor: o melhor modelo grátis para cada tarefa, no OpenCode e no GitHub Copilot

Coloca no seletor de modelos uma opção **"⚡ Melhor — automático"**, no estilo do "Melhor" do Perplexity. Com ela selecionada, a cada pedido:

1. o tipo de tarefa é identificado: código, erro, revisão, resumo, planejamento, pesquisa, imagem ou conversa rápida;
2. o pedido vai para o melhor modelo **gratuito** disponível para esse tipo;
3. se o modelo falhar (limite de uso, sobrecarga, chave inválida, pedido grande demais), passa sozinho para o próximo da lista.

| | OpenCode | GitHub Copilot (app e CLI) |
|---|---|---|
| Onde aparece | No topo do seletor, no grupo OpenCode, com a etiqueta "Grátis" | Na lista de modelos, como `gratis/melhor` |
| Como funciona | Plugin dentro do OpenCode (`opencode/plugin/auto-modelo`) | Roteador local em `http://127.0.0.1:18787/v1` (`copilot/roteador.py`) |
| Modelos usados | OpenCode Zen (DeepSeek V4.1 Flash, MiMo-V2.6-Flash, Big Pickle, Nemotron), Groq, Gemini, Kilo | Gemini (3.5 Flash e Flash-Lite), Kilo (Nemotron 3 Ultra, Kilo Auto), Groq |
| Ao terminar | Devolve o seletor para "Melhor" | Fica sempre no "Melhor" |

**Por que os dois funcionam diferente:** os modelos grátis do OpenCode Zen só ficam liberados de graça dentro do próprio OpenCode. Chamados de fora, eles respondem "Free models work in OpenCode". Por isso, no OpenCode o roteamento é feito por um plugin, que pode usar o Zen. Já o Copilot conversa com um roteador local que usa provedores grátis acessíveis de fora: Gemini, Kilo e Groq.

## Ranking do OpenCode

| Tipo de pedido | 1ª escolha | Reservas, na ordem |
|---|---|---|
| Código | DeepSeek V4.1 Flash | MiMo, Big Pickle, GPT-OSS 120B (Groq), Nemotron 3 Ultra (Kilo) |
| Erro ou bug | DeepSeek V4.1 Flash | GPT-OSS 120B, MiMo, Big Pickle, Nemotron 3 Ultra |
| Revisão | MiMo-V2.6-Flash | DeepSeek, Big Pickle, Nemotron 3 Ultra, GPT-OSS 120B |
| Planejamento | DeepSeek V4.1 Flash | MiMo, Big Pickle, Nemotron 3 Ultra, GPT-OSS 120B |
| Resumo | MiMo-V2.6-Flash | Nemotron 3.5 Lightning (Zen e Kilo), GPT-OSS 120B, Gemini 3.5 Flash-Lite |
| Pesquisa ou explicação | DeepSeek V4.1 Flash | MiMo, Nemotron 3.5 Super VL, GPT-OSS 120B |
| Imagem | MiMo-V2.6-Flash | Nemotron 3.5 Super VL (Zen e Kilo), Gemini 3.5 Flash-Lite |
| Conversa rápida | GPT-OSS 120B (Groq) | Nemotron 3.5 Lightning, DeepSeek |
| Outros | DeepSeek V4.1 Flash | MiMo, Big Pickle, GPT-OSS 120B, Nemotron 3 Ultra |

No fim de cada lista, menos a de imagem, fica o Kilo Auto (`kilo-auto/free`). Para mudar a ordem, edite `~/.config/opencode/auto-modelo/ranking.json`; cada modelo é escrito como `provedor/modelo`.

## Ranking do GitHub Copilot

Os pedidos do Copilot são grandes: cerca de 15 mil tokens, com as instruções e as ferramentas. No plano grátis, o Groq recusa pedidos desse tamanho, então o roteador só o usa em pedidos pequenos.

| Tipo de pedido | Ordem |
|---|---|
| Código, erro, revisão, planejamento, pesquisa, outros | Gemini 3.5 Flash → Gemini 3.5 Flash-Lite → Nemotron 3 Ultra (Kilo, lento) → Gemini Flash Latest → Kilo Auto |
| Resumo | Gemini 3.5 Flash-Lite → Gemini 3.5 Flash → Nemotron 3.5 Lightning → Nemotron 3 Ultra → Kilo Auto |
| Imagem | Gemini 3.5 Flash → Flash-Lite → Flash Latest → Nemotron 3.5 Super VL |
| Conversa rápida | GPT-OSS 120B (Groq, só pedidos pequenos) → Flash-Lite → Flash → Lightning → Kilo Auto |

Para mudar a ordem, edite `~/.config/melhor-gratis/ranking.json`; cada modelo é escrito como `provedor:modelo`. As decisões do roteador aparecem em `http://127.0.0.1:18787/` e ficam registradas em `decisoes.log`.

Nos dois casos, a mudança no ranking vale a partir do próximo pedido. Modelos que falham entram em espera: 10 min em limite de uso, 5 min em sobrecarga ou erro do servidor e 60 min quando o modelo não existe ou a chave é recusada. No OpenCode, quando acaba a cota grátis do Zen, a espera é de 60 min.

## Instalação (Windows)

Requisitos:
- OpenCode 2.x, testado no app desktop 2.0.27;
- GitHub Copilot, testado no app 1.6.2 com o CLI 1.0.119;
- Python 3;
- chaves grátis do Gemini e do Groq em variáveis de ambiente, ou no serviço do OpenCode (`opencode service set env GEMINI_API_KEY ...`). O Kilo e o Zen grátis não pedem chave.

```powershell
cd modelo-melhor
powershell -ExecutionPolicy Bypass -File .\instalar.ps1
```

O instalador:
- copia o plugin para a pasta de plugins do OpenCode e cria o modelo `opencode/melhor` como padrão. Antes, salva a configuração em `opencode.json.bak-antes-melhor`;
- copia o roteador para `~/.config/melhor-gratis` e cadastra o modelo `gratis/melhor` no `~/.copilot/providers.json`;
- cria um atalho na pasta Inicializar do Windows, para o roteador abrir sozinho e sem janela a cada login, e já o inicia.

Depois de instalar, feche e abra o OpenCode e o GitHub Copilot.

Se uma chave guardada no serviço do OpenCode não estiver funcionando, rode `opencode service restart`.

## Uso

- **OpenCode:** "⚡ Melhor — automático" vem selecionado por padrão. Enquanto a resposta é gerada, o seletor mostra o modelo escolhido e, no fim, volta para "Melhor".
- **Copilot:** escolha "⚡ Melhor — automático (grátis)" no seletor de modelos. No CLI, use `copilot --model gratis/melhor`; para deixá-lo como padrão, use `/config model`.
- **Modelo fixo:** escolha qualquer outro modelo. Nada é roteado fora do "Melhor".

## Desinstalar

```powershell
python opencode\configurar_opencode.py --desfazer
python copilot\configurar_copilot.py --desfazer
Remove-Item -Recurse "$env:USERPROFILE\.config\opencode\plugins\auto-modelo"
Remove-Item "$([Environment]::GetFolderPath('Startup'))\Roteador Melhor (gratis).lnk"
```

## Limitações

- **Classificação por palavras-chave:** o tipo de tarefa é identificado pelas palavras do pedido (em português e inglês), sem um modelo de IA, então a escolha não acrescenta tempo de espera. Pedidos ambíguos podem cair no tipo errado.
- **Qualidade no Copilot:** o Copilot não tem acesso aos modelos grátis do Zen, os mais fortes. Os de lá são bons para tarefas do dia a dia, mas abaixo dos modelos pagos do próprio Copilot.
- **Roteador desligado:** se o roteador não estiver rodando, o "Melhor" do Copilot dá erro de conexão. Rode `pythonw roteador.py` na pasta `~/.config/melhor-gratis`.
- **Modelos grátis mudam:** o fallback cobre quando um modelo sai do ar, mas vale revisar os rankings de vez em quando.

## Testes (09/12/2026)

| Onde | Pedido | Tipo | Modelo usado | Resultado |
|---|---|---|---|---|
| OpenCode | "oi! responda apenas: tudo certo" | conversa rápida | GPT-OSS 120B (Groq) | respondeu em 1 s |
| OpenCode | "resuma o arquivo LEIAME.txt…" | resumo | MiMo-V2.6-Flash | resumo correto |
| OpenCode | "o calc.py dá erro…" | erro | DeepSeek V4.1 Flash | corrigiu a divisão por zero |
| OpenCode | "crie um arquivo soma.py…" | código | DeepSeek V4.1 Flash | o script imprime 5050 (7 s) |
| Copilot CLI | "oi! responda apenas: tudo certo" | conversa rápida | Gemini 3.5 Flash-Lite (o Groq foi pulado pelo tamanho) | respondeu em 10 s |
| Copilot CLI | "crie um arquivo soma.py…" | código | Gemini 3.5 Flash-Lite, com o Flash sobrecarregado | criou o arquivo, que imprime 5050 (15 s) |

O fallback foi confirmado nos dois: no OpenCode, quando o Groq recusou a chave; no Copilot, quando o Gemini 3.5 Flash estava sobrecarregado.
