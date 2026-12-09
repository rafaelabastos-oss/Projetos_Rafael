"""Roteador "Melhor" (como o "Melhor" do Perplexity) para o GitHub Copilot e qualquer cliente OpenAI.

Servidor local em http://127.0.0.1:18787/v1 que oferece um unico modelo: "melhor".
A cada pedido ele:
  1. identifica o tipo de tarefa pela ultima mensagem do usuario (codigo, erro, revisao, resumo...);
  2. envia ao melhor modelo GRATIS disponivel para esse tipo (ranking.json, editavel);
  3. se o modelo falhar antes de responder (limite, sobrecarga, pedido grande demais), tenta o proximo.
Pagina de status: http://127.0.0.1:18787/   Registro: decisoes.log (nesta pasta)
So usa a biblioteca padrao do Python. Chaves: variaveis de ambiente ou ~/.config/opencode/service.json.
"""
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORTA = int(os.environ.get("MELHOR_PORTA", "18787"))
PASTA = os.path.dirname(os.path.abspath(__file__))
RANKING = os.path.join(PASTA, "ranking.json")
LOG = os.path.join(PASTA, "decisoes.log")
SERVICE = os.path.join(os.path.expanduser("~"), ".config", "opencode", "service.json")

PROVEDORES = {
    "gemini": {"base": "https://generativelanguage.googleapis.com/v1beta/openai", "chave": "GEMINI_API_KEY"},
    "groq": {"base": "https://api.groq.com/openai/v1", "chave": "GROQ_API_KEY"},
    "kilo": {"base": "https://api.kilo.ai/api/gateway", "chave": "KILO_API_KEY", "sem_chave": True},
}

# "provedor:modelo" -> limite aproximado de tokens do pedido no plano gratis e se aceita imagem
MODELOS = {
    "gemini:gemini-3.5-flash": {"tokens": 900_000, "visao": True},
    "gemini:gemini-3.5-flash-lite": {"tokens": 900_000, "visao": True},
    "gemini:gemini-flash-latest": {"tokens": 900_000, "visao": True},
    "kilo:nvidia/nemotron-3-ultra-550b-a55b:free": {"tokens": 900_000, "visao": False},
    "kilo:nvidia/nemotron-3.5-super-vl:free": {"tokens": 900_000, "visao": True},
    "kilo:nvidia/nemotron-3.5-lightning:free": {"tokens": 900_000, "visao": False},
    "kilo:kilo-auto/free": {"tokens": 200_000, "visao": False},
    "groq:openai/gpt-oss-120b": {"tokens": 7_000, "visao": False},
}

FLASH, LITE, LATEST = "gemini:gemini-3.5-flash", "gemini:gemini-3.5-flash-lite", "gemini:gemini-flash-latest"
ULTRA, SVL, LIGHT = "kilo:nvidia/nemotron-3-ultra-550b-a55b:free", "kilo:nvidia/nemotron-3.5-super-vl:free", "kilo:nvidia/nemotron-3.5-lightning:free"
KAUTO, GROQ = "kilo:kilo-auto/free", "groq:openai/gpt-oss-120b"
PADRAO = {
    "_leia-me": "Ranking do 'Melhor' do Copilot. Em cada tipo de tarefa usa o primeiro modelo disponivel e, se falhar, o seguinte. "
                "Formato 'provedor:modelo'. Edite a vontade: vale a partir do proximo pedido.",
    "categorias": {
        "codigo": [FLASH, LITE, ULTRA, LATEST, KAUTO, GROQ],
        "debug": [FLASH, LITE, ULTRA, LATEST, KAUTO, GROQ],
        "revisao": [FLASH, LITE, ULTRA, LATEST, KAUTO],
        "planejamento": [FLASH, LITE, ULTRA, LATEST, KAUTO],
        "resumo": [LITE, FLASH, LIGHT, ULTRA, KAUTO],
        "pesquisa": [FLASH, LITE, ULTRA, LATEST, KAUTO],
        "imagem": [FLASH, LITE, LATEST, SVL],
        "rapido": [GROQ, LITE, FLASH, LIGHT, KAUTO],
        "geral": [FLASH, LITE, ULTRA, LATEST, KAUTO, GROQ],
    },
}

# ---------- Classificador (mesmas regras do plugin do OpenCode) ----------
REGRAS = [
    ("debug", r"(erro|error|exce(c|p)|traceback|stack ?trace|\bbug|falh|quebr|nao funciona|nao esta funcionando|parou de funcionar|crash|travand|typeerror|syntaxerror|referenceerror|valueerror|keyerror|indexerror|attributeerror|modulenotfound|nullpointer|segmentation fault|undefined is not|cannot read propert|\bfailed\b|\bfailing\b|exit code|nao compila|nao roda|deu pau)"),
    ("revisao", r"(revis|\breview|audit|avali\w* (o|este|esse|meu|a|minha) (codigo|script|arquivo|projeto|funcao|implementacao)|aponte (as |os )?(falhas|problemas|melhorias)|code smell|boas praticas|pente fino)"),
    ("resumo", r"(resum|sintetiz|summar|tl;?dr|principais pontos|em poucas palavras|sumario executivo)"),
    ("planejamento", r"(planej|plano (de|para)|\bplano\b|arquitetur|roadmap|cronograma|etapas|estrateg|como (devo|posso|vou) (organizar|estruturar|comecar)|desenh\w* (o|a) (sistema|solucao)|escopo|requisitos)"),
    ("codigo", r"(\bcri(e|a|ar)\b|implement|escrev|\bgere\b|\bgera(r)?\b|adicion|refator|codig|\bcode\b|script|funcao|\bclasse|html|css|javascript|typescript|python|\.py\b|\.js\b|\.ts\b|\.html?\b|\bapi\b|endpoint|componente|botao|pagina|\bapp\b|aplicativo|programa|\bsql\b|regex|\btestes?\b|corrij|ajust|alter|modifiqu|mude|troqu|instal|configur|deploy|commit|git\b)"),
    ("pesquisa", r"(explic|o que (e|sao)\b|como funciona|por que|porque|pesquis|document|entend|compar|diferenca entre|qual (e )?(a|o) melhor|vantagens|desvantagens)"),
]
REGRAS = [(c, re.compile(r)) for c, r in REGRAS]
NOMES = {"codigo": "código", "debug": "erro/bug", "revisao": "revisão", "planejamento": "planejamento",
         "resumo": "resumo", "pesquisa": "pesquisa/explicação", "imagem": "imagem", "rapido": "conversa rápida", "geral": "geral"}


def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").lower()


def classificar(texto, imagem):
    if imagem:
        return "imagem"
    t = norm(texto)
    for cat, rx in REGRAS:
        if rx.search(t):
            return cat
    return "rapido" if len(t.strip()) < 60 else "geral"


def ultima_mensagem(body):
    """Texto e presenca de imagem na ultima mensagem do usuario, sem os blocos de contexto <tag>...</tag>."""
    for m in reversed(body.get("messages") or []):
        if m.get("role") != "user":
            continue
        c = m.get("content")
        partes = c if isinstance(c, list) else [{"type": "text", "text": c or ""}]
        texto = " ".join(p.get("text", "") for p in partes if isinstance(p, dict) and p.get("type") == "text")
        imagem = any(isinstance(p, dict) and p.get("type") in ("image_url", "input_image", "image") for p in partes)
        limpo = re.sub(r"<([A-Za-z_][\w.-]*)[^>]*>.*?</\1>", " ", texto, flags=re.S)
        return (limpo if len(limpo.strip()) >= 3 else texto), imagem
    return "", False


# ---------- Utilitarios ----------
def log(linha):
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > 1_000_000:
            os.replace(LOG, LOG + ".old")
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(time.strftime("%d/%m/%Y %H:%M:%S") + " | " + linha + "\n")
    except OSError:
        pass


_cache = {"mtime": -1, "dados": PADRAO}


def ranking():
    try:
        if not os.path.exists(RANKING):
            with open(RANKING, "w", encoding="utf-8") as f:
                json.dump(PADRAO, f, ensure_ascii=False, indent=2)
        mt = os.path.getmtime(RANKING)
        if mt != _cache["mtime"]:
            with open(RANKING, encoding="utf-8") as f:
                dados = json.load(f)
            if isinstance(dados.get("categorias"), dict):
                _cache.update(mtime=mt, dados=dados)
    except (OSError, ValueError) as e:
        log(f"ranking.json invalido, usando o padrao: {e}")
    return _cache["dados"]


def chave(prov):
    nome = PROVEDORES[prov]["chave"]
    v = os.environ.get(nome)
    if v:
        return v
    try:
        with open(SERVICE, encoding="utf-8") as f:
            return (json.load(f).get("env") or {}).get(nome)
    except (OSError, ValueError):
        return None


espera = {}  # modelo -> instante ate quando fica em espera


def por_em_espera(k, minutos):
    espera[k] = time.time() + minutos * 60

PERMITIDOS = {"messages", "tools", "tool_choice", "stream", "temperature", "top_p", "max_tokens", "stop", "response_format", "seed"}


def limpar(body, modelo):
    """Copia o pedido so com campos que Gemini, Groq e Kilo aceitam."""
    b = {k: v for k, v in body.items() if k in PERMITIDOS}
    if "max_tokens" not in b and body.get("max_completion_tokens"):
        b["max_tokens"] = body["max_completion_tokens"]
    msgs = []
    for m in body.get("messages") or []:
        papel = "system" if m.get("role") == "developer" else m.get("role")
        c = m.get("content")
        if isinstance(c, list):
            partes = []
            for p in c:
                if not isinstance(p, dict):
                    continue
                if p.get("type") in ("text", "input_text"):
                    partes.append({"type": "text", "text": p.get("text", "")})
                elif p.get("type") == "image_url":
                    partes.append({"type": "image_url", "image_url": p.get("image_url")})
            c = "\n".join(p["text"] for p in partes) if all(p["type"] == "text" for p in partes) else partes
        n = {"role": papel, "content": c}
        for k in ("name", "tool_calls", "tool_call_id"):
            if m.get(k) is not None:
                n[k] = m[k]
        if n["content"] is None and not n.get("tool_calls"):
            n["content"] = ""
        msgs.append(n)
    b["messages"] = msgs
    b["model"] = modelo
    return b


def chamar(prov, modelo, corpo):
    h = {"Content-Type": "application/json", "User-Agent": "melhor-gratis/1.0"}
    k = chave(prov)
    if k:
        h["Authorization"] = "Bearer " + k
    req = urllib.request.Request(PROVEDORES[prov]["base"] + "/chat/completions",
                                 data=json.dumps(corpo).encode("utf-8"), headers=h, method="POST")
    return urllib.request.urlopen(req, timeout=180)


def candidatos(cat, tokens, imagem):
    cats = ranking().get("categorias") or PADRAO["categorias"]
    lista = cats.get(cat) or cats.get("geral") or PADRAO["categorias"]["geral"]
    ok = []
    for k in lista:
        prov, _, modelo = k.partition(":")
        info = MODELOS.get(k, {"tokens": 120_000, "visao": False})
        if prov not in PROVEDORES or not modelo:
            continue
        if not PROVEDORES[prov].get("sem_chave") and not chave(prov):
            continue
        if imagem and not info["visao"]:
            continue
        if tokens > info["tokens"]:
            continue
        ok.append(k)
    agora = time.time()
    livres = [k for k in ok if espera.get(k, 0) <= agora]
    return livres + [k for k in ok if k not in livres]  # os em espera ficam por ultimo


class Handler(BaseHTTPRequestHandler):
    server_version = "melhor-gratis/1.0"

    def log_message(self, *args):
        pass

    def _enviar(self, code, dados, tipo="application/json; charset=utf-8"):
        corpo = dados if isinstance(dados, bytes) else json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        p = self.path.split("?")[0].rstrip("/")
        if p in ("/v1/models", "/models"):
            return self._enviar(200, {"object": "list", "data": [
                {"id": "melhor", "object": "model", "created": 0, "owned_by": "melhor-gratis"}]})
        if p in ("", "/status"):
            try:
                with open(LOG, encoding="utf-8") as f:
                    ultimas = f.read().splitlines()[-25:]
            except OSError:
                ultimas = []
            agora = time.time()
            pausa = [f"  {k} (mais {int((t - agora) / 60) + 1} min)" for k, t in espera.items() if t > agora]
            texto = (f"Roteador 'Melhor' ativo em http://127.0.0.1:{PORTA}/v1\n\nModelos em espera:\n"
                     + ("\n".join(pausa) or "  nenhum") + "\n\nUltimas decisoes:\n" + "\n".join(ultimas))
            return self._enviar(200, texto.encode("utf-8"), "text/plain; charset=utf-8")
        self._enviar(404, {"error": {"message": "caminho desconhecido"}})

    def do_POST(self):
        if self.path.split("?")[0].rstrip("/") not in ("/v1/chat/completions", "/chat/completions"):
            return self._enviar(404, {"error": {"message": "use /v1/chat/completions"}})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            return self._enviar(400, {"error": {"message": "JSON invalido"}})
        texto, imagem = ultima_mensagem(body)
        cat = classificar(texto, imagem)
        tokens = (len(json.dumps(body.get("messages") or [], ensure_ascii=False))
                  + len(json.dumps(body.get("tools") or [], ensure_ascii=False))) // 4
        falhas = []
        for k in candidatos(cat, tokens, imagem):
            prov, _, modelo = k.partition(":")
            t0 = time.time()
            try:
                resp = chamar(prov, modelo, limpar(body, modelo))
            except urllib.error.HTTPError as e:
                detalhe = e.read()[:300].decode("utf-8", "replace").replace("\n", " ")
                if e.code == 413:  # grande demais: aprende o limite desse modelo
                    MODELOS.setdefault(k, {"tokens": 120_000, "visao": False})
                    MODELOS[k]["tokens"] = min(MODELOS[k]["tokens"], max(1_000, tokens - 1))
                elif e.code == 429:
                    por_em_espera(k, 10)
                elif e.code in (401, 403, 404):
                    por_em_espera(k, 60)
                elif e.code >= 500:
                    por_em_espera(k, 5)
                falhas.append(f"{k} (HTTP {e.code})")
                log(f"falhou {k} HTTP {e.code}: {detalhe[:160]}")
                continue
            except Exception as e:  # rede, tempo esgotado
                por_em_espera(k, 5)
                falhas.append(f"{k} ({type(e).__name__})")
                log(f"falhou {k}: {type(e).__name__}: {str(e)[:120]}")
                continue
            resumo = re.sub(r"\s+", " ", texto).strip()[:90]
            log(f"{NOMES.get(cat, cat)} | {k} | ~{tokens} tokens | 1o byte {time.time() - t0:.1f}s | \"{resumo}\""
                + (f" | antes falharam: {', '.join(falhas)}" if falhas else ""))
            try:
                self.send_response(200)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/json"))
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "close")
                self.end_headers()
                ler = resp.read1 if hasattr(resp, "read1") else resp.read
                while True:
                    bloco = ler(65536)
                    if not bloco:
                        break
                    self.wfile.write(bloco)
                    self.wfile.flush()
            except OSError:
                pass  # cliente fechou a conexao
            finally:
                resp.close()
            return
        msg = "Nenhum modelo gratis respondeu agora: " + ("; ".join(falhas) or "nenhum modelo disponivel para este pedido")
        log(f"{NOMES.get(cat, cat)} | SEM RESPOSTA | {msg}")
        self._enviar(503, {"error": {"message": msg, "type": "melhor_indisponivel"}})


def main():
    ranking()
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", PORTA), Handler)
    except OSError:
        print(f"A porta {PORTA} ja esta em uso: o roteador provavelmente ja esta rodando.")
        return
    srv.daemon_threads = True
    log(f"roteador iniciado em http://127.0.0.1:{PORTA}/v1")
    print(f"Roteador 'Melhor' em http://127.0.0.1:{PORTA}/v1 (Ctrl+C para parar)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    if "--testar-classificador" in sys.argv:
        for t in sys.argv[sys.argv.index("--testar-classificador") + 1:]:
            print(classificar(t, False), "<-", t)
    else:
        main()
