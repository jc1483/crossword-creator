# crossword-creator

Tools for building a freeform crossword around a fixed list of theme words, then filling the rest of the grid with real crossword entries.

## Current pipeline (21×21, every letter crossed)

1. **Layout** (`src/layout.c` + `src/cw_common.h`): local search that places every theme group (preferred word plus approved alternates; edit the `M` must-have and `LOW` nice-to-have arrays) on an N×N grid. Theme words may sit side by side as long as every letter run they form is a dictionary word of 3+ letters. The score rewards keeping theme words and original spellings, and penalizes:
   - forced black squares (word-end caps)
   - **uncrossable theme letters**: a letter with no room for a 3+ letter crossing before hitting an edge or cap. A layout is only output if this count is 0.
   - **sandwiched squares** between two theme words
   - **crowding**: a theme letter needing a crossing with another theme word 2–3 squares away in that direction
   Defaults are `CRW=8` (crowding) and `SWW=60` (sandwich: a square directly between two theme letters, which in practice means parallel theme words one row or column apart). Both are compile-time `-D` flags.
2. **Fill** (`src/fill.c`): simulated annealing over the black-square pattern. Each pattern is scored by a bitset crossword solver (MRV + forward checking). Rules: every white square must be part of both an across and a down word, no 2-letter words (when built with `xw6.txt`), no duplicates. When a pattern fills, it removes a black square and continues. At the end a local repair step tries up to 3 nearby flips around each remaining problem square, then prints any unchecked squares and dead slots for diagnosis. `-DMAXUNC=k` allows up to k uncrossed letters (default 0).
3. **Search driver** (`scripts/search.py`): breadth-first over layouts. Generate 10 layouts, give each a short fill attempt, rank them by filled letters (or by remaining problems if none filled), then deepen the top 3.
4. **Validate** (`scripts/fc.py GRID WORDLIST THEME_ENTRIES N`): independent check of every run, duplicates, isolated or unchecked letters, and connectivity.

`src/fill_basic.c` is the earlier filler, which allows unchecked letters; it produced the 78% examples.

## New AC filler (src/ac/) and findings

Research into why dedicated constructor apps fill better (Ingrid Core is built on constraint-satisfaction backtracking; the Orca filler write-up documents its techniques) led to a new filler, `src/ac/aclib.h`:
- **Bitset domains** per slot, with AC-3 propagation that processes the smallest domain first, so every crossing slot keeps shrinking until nothing changes (the old filler only checked direct crossings once).
- **Cell-level branching**: pick the square with the lowest sum, over its viable letters, of across-candidates × down-candidates; try letters with the most combined options first.
- **Uniqueness** propagation (no repeated words) and **random restarts** on a Luby schedule (unit 300 nodes). Fill time on hard grids is heavy-tailed: before Luby restarts, one seed stuck past 60s while others finished in under 1s; with them, every seed tried fills the 21×21 140-word test in 2–11s.
- `acsolve GRID DICT SECONDS [SEED]` fills a fixed pattern (`#` black, `.` empty, letters fixed).

Measured (`tests/run_tests.sh`):
- Ingrid's 15×15 example grid: filled in about 0.3s with the 50+ / no-2-letter list.
- Empty 21×21 at 82.8% white: **140 words fills in about 8s; 112 words times out at 90s**. Word count (shorter average entries) is one of the biggest drivers of fillability.

Pitfalls found by re-checking every near-miss:
1. Forced black squares at theme-word ends, especially near edges, which box letters in so they can't be crossed.
2. Theme words along an edge create stacked corners where every row needs a word starting at the edge.
3. Parallel theme words 1–3 rows apart force crossing words through fixed letters at regular intervals.
4. Black squares and fill were being chosen together, judged by a weak filler (6 candidates per step, 1,000 nodes), so "unfillable" often just meant "gave up".
5. Patterns with few, long words are dramatically harder.
6. **Theme load**: in pattern-first mode (`themefill.c`: symmetric pattern with spare slots for each theme length, then theme placement with full propagation, then fill), 12 must-have groups place easily, but 18 must-haves (and all 27) stall at 10–15 placed. The 9–10-letter words (GOLDLINES, SOLIDGOLD, BLUEFERNS, GREENHOUSE) compete for the same slots.

Current run (78% target, all 27 theme groups required, new alternates SCOPE, HOTHOUSE, APPAREL/ATTIRE/OUTFITS, HEADPHONES, BLUEFERN/NAVYFERN, ALLGOLD; see `groups.txt`):
- Pattern-first (`themefill2.c`, 21×21, about 78% white, 150-word target): theme placement reaches 14 of 27.
- Theme-first (`patac3.c` on layouts from `src/layout.c`): the black-square search reaches 0 dead squares at the target black count, but 10–15 run-length violations remain, mostly theme words on the outer edge (each letter needs a 3+ letter crossing starting at the edge). Single-square-flip annealing handles these structural constraints poorly; an exact constraint-propagation pattern search is the next step.

### Theme-first with exact pattern search (latest)
- `src/layout.c` now keeps theme words longer than 5 letters off the outer rows and columns (`EDGEL`, `EM`). It also pulls words of 10+ letters (`LONGL`) toward the quarter/half/three-quarter lines and toward the center, so the long entries divide the grid into sections (`DVW` weight).
- `src/ac/exact_struct.c` (`-DSTRUCT=1`): **exact structural feasibility check** for a layout. It runs a depth-first search over black/white with run-length lookahead (every run 3+ letters both ways, black budget) and answers FEASIBLE / INFEASIBLE, usually within seconds. It showed that several earlier near-miss layouts were provably impossible under every-letter-crossed at the 78% budget (for example, a STEAM/EMBROIDERY crossing next to the top edge leaves STEAM's M uncrossable), while others (1003, 1102, 907) are structurally feasible.
- `src/ac/exact_fill.c` (`-DSTRUCT=2`): the same search with word-level pruning. Runs are only allowed to close where some word fits the theme letters inside, and crossing squares must share a letter; complete patterns go to the AC filler. Current limitation: square-by-square order with chronological backtracking thrashes (300k nodes per restart with no complete pattern on the 27-word layouts). Next step: conflict-directed backjumping and a constraint-driven cell order.

`src/ac/patac2.c` is the theme-first variant: it searches only every-letter-crossed patterns around a fixed theme layout and runs the AC filler on candidates that pass a fast per-square check.

## Build

```sh
python3 scripts/build_wordlists.py   # downloads the Crossword Nexus list; writes wordlists/xw4 (50+, with 2-letter), xw5 (40+), xw6 (50+, no 2-letter)
mkdir -p bin
gcc -O3 -march=native -DN=21 -o bin/layout src/layout.c        # src/layout.c reads xw6.txt from the working directory
gcc -O3 -march=native -DN=21 -DBR=6 -DDICTF='"xw6.txt"' -DTARGET=0 -o bin/fill src/fill.c -lm
cp wordlists/xw6.txt .                                         # the programs open xw6.txt relative to the working directory
python3 scripts/search.py                                      # logs to bfs.log
```

## Results so far

- `examples/21x21_clean78_*`: 21×21, all 27 theme words in original form, 78.0% fill (344/441) with 50+ words and no 2-letter words. 61 letters are unchecked (this was before the every-letter-crossed rule).
- `examples/19x19_valid78_grid.txt`: 19×19, 78.4% fill.
- Every-letter-crossed 21×21: not solved yet. Findings from the layout batches:
  - Batch 1 (crossability only): best layouts got down to 2 problem squares; the blocker was parallel theme words 3 columns apart, so the crossing words had to fit fixed letters at regular intervals.
  - Batch 2 (+ crowding penalty, starting the fill with ~15% black): layout 1003 got down to **1** uncrossed letter, in a corner boxed in by a theme word along the edge (STICKERS down column 1, between STOCKING and SHELF).
  - Batch 3: layout 1102 also got down to 1, caused by parallel theme words one row apart (BLUESTRIPES / STOCKING). This led to the much larger sandwich penalty.
  - Allowing 2 uncrossed letters (`MAXUNC=2`) on the two best layouts clears the pattern stage, but the word fill then fails with about 80 slots unfilled. **The autofiller, not the layout, is now the main bottleneck.**

`experiments/` holds earlier approaches, kept for reference.

## Word list credit

Fill words come from the [Crossword Nexus collaborative word list](https://github.com/Crossword-Nexus/collaborative-word-list) (MIT). The native tools download it with `scripts/build_wordlists.py`; the web app bundles it in `web/js/wordlist.js` (see `THIRD_PARTY_NOTICES.md`).

## Benchmark: 20 random theme-like words (latest)

`bench/bench.py` builds test themes of 20 common dictionary words whose lengths are sampled from the real theme's length mix (16, 11×3, 10×2, 9×8, 8×4, 7×3, 6×3, 5, 4×2). It runs each through the same pipeline at the same target (78%, every letter crossed, no 2-letter words, 50+ list): layout (40s), structural feasibility check (15s), then method A (`patac3`/`patac4`: annealing over black squares + AC filler) and method B (`runsearch`: exact run-based search with MRV ordering and conflict-directed backjumping + AC filler), 45s each. Results are in `bench/*.jsonl`.

| Setup | Structurally feasible | Filled by A | Filled by B |
|---|---|---|---|
| 21×21, crossing-heavy layouts (`lay13`) | 3 of 5 | 0 | 0 (3 proved impossible) |
| 21×21, spread-out layouts (`layout.c`: theme words need not cross, no crossing bonus) | 3 of 3 | 0 | 0 (2 proved impossible) |
| 23×23, spread-out layouts (diagnostic only) | 2 of 2 | 0 (first fully valid pattern found, but it fails propagation) | 0 |

Findings:
- `runsearch` was validated on a known-fillable 21×21 pattern (it accepts and fills it) and against plain exhaustive backtracking (same verdicts). It reliably *proves* infeasibility, but can't *construct* complete patterns over large open areas.
- `runsearch_lns.c` + `lns.py` re-solve a window around annealing violations (large neighborhood search). Windows of up to about 25 open squares re-solve instantly; larger ones don't finish.
- Under every-letter-crossed at 78%, ~20 long theme words crowd 21×21 too much. Spreading them out and growing the grid both move results in the right direction.

## Scores and ablation (latest)

**Word fillability score** (`scripts/wordscore.py`): for each letter, the share of 3–8-letter dictionary words containing it (E=1.00 … Q=0.63), combined as 0.7·mean + 0.3·weakest letter, minus small penalties for rare letters (JQXZVKW) and length over 9. Used to order a group's alternates after the original word. Weakest current theme words: EXIT 0.815, STICKERBOOK 0.824, WALKINGPAD 0.825, BOOKNOOK 0.837.

**Layout fillability score** (`scripts/layscore.py`): for every theme letter that needs a crossing, it counts how many real words (3–9 letters) fit some valid crossing run (log10). The score combines the mean and 10th percentile of those counts, the number of weak letters (<100 options), squeezed squares, crowding and theme density. It takes about 1s per layout. On the first 12 benchmark layouts, every layout the exact search proved impossible fell in the bottom half; on the ablation set, one high-scoring layout (2.59) was still proved impossible, so it is a ranking aid, not a verdict.

**Ablation** (`bench/bench3.py`, 8 cached layouts of 20 random theme-like words, 21×21, 78%, every letter crossed, 15s per method; layouts pre-generated once with `bench/genlayouts.py` because the spread-out generator needs 60–90s per layout):

| Method | Proved impossible | Found a pattern | Undecided |
|---|---|---|---|
| M0 square-by-square, row order, chronological (`exact4`) | 4 (each in ≤0.2s) | 0 | 4 |
| M1 constraint-driven runs, chronological (`runsearch_nocbj`) | 1 | 0 | 7 |
| M2 constraint-driven runs + conflict-directed backjumping (`runsearch`) | 1 | 0 | 7 |
| A annealing over black squares (`patac4`) | – | 0 | – |
| Structure-only filter (`exact_struct`) | 1 | – | 7 |

Conclusions:
1. **Backjumping (change 1):** no measurable difference at 15s (M1 = M2 on all 8).
2. **Constraint-driven order (change 2):** worse than row order at *proving* impossibility (1 vs 4); neither ordering found a pattern.
3. **Structure filter (change 3):** removes 1 of 8. Adding M0's word-aware check as a 0.2s filter removes 5 of 8, making it the most effective pre-screen.
4. At 78% with every letter crossed, at least 5 of 8 random 20-word layouts are provably unfillable; the rest are undecided.

## Layout strategies (latest)

Research inputs: constructor practice (theme entries first, parallel and never in adjacent rows, longest slots), unconstrained-generation research (word order, greedy removal, periodic restarts beat one long run), Romanian-crossword seed-then-complete search, and the result that filling is exponential in grid treewidth (so dividing the grid helps).

All strategies are scored with the same pipeline (`scripts/lharness.py`): the 0.2–1s word-aware impossibility check (`exact4`), the structure check, and the layout fillability score.

| Strategy | Test themes with a passing layout (of 4) | Best passing score, themes 1/2/4/5 | Mean |
|---|---|---|---|
| S0 annealing generator, final layout only | 3 | 1.08 / 1.76 / – / −1.35 | – |
| **S0+F**: generator + filter on every snapshot + restarts (`scripts/laygen.py S0F`) | **4** | 1.05 / 3.49 / −0.77 / 1.93 | 1.43 |
| **S5+F**: generator optimizing a crossing-support proxy (`src/layout_fillopt.c`) + filter | **4** | 0.00 / 2.42 / 1.83 / 1.96 | **1.55** |
| S6+F: band-template seed (10 longest) + annealing (`src/layout_seeded.c`) | 1 | – / – / −14.2 / – | – |
| Band template alone (`scripts/band.py`, `band2.py`) | 0 | fits at most 9–14 of 20 words | – |

Findings:
- **Theme density is the core constraint.** The test themes are about 37% theme letters, far above typical published themes. Clean band layouts (theme words on evenly spaced lines, as constructors do) can't hold all 20 words even with full backtracking.
- **Filtering every snapshot plus restarts** is the most reliable improvement. S0+F and S5+F win on different themes, so running both and keeping the best is recommended.
- **Real theme** (27 groups with approved alternates), 4 min per generator: S0+F checked 30 layouts (25 passing), S5+F checked 30 (19 passing), best score 1.15 (`examples/real_theme_best_layout_S5F.txt`). Of the top 10 passing layouts, the exact search (12-letter filler cap) proved 3 impossible and left 7 undecided; 90s annealing fills on those 7 did not reach a valid pattern (12–36 run-length violations remained).

### Starting the black-square search from a valid structure (latest)

`src/ac/exact_pat.c` (`-DSTRUCT=1`) prints the structurally valid pattern it finds, and `src/ac/patac5.c` accepts it as a starting point (`scripts/fillA2.sh`). On the 7 undecided real-theme layouts, valid start patterns were found for 5 within 10s. Starting from them cut the remaining run-length violations from 12–36 to 4–10, but annealing then trades them for 0–2 dead squares, and no pattern passed full propagation, so there is no fill yet (`bench/layouts/real_patac5_from_struct.txt`). Next step: keep the search inside structurally valid patterns (see CLAUDE.md).

See **CLAUDE.md** for the full project history, current rules, theme decisions and where to pick up.

## patac6 and the apples-to-apples benchmark (2026-12-21)

`patac6` keeps the black-square search inside structurally valid patterns and adds graded propagation feedback. On the same layouts, same start pattern, same 2 seeds and 30s per run (`bench/bench4.py`, scored by `ac/pateval` via `bench/rescore4.py`, full table in `bench/results_patac5_vs_patac6.txt`):

| Start pattern | Method | Structure violations | Dead squares | Wiped-out slots (median) | Filled |
|---|---|---|---|---|---|
| Word-feasible (2 layouts, 4 runs) | patac5 | 0 | 1.0 | 27 | 0 |
| Word-feasible (2 layouts, 4 runs) | **patac6** | 0 | **0** | **10** | 0 |
| Structure-only (7 layouts, 14 runs) | patac5 | 3.9 | 2.4 | 26 | 0 |
| Structure-only (7 layouts, 14 runs) | patac6 | 0 | 18.1 | (a slot with no words) | 0 |

Real theme, longer layout runs (8 min per generator): 67 of 110 snapshots passing, best score 2.00. Closest result under the full rules: 78.2% white, every letter crossed, 0 dead squares, 9 wiped-out slots (`examples/real_v2_*`).

## Web app (2026-12-21)

`web/` holds a browser version of the whole pipeline: the C tools compiled to WebAssembly and run in parallel Web Workers
(one per CPU core), with toggles and time budgets for layout search, family refinement, full fill attempts and the
black-square search + repair. Open `web/index.html` in a browser. See `web/README.md`.
