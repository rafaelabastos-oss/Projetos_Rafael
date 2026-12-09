// Modo "Melhor" do OpenCode (como o "Melhor" do Perplexity)
// Ao escolher "⚡ Melhor — automático" no topo do seletor de modelos, este plugin:
//  1. le o pedido e identifica o tipo de tarefa (codigo, erro, revisao, resumo, plano, pesquisa, imagem...);
//  2. troca a sessao para o melhor modelo gratuito DISPONIVEL para aquele tipo (ranking.json, editavel);
//  3. se o modelo falhar (limite, fora do ar), passa sozinho para o proximo da lista e repete o pedido;
//  4. ao terminar a resposta, volta o seletor para "Melhor".
// Decisoes ficam em ~/.config/opencode/auto-modelo/decisoes.log
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// Entradas do seletor que ligam o modo automatico. A primeira e a padrao.
const AUTOS = ["opencode/melhor", "auto/auto"]
const AUTO = { providerID: "opencode", id: "melhor" }
const DIR = path.join(os.homedir(), ".config", "opencode", "auto-modelo")
const RANKING = path.join(DIR, "ranking.json")
const LOG = path.join(DIR, "decisoes.log")

// Ranking padrao (o primeiro disponivel de cada lista e usado). Formato: "provedor/modelo".
const DS = "opencode/deepseek-v4.1-flash-free"
const MIMO = "opencode/mimo-v2.6-flash-free"
const PICKLE = "opencode/big-pickle"
const ZVL = "opencode/nemotron-3.5-super-vl-free"
const ZLIGHT = "opencode/nemotron-3.5-lightning-free"
const GROQ = "groq/openai/gpt-oss-120b"
const GEM = "gemini/gemini-3.5-flash-lite"
const KULTRA = "kilo/nvidia/nemotron-3-ultra-550b-a55b:free"
const KVL = "kilo/nvidia/nemotron-3.5-super-vl:free"
const KLIGHT = "kilo/nvidia/nemotron-3.5-lightning:free"
const KAUTO = "kilo/kilo-auto/free"

const PADRAO = {
  "_leia-me":
    "Ranking do modo Auto. Para cada tipo de tarefa, o Auto usa o primeiro modelo disponivel da lista e, se ele falhar, passa ao seguinte. Edite a ordem a vontade; vale a partir do proximo pedido.",
  categorias: {
    codigo: [DS, MIMO, PICKLE, GROQ, KULTRA, KAUTO],
    debug: [DS, GROQ, MIMO, PICKLE, KULTRA, KAUTO],
    revisao: [MIMO, DS, PICKLE, KULTRA, GROQ, KAUTO],
    planejamento: [DS, MIMO, PICKLE, KULTRA, GROQ, KAUTO],
    resumo: [MIMO, ZLIGHT, KLIGHT, GROQ, GEM, KAUTO],
    pesquisa: [DS, MIMO, KVL, GROQ, KAUTO],
    imagem: [MIMO, ZVL, KVL, GEM],
    rapido: [GROQ, ZLIGHT, KLIGHT, DS, KAUTO],
    geral: [DS, MIMO, PICKLE, GROQ, KULTRA, KAUTO],
  },
}

const NOMES = {
  codigo: "código",
  debug: "erro/bug",
  revisao: "revisão",
  planejamento: "planejamento",
  resumo: "resumo",
  pesquisa: "pesquisa/explicação",
  imagem: "imagem",
  rapido: "conversa rápida",
  geral: "geral",
}

function log(linha) {
  try {
    fs.mkdirSync(DIR, { recursive: true })
    try {
      if (fs.statSync(LOG).size > 1_000_000) fs.renameSync(LOG, LOG + ".old")
    } catch {}
    const agora = new Date().toLocaleString("pt-BR")
    fs.appendFileSync(LOG, `${agora} | ${linha}\n`, "utf8")
  } catch {}
}

let rankingCache = { mtime: -1, dados: PADRAO }
function ranking() {
  try {
    if (!fs.existsSync(RANKING)) {
      fs.mkdirSync(DIR, { recursive: true })
      fs.writeFileSync(RANKING, JSON.stringify(PADRAO, null, 2), "utf8")
    }
    const mtime = fs.statSync(RANKING).mtimeMs
    if (mtime !== rankingCache.mtime) {
      const dados = JSON.parse(fs.readFileSync(RANKING, "utf8"))
      if (dados && dados.categorias) rankingCache = { mtime, dados }
    }
  } catch (e) {
    log("ranking.json invalido, usando o padrao: " + e)
  }
  return rankingCache.dados
}

// ---------- Classificador de tarefa (portugues e ingles, sem acento) ----------
const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

const ehImagem = (f) => {
  const mime = String(f?.mime ?? f?.mediaType ?? "")
  const nome = String(f?.name ?? f?.uri ?? "").toLowerCase()
  return (
    mime.startsWith("image/") ||
    String(f?.uri ?? "").startsWith("data:image") ||
    /\.(png|jpe?g|gif|webp|bmp|heic)(\?|$)/.test(nome)
  )
}

const REGRAS = [
  ["debug", /(erro|error|exce(c|p)|traceback|stack ?trace|\bbug|falh|quebr|nao funciona|nao esta funcionando|parou de funcionar|crash|travand|typeerror|syntaxerror|referenceerror|valueerror|keyerror|indexerror|attributeerror|modulenotfound|nullpointer|segmentation fault|undefined is not|cannot read propert|\bfailed\b|\bfailing\b|exit code|nao compila|nao roda|deu pau)/],
  ["revisao", /(revis|\breview|audit|avali\w* (o|este|esse|meu|a|minha) (codigo|script|arquivo|projeto|funcao|implementacao)|aponte (as |os )?(falhas|problemas|melhorias)|code smell|boas praticas|pente fino)/],
  ["resumo", /(resum|sintetiz|summar|tl;?dr|principais pontos|em poucas palavras|sumario executivo)/],
  ["planejamento", /(planej|plano (de|para)|\bplano\b|arquitetur|roadmap|cronograma|etapas|estrateg|como (devo|posso|vou) (organizar|estruturar|comecar)|desenh\w* (o|a) (sistema|solucao)|escopo|requisitos)/],
  ["codigo", /(\bcri(e|a|ar)\b|implement|escrev|\bgere\b|\bgera(r)?\b|adicion|refator|codig|\bcode\b|script|funcao|\bclasse|html|css|javascript|typescript|python|\.py\b|\.js\b|\.ts\b|\.html?\b|\bapi\b|endpoint|componente|botao|pagina|\bapp\b|aplicativo|programa|\bsql\b|regex|\btestes?\b|corrij|ajust|alter|modifiqu|mude|troqu|instal|configur|deploy|commit|git\b)/],
  ["pesquisa", /(explic|o que (e|sao)\b|como funciona|por que|porque|pesquis|document|entend|compar|diferenca entre|qual (e )?(a|o) melhor|vantagens|desvantagens)/],
]

export function classificar(texto, temImagem) {
  if (temImagem) return "imagem"
  const t = norm(texto)
  for (const [cat, re] of REGRAS) if (re.test(t)) return cat
  if (t.trim().length < 60) return "rapido"
  return "geral"
}

// ---------- Utilitarios ----------
const unwrap = (x) => (x && typeof x === "object" && "data" in x ? x.data : x)
const chave = (m) => (m ? `${m.providerID}/${m.id}` : "")
const ref = (k) => {
  const i = k.indexOf("/")
  return { providerID: k.slice(0, i), id: k.slice(i + 1) }
}
const ehAuto = (m) => !!m && AUTOS.includes(`${m.providerID}/${m.id}`)

// Modelos em espera (falharam ha pouco). Chave "provedor/modelo" ou "opencode/*free" para a cota gratis do Zen.
const espera = new Map()
const emEspera = (k) => {
  const ate = Math.max(espera.get(k) ?? 0, k.startsWith("opencode/") ? espera.get("opencode/*free") ?? 0 : 0)
  return ate > Date.now()
}

export default {
  id: "auto-modelo",
  setup: async (ctx) => {
    const sessoes = new Map() // sessionID -> { cat, cands, idx, escolhido, ocupado, imagem }
    let catalogo = { ate: 0, mapa: new Map() }

    async function modelos() {
      if (Date.now() < catalogo.ate) return catalogo.mapa
      try {
        const lista = unwrap(await ctx.model.list()) ?? []
        const mapa = new Map()
        for (const m of Array.isArray(lista) ? lista : []) if (m && m.enabled !== false) mapa.set(chave(m), m)
        catalogo = { ate: Date.now() + 60_000, mapa }
      } catch (e) {
        log("nao consegui listar modelos: " + e)
      }
      return catalogo.mapa
    }

    // Primeiro candidato utilizavel, na ordem dada, pulando os excluidos e os que estao em espera.
    function escolher(ordem, mapa, imagem, excluir = new Set()) {
      const ok = (k) => {
        const m = mapa.get(k)
        if (!m || excluir.has(k)) return false
        if (imagem && !(m.capabilities?.input ?? ["image"]).includes("image")) return false
        return true
      }
      return ordem.find((k) => ok(k) && !emEspera(k)) ?? ordem.find((k) => ok(k)) ?? null
    }

    async function trocar(sessionID, k) {
      await ctx.session.switchModel({ sessionID, model: ref(k) })
    }

    // 1) A cada pedido: se a sessao esta no Auto, classifica e troca para o melhor modelo.
    await ctx.session.hook("prompt", async (ev) => {
      try {
        const sid = ev.sessionID
        const st = sessoes.get(sid)
        if (st?.ocupado) return // mensagem enviada durante uma resposta: mantem o modelo atual
        const sessao = unwrap(await ctx.session.get({ sessionID: sid }))
        const atual = sessao?.model
        const noAuto = !atual || ehAuto(atual) || (st && st.escolhido === chave(atual))
        if (!noAuto) {
          sessoes.delete(sid)
          return
        }
        const texto = ev.prompt?.text ?? ""
        const imagem = (ev.prompt?.files ?? []).some(ehImagem)
        const cat = classificar(texto, imagem)
        const cats = ranking().categorias ?? PADRAO.categorias
        const cands = cats[cat] ?? cats.geral ?? PADRAO.categorias.geral
        const k = escolher(cands, await modelos(), imagem)
        if (!k) {
          log(`${sid} | ${NOMES[cat] ?? cat} | nenhum modelo da lista disponivel; segue no modelo reserva do "Melhor"`)
          return
        }
        await trocar(sid, k)
        const voltar = ehAuto(atual) ? chave(atual) : st?.voltar ?? chave(AUTO)
        sessoes.set(sid, { cat, cands, idx: cands.indexOf(k), escolhido: k, ocupado: false, imagem, voltar })
        log(`${sid} | ${NOMES[cat] ?? cat} | ${k} | "${texto.replace(/\s+/g, " ").slice(0, 90)}"`)
      } catch (e) {
        log("erro ao rotear pedido: " + (e?.stack ?? e))
      }
    })

    // 2) Se o modelo escolhido falhar: poe em espera e repete o pedido com o proximo da lista.
    await ctx.session.hook("retry", async (ev) => {
      try {
        const st = sessoes.get(ev.sessionID)
        const falhou = chave(ev.model)
        if (!st || falhou !== st.escolhido) return
        const err = ev.error ?? {}
        const msg = `${err.type ?? ""} ${err.status ?? ""} ${err.message ?? ""} ${err.response?.body ?? ""}`
        const min = 60_000
        if (falhou.startsWith("opencode/") && /free ?usage/i.test(msg)) espera.set("opencode/*free", Date.now() + 60 * min)
        else if (err.status === 429 || /rate.?limit|quota|limit|too many/i.test(msg)) espera.set(falhou, Date.now() + 10 * min)
        else if ((err.status ?? 0) >= 500 || /timeout|timed out|overloaded|unavailable|capacity/i.test(msg))
          espera.set(falhou, Date.now() + 5 * min)
        else espera.set(falhou, Date.now() + 30 * min)
        const ordem = [...st.cands.slice(st.idx + 1), ...st.cands.slice(0, st.idx)]
        const prox = escolher(ordem, await modelos(), st.imagem, new Set([falhou]))
        if (!prox || emEspera(prox)) {
          log(`${ev.sessionID} | ${falhou} falhou (${msg.trim().slice(0, 120)}) e nao ha reserva livre`)
          return
        }
        await trocar(ev.sessionID, prox)
        st.idx = st.cands.indexOf(prox)
        st.escolhido = prox
        ev.decision = { retry: true, delay: 500 }
        log(`${ev.sessionID} | FALLBACK ${falhou} -> ${prox} | motivo: ${msg.trim().slice(0, 120)}`)
      } catch (e) {
        log("erro no fallback: " + (e?.stack ?? e))
      }
    })

    // 3) Ao terminar a resposta, volta o seletor para "Auto" (o proximo pedido e roteado de novo).
    const parar = new AbortController()
    ;(async () => {
      for await (const ev of ctx.event.subscribe({ signal: parar.signal })) {
        const tipo = ev?.type ?? ""
        if (!tipo.startsWith("session.execution.")) continue
        const d = ev?.data ?? ev?.properties ?? {}
        const st = sessoes.get(d.sessionID)
        if (!st) continue
        if (tipo === "session.execution.started") st.ocupado = true
        else if (/\.(succeeded|failed|interrupted)$/.test(tipo)) {
          st.ocupado = false
          try {
            const volta = st.voltar ?? chave(AUTO)
            await ctx.session.switchModel({ sessionID: d.sessionID, model: ref(volta) })
            st.escolhido = volta
          } catch (e) {
            log("nao consegui voltar o seletor para Melhor: " + e)
          }
        }
      }
    })().catch((e) => {
      if (!parar.signal.aborted) log("eventos indisponiveis (o seletor fica no ultimo modelo usado): " + e)
    })

    ranking() // cria ranking.json na primeira vez
    log("plugin auto-modelo carregado")
    return () => parar.abort()
  },
}
