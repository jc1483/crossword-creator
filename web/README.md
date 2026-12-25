# Crossword generator web app

The whole construction pipeline in the browser: the C search tools compiled to WebAssembly, run in parallel
Web Workers (one per CPU core by default), with the Python drivers ported to JavaScript.

Open `index.html` directly (works from `file://`), or serve the folder (`python3 -m http.server`) and open it.

## What it does

1. **Layout search** - the annealing layout generator (`src/layout.c`, strategies S0E/S5E alternating) restarts many times in
   parallel; every snapshot is checked (incidental runs are real words, a word fills only one group, M0 impossibility filter,
   structure check), scored with layout score v2, and probed with a 10-second fill attempt (2s word-feasible start + 8s patac6).
2. **Refine best families** - generator restarts seeded from the best layouts of different families (words free to move/swap).
3. **Full fill attempt** - 10s start search + 30s black-square search on the top layouts.
4. **Black-square search + fill** - many short patac6 restarts from varied patterns (best and older ones, some at higher
   temperature) plus exact local repair (`lnsrepair` around a failing slot). Stops when a grid fills; the fill is verified
   (all words in the list, every letter crossed, 3+ letters, fill target met).

Each stage has its own toggle and time budget. Sessions save in the browser (localStorage) and can be copied/pasted as JSON.

## Files

- `index.html`, `js/app.js` - UI. `js/engine.js` - worker pool + pipeline. `js/worker.js` - WASI runtime with an in-memory file system.
- `js/wasm.js` - the 7 tools as base64 WebAssembly (generated). `js/wordlist.js` - Crossword Nexus collaborative word list
  (MIT licence), scores 30+, gzip + base64 (generated).
- `js/wordlist_extra.js` - extra word lists for the "Use extra word lists" switch (on by default): about 129,000 entries the
  main list lacks, rescored with Grawlix's standard rules (`tools/merge_wordlists.py`). Sources: Spread the Word(list) by Brooke Husic
  & Enrique Henestroza Anguiano (CC BY-NC-SA 4.0, so this derived file is CC BY-NC-SA 4.0: non-commercial, attribution, share-alike),
  Will Nediger's list (MIT), John Kugelman's list (MIT), Peter Broda's wordlist (free for crossword use, no formal licence).
  Rebuild with `python3 build_data.py --extra --stwl path/to/spreadthewordlist.txt` (clones the GitHub lists into `../wordlists/`,
  or `--sources DIR`). Spread the Word(list) can't be redistributed here: download it from https://www.spreadthewordlist.com.
  Without `--stwl` the file is built from the other three lists, with a warning (about 11,000 fewer words scored 50+).
- `js/wordlist_promoted.js` - under-rated words, always on with the built-in list: 10,550 main-list words scored exactly 50 that other
  lists rate in their top tier count as 55 (two of Spread the Word(list) 55+, Kugelman 60+, Nediger 99, or one of them plus a `wordfreq`
  Zipf frequency of 2.5+). Chosen automatically, so a few are partial phrases. Not applied to a word list loaded from a file. Rebuild:
  `python3 ../bench/promote/promo.py LIST.txt` (needs the three lists and `pip install wordfreq`), then `python3 build_data.py --promoted LIST.txt`.
  CC BY-NC-SA 4.0 (uses Spread the Word(list) ratings).
- `js/clues_wn.js` - dictionary clue suggestions for the Finished puzzle panel (loaded the first time the clue list shows): up to 4 per
  answer for about 229,000 answers, made automatically from Open English WordNet (https://github.com/globalwordnet/english-wordnet,
  CC BY 4.0; based on Princeton WordNet 3.0) and English Wiktionary (https://en.wiktionary.org via wiktextract / kaikki.org,
  CC BY-SA 4.0), so the file is CC BY-SA 4.0. Rebuild: `python3 ../bench/clues/load.py WORDNET_REPO`, `gen.py WORDS.tsv wn.tsv 0`,
  `gen_kk.py kaikki.org-dictionary-English.jsonl WORDS.tsv kk.tsv`, `merge.py --priority open.tsv kk.tsv wn.tsv` (Wiktionary first) (WORDS.tsv = answer<TAB>score
  from the main + extra lists), then `python3 build_data.py --clues open.tsv`.
- `js/clues_pub.js` (not in this repository) - clues from published crosswords (Berkeley CrosswordQA, ~6.4 million clue/answer pairs
  from the NYT and other papers, no stated licence; the clues are their constructors' writing). Only the private hosted copy has it; the
  app works without it (dictionary suggestions only). Rebuild: `gen_pub.py train.csv WORDS.tsv pub.tsv`, `build_data.py --pub pub.tsv`.
- Layout score: v4 has its own scale for each word-list setting (`LAY_SCALE` in `js/engine.js`), so 0 is an average layout either
  way; switching the extra lists rescores every layout. Sessions store each layout's features with the word list they were made with.
- `src/` - C sources (`layout.c` is the generator with runtime grid size, groups file and parameters via env; `patac6.c` has a
  `WALL` deadline). `src/build.sh` builds `wasm/*.wasm` with Zig (`pip install ziglang`); `build_data.py` regenerates `js/wasm.js`
  and `js/wordlist.js`.
- `test/` - Node harness (`e2e.js` runs the pipeline headless with worker_threads) and `browser.py` (Playwright + Chrome).

WebAssembly speed is about 88% of native (patac6, 20s run, SIMD build). Memory is 35-55 MB per running tool.
