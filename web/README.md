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

Each stage has its own toggle and time budget. Layout stages can stop early at a chosen result (dead ≤ X, failing ≤ Y).
Restart lengths are drop-downs; Auto = 30/40/60 s for layout restarts by grid size and 120 s (90 s with 8+ workers) for fill restarts.
Local repair has two methods: an exact search of the window around a failing slot (`lnsrepair`) and black-square flipping
(patac6 with env `FLIP=radius`: steepest descent over single flips, nearby pairs and swaps that keep the black-square count,
near the failing slots, with a tabu list, widening the radius when stuck, and a tie-breaker on remaining word choice).

Theme families: one row each (preferred word + alternates). The Forms toggle (per family, or all at once) adds common forms of
every word in the family (plural/singular, past tense, -ing, adding -y) when the form is in the ENABLE English list (`js/english.js`);
compound words only get plural/singular forms of their last word. The added forms are listed under each row. Sessions save in the browser (localStorage) and can be copied/pasted as JSON.

## Files

- `index.html`, `js/app.js` - UI. `js/engine.js` - worker pool + pipeline. `js/worker.js` - WASI runtime with an in-memory file system.
- `js/english.js` - ENABLE English word list (public domain), for word forms (generated).
- `js/wasm.js` - the 7 tools as base64 WebAssembly (generated). `js/wordlist.js` - Crossword Nexus collaborative word list
  (MIT licence), scores 30+, gzip + base64 (generated).
- `src/` - C sources (`layout.c` is the generator with runtime grid size, groups file and parameters via env; `patac6.c` has a
  `WALL` deadline). `src/build.sh` builds `wasm/*.wasm` with Zig (`pip install ziglang`); `build_data.py` regenerates `js/wasm.js`
  and `js/wordlist.js`.
- `test/` - Node harness (`e2e.js` runs the pipeline headless with worker_threads) and `browser.py` (Playwright + Chrome).

WebAssembly speed is about 88% of native (patac6, 20s run, SIMD build). Memory is 35-55 MB per running tool.
