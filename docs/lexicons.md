# Pronunciation lexicons used for curation

This pack's sounds-like spellings come from observed dictation errors first. Lexicons are offline curation aids only; nothing here runs at dictation time.

## English: CMUdict

- Source: Carnegie Mellon University, <https://github.com/cmusphinx/cmudict>, file `cmudict.dict`, version 0.7b.
- Contents: over 134,000 North American English words mapped to ARPAbet phonemes. 39 phonemes: 15 vowels with stress digits and 24 consonants.
- License: BSD 2-clause, unrestricted for research and commercial use with attribution requested.
- Use in this project: an offline curator simulates Indonesian-accented pronunciations (a documented phoneme-to-spelling table, up to two phoneme deviations) and only surfaces candidates that actually occur as tokens in the user's dictation history. One candidate validated this way (`taterial` for `tutorial`) was already in the vocabulary. Three others (`gagal`, `rest`, `anomali`) were rejected on context review because each is a real word.
- Not redistributed in this repo. Download it from the source above if you want to rerun curation.

## Indonesian: MFA dictionary (CC0)

- Source: Montreal Forced Aligner `indonesian_cv.dict` v2.0.0, <https://github.com/MontrealCorpusTools/mfa-models/releases/tag/dictionary-indonesian_cv-v2.0.0>.
- Contents: 16,399 lines, 14,927 unique lowercase words, phonemes space-separated.
- License: CC0 per the model page. This is the cleanest-license Indonesian pronunciation dictionary verified.
- Related verified sources: `ipa-dict` Malay/Indonesian `ma.txt` (28,215 lines, MIT) and Bookbot `lexicon_id.tsv` (27,578 lines, Apache-2.0, derived from ipa-dict, so not an independent source). TITML-IDN, the classic Indonesian speech corpus, is gated behind an institutional application form and research-only terms, and has no public standalone lexicon file.
- Use in this project: validity check. History tokens that are real Indonesian words (including in MFA) are never treated as mishearings.

## MSWC Indonesian word list (frequency evidence)

- Source: MLCommons Multilingual Spoken Words Corpus, metadata at <https://mswc.mlcommons-storage.org/metadata.json.gz> (103 MB, CC BY 4.0). The Google Cloud mirror redirect requires sign-in; the MLCommons mirror works anonymously.
- Indonesian subset verified: 1,142 unique words, 37,551 one-second clips, about 10.4 hours. Top words: `saya` 2,150 clips, `tidak` 925, `yang` 843.
- Use in this project: frequency prior for Indonesian candidates. Filtered against 654 history entries, 412 MSWC words already appear correctly in dictation. The remaining candidates were legitimate colloquial forms (`gitu`, `bener`, `pake`, `dapet`, `segitu`), so zero additions resulted. The word list is retained as a candidate pool, not installed as vocabulary.

## Scope

This pack covers Indonesian and English only. Regional-language resources for other Indonesian languages are out of scope, so they are not inventoried here. If you dictate in another regional language, the same curation method applies: start from errors actually observed in your own dictation history, validate candidate spellings against a word list for that language, and only then add sounds-like entries.

## On the "Google open-sourced Transcribe" claim

Verified against primary sources in December 2026: Google released Gemini Transcribe 1 and Live 1 as hosted APIs only. Blog text contains zero occurrences of "open weights"; its two occurrences of "open source" refer to a partner's quoted benchmark. No model weights, no vocabulary file, and no new dataset were released by Google for Transcribe. The open-weights transcription models that week were Cohere Transcribe 2 and 2 Nano (Apache 2.0, 14 languages without Indonesian). `custom_vocabulary` in the Gemini API is a parameter the caller fills, up to 1,000 terms per request, which is how this pack's term lists would be used with a Gemini backend.
