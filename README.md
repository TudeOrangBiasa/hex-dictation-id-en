# Hex Dictation, tuned for Indonesian + English

You dictate to coding agents. Your sentences mix Indonesian and English in one breath. Hex hears Indonesian well, but English names come back mangled: `OpenCode` becomes "open code", `tutorial` becomes "taterial", `DeepSeek` becomes "Deep Seek", and the occasional fragment arrives in the wrong script entirely.

This repo is a deterministic tuning pack for [Hex](https://anoma.ly/hex/) dictation. No cloud model sits between your voice and the paste. Everything here runs on your Mac, in milliseconds, and can be removed with one restore command.

## Ringkasan Bahasa Indonesia

Repo ini mengatur dictation Hex khusus buat campuran Indonesia dan English yang kamu pakai tiap hari buat ngeprompt ke coding agent. Masalah utamanya bukan Bahasa Indonesia yang sehat, melainkan kata English yang kepeleset: `OpenCode` jadi "open code", `tutorial` jadi "taterial", `DeepSeek` jadi "Deep Seek", ditambah sesekali aksara asing nyelip dari halusinasi Whisper.

Isinya empat lapis yang semuanya lokal dan instan tanpa model AI: vocabulary 68 term yang diurutkan berdasarkan frekuensi dictation nyata supaya lolos potongan prompt Whisper 500 karakter, sounds-like hanya untuk salah dengar yang benar-benar pernah terjadi di history, sembilan replacements tetap seperti `ngeprom` menjadi `nge-prompt`, dan satu transform deterministik buat casing nama produk, dedup pengulangan ngomong, buang filler terbatas seperti "gitu loh", dan buang token aksara asing. WhatsApp sengaja dikecualikan dari transform.

Rewrite model dengan sengaja tidak dipakai. Sudah diukur: biayanya 1,6 sampai 28,3 detik per dictation dan filler tetap banyak yang lolos, jadi eksperimen itu dibuang. Hasil ukur lengkap ada di bagian Measured results di bawah dan di docs/measurement-report.md. Kalau kamu mau pasang, kasih file AGENTS.md ke agent kamu dan biar dia yang menjalankan install.py, semua perubahan dibackup dulu dan bisa di-rollback satu perintah.

## What you get

- **Vocabulary that survives the 500-character prompt budget.** Whisper only reads the first ~500 characters of the shared term list. This pack orders terms by measured frequency in real dictation history and lifts the fragile ones (Google, GitHub, DeepSeek, Tutorial) into a per-app priority mode for your agent app, so they actually reach the model.
- **Sounds-like corrections for proven mishearings.** Only spellings that really occurred in dictation history are included, for example `git hub` to `GitHub`, `taterial` to `Tutorial`, `qiwen` to `Qwen3 ASR`, `focabulari` to `Vocabulary`.
- **Nine deterministic replacements.** Fixed swaps such as `nge-prom` and `ngeprom` to `nge-prompt`, `open code` to `OpenCode`, and `deep seek` to `DeepSeek`. These run on every dictation, instantly.
- **A personal transform with the rules replacements cannot express.** Capitalization-gated corrections (`Rush` to `Rust` mid-sentence, but `rush hour` stays), run and phrase deduplication for spoken repetition, limited filler removal (`gitu loh`, standalone `ehm`), mechanical punctuation spacing, and removal of foreign-script hallucination tokens. WhatsApp dictation is explicitly excluded.

Deliberately not included: model rewrite of your text. We tested it (outsourced models through OpenCode post-processing). It cost 1.6 to 28.3 seconds per dictation and still preserved most filler. The experiment was removed. See [docs/measurement-report.md](docs/measurement-report.md).

## Measured results on the test machine

Same inputs, before and after the tuning, detailed in [docs/measurement-report.md](docs/measurement-report.md):

| Metric | Before | After | Change |
| --- | --- | --- | --- |
| Word errors on 3 benchmark clips (strict, 70 target words) | 18 errors (25.7%) | 8 errors (11.4%) | **-55.6%** |
| Simulated dictation path on the same clips (replacements + transform) | 8 errors strict / 6 case-insensitive | 6 strict / 2 case-insensitive | **91.4% strict, 97.1% case-insensitive correct** |
| Dictation turnaround, rewrite era vs deterministic era | median 13.42 s | median 1.13 s | **-91.6%** |
| Text processing step alone | 10,449 ms median (model rewrite) | 0 to 5 ms (deterministic transform) | milliseconds |
| Transform cost at the 48 KiB hard limit | n/a | ~9 to 17 ms (Node proxy) | budget is 1000 ms |

Turnaround cannot go much below ~1.1 s: that floor is model load and speech decode, not text processing. Anyone promising 50% more from text tweaks, let alone 100x, is measuring a different step.

## Requirements

- macOS with [Hex](https://anoma.ly/hex/) 3.9.0 installed and running at least once
- Whisper large-v3-turbo model installed in Hex (the setup this pack was measured on), language `id`
- Python 3 and Node 22+ for the installer self-test (installer itself is Python stdlib only; Node is only needed to run the transform test suite)

## Install

### With an agent

Point your coding agent at [AGENTS.md](AGENTS.md). It contains the exact procedure, safety rules, and verification checklist. Most people installing this today will use an agent, so that file is written to be executed, not skimmed.

### Manually

```bash
git clone https://github.com/TudeOrangBiasa/hex-dictation-id-en.git
cd hex-dictation-id
python3 install.py            # dry-run: prints every change, writes nothing
python3 install.py --apply    # writes, with a backup in backups/
node deterministic/test-deterministic.mjs   # optional: 28 transform tests
```

The installer will:

1. Install `deterministic/hex.config.ts` into `~/.config/hex/` (backing up your existing config first) and validate it with `hex commands check`.
2. Back up your current `dictation_processing` settings and vocabulary to `backups/install-<timestamp>.json`.
3. Merge `vocabulary/shared-terms.json` into your shared Hex vocabulary.
4. Enable sound-alike vocabulary and tech-words labs, set vocabulary boost to strong.
5. Merge the nine replacements into your global mode and install the `BB vocabulary priority` mode (vocabulary priority only, rewrite stays off).
6. Verify the final state and print it.

### Verify it worked

Dictate this sentence into your agent app:

> tolong cek github sama opencode sekarang sekarang gitu loh

Expected: `GitHub` and `OpenCode` capitalized, the repeated word collapsed, and `gitu loh` gone.

## Customize

- **Add a name:** `hex vocabulary add "YourTerm" --sounds-like "wrong,heard,forms"` and also add the term to `vocabulary/shared-terms.json` so a reinstall keeps it.
- **Add a fixed swap:** edit `config/default-mode.json` replacements in this repo, or use `hex settings set dictation_processing.default_mode '<json>'` directly on your machine. Keep replacements few and specific; each one is scanned on every dictation.
- **Add a transform rule:** edit both `deterministic/deterministic.mjs` and `deterministic/hex.config.ts` (keep them in sync, the config is generated from the mjs), add a case to `deterministic/test-deterministic.mjs`, run the tests, then copy the config again and run `./install.py --apply`.
- **Your own app instead of bb:** rename the `BB vocabulary priority` mode applications in `config/modes.json` to your agent app name as Hex reports it (check `hex history` app field).

## Uninstall / rollback

The installer backup in `backups/` holds your previous `dictation_processing` and vocabulary. Restore the two settings keys from it:

```bash
python3 - <<'PY'
import json, subprocess, pathlib
backup = json.loads(sorted(pathlib.Path("backups").glob("install-*.json"))[-1].read_text())
for key in ("dictation_processing.default_mode", "dictation_processing.modes"):
    subprocess.run(["hex", "settings", "set", key, json.dumps(backup[key])], check=True)
print("restored", key)
PY
```

Then remove the `deterministic-enhance` entry from your mode's transformations (or restore your backed-up `~/.config/hex/hex.config.ts` from `hex.config.pre-install-backup.ts`). Vocabulary terms added by the pack are harmless to keep; remove any with `hex vocabulary remove <term>` if you want them gone.

## Limitations, stated plainly

- The Whisper prompt budget is 500 characters and keeps only the head of the merged list. Priority ordering helps your most fragile terms; it cannot fit everything.
- Commas and clause structure cannot be restored deterministically. The transform fixes spacing around punctuation that already exists; inventing commas would require a language model, which this pack deliberately excludes.
- `tech_words`, `filler_words`, and the built-in cleanup are English-only in Hex and are no-ops for Indonesian dictation. The pack does not pretend otherwise.
- Scope is Indonesian and English only. Regional-language pronunciation resources are not bundled; the curation method in [docs/lexicons.md](docs/lexicons.md) generalizes if you dictate in another language.
- Model rewrite of dictation text was measured and removed. If you re-enable it manually, expect seconds of paste delay per dictation.

## Documentation map

- [AGENTS.md](AGENTS.md): install and verify procedure for autonomous agents
- [docs/architecture.md](docs/architecture.md): pipeline layers, Big-O per layer, prompt budget
- [docs/measurement-report.md](docs/measurement-report.md): before/after numbers and their limits
- [docs/lexicons.md](docs/lexicons.md): CMUdict, Indonesian lexicons, and MSWC word frequencies

## License

MIT for code and documentation in this repo. Referenced third-party data keeps its own license and is not redistributed here. Hex itself is by Anomaly; this is an independent tuning pack, not affiliated with Anomaly or Google.
