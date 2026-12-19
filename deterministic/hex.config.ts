import { defineHexConfig } from "@hex/commands"

// Transform deterministik untuk mode bb. Murni JS lokal, tanpa fetch dan
// tanpa child_process, jadi timeout bawaan Hex untuk JS murni yang berlaku.
// Logika di bawah digenerate persis dari deterministic.mjs di folder ini,
// yang diuji dengan test-deterministic.mjs. Jaga keduanya sinkron.

// Transform deterministik murni untuk dictation bb, tanpa model dan tanpa network.
// Satu tokenisasi, lalu pass berurutan P3 mekanis tanda baca, P1 casing kelas A,
// P2 koreksi kapital kelas B, P4 dedup run dan n-gram, P5 dedup 2 kata fungsi,
// P6 filler frasa terbatas. Semua pass dedup dan filler sekarang satu pass linear
// atas daftar kata dengan removal set, bukan rescan per penghapusan.
// File ini adalah mirror uji dari hex.config.ts yang dipasang ke Hex. Jaga keduanya sinkron.

const CLASS_A = new Map(Object.entries({
  github: "GitHub",
  gitlab: "GitLab",
  opencode: "OpenCode",
  macbook: "MacBook",
  whatsapp: "WhatsApp",
  deepseek: "DeepSeek",
  whisper: "Whisper",
  claude: "Claude",
  cursor: "Cursor",
  gemini: "Gemini",
  ios: "iOS",
  qwen3: "Qwen3",
}))

const CLASS_B_CAPITAL = new Map(Object.entries({
  rush: "Rust",
  rusty: "Rust",
  clod: "Claude",
}))

const FUNCTION_WORDS_RUN2 = new Set([
  "aku", "kita", "kamu", "dia", "yang", "itu", "ini", "dan", "di", "ke", "dari",
])

const HESITATION = new Set(["ehm", "emm", "hmm"])
const FILLER_PAIRS = new Set(["gitu loh", "gitu lho"])
const COMPRESSIBLE_PUNCT = new Set([",", ".", ";", ":", "!", "?"])

function tokenize(text) {
  const tokens = []
  const re = /\s+|[\p{L}\p{N}]+(?:[.\-][\p{L}\p{N}]+)*|./gsu
  for (const m of text.matchAll(re)) {
    const v = m[0]
    let t = "punct"
    if (/^\s+$/.test(v)) t = "ws"
    else if (/^[\p{L}\p{N}]/u.test(v)) t = "word"
    tokens.push({ t, v, locked: false })
  }
  return tokens
}

function markLocked(tokens) {
  let inside = false
  for (const tok of tokens) {
    if (tok.v === "`") {
      tok.locked = true
      inside = !inside
      continue
    }
    if (inside) tok.locked = true
  }
  // Kunci span URL: kata, titik dua, dua garis miring, lalu semua token sampai spasi.
  for (let i = 0; i + 3 < tokens.length; i++) {
    if (tokens[i].t === "word" && tokens[i + 1].v === ":"
      && tokens[i + 2].v === "/" && tokens[i + 3].v === "/") {
      for (let j = i; j < tokens.length && tokens[j].t !== "ws"; j++) tokens[j].locked = true
    }
  }
}

function fold(v) {
  return v.toLowerCase()
}

function passPunctMechanical(tokens) {
  for (let i = tokens.length - 1; i > 0; i--) {
    // Titik yang langsung menempel ke kata sesudahnya adalah bagian nama file
    // atau domain seperti .dmg dan .myid, bukan akhir kalimat. Jangan rapatkan.
    if (tokens[i].v === "." && tokens[i + 1] && tokens[i + 1].t === "word") continue
    if (tokens[i].t === "punct" && ".,;:!?".includes(tokens[i].v)) {
      let j = i - 1
      while (j >= 0 && tokens[j].t === "ws" && !tokens[j].v.includes("\n")) {
        tokens.splice(j, 1)
        i--
        j--
      }
    }
  }
  // Run tanda baca bisa dikompresi disangga dulu supaya panjang run diketahui.
  // Ellipsis persis tiga titik dipertahankan, run titik lain menjadi satu.
  // Garis miring tidak pernah dikompresi karena bisa bagian URL.
  const out = []
  let i = 0
  while (i < tokens.length) {
    const tok = tokens[i]
    if (tok.t === "punct" && COMPRESSIBLE_PUNCT.has(tok.v)) {
      let j = i
      while (j < tokens.length && tokens[j].t === "punct" && tokens[j].v === tok.v) j++
      const runLen = j - i
      const keep = tok.v === "." && runLen === 3 ? 3 : 1
      for (let k = 0; k < keep; k++) out.push(tokens[i + k])
      i = j
      continue
    }
    out.push(tok)
    i++
  }
  for (const tok of out) {
    if (tok.t === "ws" && !tok.v.includes("\n") && tok.v.length > 1) tok.v = " "
  }
  return out
}

function isSentenceInitial(tokens, wordIdx) {
  for (let i = wordIdx - 1; i >= 0; i--) {
    const tok = tokens[i]
    if (tok.t === "ws") continue
    if (tok.t === "punct") return ".!?".includes(tok.v)
    return false
  }
  return true
}

function prevWord(tokens, wordIdx) {
  for (let i = wordIdx - 1; i >= 0; i--) {
    if (tokens[i].t === "word") return tokens[i]
    if (tokens[i].t === "punct") return null
  }
  return null
}

function passClassCasing(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok.t !== "word" || tok.locked) continue
    const f = fold(tok.v)
    if (CLASS_A.has(f)) {
      tok.v = CLASS_A.get(f)
      continue
    }
    if (/^\p{Lu}[\p{Ll}]+$/u.test(tok.v) && CLASS_B_CAPITAL.has(f)) {
      if (isSentenceInitial(tokens, i)) continue
      const prev = prevWord(tokens, i)
      if (prev && /^\p{Lu}/u.test(prev.v)) continue
      tok.v = CLASS_B_CAPITAL.get(f)
    }
  }
  return tokens
}

function wordList(tokens) {
  const words = []
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].t === "word") words.push(i)
  }
  return words
}

function onlyWsBetween(tokens, fromIdx, toIdx) {
  for (let i = fromIdx + 1; i < toIdx; i++) {
    if (tokens[i].t !== "ws") return false
  }
  return true
}

function onlyWsOrCommaBetween(tokens, fromIdx, toIdx) {
  let commas = 0
  for (let i = fromIdx + 1; i < toIdx; i++) {
    if (tokens[i].t === "ws") continue
    if (tokens[i].t === "punct" && tokens[i].v === ",") {
      commas++
      if (commas > 1) return false
      continue
    }
    return false
  }
  return true
}

function commaBefore(tokens, wordIdx) {
  for (let i = wordIdx - 1; i > wordIdx - 4 && i >= 0; i--) {
    if (tokens[i].t === "punct" && tokens[i].v === ",") return i
    if (tokens[i].t !== "ws") return -1
  }
  return -1
}

function applyRemovals(tokens, removeWords) {
  if (!removeWords.size) return tokens
  const remove = new Set(removeWords)
  // Spasi sebelum kata yang dihapus ikut pergi, kecuali baris baru.
  for (const wi of [...removeWords]) {
    if (wi > 0 && tokens[wi - 1].t === "ws" && !tokens[wi - 1].v.includes("\n")) remove.add(wi - 1)
  }
  return tokens.filter((_, i) => !remove.has(i))
}

const FOREIGN_SCRIPT = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/u

function passForeignScript(tokens) {
  // P7: buang token kata yang mengandung aksara CJK, Hangul, Kana, atau Cyrillic.
  // Bukti: 4 dari 642 entri history user mengandung token seperti itu sebagai
  // halusinasi Whisper pada potongan English yang tidak jelas, misalnya token
  // campuran Latin dan Hangul dalam satu kata. Token dalam backtick dikecualikan
  // karena bisa jadi kode atau kutipan yang disengaja.
  return tokens.filter((tok) => tok.t !== "word" || tok.locked || !FOREIGN_SCRIPT.test(tok.v))
}

function passDedup(tokens) {
  // P4a linear: run 3+ kata sama berurutan menjadi satu.
  {
    const words = wordList(tokens)
    const remove = new Set()
    let runStart = 0
    for (let w = 1; w <= words.length; w++) {
      const sameAsRun = w < words.length
        && fold(tokens[words[w]].v) === fold(tokens[words[runStart]].v)
        && !tokens[words[w]].locked && !tokens[words[runStart]].locked
        && onlyWsOrCommaBetween(tokens, words[w - 1], words[w])
      if (!sameAsRun) {
        if (w - runStart >= 3) {
          for (let k = runStart + 1; k < w; k++) {
            remove.add(words[k])
            const comma = commaBefore(tokens, words[k])
            if (comma >= 0) remove.add(comma)
          }
        }
        runStart = w
      }
    }
    tokens = applyRemovals(tokens, remove)
  }
  // P4b linear per n: n-gram bersebelahan persis berulang, pertahankan salinan terakhir.
  for (const n of [4, 3, 2]) {
    const words = wordList(tokens)
    const remove = new Set()
    let w = 0
    while (w + 2 * n <= words.length) {
      let same = true
      for (let k = 0; k < n; k++) {
        const a = tokens[words[w + k]]
        const b = tokens[words[w + n + k]]
        if (a.locked || b.locked || fold(a.v) !== fold(b.v)) { same = false; break }
        if (k < n - 1 && !onlyWsBetween(tokens, words[w + k], words[w + k + 1])) { same = false; break }
      }
      if (same && !onlyWsBetween(tokens, words[w + n - 1], words[w + n])) same = false
      if (same) {
        for (let k = 0; k < n; k++) remove.add(words[w + k])
        w += 2 * n
      } else {
        w++
      }
    }
    tokens = applyRemovals(tokens, remove)
  }
  // P5 linear: pasangan sama hanya untuk kata fungsi tertutup.
  {
    const words = wordList(tokens)
    const remove = new Set()
    for (let w = 1; w < words.length; w++) {
      const prev = tokens[words[w - 1]], cur = tokens[words[w]]
      if (prev.locked || cur.locked || remove.has(words[w - 1])) continue
      if (fold(prev.v) === fold(cur.v) && FUNCTION_WORDS_RUN2.has(fold(cur.v))
        && onlyWsOrCommaBetween(tokens, words[w - 1], words[w])) {
        remove.add(words[w - 1])
        const comma = commaBefore(tokens, words[w])
        if (comma >= 0) remove.add(comma)
      }
    }
    tokens = applyRemovals(tokens, remove)
  }
  return tokens
}

function capitalizeFirst(v) {
  if (!v) return v
  const first = [...v][0]
  return first.toUpperCase() + v.slice(first.length)
}

function passFiller(tokens) {
  const remove = new Set()
  let recapitalizeNext = false
  const words = wordList(tokens)
  for (let w = 0; w < words.length; w++) {
    const tok = tokens[words[w]]
    if (tok.locked) continue
    const f = fold(tok.v)
    // Frasa gitu loh sebagai dua kata bersebelahan.
    if (w + 1 < words.length && FILLER_PAIRS.has(`${f} ${fold(tokens[words[w + 1]].v)}`)
      && !tokens[words[w + 1]].locked
      && onlyWsBetween(tokens, words[w], words[w + 1])) {
      if (isSentenceInitial(tokens, words[w])) recapitalizeNext = true
      remove.add(words[w])
      remove.add(words[w + 1])
      w++
      continue
    }
    // Token hesitation mandiri, koma sesudahnya ikut pergi bila di awal kalimat.
    if (HESITATION.has(f)) {
      const initial = isSentenceInitial(tokens, words[w])
      if (initial) recapitalizeNext = true
      remove.add(words[w])
      if (initial) {
        for (let i = words[w] + 1; i < tokens.length; i++) {
          if (tokens[i].t === "ws") continue
          if (tokens[i].t === "punct" && tokens[i].v === ",") remove.add(i)
          break
        }
      }
    }
  }
  tokens = applyRemovals(tokens, remove)
  if (recapitalizeNext) {
    const rest = wordList(tokens)
    if (rest.length && !tokens[rest[0]].locked) tokens[rest[0]].v = capitalizeFirst(tokens[rest[0]].v)
  }
  return tokens
}

function deterministicEnhance(text, context = {}) {
  if (!text || !text.trim()) return text
  const app = String(context?.application ?? "").toLowerCase()
  if (app.includes("whatsapp")) return text
  let tokens = tokenize(text)
  markLocked(tokens)
  tokens = passPunctMechanical(tokens)
  markLocked(tokens)
  tokens = passForeignScript(tokens)
  tokens = passClassCasing(tokens)
  tokens = passDedup(tokens)
  tokens = passFiller(tokens)
  let out = tokens.map((t) => t.v).join("")
  out = out.replace(/[ \t]{2,}/g, " ").replace(/^\s+/, (m) => (m.includes("\n") ? m : ""))
  if (out.length > 48 * 1024) return text
  return out
}


export default defineHexConfig({
  transformations: {
    "deterministic-enhance": {
      name: "Deterministic enhance (bb)",
      description:
        "Casing nama produk, koreksi kapital terbatas, dedup pengulangan bicara, buang token aksara asing halusinasi, dan filler frasa terbatas. Deterministik lokal tanpa model. Gagal selalu mengembalikan teks asli lewat perilaku Hex.",
      transform: (text, context) => deterministicEnhance(text, context),
    },
  },
})
