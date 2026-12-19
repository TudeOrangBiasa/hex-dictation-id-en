#!/usr/bin/env python3
"""Install the deterministic Hex dictation tuning from this repo.

Dry-run by default: prints every change it would make and writes nothing.
Pass --apply to write. Everything is local: no network, no API keys, no
model rewrite. Requires the `hex` binary (Hex 3.9+) on PATH.

What --apply does, in order:
1. Installs deterministic/hex.config.ts into ~/.config/hex (backing up any
   existing config first) and validates it with `hex commands check`.
2. Backs up current dictation_processing settings and vocabulary to
   backups/install-<timestamp>.json in this repo folder.
3. Adds/merges vocabulary/shared-terms.json into the shared Hex vocabulary.
4. Turns on labs.sound_alike_vocabulary and labs.tech_words, sets
   vocabulary_boost to strong.
5. Merges replacements from config/default-mode.json into the live
   default_mode, then installs the modes from config/modes.json
   (the BB vocabulary priority mode, preserving any other modes).
6. Verifies the final state and prints a summary.

It never enables post_processing in any mode.
"""
import argparse
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG_DIR = Path.home() / ".config" / "hex"
TRANSFORM_ID = "deterministic-enhance"


def run_hex(args, timeout=180):
    return subprocess.run(["hex"] + args, capture_output=True, text=True, timeout=timeout)


def get_setting(key):
    proc = run_hex(["settings", "get", key, "--json"])
    if proc.returncode != 0:
        raise RuntimeError(f"hex settings get {key} failed: {proc.stderr.strip()[:200]}")
    return json.loads(proc.stdout)["settings"][0]["value"]


def set_setting(key, value):
    if isinstance(value, bool):
        value = "on" if value else "off"
    return run_hex(["settings", "set", key, str(value)])


def get_vocab():
    proc = run_hex(["vocabulary", "list", "--json"])
    if proc.returncode != 0:
        raise RuntimeError(f"hex vocabulary list failed: {proc.stderr.strip()[:200]}")
    return json.loads(proc.stdout).get("entries", [])


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Dry-run by default. Pass --apply to write to Hex.")
    parser.add_argument("--apply", action="store_true", help="Actually write changes to Hex.")
    args = parser.parse_args(argv)
    apply_mode = args.apply
    print(f"Mode: {'APPLY' if apply_mode else 'DRY-RUN'}")
    print("This installer never enables model rewrite (post_processing).")

    if shutil.which("hex") is None:
        print("ERROR: `hex` binary not found on PATH. Install Hex first (https://anoma.ly/hex/).", file=sys.stderr)
        return 2

    shared_terms = load_json(HERE / "vocabulary" / "shared-terms.json")
    expected_default = load_json(HERE / "config" / "default-mode.json")
    expected_modes = load_json(HERE / "config" / "modes.json")
    transform_source = HERE / "deterministic" / "hex.config.ts"

    current_vocab = get_vocab()
    by_lower = {e["term"].lower(): e for e in current_vocab}
    current_default = get_setting("dictation_processing.default_mode")
    current_modes = get_setting("dictation_processing.modes")

    # Plan: vocabulary merges
    vocab_plan = []
    for item in shared_terms:
        term = item["term"]
        wanted = [s.lower() for s in item.get("sounds_like", [])]
        existing = by_lower.get(term.lower())
        if existing is None:
            vocab_plan.append(("add", term, item.get("sounds_like", [])))
        else:
            have = {s.lower() for s in existing.get("sounds_like", [])}
            missing = [s for s in item.get("sounds_like", []) if s.lower() not in have]
            if missing:
                vocab_plan.append(("merge", term, missing))
            else:
                vocab_plan.append(("skip", term, []))
    n_vocab = sum(1 for a, _, _ in vocab_plan if a != "skip")
    print(f"\nVocabulary: {len(current_vocab)} terms now, {n_vocab} to add/merge from shared-terms.json ({len(shared_terms)} total)")

    # Plan: replacements merge
    existing_repl = {(r.get("matched_phrase"), r.get("output")) for r in (current_default.get("replacements") or [])}
    new_repl = [r for r in (expected_default.get("replacements") or [])
                if (r.get("matched_phrase"), r.get("output")) not in existing_repl]
    print(f"Replacements: {len(new_repl)} new to merge into default_mode")

    # Plan: modes
    managed_names = {m.get("name", "").lower() for m in expected_modes}
    preserved = [m for m in current_modes if m.get("name", "").lower() not in managed_names]
    final_modes = preserved + expected_modes
    print(f"Modes: preserving {len(preserved)} existing, installing {[m.get('name') for m in expected_modes]}")
    for m in expected_modes:
        pp = m.get("post_processing", {})
        print(f"  mode {m.get('name')!r} apps={m.get('applications')} post_processing.enabled={pp.get('enabled')} transformations={m.get('transformations')}")
        if pp.get("enabled"):
            print("ERROR: bundled mode enables post_processing. Refusing to install a rewrite experiment.", file=sys.stderr)
            return 2

    # Plan: transform config
    target_config = CONFIG_DIR / "hex.config.ts"
    transform_needed = True
    if target_config.exists() and TRANSFORM_ID in target_config.read_text(encoding="utf-8", errors="ignore"):
        if target_config.read_bytes() == transform_source.read_bytes():
            transform_needed = False
    print(f"Transform {TRANSFORM_ID}: {'will install' if transform_needed else 'already installed and identical'} -> {target_config}")

    print("Labs: labs.sound_alike_vocabulary=on, labs.tech_words=on, vocabulary_boost=strong")

    if not apply_mode:
        check = run_hex(["commands", "check"])
        print(f"\nhex commands check (read-only): exit {check.returncode} {(check.stdout or check.stderr).strip()[:200]}")
        print("Dry-run only. Re-run with --apply to write these changes.")
        return 0

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_dir = HERE / "backups"
    backup_dir.mkdir(exist_ok=True)
    backup_path = backup_dir / f"install-{stamp}.json"
    backup_path.write_text(json.dumps({
        "dictation_processing.default_mode": current_default,
        "dictation_processing.modes": current_modes,
        "vocabulary": current_vocab,
    }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nBackup written: {backup_path}")

    failed = 0

    # 1. Transform first, so modes never reference an unregistered transform.
    if transform_needed:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        if not target_config.exists():
            init = run_hex(["commands", "init"])
            print(f"hex commands init exit {init.returncode}")
        if target_config.exists():
            backup_cfg = CONFIG_DIR / "hex.config.pre-install-backup.ts"
            shutil.copy2(target_config, backup_cfg)
            print(f"Existing config backed up to {backup_cfg}")
        shutil.copy2(transform_source, target_config)
        check = run_hex(["commands", "check"])
        print(f"hex commands check exit {check.returncode}: {(check.stdout or check.stderr).strip()[:200]}")
        if check.returncode != 0:
            print("ERROR: transform config failed Hex validation. Aborting before settings writes.", file=sys.stderr)
            return 1

    # 2. Vocabulary.
    for action, term, sounds in vocab_plan:
        if action == "skip":
            continue
        cmd = ["vocabulary", "add", term]
        if sounds:
            cmd += ["--sounds-like", ",".join(sounds)]
        proc = run_hex(cmd)
        ok = proc.returncode == 0
        failed += 0 if ok else 1
        print(f"[vocab {action} {term}] exit {proc.returncode}")

    # 3. Labs and boost.
    for key, value in [
        ("labs.sound_alike_vocabulary", True),
        ("labs.tech_words", True),
        ("vocabulary_boost", "strong"),
    ]:
        proc = set_setting(key, value)
        print(f"[settings {key}] exit {proc.returncode}")
        failed += proc.returncode != 0

    # 4. Replacements merge into live default_mode.
    if new_repl:
        merged = dict(current_default)
        merged["replacements"] = list(current_default.get("replacements") or []) + new_repl
        proc = set_setting("dictation_processing.default_mode", json.dumps(merged))
        print(f"[settings default_mode replacements] exit {proc.returncode}")
        failed += proc.returncode != 0

    # 5. Modes.
    proc = run_hex(["settings", "set", "dictation_processing.modes", json.dumps(final_modes)])
    print(f"[settings modes] exit {proc.returncode}")
    failed += proc.returncode != 0

    # 6. Verify.
    print("\nVerification:")
    check = run_hex(["commands", "check"])
    print(f"  hex commands check: exit {check.returncode} {(check.stdout or check.stderr).strip()[:160]}")
    failed += check.returncode != 0
    modes_now = get_setting("dictation_processing.modes")
    for m in modes_now:
        print(f"  mode {m.get('name')!r}: transformations={m.get('transformations')} post_processing.enabled={m.get('post_processing', {}).get('enabled')}")
        if TRANSFORM_ID in (m.get("transformations") or []) and m.get("post_processing", {}).get("enabled"):
            print("  ERROR: transform mode must not enable post_processing", file=sys.stderr)
            failed += 1
    vocab_now = get_vocab()
    print(f"  vocabulary terms now: {len(vocab_now)}")
    default_now = get_setting("dictation_processing.default_mode")
    print(f"  global replacements: {len(default_now.get('replacements') or [])}, global post_processing.enabled={default_now.get('post_processing', {}).get('enabled')}")
    print(f"Done. Failures: {failed}. Backup: {backup_path}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
