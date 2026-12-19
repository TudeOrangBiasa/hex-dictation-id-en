# AGENTS.md: install this pack for a user

You are an agent installing a deterministic Hex dictation tuning pack on the user's Mac. Follow this file exactly. The user almost certainly will not read the repo themselves; your job is to install, verify, and report evidence.

## Hard rules

1. Never enable model rewrite. No `post_processing.enabled=true` in any mode, ever. It was measured at 1.6 to 28.3 seconds per dictation and deliberately removed.
2. Never edit `~/Library/Application Support/hex/settings.json` directly while Hex is running. Use `hex settings set` / `hex settings get` only.
3. Never print or copy any API key. This pack needs no keys and no network.
4. Always dry-run first (`python3 install.py` with no flags), show the plan summary to the user, then apply only after the user confirms or has asked you to proceed autonomously.
5. The installer backs up before writing. If any verification step fails, stop and report; do not improvise settings changes.

## Prerequisites (verify, do not assume)

```bash
hex --version                 # expect 3.9.0 or newer
hex status --json             # Hex running, model name recorded
hex model list --json         # note which speech models are installed
```

If `hex` is missing, stop and tell the user to install Hex from https://anoma.ly/hex/ first.

## Install procedure

From the repo root:

```bash
python3 install.py                     # dry-run plan
python3 install.py --apply             # writes, backs up first
node deterministic/test-deterministic.mjs   # expect 34 pass, 0 fail
```

What --apply does, in order: installs `deterministic/hex.config.ts` to `~/.config/hex/` (backing up any existing config to `hex.config.pre-install-backup.ts`), validates with `hex commands check`, backs up settings and vocabulary to `backups/install-<timestamp>.json`, merges `vocabulary/shared-terms.json`, enables `labs.sound_alike_vocabulary` and `labs.tech_words`, sets `vocabulary_boost` to `strong`, merges replacements into `dictation_processing.default_mode`, installs the `BB vocabulary priority` mode from `config/modes.json`, then verifies.

App name: the bundled mode targets application `bb`. If the user's agent app is different, check `hex history --since 30d --json --limit 5` for the app value they dictate into, update `config/modes.json` applications before applying, and tell the user you changed it.

## Verification checklist (all must pass before you report success)

```bash
hex commands check
# expect: .../hex.config.ts: 1 transformation

hex settings get dictation_processing.modes --json
# expect: BB vocabulary priority mode with transformations ["deterministic-enhance"]
#         and post_processing.enabled = false

hex settings get dictation_processing.default_mode --json
# expect: post_processing.enabled = false, replacements contains nge-prom -> nge-prompt

hex vocabulary list --json
# expect: terms include GitHub, Google, Tutorial (sounds-like taterial), DeepSeek
```

Then ask the user for one live test dictation into their agent app, ideally containing a lowercase product name and a repeated word, for example: "tolong cek github sama opencode sekarang sekarang gitu loh". Expected paste: GitHub and OpenCode capitalized, repetition collapsed, "gitu loh" removed. After they send it, confirm via `hex logs` that a processing observation exists for that dictation without a fallback reason.

## Rollback

Backups live in `backups/install-<timestamp>.json` (settings + vocabulary snapshot) and `~/.config/hex/hex.config.pre-install-backup.ts`.

```bash
python3 - <<'PY'
import json, subprocess, pathlib
backup = json.loads(sorted(pathlib.Path("backups").glob("install-*.json"))[-1].read_text())
for key in ("dictation_processing.default_mode", "dictation_processing.modes"):
    subprocess.run(["hex", "settings", "set", key, json.dumps(backup[key])], check=True)
print("restored")
PY
```

Restore the config backup if the transform itself must go: `cp ~/.config/hex/hex.config.pre-install-backup.ts ~/.config/hex/hex.config.ts` then `hex commands check`.

## Troubleshooting

- `hex commands check` fails: your edit broke the config. Restore the stack: the tested logic lives in `deterministic/deterministic.mjs`; `hex.config.ts` must stay byte-equivalent in logic. Re-copy from the repo and re-check before touching settings.
- Transform registered but text unchanged: mode transformations must contain `deterministic-enhance` for the foreground app. Check with `hex settings get dictation_processing.modes`. Also confirm the dictation app name matches the mode's applications list exactly as Hex records it in history.
- A term you expected is missing from results: the Whisper prompt budget is 500 characters. Terms past the cut get no prompt priming (sounds-like corrections still apply). Move the term into the mode vocabulary in `config/modes.json` (front of merged order) instead of adding more shared terms. Rationale: docs/architecture.md.
- Latency complaints: do not re-enable rewrite. Check `hex logs` processing latency_ms first. Deterministic transform should be 0 to 5 ms; seconds of latency mean a model path got enabled somewhere.
- Vocabulary CSV: `vocabulary/shared-terms.csv` is this repo's installer-friendly format (term, pipe-joined sounds-like). The installer reads the JSON. Do not claim CSV is Hex's native import format.

## File map

| Path | Purpose |
| --- | --- |
| `install.py` | The only supported installer. Dry-run by default. |
| `config/default-mode.json` | Global mode: 9 replacements, rewrite off. |
| `config/modes.json` | BB vocabulary priority mode: 22 priority terms, transform on, rewrite off. |
| `vocabulary/shared-terms.json` | 65 shared starter terms with sounds-like spellings. Personal terms from the reference installation are not shipped; add your own on your machine. |
| `deterministic/deterministic.mjs` | Tested transform logic (source of truth). |
| `deterministic/hex.config.ts` | Same logic packaged for Hex QuickJS. Generated from the mjs; keep in sync. |
| `deterministic/test-deterministic.mjs` | 34 cases including negatives that must not change. |
| `docs/architecture.md` | Pipeline layers, Big-O, prompt budget policy. |
| `docs/measurement-report.md` | Before/after quality and latency numbers, with limits. |
| `docs/lexicons.md` | CMUdict, Indonesian lexicons, MSWC findings. |
