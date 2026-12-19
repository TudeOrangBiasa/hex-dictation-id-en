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
  google: "Google",
  apache: "Apache",
  docker: "Docker",
  kubernetes: "Kubernetes",
  mysql: "MySQL",
  postgresql: "PostgreSQL",
  redis: "Redis",
  mongodb: "MongoDB",
  supabase: "Supabase",
  firebase: "Firebase",
  cloudflare: "Cloudflare",
  nginx: "Nginx",
  laravel: "Laravel",
  python: "Python",
  typescript: "TypeScript",
  javascript: "JavaScript",
  nodejs: "Node.js",
  flutter: "Flutter",
  kotlin: "Kotlin",
  gradle: "Gradle",
  android: "Android",
  linux: "Linux",
  anthropic: "Anthropic",
  copilot: "Copilot",
  wordpress: "WordPress",
  premiere: "Premiere",
  php: "PHP",
  macos: "macOS",
  vscode: "VS Code",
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

const MAX_SEGMENT_WORDS = 700
const MAX_TOKEN_LEN = 32
const MIN_TOKEN_LEN = 12
const MIN_PIECE_LEN = 4
const MAX_PIECE_LEN = 12
const MIN_PIECES = 3
const MAX_PIECES = 4

const SEGMENT_WORDS = [
"adalah",
"agak",
"agent",
"agents",
"akan",
"akses",
"aman",
"ambil",
"android",
"aneh",
"anomaly",
"anomalyco",
"anthropic",
"anti",
"apa",
"apache",
"apakah",
"aplikasi",
"arena",
"atau",
"awal",
"baca",
"backend",
"bagi",
"bagian",
"bagus",
"bahan",
"bahasa",
"bahkan",
"bakal",
"bali",
"banget",
"bantu",
"banyak",
"baru",
"base",
"bebas",
"beberapa",
"beda",
"belajar",
"beli",
"belum",
"benar",
"beneran",
"berapa",
"berarti",
"better",
"biar",
"biasa",
"biasanya",
"bibi",
"bikin",
"bilang",
"bisa",
"bisnis",
"blog",
"bni",
"board",
"boleh",
"book",
"bots",
"brain",
"brand",
"browser",
"buat",
"buka",
"bukan",
"button",
"butuh",
"cara",
"caranya",
"card",
"cari",
"chart",
"chat",
"chatgpt",
"check",
"child",
"chrome",
"claude",
"cloudflare",
"coba",
"code",
"codex",
"coding",
"contoh",
"copilot",
"crypto",
"cukup",
"cuma",
"cursor",
"daftar",
"dalam",
"dapat",
"dari",
"dashboard",
"data",
"database",
"daun",
"deck",
"deep",
"deepseek",
"delete",
"demo",
"dengan",
"desain",
"design",
"desktop",
"detail",
"development",
"dimana",
"dipakai",
"diperbaiki",
"disini",
"docker",
"docs",
"documentation",
"domain",
"dong",
"download",
"dulu",
"ekspresif",
"email",
"emang",
"emil",
"enak",
"endpoint",
"enggak",
"entah",
"enya",
"expressive",
"extension",
"figure",
"file",
"firebase",
"fitur",
"flow",
"flutter",
"fokus",
"fokusnya",
"folder",
"font",
"form",
"format",
"free",
"full",
"ganti",
"gemini",
"gimana",
"git",
"github",
"gitlab",
"gmail",
"good",
"google",
"gradle",
"gravity",
"guard",
"habis",
"halaman",
"handle",
"hari",
"harness",
"harus",
"hasilnya",
"hello",
"hex",
"homelab",
"hub",
"idle",
"image",
"indonesia",
"informasi",
"information",
"inggris",
"install",
"intinya",
"ios",
"istilah",
"jadi",
"jangan",
"jarang",
"java",
"javascript",
"jelek",
"journey",
"juga",
"kadang",
"kalau",
"kali",
"kalo",
"kamu",
"karena",
"kasih",
"kata",
"katanya",
"kaya",
"kayak",
"kedua",
"kelar",
"kenapa",
"kira",
"kita",
"kode",
"konteks",
"kotlin",
"kubernetes",
"kurang",
"lab",
"lagi",
"lain",
"lama",
"langsung",
"laporan",
"laravel",
"large",
"lebih",
"lewat",
"liat",
"lihat",
"link",
"linux",
"lite",
"live",
"login",
"look",
"lumayan",
"lupa",
"mac",
"macam",
"macbook",
"machine",
"mahal",
"make",
"maksud",
"maksudnya",
"malah",
"males",
"mana",
"management",
"manajemen",
"manual",
"maria",
"mariadb",
"masalah",
"masih",
"masing",
"masuk",
"mata",
"material",
"memory",
"menggunakan",
"menurut",
"mereka",
"micro",
"microsoft",
"minimal",
"minta",
"misalnya",
"mobile",
"mode",
"model",
"models",
"mongo",
"mongodb",
"muncul",
"mungkin",
"mysql",
"nama",
"namanya",
"nanti",
"native",
"next",
"nextjs",
"nggak",
"nginx",
"ngomong",
"nice",
"node",
"nodejs",
"open",
"openai",
"opencode",
"orang",
"outcome",
"outlook",
"page",
"pakai",
"pake",
"paling",
"parallel",
"paste",
"peduli",
"penting",
"perbaiki",
"performance",
"perlu",
"pernah",
"persona",
"pertama",
"php",
"pinterest",
"pitch",
"planning",
"plugin",
"podman",
"pokoknya",
"postgre",
"postgresql",
"potato",
"premiere",
"press",
"principle",
"product",
"produk",
"project",
"prom",
"proof",
"punya",
"python",
"rapi",
"rata",
"react",
"redis",
"referensi",
"repo",
"research",
"review",
"reviewer",
"rewrite",
"rust",
"safari",
"saja",
"salah",
"sama",
"sampai",
"sana",
"sandbox",
"satu",
"saya",
"screen",
"screenshot",
"script",
"search",
"sebagai",
"sebenarnya",
"sebuah",
"second",
"sedikit",
"seek",
"segala",
"sekali",
"sekarang",
"semua",
"semuanya",
"sendiri",
"seperti",
"sering",
"server",
"sesuai",
"setup",
"shape",
"share",
"silahkan",
"sisanya",
"skill",
"skills",
"slash",
"slop",
"slope",
"soal",
"soalnya",
"source",
"spawn",
"speech",
"sqlite",
"stack",
"start",
"stock",
"store",
"stt",
"sudah",
"suka",
"supabase",
"support",
"suruh",
"swarm",
"switch",
"tadi",
"tahu",
"tanpa",
"tanya",
"tapi",
"taste",
"template",
"terima",
"terlalu",
"terraform",
"terus",
"test",
"text",
"tidak",
"tinggal",
"titik",
"today",
"tolong",
"tools",
"transcribe",
"trigger",
"tugas",
"tugasnya",
"tunneling",
"turbo",
"tutorial",
"type",
"typescript",
"udah",
"unix",
"untuk",
"update",
"upgrade",
"upload",
"usah",
"user",
"vault",
"verification",
"vocabulary",
"vscode",
"warna",
"wawancara",
"whatsapp",
"whisper",
"wifi",
"windows",
"word",
"wordpress",
"worker",
"workspace",
"yaitu",
"yang",
]
const SEG_SET = new Set(SEGMENT_WORDS.map((w) => w.toLowerCase()))

// Ejaan kanonik nama diri per potongan, salinan kelas A dari transform aktif.
const PROPER = new Map(Object.entries({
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

// Token utuh yang sudah merupakan nama vocabulary, jangan pernah dipecah.
const KNOWN_WHOLE = new Set([
  "opencode", "github", "gitlab", "macbook", "whatsapp", "deepseek",
  "chatgpt", "openai", "postgresql", "mariadb", "mongodb", "sqlite",
  "mysql", "cloudflare", "typescript", "javascript", "wordpress",
  "anomalyco", "pstack", "homelab", "supabase", "firebase", "podman",
  "kubernetes", "docker",
])

// Potongan jangkar: minimal satu potongan hasil segmentasi harus nama produk
// kelas A. Tanpa jangkar ini, GuideProductController dan ShowMeYourWork akan
// lolos sebagai tiga kata Inggris biasa, padahal di history keduanya adalah
// nama identifier yang sengaja diucapkan sebagai satu token.
const ANCHOR_PIECES = new Set([
  "github", "gitlab", "opencode", "macbook", "whatsapp", "deepseek",
  "whisper", "claude", "cursor", "gemini",
])

const SUFFIX_GUARD = /(nya|lah|kah|tah|ku|mu)$/i

function internalCaps(token) {
  let n = 0
  for (let i = 1; i < token.length; i++) {
    if (token[i] >= "A" && token[i] <= "Z") n++
  }
  return n
}

// DP segmentasi atas satu token.
// Kompleksitas per token kandidat: O(L * K) dengan L panjang token dan
// K = MAX_PIECE_LEN - MIN_PIECE_LEN + 1 = 9 pilihan panjang potongan,
// masing masing lookup himpunan O(1). Token dibatasi MAX_TOKEN_LEN = 32,
// jadi biaya atas per token adalah 32 * 9 = 288 lookup. Token yang lolos
// gate awal hanya yang panjangnya 12 sampai 32 dan tidak dikenal, sehingga
// untuk teks dictation normal hanya nol atau sangat sedikit token yang masuk DP.
function segmentWord(token, options = {}) {
  const exclusion = options.exclusion ?? null
  const requireAnchor = options.requireAnchor ?? true
  const fail = (reason, tier = null) => ({ token, pieces: null, tier, reason })
  if (typeof token !== "string" || token.length === 0) return fail("empty")
  if (token.length > MAX_TOKEN_LEN) return fail("too_long")
  if (token.length < MIN_TOKEN_LEN) return fail("too_short")
  if (!/^[A-Za-z]+$/.test(token)) return fail("non_alpha")
  const lower = token.toLowerCase()
  if (KNOWN_WHOLE.has(lower) || PROPER.has(lower)) return fail("known_proper")
  if (exclusion && exclusion.has(lower)) return fail("known_lexicon")
  if (SUFFIX_GUARD.test(token)) return fail("suffix_guard")

  let tier = null
  if (internalCaps(token) >= 2 && token !== token.toUpperCase()) tier = "camel"
  else if (token === lower) tier = "lower"
  else return fail("single_cap_or_all_caps")

  const L = token.length
  const dp = new Array(L + 1).fill(null)
  dp[L] = { count: 0, ways: 1, nextLen: 0 }
  for (let i = L - 1; i >= 0; i--) {
    let best = null
    for (let len = MIN_PIECE_LEN; len <= MAX_PIECE_LEN && i + len <= L; len++) {
      const rest = dp[i + len]
      if (!rest) continue
      if (!SEG_SET.has(lower.slice(i, i + len))) continue
      const cand = { count: rest.count + 1, ways: rest.ways, nextLen: len }
      if (!best || cand.count < best.count) best = cand
      else if (cand.count === best.count) best.ways = Math.min(2, best.ways + cand.ways)
    }
    dp[i] = best
  }
  if (!dp[0]) return fail("no_path", tier)
  if (dp[0].ways > 1) return fail("ambiguous", tier)
  if (dp[0].count < MIN_PIECES || dp[0].count > MAX_PIECES) return fail("piece_count", tier)

  const rawPieces = []
  for (let i = 0; i < L;) {
    const len = dp[i].nextLen
    rawPieces.push(token.slice(i, i + len))
    i += len
  }
  if (requireAnchor && !rawPieces.some((p) => ANCHOR_PIECES.has(p.toLowerCase()))) {
    return fail("no_anchor", tier)
  }
  const pieces = rawPieces.map((p) => PROPER.get(p.toLowerCase()) ?? p)
  return { token, pieces, tier, reason: "segmented" }
}

const WORD_RE = /[\p{L}\p{N}]+(?:[.\-][\p{L}\p{N}]+)*/gu

function backtickParityPrefix(text) {
  const prefix = new Int32Array(text.length + 1)
  for (let i = 0; i < text.length; i++) prefix[i + 1] = prefix[i] + (text[i] === "`" ? 1 : 0)
  return prefix
}

function isLocked(text, matchIndex, matchEnd, backtickPrefix) {
  if (backtickPrefix[matchIndex] % 2 === 1) return true
  if (text.slice(matchEnd, matchEnd + 3) === "://") return true
  const before = text.slice(0, matchIndex)
  const spanStart = Math.max(before.lastIndexOf(" "), before.lastIndexOf("\n"), before.lastIndexOf("\t"))
  if (before.slice(spanStart).includes("://")) return true
  return false
}

function onlySpaceBetween(text, aEnd, bStart) {
  return text.slice(aEnd, bStart) === " "
}

// Aturan frasa model, kelas bukti klip. Urutan whisper large vault hanya
// ditulis ulang menjadi Whisper Large V3 Turbo bila konteks sesudahnya
// memuat turbo (dengan atau tanpa angka 3 atau v3). Tanpa konteks turbo,
// bentuk tersegmentasi dibiarkan apa adanya. Aturan ini dinilai di laporan
// swarm6/03-segmenter.md dan belum layak naik tanpa konfirmasi ejaan kanonik.
function applyPhraseRules(text, phraseFires) {
  const matches = [...text.matchAll(WORD_RE)]
  const lowers = matches.map((m) => m[0].toLowerCase())
  const replacements = []
  for (let i = 0; i + 2 < matches.length; i++) {
    if (lowers[i] !== "whisper" || lowers[i + 1] !== "large" || lowers[i + 2] !== "vault") continue
    if (!onlySpaceBetween(text, matches[i].index + matches[i][0].length, matches[i + 1].index)) continue
    if (!onlySpaceBetween(text, matches[i + 1].index + matches[i + 1][0].length, matches[i + 2].index)) continue
    let consumed = 0
    const n1 = lowers[i + 3]
    const n2 = lowers[i + 4]
    if ((n1 === "3" || n1 === "v3") && n2 === "turbo" && onlySpaceBetween(text, matches[i + 2].index + matches[i + 2][0].length, matches[i + 3].index) && onlySpaceBetween(text, matches[i + 3].index + matches[i + 3][0].length, matches[i + 4].index)) consumed = 2
    else if (n1 === "turbo" && onlySpaceBetween(text, matches[i + 2].index + matches[i + 2][0].length, matches[i + 3].index)) consumed = 1
    if (!consumed) continue
    const start = matches[i].index
    const end = matches[i + 3 + consumed - 1].index + matches[i + 3 + consumed - 1][0].length
    replacements.push({ start, end, text: "Whisper Large V3 Turbo", from: text.slice(start, end) })
    i += 2 + consumed
  }
  if (!replacements.length) return text
  let rebuilt = ""
  let cursor = 0
  for (const r of replacements) {
    phraseFires.push({ from: r.from, to: r.text })
    rebuilt += text.slice(cursor, r.start) + r.text
    cursor = r.end
  }
  return rebuilt + text.slice(cursor)
}


function applySegmentationPass(text) {
  const backtickPrefix = backtickParityPrefix(text)
  let out = text.replace(WORD_RE, (word, ...rest) => {
    const offset = rest[rest.length - 2]
    if (word.length < MIN_TOKEN_LEN || word.length > MAX_TOKEN_LEN) return word
    if (isLocked(text, offset, offset + word.length, backtickPrefix)) return word
    const r = segmentWord(word, {})
    if (!r.pieces) return word
    return r.pieces.join(" ")
  })
  const phraseFires = []
  out = applyPhraseRules(out, phraseFires)
  return out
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
  out = applySegmentationPass(out)
  if (out.length > 48 * 1024) return text
  return out
}


export default defineHexConfig({
  transformations: {
    "deterministic-enhance": {
      name: "Deterministic enhance (bb)",
      description:
        "Casing nama produk, koreksi kapital terbatas, dedup pengulangan bicara, segmentasi token gabungan berjangkar, buang token aksara asing halusinasi, dan filler frasa terbatas. Deterministik lokal tanpa model. Gagal selalu mengembalikan teks asli lewat perilaku Hex.",
      transform: (text, context) => deterministicEnhance(text, context),
    },
  },
})
