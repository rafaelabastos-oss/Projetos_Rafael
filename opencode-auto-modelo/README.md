# OpenCode — modo Auto (melhor modelo grátis para cada tarefa)

Plugin para o [OpenCode](https://github.com/anomalyco/opencode) 2.x que acrescenta o modelo **⚡ Auto** ao seletor de modelos, no estilo do modo *Best* do Perplexity. Com o Auto selecionado, a cada pedido o plugin:

1. lê o pedido e identifica o tipo de tarefa (código, erro, revisão, resumo, planejamento, pesquisa, imagem, conversa rápida);
2. troca a conversa para o melhor modelo **gratuito** disponível para esse tipo;
3. se o modelo falhar (limite de uso, chave inválida, fora do ar), passa sozinho para o próximo da lista e repete o pedido;
4. quando a resposta termina, devolve o seletor para "Auto".

O roteamento acontece **dentro** do OpenCode, como plugin. Os modelos grátis do OpenCode Zen (DeepSeek, MiMo, Big Pickle) só ficam liberados de graça dentro do próprio OpenCode. Por isso um roteador externo, do tipo *proxy*, não conseguiria usá-los.

## Ranking padrão

Em cada tipo de tarefa, o Auto usa o primeiro modelo disponível da lista. No fim de todas as listas, menos a de imagem, fica o Kilo Auto (`kilo-auto/free`).

| Tipo de pedido | 1ª escolha | Reservas, na ordem |
|---|---|---|
| Código (criar, editar) | DeepSeek V4.1 Flash (Zen) | MiMo-V2.6-Flash, Big Pickle, GPT-OSS 120B (Groq), Nemotron 3 Ultra (Kilo) |
| Erro ou bug | DeepSeek V4.1 Flash | GPT-OSS 120B, MiMo, Big Pickle, Nemotron 3 Ultra |
| Revisão de código | MiMo-V2.6-Flash | DeepSeek, Big Pickle, Nemotron 3 Ultra, GPT-OSS 120B |
| Planejamento | DeepSeek V4.1 Flash | MiMo, Big Pickle, Nemotron 3 Ultra, GPT-OSS 120B |
| Resumo | MiMo-V2.6-Flash | Nemotron 3.5 Lightning (Zen e Kilo), GPT-OSS 120B, Gemini 3.5 Flash-Lite |
| Pesquisa ou explicação | DeepSeek V4.1 Flash | MiMo, Nemotron 3.5 Super VL (Kilo), GPT-OSS 120B |
| Imagem ou print de tela | MiMo-V2.6-Flash | Nemotron 3.5 Super VL (Zen e Kilo), Gemini 3.5 Flash-Lite |
| Conversa rápida | GPT-OSS 120B (Groq) | Nemotron 3.5 Lightning (Zen e Kilo), DeepSeek |
| Outros | DeepSeek V4.1 Flash | MiMo, Big Pickle, GPT-OSS 120B, Nemotron 3 Ultra |

Na primeira execução, o ranking é gravado em `~/.config/opencode/auto-modelo/ranking.json`. Para mudar a ordem, edite esse arquivo. Cada modelo é escrito como `provedor/modelo`, igual à saída de `opencode models`. A mudança vale a partir do próximo pedido, sem reiniciar.

Modelos que falham entram em espera: 60 min quando a cota grátis do Zen acaba, 10 min em limite de uso, 5 min em erro do servidor e 30 min nos demais casos.

## Instalação (Windows)

Requisitos:
- OpenCode 2.x (testado no app desktop 2.0.27);
- Python 3;
- os provedores do ranking configurados, com chave quando o provedor exigir. O Groq e o Gemini pedem chave; o Kilo e o Zen grátis não.

```powershell
cd opencode-auto-modelo
powershell -ExecutionPolicy Bypass -File .\instalar.ps1
```

O instalador:
- copia `plugin\auto-modelo` para `%USERPROFILE%\.config\opencode\plugins\auto-modelo`, onde o OpenCode carrega plugins automaticamente;
- roda `configurar_auto.py`, que cria o modelo `auto/auto` e o torna padrão (agente padrão: Build). Antes, salva a configuração atual em `opencode.json.bak-antes-botao-auto`;
- recarrega a configuração do OpenCode.

Se uma chave guardada no serviço do OpenCode (`opencode service set env ...`) não estiver funcionando, reinicie o servidor em segundo plano com `opencode service restart`.

## Uso

- **Com o Auto:** escolha **⚡ Auto** no seletor de modelos e escreva normalmente. Enquanto a resposta é gerada, o seletor mostra o modelo escolhido.
- **Modelo fixo:** escolha qualquer outro modelo. O plugin não interfere nas conversas fora do Auto.
- **Ver as decisões:** cada escolha e cada fallback ficam registrados em `~/.config/opencode/auto-modelo/decisoes.log`.

## Desinstalar

```powershell
python configurar_auto.py --desfazer
Remove-Item -Recurse "$env:USERPROFILE\.config\opencode\plugins\auto-modelo"
```

## Limitações

- **Classificação por palavras-chave:** o tipo de tarefa é identificado pelas palavras do pedido (em português e inglês), não por um modelo de IA. Assim a escolha não acrescenta nenhum tempo de espera, mas pedidos ambíguos podem cair no tipo errado; nesse caso, escolha o modelo manualmente.
- **Mensagem durante uma resposta:** uma mensagem enviada enquanto o Auto ainda responde segue no modelo em uso.
- **Modelos grátis mudam:** se um modelo sair do ar, o fallback cobre, mas vale revisar o `ranking.json` de vez em quando.

## Testes (09/12/2026, OpenCode 2.0.27)

| Pedido | Tipo detectado | Modelo usado | Resultado |
|---|---|---|---|
| "oi! responda apenas: tudo certo" | conversa rápida | GPT-OSS 120B (Groq) | respondeu em 2 s |
| "resuma o arquivo LEIAME.txt em uma frase" | resumo | MiMo-V2.6-Flash | resumo correto (34 s) |
| "o calc.py dá erro quando rodo…" | erro | DeepSeek V4.1 Flash | corrigiu a divisão por zero (14 s) |
| "crie um arquivo soma.py…" | código | DeepSeek V4.1 Flash | o script imprime 5050 (6 s) |

No primeiro teste, o Groq recusou a chave e o pedido passou sozinho para o Nemotron 3.5 Lightning, o que confirmou o fallback. O classificador acertou 10 de 10 pedidos de teste.
