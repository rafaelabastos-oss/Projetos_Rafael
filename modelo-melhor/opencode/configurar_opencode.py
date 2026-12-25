"""Coloca "⚡ Melhor — automático" no topo do seletor de modelos do OpenCode (v2) e o torna o modelo padrao.

Uso: python configurar_opencode.py            (instala)
     python configurar_opencode.py --desfazer (volta a configuracao salva antes da instalacao)

O que faz no ~/.config/opencode/opencode.json:
- cria o modelo "melhor" dentro do provedor "opencode". O seletor mostra o grupo OpenCode primeiro e
  ordena os modelos pelo nome, entao "⚡ Melhor" fica no topo. Se o plugin nao agir, esse modelo usa o
  DeepSeek V4.1 Flash gratis do OpenCode Zen;
- define "model": "opencode/melhor" e "default_agent": "build";
- remove o provedor "auto" da versao anterior, se existir;
- se o provedor Groq estiver configurado sem chave declarada, declara GROQ_API_KEY.
Antes de mudar, salva uma copia em opencode.json.bak-antes-melhor (so na primeira vez).
"""
import json
import os
import shutil
import sys

PASTA = os.path.join(os.path.expanduser("~"), ".config", "opencode")
CONFIG = os.path.join(PASTA, "opencode.json")
BACKUP = CONFIG + ".bak-antes-melhor"
PACOTE = "@opencode/ai/providers/openai-compatible"


def desfazer():
    if not os.path.exists(BACKUP):
        sys.exit("Nao encontrei " + BACKUP)
    shutil.copy2(BACKUP, CONFIG)
    print("Configuracao anterior restaurada. Apague a pasta plugins\\auto-modelo para remover o plugin.")


def instalar():
    if os.path.exists(CONFIG):
        if not os.path.exists(BACKUP):
            shutil.copy2(CONFIG, BACKUP)
        cfg = json.load(open(CONFIG, encoding="utf-8"))
    else:
        os.makedirs(PASTA, exist_ok=True)
        cfg = {"$schema": "https://opencode.ai/config.json"}
    provs = cfg.setdefault("providers", {})
    provs.setdefault("opencode", {}).setdefault("models", {})["melhor"] = {
        "name": "⚡ Melhor — automático",
        "modelID": "deepseek-v4.1-flash-free",
        "limit": {"context": 256000, "output": 32768},
    }
    provs.pop("auto", None)
    groq = provs.get("groq")
    if groq is not None and not groq.get("settings"):
        groq.update({
            "name": groq.get("name", "Groq (gratis)"),
            "env": ["GROQ_API_KEY"],
            "package": PACOTE,
            "settings": {"baseURL": "https://api.groq.com/openai/v1", "apiKey": "{env:GROQ_API_KEY}"},
        })
    cfg["model"] = "opencode/melhor"
    cfg["default_agent"] = "build"
    json.dump(cfg, open(CONFIG, "w", encoding="ascii"), indent=2, ensure_ascii=True)
    print("OK: modelo padrao = opencode/melhor | agente padrao = build")
    if os.path.exists(BACKUP):
        print("Configuracao anterior salva em", BACKUP)


if __name__ == "__main__":
    desfazer() if "--desfazer" in sys.argv else instalar()
