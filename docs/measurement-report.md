# Measurement report

All numbers below were measured on a test machine (Hex 3.9.0, Whisper large-v3-turbo, language `id`) from `hex history`, `hex logs`, file transcription of three audit clips, and the transform test suite. Samples and limits are stated next to each number. Nothing here is a population estimate.

## Quality: the same three clips, before and after the pack

Word edits against fixed audit targets (70 words total), same model and same file path. The file path exercises vocabulary prompt bias and sound-alike correction only; replacements and the personal transform do not run on files.

| Definition | Before pack | After pack | Change |
| --- | --- | --- | --- |
| Strict (capitalization counts) | 18 edits (25.7%) | 8 edits (11.4%) | -55.6% |
| Case-insensitive | 11 edits | 6 edits | -45.5% |
| Clip 2 (English) strict | 6 edits | 0 edits | clean |

Remaining strict errors concentrate in clip 1: `nge-promp` (missing t, persists on the file path because replacements do not run there) and `WhisperLargeVault` (three words merged into one token). In live dictation the replacement layer fixes the first class; one recorded instance (`nge-prom` raw to `nge-prompt` final) proves it in vivo.

History rates per era are reported without percentage claims where the post-change era has no opportunities to err. Post-transform history at measurement time was 13 entries and 380 words, with exactly one filler phrase (`gitu loh`) present in raw text and removed in final text. Mechanism proven, rate not measurable yet.

## Latency: where the seconds actually were

From Hex's own processing observations:

| Era | Processing latency | Turnaround (transcribing to pasted) |
| --- | --- | --- |
| Model rewrite, HY4 Flash (n=3) | 1,644 / 10,449 / 28,281 ms | median 13.42 s |
| Model rewrite, DeepSeek free (n=7, all quota-failed) | 313 to 375 ms fallback | median 2.01 s |
| Deterministic era, rewrite off (n=22) | no processing step | median 1.13 s, minimum observed 1.05 s |
| Deterministic transform alone (n=13 logged) | 0 to 5 ms | included above |

Conclusions that follow:

- Removing model rewrite cut median turnaround by 91.6% against the rewrite era. That is the largest latency win available anywhere in this system.
- A further 50% cut of the current 1.13 s median is below the observed floor (1.05 s minimum, 21 ms bare CLI spawn). It would require separating model load from decode time, which available logs do not split.
- File transcription medians on the same clips: Whisper 1.16 to 1.17 s on Indonesian clips, Qwen3-ASR 0.6B 0.77 to 0.82 s, Parakeet en 0.71 s on the English clip. Qwen was faster but measurably worse on mixed Indonesian-English clips (for example `nge-prompt` degraded to `nep rump`), so it was not adopted.
- Transform cost: 0.015 ms median per typical dictation and 9 to 17 ms on a synthetic 49 KiB text (Node proxy, not QuickJS). The QuickJS budget is 1000 ms.

## Prompt budget simulation

Replicating Hex's `prompt_terms` algorithm exactly (verified against its own source tests):

- Simulation on a 68-term shared list: 57 terms fit in 496 of 500 characters, and the cut tail included several high-frequency names.
- With the mode list merged first: 58 fit, and every priority term was inside the budget, including the most frequent cut term (Google). Newly cut terms were names with zero occurrences in the test history.

Cut terms are not dead: sounds-like corrections and sound-alike still apply after transcription. They only lose Whisper prompt priming.

## Simulated dictation path after the segmentation pass

Applying the live replacements and the deterministic transform offline to fresh `hex transcribe` output for the same three clips (this simulates the dictation path; the file path itself never runs those layers):

| Definition | File path only | With replacements + transform | Remaining errors |
| --- | --- | --- | --- |
| Strict | 8 edits (88.6% correct) | 6 edits (91.4%) | Canonical casing on `Large V3 Turbo` and `Vocabulary`, plus one deliberate split-name example in the clip 3 target |
| Case-insensitive | 6 edits (91.4%) | 2 edits (97.1%) | Only the deliberate split-name example in clip 3 |

The segmentation pass (anchored dynamic-programming split of unknown 12 to 32 character tokens into 3 to 4 dictionary pieces, with a closed suffix guard) fixed the merged token `WhisperLargeVault` on clip 1 and produced zero false splits across 678 history entries and 71 frozen negative lines. Typical-dictation cost measured 0.012 to 0.022 ms extra per call in a Node proxy.

Ceiling analysis on 678 real dictation entries (24,653 final-text words): 163 firm error units remain visible (0.66 per 100 words). Perfect deterministic fixing of every text-recoverable class would leave 37 units (0.15 per 100 words, a 99.85% visible-word ceiling on that history). That ceiling counts only errors visible in text; plausible substitutions and dropped words leave no signal, so it is an upper bound on visible accuracy, not a promise. On the strict clip metric, 99% would require zero edits in 70 words, which casing conventions alone prevent.

## What was measured and rejected

- Model rewrite through OpenCode (two models, live calls): improved structure on long prompts, preserved meaning on tested samples, but cost 5.9 to 32.1 seconds via CLI and 1.6 to 28.3 seconds in Hex logs, with free-tier quota exhausted during testing. Removed by user decision.
- Aho-Corasick multi-pattern matching: correct asymptotics, irrelevant at 9 patterns and hundreds of characters.
- BK-tree runtime fuzzy matching: dangerous for short Indonesian words (`api`, `data`, `kata` collisions). Retained only as an offline curation idea, never runtime.
- MSWC Indonesian word list (1,142 words, 37,551 clips) filtered against dictation history: most list words were already heard correctly; remaining candidates were overwhelmingly legitimate colloquial forms (`gitu`, `bener`, `pake`, `dapet`). Zero additions resulted. Method and sources are in docs/lexicons.md.
- CMUdict-based sounds-like generation: three candidates surfaced (`gagal`, `rest`, `anomali`) and all three were rejected on context review because each is a real word in its own right. One candidate (`taterial` for `tutorial`) was already covered.
