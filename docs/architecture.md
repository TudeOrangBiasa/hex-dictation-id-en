# Architecture: deterministic layers only

Hex turns a recording into pasted text through ordered layers. This pack tunes every layer that does not need a model, and deliberately leaves the model rewrite layer off. Notation: `n` characters of transcript, `W` words, `T` vocabulary terms, `S` sounds-like spellings, `R` replacements, `L` word length, `M` raw matches.

## Layer map with complexity

| Layer | Algorithm (proven from Hex source) | Worst-case | Practice at dictation scale |
| --- | --- | --- | --- |
| Vocabulary prompt to Whisper/Qwen | Terms joined, hard cut at 500 characters, tail dropped. Sounds-like never enters the prompt | O(total term chars), capped 500 | About 57 of 68 shared terms fit. Order is policy: frequency and fragility first |
| Sounds-like exact correction | One replacement set per run, case-insensitive literal regex per spelling, term protection wins longest-match | O((S+T) * n + M^2), regexes recompiled per run | S=26-ish spellings on hundreds of characters: trivial |
| Sound-alike lab | Compound spans of 2 to 3 words first, then names. SoundKey prefilter for English phonetics; for `id` only exact letters and 1-edit compounds survive | O(W * T * L^2) worst-case, DP edit distance O(L^2) per surviving pair | Term objects rebuilt per text, segment, and timed word: constant-factor waste, milliseconds at human scale |
| Replacements (global, then mode) | One compiled literal regex per rule, all candidates collected, longest match wins, output not rescanned within a set | O(R * n + M log M + M log M); no count cap in the layer | R=9 on hundreds of characters: thousands of scanned positions |
| Built-in labs (tech words, filler, cleanup) | Token passes over constant lists, but gated to English in source | O(n) when active | No-op for Indonesian dictation. Not a cost, not a benefit |
| Personal transform (this pack) | One tokenization, linear passes: punctuation mechanics, class-A casing map, capital-gated class-B correction, run and n-gram dedup, limited filler removal, foreign-script token removal, anchored DP segmentation of merged tokens (12 to 32 chars, 3 to 4 dictionary pieces, product anchor required) | O(n + W * G * L) with G <= 4 for n-gram spans, plus O(L * K) per segmentation candidate with K=9 piece lengths | 0.015 ms typical dictation and ~9 to 34 ms at the 48 KiB cap (Node proxy). Budget is 1000 ms in QuickJS |
| Model rewrite (excluded) | One API generation per dictation through OpenCode | Network round trip plus generation | Removed on purpose: median 10,449 ms processing in local logs |

## The 500-character prompt budget is the main quality constraint

Simulation replicating Hex's `prompt_terms` exactly:

- Simulation on a 68-term shared list: 57 terms fit in 496 of 500 characters, and the cut tail included several high-frequency names. A long shared list silently loses its tail.
- Merged with the mode list first: 58 fit, and every mode priority term was inside the budget, including the most frequent cut term (Google). Terms pushed out were mostly names with zero occurrences in the test history.
- Screen vocabulary terms are appended after saved terms, so at current list sizes they effectively never reach a Whisper prompt. They only help once the saved list shrinks, or on Parakeet-class engines with a 128-term bias cap instead of a character budget.

Policy consequence: the shared list is a priority queue, not an archive. High-frequency and phonetically fragile terms belong at the front or in the mode list. Zero-occurrence terms with no sounds-like rescue belong at the tail. Deletion is left to the list owner; this pack only reorders via the mode.

## What the personal transform adds that replacements cannot

Replacements are context-free and case-insensitive. Three useful rules need context, so they live in the transform:

1. Capitalization-gated correction: `Rush` and `Rusty` become `Rust` only when capitalized mid-sentence; lowercase `rush hour` is untouched.
2. Repetition compression: runs of 3+ identical tokens, adjacent repeated n-grams of 2 to 4 words, and exact pairs from a closed function-word list. Hyphenated reduplication such as `pelan-pelan` is safe because tokenization never splits hyphens.
3. Foreign-script hallucination removal: tokens containing CJK, Hangul, Kana, or Cyrillic characters are dropped unless inside backticks. In the test history this affected only a handful of entries, all Whisper hallucinations on unclear English segments, never intentional foreign dictation.

Comma restoration is intentionally absent. The transform receives finished text without prosody; choosing a clause structure deterministically means guessing. Mechanical spacing around existing punctuation is the safe subset.

## Fork-only optimizations, sized honestly

Two source-level wastes exist: sounds-like regexes are recompiled per run (99 small regexes at reference scale) and sound-alike rebuilds every Term object for the full text, each segment, and each timed word. Combined estimate from the audit: single-digit to low-double-digit milliseconds per long dictation, under about 1 percent of clip turnaround. Neither justifies a fork. The config-only levers above are where the measured quality gains are.
