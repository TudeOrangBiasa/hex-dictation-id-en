import { deterministicEnhance } from "./deterministic.mjs"

const BB = { application: "bb" }
const cases = [
  // P1 kelas A
  ["tolong cek github sama opencode sekarang", "tolong cek GitHub sama OpenCode sekarang"],
  ["commit ke gitlab lewat vscode", "commit ke GitLab lewat VS Code"],
  ["dia pakai whisper large v3 turbo", "dia pakai Whisper large v3 turbo"],
  // P2 kelas B kapital bersyarat
  ["terus Rush sama Rusty itu", "terus Rust sama Rust itu"],
  ["ini Rush bukan rush hour", "ini Rust bukan rush hour"],
  ["with Clod lalu code", "with Claude lalu code"],
  // P3 tanda baca mekanis
  ["halo , apa kabar  besok ..", "halo, apa kabar besok."],
  ["tunggu... sebentar,, ya", "tunggu... sebentar, ya"],
  // P4 dedup run 3+ dan n-gram
  ["aku aku aku mau update", "aku mau update"],
  ["mau buka mau buka folder itu", "mau buka folder itu"],
  // P5 run 2 kata fungsi saja
  ["yang yang kemarin dibahas", "yang kemarin dibahas"],
  // P6 filler frasa dan hesitation
  ["update vocabulary-nya gitu loh.", "update vocabulary-nya."],
  ["ehm, besok kita bahas", "Besok kita bahas"],
  // Negatif wajib tidak berubah
  ["pelan-pelan saja hati-hati ya", "pelan-pelan saja hati-hati ya"],
  ["api unggun menyala pagi ini", "api unggun menyala pagi ini"],
  ["kayak rumah besar itu", "kayak rumah besar itu"],
  ["si anu datang ke sini", "si anu datang ke sini"],
  ["tidak tidak bisa begitu", "tidak tidak bisa begitu"],
  ["bisa bisa saja terjadi", "bisa bisa saja terjadi"],
  ["taruh di `github` dalam kode", "taruh di `github` dalam kode"],
  ["url https://github.com/foo dibuka", "url https://github.com/foo dibuka"],
  ["Rush adalah band rock lama", "Rush adalah band rock lama"],
  // P7 aksara asing halusinasi Whisper dibuang utuh, isi backtick aman
  ["besok bahas 교fer sama pharmacies ya", "besok bahas sama pharmacies ya"],
  ["kode `中文test` tetap utuh", "kode `中文test` tetap utuh"],
  // Regresi worker02: titik ekstensi tidak dirapatkan, run berkoma tetap didedup
  ["file dengan .dmg dibuka", "file dengan .dmg dibuka"],
  ["di .myid-nya disimpan", "di .myid-nya disimpan"],
  ["Enggak, enggak, enggak, itu salah", "Enggak, itu salah"],
  // Kelas A casing diperluas swarm6: nama produk umum, windows dan react tetap kata biasa
  ["pakai google apache docker kubernetes sekarang", "pakai Google Apache Docker Kubernetes sekarang"],
  ["python typescript javascript nodejs flutter kotlin sekarang", "Python TypeScript JavaScript Node.js Flutter Kotlin sekarang"],
  ["buka windows itu lalu react", "buka windows itu lalu react"],
  // Segmentasi token gabungan berjangkar dengan konteks turbo
  ["model WhisperLargeVault 3 Turbo itu", "model Whisper Large V3 Turbo itu"],
  ["kata bagaimana sesudahnya daripada itu", "kata bagaimana sesudahnya daripada itu"],
  ["taruh `WhisperLargeVault` di kode", "taruh `WhisperLargeVault` di kode"],
]

let pass = 0
let fail = 0
for (const [input, expected] of cases) {
  const got = deterministicEnhance(input, BB)
  const ok = got === expected
  if (ok) pass++
  else fail++
  console.log(`${ok ? "PASS" : "FAIL"} | in=${JSON.stringify(input)} | got=${JSON.stringify(got)}${ok ? "" : ` | expected=${JSON.stringify(expected)}`}`)
}

// WhatsApp guard: teks dikembalikan apa adanya.
const waIn = "tolong cek github sekarang gitu loh"
const waOut = deterministicEnhance(waIn, { application: "WhatsApp" })
console.log(`${waOut === waIn ? "PASS" : "FAIL"} | whatsapp guard | got=${JSON.stringify(waOut)}`)
waOut === waIn ? pass++ : fail++

// Benchmark node sebagai proxy, bukan pengukuran QuickJS.
const unit = "tolong cek github sama opencode sekarang gitu loh lalu update vocabulary-nya. "
const big = unit.repeat(Math.ceil((48 * 1024) / unit.length))
const t0 = performance.now()
const bigOut = deterministicEnhance(big, BB)
const dt = performance.now() - t0
console.log(`BENCH node proxy: input=${big.length} chars output=${bigOut.length} chars waktu=${dt.toFixed(2)} ms`)
console.log(`RINGKASAN pass=${pass} fail=${fail}`)
process.exit(fail ? 1 : 0)
