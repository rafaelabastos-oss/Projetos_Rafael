"""Adiciona o modelo "Auto" ao seletor do OpenCode (v2) e o torna o modelo padrao.

Uso: python configurar_auto.py            (instala)
     python configurar_auto.py --desfazer (volta a configuracao salva antes da instalacao)

O que faz no ~/.config/opencode/opencode.json:
- cria o provedor "auto" com o modelo "auto". Se o plugin nao agir, esse modelo usa o
  Kilo Auto (kilo-auto/free), que e gratis e dispensa chave;
- define "model": "auto/auto" e "default_agent": "build";
- se o provedor Groq estiver configurado sem chave declarada, declara GROQ_API_KEY.
Antes de mudar, salva uma copia em opencode.json.bak-antes-botao-auto (so na primeira vez).
"""
import json
import os
import shutil
import sys

PASTA = os.path.join(os.path.expanduser("~"), ".config", "opencode")
CONFIG = os.path.join(PASTA, "opencode.json")
BACKUP = CONFIG + ".bak-antes-botao-auto"
PACOTE = "@opencode/ai/providers/openai-compatible"
KILO = {"baseURL": "https://api.kilo.ai/api/gateway", "apiKey": "{env:KILO_API_KEY}"}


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
    kilo = provs.get("kilo", {})
    provs["auto"] = {
        "name": "⚡ Auto",
        "env": list(kilo.get("env", ["KILO_API_KEY"])),
        "package": kilo.get("package", PACOTE),
        "settings": dict(kilo.get("settings", KILO)),
        "models": {
            "auto": {
                "name": "⚡ Auto — escolhe o melhor modelo grátis para a tarefa",
                "modelID": "kilo-auto/free",
                "limit": {"context": 256000, "output": 32768},
            }
        },
    }
    cfg["providers"] = {"auto": provs.pop("auto"), **provs}
    groq = cfg["providers"].get("groq")
    if groq is not None and not groq.get("settings"):
        groq.update({
            "name": groq.get("name", "Groq (gratis)"),
            "env": ["GROQ_API_KEY"],
            "package": PACOTE,
            "settings": {"baseURL": "https://api.groq.com/openai/v1", "apiKey": "{env:GROQ_API_KEY}"},
        })
    cfg["model"] = "auto/auto"
    cfg["default_agent"] = "build"
    json.dump(cfg, open(CONFIG, "w", encoding="ascii"), indent=2, ensure_ascii=True)
    print("OK: modelo padrao = auto/auto | agente padrao = build")
    if os.path.exists(BACKUP):
        print("Configuracao anterior salva em", BACKUP)


if __name__ == "__main__":
    desfazer() if "--desfazer" in sys.argv else instalar()
