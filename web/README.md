# Crossword generator web app

The whole construction pipeline runs in the browser. The C search tools are compiled to WebAssembly and run in parallel Web
Workers (one per CPU core by default), with the drivers written in JavaScript.

Open `index.html` directly (it works from `file://`), or serve the folder (`python3 -m http.server`) and open it.

## Screens

The page is a sidebar app with five screens, each with one job and one main action. The screens are hash routes:
`#theme`, `#generate`, `#results`, `#puzzle` and `#sessions`. On phones the sidebar becomes a menu and the main action
sits in a bar at the bottom.

| Screen | Job | Main action |
| --- | --- | --- |
| Theme | The words the puzzle must contain: one family per row (preferred word, then alternates) | Add family |
| Generate | Run the search and watch it. Settings show as rows with their current values; "Change" opens a drawer, where Cancel or Escape restores the previous values | Start run / Stop |
| Results | Pick a complete fill or a near miss; the grid view shows it (and has hand editing) | Open in Puzzle |
| Puzzle | Clues (with suggestions), shading and typed letters, then downloads (.puz, ipuz, printable A4 page, answer key) | Download |
| Sessions | Saved sessions in this browser: rename, copy, move to another browser, delete | New session |

The header shows the current session, whether it is saved, and the run status in words. "Activity" opens the log.
Messages that need attention appear next to the control that caused them or as a notice in the corner, never only in the log.

## Search stages (Generate)

1. **Layout search**: the annealing layout generator (`src/layout.c`, strategies S0E/S5E alternating) restarts many times in
   parallel. Every snapshot is checked: incidental runs must be real words, each word may fill only one family, and the
   line checks and the M0 impossibility filter (`exact4`) run. Snapshots are then scored (layout score v4) and probed with a
   10-second fill attempt (2 s word-feasible start with `exact_pat2`, then 8 s of `patac6`).
2. **Refine best families**: generator restarts seeded from the best layouts of different families. Words are free to move
   or swap, and more time goes to families that improve.
3. **Full fill attempt**: a 10 s start search plus 30 s of black-square search on the top layouts, one per worker.
4. **Black-square search + fill**: fresh starts, short `patac6` restarts and repairs (exact window search with `lnsrepair`,
   black-square flipping, theme-word swaps and moves). Every clean pattern gets a real fill check (`acsolve`); fills are
   verified and then improved around their weakest words.

## Files

- `index.html`: the five screens and the settings drawers.
- `css/app.css`: design tokens (light and dark through `light-dark()`, WCAG AA checked) and layout.
- `css/fonts.css`: the fonts in `fonts/` as data URLs, made by `build_data.py --fonts`. Newsreader, Public Sans and
  JetBrains Mono are under the SIL Open Font License (`fonts/OFL.txt`).
- `js/app.js`: the UI controller. It handles screens, drawers, sessions (IndexedDB, with a small `meta` store for the list),
  the puzzle tools and the exports.
- `js/engine.js`: the worker pool and the pipeline.
- `js/worker.js`: a WASI runtime with an in-memory file system.
- `js/sanitize.js`: checks saved and pasted sessions before they are used.
- `js/puzzle.js`: shading colours and textures, plus the .puz, ipuz and printable-page builders.
- Generated data (see `../THIRD_PARTY_NOTICES.md` for sources and licences):
  - `js/wasm.js`: the 8 tools as base64 WebAssembly.
  - `js/wordlist.js`: the Crossword Nexus list, scores 30+.
  - `js/wordlist_extra.js`: about 129,000 extra entries for the "Use extra word lists" switch.
  - `js/wordlist_promoted.js`: 10,550 under-rated words scored 50 that count as 55.
  - `js/english.js`: ENABLE, for word forms.
  - `js/clues_wn.js`: dictionary clue suggestions.
  - `js/clues_pub.js`: published clues. It is only in the private hosted copy, and the app works without it.
- `src/`: the C sources. `build.sh` compiles them to `wasm/*.wasm` with Zig (`pip install ziglang==0.13.0`, which
  reproduces the committed binaries).
- `build_data.py`: rebuilds the generated files. Every option is listed at the top of the file. The main ones are
  `--wasm-only`, `--fonts`, `--test-wordlist`, `--extra`, `--promoted` and `--clues`.
- `test/`: see below.

## Tests

`sh web/test/run_all.sh` runs the quick suite (the same one CI runs on every push). `sh web/test/run_all.sh full` adds the slow
WebAssembly-driven engine tests. The quick suite has these parts:

- `test/unit/*.test.js` (`node --test`): session loading, output escaping, engine runs, pool, families, and a check that the
  wasm binaries match.
- `../tests/c/c_tests.py`: the C tools under ASan/UBSan, with limits, theme alternates and a window-repair differential test.
- `../tests/run_tests.sh`: native fill speed.
- Browser tests with Playwright and Chrome:
  - `session_safety.py`: imported sessions, and pasted grids surviving a run.
  - `ui_fixes.py`
  - `features.py`: clues, shading, typing, downloads, word lists and editing.
  - `redesign.py`: every screen at 390 px and 1440 px in both themes, axe-core, keyboard paths.
  - `printpage.py`: one A4 page.

The browser tests need `pip install playwright`, Chrome (env `CHROME`) and `npm install axe-core`.

WebAssembly speed is about 88% of native (patac6, 20 s run, SIMD build). Memory is 35–55 MB per running tool.
