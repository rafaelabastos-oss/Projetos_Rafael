"""Adiciona "⚡ Melhor — automático (grátis)" ao seletor de modelos do GitHub Copilot (app e CLI).

Uso: python configurar_copilot.py            (instala)
     python configurar_copilot.py --desfazer (remove o "Melhor" do providers.json)

Grava no providers.json do Copilot (~/.copilot/providers.json, ou o caminho em COPILOT_PROVIDERS_CONFIG):
- o provedor "gratis", que aponta para o roteador local http://127.0.0.1:18787/v1 (roteador.py);
- o modelo "melhor" (id de selecao: gratis/melhor).
Mantem os demais provedores e modelos que ja existirem no arquivo.
"""
import json
import os
import sys

ARQ = os.environ.get("COPILOT_PROVIDERS_CONFIG") or os.path.join(os.path.expanduser("~"), ".copilot", "providers.json")
PROVEDOR = {"name": "gratis", "type": "openai", "baseUrl": "http://127.0.0.1:18787/v1"}
MODELO = {
    "id": "melhor",
    "provider": "gratis",
    "name": "⚡ Melhor — automático (grátis)",
    "maxPromptTokens": 120000,
    "maxContextWindowTokens": 128000,
    "maxOutputTokens": 16000,
    "capabilities": {"supports": {"vision": True, "toolCalls": True}},
}


def ler():
    if not os.path.exists(ARQ):
        return {"providers": [], "models": []}
    with open(ARQ, encoding="utf-8") as f:
        d = json.load(f)
    d.setdefault("providers", [])
    d.setdefault("models", [])
    return d


def gravar(d):
    os.makedirs(os.path.dirname(ARQ), exist_ok=True)
    with open(ARQ, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)


def instalar():
    d = ler()
    d["providers"] = [p for p in d["providers"] if p.get("name") != "gratis"] + [PROVEDOR]
    d["models"] = [m for m in d["models"] if not (m.get("provider") == "gratis" and m.get("id") == "melhor")] + [MODELO]
    gravar(d)
    print("OK:", ARQ, "-> modelo gratis/melhor. Feche e abra o GitHub Copilot para ele aparecer no seletor.")


def desfazer():
    d = ler()
    d["providers"] = [p for p in d["providers"] if p.get("name") != "gratis"]
    d["models"] = [m for m in d["models"] if m.get("provider") != "gratis"]
    gravar(d)
    print("Removido o 'Melhor' de", ARQ)


if __name__ == "__main__":
    desfazer() if "--desfazer" in sys.argv else instalar()
