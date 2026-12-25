# CLAUDE.md: crossword-creator project notes

This file records everything done so far, so a new session can pick up where the last one left off.
Read it fully before changing anything. The README has more detail on each experiment.

## Goal

Build a freeform American-style crossword around a fixed set of theme words (a personal gift theme), then fill
the rest of the grid with good crossword words. The user iterates on rules; the current target is:

- **Grid:** 21×21 (sizes above 21 were only diagnostic; the user capped the size at 21×21 earlier).
- **Fill target:** at least **78%** white squares (user lowered it from 82%). That is at most 97 black squares on 21×21.
- **Every letter crossed:** each white square must be part of both an across and a down word (no unchecked letters).
- **No 2-letter words.** All runs are 3+ letters.
- **High-quality fill only:** Crossword Nexus collaborative word list, entries scored **50+** (`xw6`). Offensive words are allowed (the user said so); there is no blocklist.
- **All 22 theme families are required** (current theme, see below; earlier sessions used a 27-group theme).
- **Theme words may sit side by side** (touch without crossing) if any letter runs they form are real 3+ letter words.
- **Theme words longer than 5 letters stay off the outermost rows and columns.** Words of 5 or fewer letters may go on the edge.
- **The longest theme words (10+) should act as dividers** between grid sections (pulled toward the 1/4, 1/2 and 3/4 lines).
- The old "keep row 4 clear of across words" rule was **dropped**.

## Theme groups (current: `archive/theme/groups.txt`, 22 families, updated 2026-12-22; moved to `archive/` on 2026-12-25)

The user's current theme (also the web app's default families). Format in `archive/theme/groups.txt`: `must word alt1 alt2 ...`; the first word
is the preferred one, the rest are user-approved alternates. In the app every family has **word forms on** (`+` prefix in the bulk
text: plural/singular, past, -ing, +y, kept only if in ENABLE), so forms like HEDGEHOGS, STEAMY, COOKY, GAMY, CUBBY also count.

```
+telescope telescopic spyglass farscope farsight
+exit game escape exitgame escapegame
+dandelion chocolates chocolate chocolatey
+embroidery embroider embroiders embroidered needlework needlepoint
+stickerbook stickerscenes stickerscene scenebook
+whittling whittle whittles woodcarve woodcarving woodcarver carvingtools carvingknives
+headset gamingheadset microphone gamingmic headphones
+diamondart gemart gemcoasters
+needlepunch punchneedle tufting
+trainpuzzle woodtrain puzzletrain
+greenhouse plantshop woodpuzzle woodenpuzzle hothouse
+booknook bookpuzzle woodnook puzzlenook nookpuzzle
+clothing halara clothes cuteclothing cuteclothes apparel attire outfits
+hedgehog threedpuzzle
+steamers showersteam steamy steamshower fragrance
+wafers cookies wafer pirouline
+tractor metalpuzzle tractorpuzzle
+stitching crossstitch stitchery
+adhesives stickies sticker
+felt felting feltneedling
+bookshelf shelf cubbies
+treadmill walkingpad
```

- All 22 are required. The old 27-group theme (STOCKINGSTUFFERS, BLUESTRIPES, GOLDLINES, SOLIDGOLD, BLUEFERNS, ...) is retired;
  history entries 1–25 refer to it.
- A word can serve only one family (the layout generator matches words to families).
- **Always ask the user before using any new substitution** not in this list. They give oversight on questionable ones.

## Working preferences (from the user)

- Ask questions when unsure; don't do extra work.
- Give a progress check-in about every 5 minutes during long runs.
- Keep benchmark/test times short so we can iterate quickly.
- **Benchmark fill and layout methods on test themes of 20 random common words with lengths sampled from the real theme's
  length mix**, not on empty grids (apples to apples).
- Commit and push to `main` of github.com/jc1483/crossword-creator when asked, and keep it up to date.
- The user is mindful of usage credits; stop and give options when an approach stalls.

## Environment notes

- The workspace has 2 CPU cores. Run at most 2 heavy jobs at once.
- Word lists: `python3 scripts/build_wordlists.py` clones the Crossword Nexus list into `wordlists/` and writes
  `xw4.txt` (50+, with a few 2-letter words), `xw5.txt` (40+), `xw6.txt` (50+, no 2-letter words). The current rules use `xw6.txt`.
  During the session the scratch copy of `xw6` had **no** offensive-word blocklist; `build_wordlists.py` still has a small
  substring filter (fuck, shit, cunt, ...), which you can remove to match exactly.
- Most C tools open word lists **relative to the working directory** (`xw6.txt`, `xw.txt`). The Python drivers expect a scratch
  layout like the original session's `/home/claude/cw`:
  - `xw6.txt` in the working dir
  - compiled tools under `ac/` (`ac/exact4`, `ac/exact_struct`, `ac/exact_pat`, `ac/runsearch`, `ac/runsearch12`, `ac/patac4`, `ac/patac5`)
  - layout sources `lay14.c` (= `src/layout.c`), `lay15.c` (= `src/layout_fillopt.c`), `lay16.c` (= `src/layout_seeded.c`)
  - `mkth.py`, `uncross.py`, `layscore.py`, `lharness.py`, `bench.py`, `band.py`, `band2.py` (all in `scripts/` or `bench/`)
  - `ac/groups27.txt` (= `groups.txt`) and `groups_real.h` (a C header generated from groups.txt with `M[][64]` / `LOW[][64]`, since
    groups can now have up to 64 alternates; the layout generators' candidate buffer was raised to 200000 for the same reason)
  When resuming, recreate that layout (copy files, compile into `ac/`) or adjust the paths.

### Build commands (as used)

```sh
gcc -O3 -march=native -o ac/acsolve src/ac/acsolve.c -lm
gcc -O3 -march=native -DSTRUCT=1 -o ac/exact_struct src/ac/exact_struct.c -lm   # structure-only feasibility
gcc -O3 -march=native -DSTRUCT=1 -o ac/exact_pat src/ac/exact_pat.c -lm         # same, prints the pattern
gcc -O3 -march=native -DSTRUCT=2 -o ac/exact4 src/ac/exact4.c -lm               # 0.2s word-aware impossibility filter (M0)
gcc -O3 -march=native -DPREFLONG=2 -DMAXFILL=9  -o ac/runsearch   src/ac/runsearch.c -lm
gcc -O3 -march=native -DPREFLONG=2 -DMAXFILL=12 -o ac/runsearch12 src/ac/runsearch.c -lm
gcc -O3 -march=native -DPREFLONG=2 -DMAXFILL=9 -DNOCBJ=1 -o ac/runsearch_nocbj src/ac/runsearch_nocbj.c -lm
gcc -O3 -march=native -DDW=60.0 -DSW=60.0 -o ac/patac4 src/ac/patac4.c -lm
gcc -O3 -march=native -DDW=60.0 -DSW=60.0 -o ac/patac5 src/ac/patac5.c -lm
# layout generator (theme words compiled in via a header):
gcc -O3 -march=native -DN=21 -DCRW=8 -DSWW=60 -DXMIN=0 -DXW=0 -DCONNREQ=0 [-DXSW=20 -lm] \
    -DGROUPS_H='"path/groups.h"' -o lay src/layout_fillopt.c
```

File formats: a grid file has N lines of space-separated tokens (`.` empty/black, letters, `_` white, `#` black, `?` open).
A theme-entries file has lines `word row col dir` (0-based, dir 0=across, 1=down), and is produced by `mkth.py LAYOUT_OUTPUT NAME`.

## Pipeline (current best)

0. **Theme config:** `groups.txt` (copy to `ac/groups27.txt`), and regenerate `groups_real.h` after any change.
1. **Layout** (place the theme words): `scripts/laygen.py STRATEGY SEED`. Use seed `0` for the real theme; 1..6 are benchmark themes.
   - It runs the annealing layout generator with periodic restarts (default 40s runs inside a 120s or `BUDGET` budget).
     Every improved layout snapshot is checked with `lharness.evaluate`:
     - **M0 filter** (`exact4`, about 0.2–1s): word-aware proof of impossibility under every-letter-crossed / 78% / 3+ runs.
     - **Structure check** (`exact_struct`).
     - **Layout fillability score** (`scripts/layscore.py`, about 1s; higher is better).
   - It keeps the best-scoring layout that is not provably impossible.
   - Strategies: `S0F` (`lay14`, spread-out layouts; theme words need not cross each other) and `S5F` (`lay15`, which also optimizes a
     crossing-support approximation, `-DXSW=20`). **Run both and keep the best.** `S6F` (band-seeded) performed poorly.
2. **Black squares + fill** (current best: word-feasible start from `exact_pat2`, then `patac6`; see `scripts/realrun.sh`):
   - `patac5 LAYOUTg THEME DICT 97 ITERS FILLSECS SEED TEMP [START_PATTERN]`: annealing over black squares. Every
     structurally valid, dead-square-free pattern is checked with full AC-3 propagation, then the AC filler (`aclib.h`) tries it.
     START_PATTERN can be a structurally valid pattern from `exact_pat` (`scripts/fillA2.sh`).
   - `runsearch`: exact run-based pattern search (constraint-driven order, conflict-directed backjumping). It is good at
     **proving** layouts impossible ("EXHAUSTED"), and weak at building patterns in large open areas.
3. **Fill engine** (`src/ac/aclib.h`, `acsolve`): bitset domains, AC-3 with smallest-domain-first queue, cell-level
   branching by sum of crossing-domain products (Orca-style), uniqueness propagation, Luby restarts (unit 300).
   It fills Ingrid's 15×15 example in about 0.35s and an empty 21×21 140-word pattern at 82.8% in 2–11s (all seeds tried).
   `tests/run_tests.sh` checks both.

## Scores

- **Word score** (`scripts/wordscore.py`): letter crossability (share of 3–8-letter words containing the letter;
  E=1.00 … Q=0.63), 0.7·mean + 0.3·weakest − rare-letter and length penalties. It orders a group's alternates after the original.
  Weakest current theme words: EXIT 0.815, STICKERBOOK 0.824, WALKINGPAD 0.825, BOOKNOOK 0.837.
- **Layout score v4 (current, 2026-12-22, entry 42; per-list scale entry 43)** = (cross_mean − mean)/sd (main list 2.7256/0.2030, with extra lists 2.7413/0.2107) − 0.3·(min(forced longest, N) − 11.06)/3.30
  (higher is better, about −4…+3; 0 = average layout). In `web/js/engine.js` only (`LayScore.features`: `f.score`, `f.forcedLong`;
  v3 kept as `f.score_v3`). `scripts/layscore.py` still computes v3 (the JS version is now the reference).
- **Layout score v3 (previous)** = 0.4054·room_mean − 0.3174·gap1 − 1.1347 (higher is better, typical −5…+2).
  room_mean = average span available for the crossing run of each theme letter that needs one; gap1 = pairs of theme letters in a
  row/column with exactly one square between them. In `scripts/layscore.py` and `web/js/engine.js` (v2 kept as `score_v2`).
  Note: `laygen.py PROBE_MARGIN` (default 3) was in v2 units; on the v3 scale 3 is very wide.
- **Layout fillability score (v1/v2, history)** (`scripts/layscore.py`): for each theme letter needing a crossing, log10 of the number of real
  3–9-letter words that fit some valid crossing run. It combines the mean, the 10th percentile, weak-letter count, sandwiched squares,
  crowding and theme density. Validated: provably impossible layouts cluster at the bottom; it is a ranking aid, not a verdict.

## History and key findings (chronological)

1. 15×15 criss-cross layouts → 17×17 fits all 27 → user wanted side-by-side words, fill to 82% with filler words,
   names and abbreviations allowed → general-frequency filler lists produced junk fill.
2. Switched to scored crossword word lists (nzfeng core, then Crossword Nexus). Reached 81.99% on 19×19, but only
   with 40+ words and 2-letter words (junk fill). Clean 21×21 at **78.0%** (`examples/21x21_clean78_*`, every theme word
   in its original form, 61 uncrossed letters). That was before the every-letter-crossed rule.
3. User required no 2-letter words, high quality, and every letter crossed. Nothing has filled under those rules yet.
4. **Fill-algorithm research:** propagation (AC-3) plus cell-level branching plus restarts are what make dedicated apps
   (Ingrid, Orca) strong; the old filler tried only 6 candidates and 1,000 nodes. Patterns with few long words are much
   harder (112 vs 140 words: timeout vs seconds).
5. **Layout pitfalls found:**
   - forced black caps at theme-word ends near edges make letters uncrossable
   - theme words on edges create boxed corners
   - parallel theme words 1–3 rows apart (sandwich / crowding)
   - dense theme-on-theme crossings
   - theme density far above normal: test themes are about 37% theme letters, the real theme about 40%; published guidance is a handful of theme entries
6. **Ablation of search changes** (8 layouts, 15s): backjumping made no difference; constraint-driven ordering was *worse*
   at proving impossibility than row order (1 vs 4); the row-order search `exact4` is the best 0.2s filter (removes 5/8).
7. **Layout strategy benchmark** (4 test themes, 120s): S0+F and S5+F give passing layouts for 4/4 themes (mean best
   score 1.43 / 1.55); the band template fits only 9–14 of 20 words; the band-seeded hybrid is poor.
8. **Real theme** (27 groups): S0F 25 of 30 snapshots passing, S5F 19 of 30, best score 1.15
   (`examples/real_theme_best_layout_S5F.txt`). Of the top 10 passing: `runsearch12` proved 3 impossible, 7 undecided.
   - patac4 from a random start: 12–36 run-length violations left, no fills.
   - **patac5 from a structurally valid start (latest):** `exact_pat` found patterns for 5 of 7 within 10s. Violations
     dropped to 4–10, but A then trades them for 0–2 dead squares, and no pattern passed full propagation, so no fill.
     Results: `bench/layouts/real_patac5_from_struct.txt`.

9. **2026-12-21 session.** New alternates for BLUESTRIPES and DANDELION. Longer layout runs (8 min per generator) on the real theme:
   S0F 33 of 55 passing (best 1.71), S5F 34 of 55 (best 2.00); see `bench/layouts/real_v2/`.
   - **patac6** (`src/ac/patac6.c`): starts from a valid pattern, rejects every move that breaks structure, and scores dead squares
     plus **graded propagation** (number of slots wiped out under full AC-3, weight WP=15).
   - **Word-feasible starts** (`src/ac/exact_pat2.c`, `-DSTRUCT=2 -DPRINTPAT=1`): every run has at least one fitting word.
   - **Shared evaluator** (`src/ac/pateval.c`): scores any pattern by structure violations, dead squares, wiped-out slots and white count.
   - **Apples-to-apples benchmark** (`bench/bench4.py` + `bench/rescore4.py`; same layouts, same start, 2 seeds, 30s, run alone):
     from word-feasible starts, patac6 gets 0 dead squares and median 10 wiped-out slots vs patac5's 1 and 27;
     from structure-only starts, patac6 can't escape (18 dead), patac5 does better on dead squares but breaks structure.
     So **word-feasible start + patac6** is the best combination; the bottleneck is now *finding word-feasible starts*
     (2 of 7 test layouts, 2 of 12 top real layouts within 10s).
   - Closest real-theme result yet: layout `examples/real_v2_closest_layout.txt` (S5F, score 1.76): every letter crossed,
     345 white (78.2%), 0 dead squares, 9 wiped-out slots (`examples/real_v2_closest_pattern_dead0_wipe9.txt`). Not filled.

10. **2026-12-21, later.** Follow-up on the bottleneck; all approaches stalled:
   - `exact_pat2` with 60s (6x longer) found no new word-feasible starts (still 2 of the top 12 real layouts).
   - **Memory leak fixed** in `aclib.h` (`setup_grid` never freed the level-0 trail); long patac6 runs were being OOM-killed at about 4 min.
   - patac6 for 4 min on the closest layout: 9 → 8 wiped-out slots.
   - **Exact local repair** (`src/ac/lnsrepair.c` + `scripts/lnsdrive.py`): reopens a window around one wiped-out slot and exhaustively
     searches it for a pattern with fewer global wipeouts. Radius 2 windows: always exhausted with no gain (the failures are not local).
     Radius 4: 9 → 8 in 150s (`examples/real_v2_closest_pattern_dead0_wipe8.txt`).
   - Lowering the fill target barely helps: with 105 or 113 black squares (76% / 74%) patac6 still has 7–10 wiped-out slots.
     So the blocker is the theme layout itself (density and every-letter-crossed), not the fill percentage.
   - `pateval` with env `WIPES=1` lists the wiped-out slots.

11. **Extra layout grind** (5 min per generator, new seeds via `SEEDOFF=5000 TAGSUF=r3`; `bench/layouts/real_v3/`):
   S0F 27 of 35 passing, best 0.61; S5F 9 of 35 passing, best -0.64. Nothing beat the 2.00 from run 10. Scores vary a lot
   between seeds, so high scorers are rare (2.00 and 1.76 both came from one S5F restart, run 9).

12. **Elite-seeded layout search** (`src/layout_elite.c` = lay17, strategies `S7a`/`S7b` in `laygen.py`; each restart starts from an
   elite layout via `NOFIX=1 SEEDFILE=` / env `ELITE_S7a`, words free to move; 5 min each; `bench/layouts/real_v4/`):
   2.00 → 2.07 and 1.76 → 1.90. Later snapshots drift lower (the generator's internal score ≠ layscore).
   Fill check (`scripts/realrun.sh`): the 2.07 and 1.90 layouts had no word-feasible start in 10s; a 1.82 one reached 0 dead / 9 wiped-out
   slots, the same as before. **Higher layscore isn't translating into fewer wiped-out slots**, so layscore is a weak guide at the top end.

13. **Fill-attempt ranking + more layouts** (`bench/layouts/real_v5/`; `scripts/pool.py` collects distinct passing layouts with score > 1,
   `scripts/rankfill.sh` = 10s `exact_pat2` start + 30s patac6, scored by pateval; `rank_all.txt` is the combined ranking):
   - Existing 34 layouts: 9 had a start (all from the 1.76 family); best 9 wiped-out slots (S5F_0_9_32, S7b_0_2_2).
   - New elite-seeded runs (S7c from S0F 1.71, S7d from S7b 1.70, S7e from S7d 2.065; 2 rounds of 5 min): **43 new distinct
     layouts above 1**, best score 2.085. 21 of 43 had a start, but the best reached 14 wiped-out slots; the 2.0+ ones got 21–27.
   - Layscore does not predict fill-attempt results; the 1.76 family is still the closest. No fills.

14. **Layout score v2 + fill probe** (`bench/lsdata.py`, `bench/lsfeat2.py`, `bench/lsfit.py`; data in `bench/layouts/real_v6/`):
   - Target: actual fill attempt on 77 layouts (no start = worst; else wiped-out slots + 5 × dead squares). Validation leaves out
     whole layout families. Old score: Spearman 0.11, AUC (gets a start) 0.54.
   - Best new signal: **edge_need**, the number of theme letters still needing a crossing within 2 squares of the edge in that direction.
     Density and long words matter once a start exists.
   - **`layscore.py` `score` is now v2** = v1 − 0.94·edge_need − 2.08·sandwich (v1 kept as `score_v1`). Held-out: Spearman 0.43, AUC 0.70.
     **New scale:** v2 values are around −35 to −55, so the old "score above 1" threshold no longer applies.
   - **Fill probe** (`scripts/probe.sh`: 2s `exact_pat2` + 8s patac6, about 10s): finds starts on exactly the same 30 layouts as the 10s search
     and ranks like the 40s attempt (Spearman 0.95 among layouts with a start). It is the reliable ranker; v2 is the cheap pre-filter.
   - `laygen.py` with `PROBE=1` probes passing snapshots within `PROBE_MARGIN` (default 3) of the best v2 score and keeps the layout with
     the lowest probe cost. Test (5 min each, S7b/S7d elites): 23 of 29 probed layouts had a start (vs about 40% before), best probe
     cost 10. Still not better than S5F_0_9_32 (probe cost 9).

15. **New layout families** (`bench/layouts/real_v7/`): the generators now take an edge-need penalty (`-DEDW=30`;
   `src/layout_edge.c` = lay14e → strategy `S0E`, `src/layout_fillopt_edge.c` = lay15e → `S5E`, `src/layout_elite_edge.c` = lay17e → elite `S8a`/`S8b`).
   `laygen.py` also accepts `RUN_S` (seconds per restart).
   - Fresh runs with `PROBE=1` (5 min each): 7 of 10 restarts had a layout with a start. New families: S5E restart 1 (probe cost 12),
     S0E restart 4 (14), S5E restart 5 (16). v2 scores rose to about −15 to −25, but the probe cost did not follow closely.
   - Elite refinement (5 min each): S8b (from S0E_0r8_4_29) reached **probe cost 8, and 0 dead / 8 wiped-out slots in the 40s attempt**.
     That is a new best family, slightly better than the 1.76 family (9). Files: `examples/real_v7_newfamily_*`.
     S8a (from S5E_0r8_1_15) got 23. It probed only 3 snapshots because v2 jumped early; consider a larger `PROBE_MARGIN` with EDW runs.

16. **Refine + push the new family** (`bench/layouts/real_v8/`): 5 min of elite refinement from S8b_0r9_1_19 (PROBE_MARGIN=8):
   21 of 22 variants had a start, but none beat probe cost 8 (variants scored 9–11). The family has plateaued.
   patac6 for 4 min × 2 seeds: no gain (stays at 8). Exact local repair (`lnsdrive.py`, radius 4, 200s): **8 → 7 wiped-out slots**,
   0 dead, 345 white (78.2%), every letter crossed (`examples/real_v7_newfamily_pattern_dead0_wipe7.txt`; wiped-out slots in `best_wipes.txt`). Not filled.

17. **Theme-swap repair** (`scripts/themeswap.py LAYOUT_PREFIX PATTERN OUT budget [per_secs] [radius] [max_cands]`; env `SWAP_REPAIR=secs`):
   near the wiped-out slots, swap a theme word for an approved alternate from `groups.txt` (same or turned direction, line offset ±3,
   shift ±5). Each swap is checked for valid incidental runs, all 27 groups covered (matching, so TUFTING counts once), the edge rule and
   the M0 filter. The black squares are then re-solved in a window around the change with `lnsrepair`, and the swap is kept only if the global wiped-out slots drop.
   With `SWAP_REPAIR`, near-miss swaps (within +3) also get a local `lnsdrive` repair first.
   - On the best layout (0 dead / 7): only 8 valid swaps exist (the layout is tightly interlocked; e.g. CARAMELS can't move
     because crossing theme words pin its letters). Results: WOODNOOK 9, BLUEFERN 10, SOLIDGOLD 11, the rest no pattern / impossible.
     After 75s of repair each: 8, 9, 9. **No swap beats 7.**

18. **23×23 trial** (user asked 2026-12-21; 78% → at most 116 black squares, at least 413 white). All drivers take env `GN` (grid size) and `TB`
   (black budget): `GN=23 TB=116`. `lnsdrive.py` now uses per-process temp files, so it can run in parallel. Data: `bench/layouts/g23/`.
   - Fresh S0E/S5E with PROBE (5 min each): best probe cost 10 / 11. Elite refinement (5 min, S8a from S5E_0g23_5_75, S8b from S0E_0g23_1_55):
     best probe cost **6** (S8a_0g23r_4_1), and 7, 7.
   - 40s fill attempt: S8a_0g23r_4_1 and 5_2 → 0 dead / **5** wiped-out slots. patac6 for 4 min → **0 dead / 3 wiped-out slots** on both
     (413 / 414 white = 78.1% / 78.3%, every letter crossed). `examples/g23_*`. **Best result so far by a wide margin.**
   - lnsdrive (200s, radius 4): no gain. themeswap with SWAP_REPAIR=60 (360s): no gain (BLUEBANDS and CUBES swaps tie at 3).
     The remaining slots are in the lower-left (column 2/3 downs from row 10, plus a row-19 across).
   - patac6 was the step that worked here (5 → 3 in 4 min); longer patac6 runs with more seeds are the obvious next try.

19. **Longer patac6 on the 23×23 best** (`scripts/p6round.sh PREFIX START SEED SECS TAG`, `p6roundT.sh` takes env TEMP; GN/TB env):
   - Round 1 (5 min, from the 3-slot patterns, seeds 51/52): no gain on either layout.
   - Round 2 (5 min): layout 4_1 **restarted from its earlier 5-slot pattern** with seed 61 → **0 dead / 2 wiped-out slots**, 413 white
     (`examples/g23_4_1_pattern_dead0_wipe2.txt`). Layout 5_2 at TEMP=8 from 3 slots: no gain.
   - Lesson: **diverse restarts beat longer runs from the same state**. Next: many short restarts (different seeds, from the 5-slot and
     2-slot patterns) on layout 4_1.

20. **Browser web app** (`web/`, user request 2026-12-21; hosted copy is a private claude.ai artifact "Crossword generator").
   - The C tools compiled to WebAssembly with Zig (`pip install ziglang`; `web/src/build.sh`): unified generator `web/src/layout.c`
     (runtime N, groups file `GROUPSFILE`, all tuning via env: XSW, EDW, CRW, SWW, ...; `SEEDFILE`/`NOFIX` for elite runs; `WALL` deadline),
     plus exact4, exact_struct, exact_pat2, patac6 (`WALL` deadline, prints `ITERS`), pateval, lnsrepair. SIMD build is about 88% of native speed.
   - `web/js/worker.js`: minimal WASI runtime (15 syscalls) with an in-memory FS. `web/js/engine.js`: worker pool (one per core,
     hard timeouts by terminate + respawn) and the pipeline ported from Python (layout checks, layscore v2, probe, full attempt,
     patac6 restarts, lnsrepair repair, solution verification, session JSON). `web/js/app.js` + `index.html`: UI (metro line of 4 stages
     with toggles and budgets, live grid, ranking table, sessions in localStorage, copy-to-clipboard export since downloads are blocked
     in the hosted page).
   - `web/build_data.py` regenerates `js/wasm.js` (base64 tools) and `js/wordlist.js` (Crossword Nexus list, scores 30+, gzip+base64).
   - Tests: `web/test/e2e.js` (Node, worker_threads) and `web/test/browser.py` (Playwright + /usr/bin/google-chrome). JS layscore matches Python exactly.
   - In a 2.5-min Chrome test with 2 workers on 23×23 it reached **0 dead / 1 failing slot** (best result so far; randomness helps, more cores help more).

21. **User's own find + web app update (2026-12-22).**
   - The user found a 21×21 pattern in the app with 0 dead / 0 failing slots. It fills only with the 30+ list (0.3s with `acsolve`); at 40+
     the solver proves it impossible, at 45+ 13 slots wipe out, at 50+ the slot I_R (col 6, rows 4–6) has no word. That fill has 66 of 116
     entries below score 50. It uses STUFFERS for the STOCKINGSTUFFERS family, which is **not** an approved alternate (asked the user). Files: `/home/claude/u1/` (not committed).
     Lesson: "0 failing slots" means propagation passes, not that a fill exists; the min score in the app matters.
   - Web app changes: theme families are rows of two boxes (preferred word + alternates, Optional tick, remove ×) with a "+ Add family"
     button and a bulk text import/export; sessions are a list kept in IndexedDB (rename, save as copy, new, load, copy, delete with
     confirm, import pasted), and the current session saves when a run starts, every 15s and when it ends; both layout stages have
     "Stop early once a pattern has 0 dead squares and 0 failing slots" (engine `stopOnClean`, `Pool.cancel(tag)`, refine stage skipped
     if a clean pattern exists; stages report why they were skipped); WCAG 2.2 AA colours (text ≥ 4.5:1, borders/graphics ≥ 3:1 in both
     themes, grid is white/black in both themes), axe-core reports no violations in light or dark, before or after a run
     (`web/test/browser2.py`; `web/test/earlystop.js` checks the early stop).

22. **Web app update (2026-12-22, later).** Per-family "Forms" toggle + "Forms: toggle all" (forms of every word in the family:
   plural/singular, past, -ing, +y; kept only if in ENABLE, `js/english.js`; compounds get plural/singular of the last word; listed
   under each row; bulk text uses a + prefix). Early stop is now "dead ≤ X, failing ≤ Y" per layout stage (engine `stopAt`).
   Restart lengths are drop-downs with Auto (layout 30/40/60 s by size, fill 120 s or 90 s with 8+ workers). New repair method:
   **black-square flipping** = `patac6` with env `FLIP=2` (steepest descent: singles, pairs within distance 3, swaps one-near/one-anywhere
   keeping the black count, tabu, radius widening to 4, slack tie-breaker `FLIPSLACK`=0.02·Σlog10(1+domain)). Test: 23×23 4_1 went
   5 → 4 failing in under a minute (pure flips without the slack tie-breaker found nothing). Layout generator candidate buffer
   raised to 1,000,000 (forms make families bigger). axe-core: no WCAG violations in either theme.

23. **Web app: export / families / pasted layouts (2026-12-22).** The artifact now declares the `downloads` capability.
   "Export run results (.json)" (format 1: settings, families text, config, cores, log, `results` = engine.exportJSON(): layouts with
   features, m0, struct, probe, full, best, patterns; rejected snapshots with reason; events {t, layout, source, dead, wipe, white, prev,
   improved}). **When the user uploads an export, run `python3 bench/analyze_export.py FILE.json`** to see feature predictiveness and
   which methods improve; refit `layscore` weights from it (see `bench/lsfit.py` for the leave-one-family-out method). Full-attempt results
   are now stored in `L.full` (no longer overwrite `L.probe`). Sessions keep layout ids, focus, rejected, events and stats.
   "Copy all families" / "Paste families…" (clipboard, falls back to the text box). "Run on your own layout": paste a grid; theme-word
   letters become the layout, black squares the starting pattern; engine.importLayout + engine.focus (ranked first in refine, full, fill).

24. **Layout score v3 from the user's run (2026-12-22)** (`bench/fit_v3/`: the export, feature extraction `feats.py`, fits).
   - Export: 1,160 layouts (21×21, **74% fill / 114 blacks**, min score 50, 16 workers), 564 with a start; events/rejected were empty
     (the session predates that logging). Outcome = min(probe, full, best) cost, no start = worst.
   - Current v2 on it: Spearman 0.13, AUC 0.57, and its top 10% averaged cost 44.4 vs 42.1 overall (worse than random: the "usually off").
   - Best model fit on this run alone (cross_mean, long9, meanlen, cong5, density): held-out-family Spearman 0.31, but **−0.25 on the
     old 77-layout dataset** (78% fill): which features matter depends on fill % and on what the generator already optimizes
     (density, edge_need, crowd, long9 flip sign between datasets). Gradient boosting: no held-out skill (memorizes families).
     Family membership alone predicts 0.37: siblings resemble each other more than features capture.
   - Features with the same sign in both: gap1 (−), sandwich (−, ≈ gap1), room_p10/room_mean (+), weak_letters (−), cross_mean (+).
     Pooled fit (both datasets, z-scored targets, equal weight, sign-checked) → v3 = room_mean + gap1: new Spearman 0.21 / AUC 0.62 /
     top-10% cost 33.9 (vs 44.4), old Spearman 0.42 / AUC 0.73. A static score explains only part of the outcome; probes decide.
   - Ideas: penalize gap1 in the layout generator; more exports at other fill % and sizes, then refit with fill % as an input.

25. **Layout search aimed at v3 (2026-12-22).** Generator (`web/src/layout.c`) gained `GPW` (penalty per one-square gap, default 30)
   and `RMW` (reward per unit of average crossing room, default 38) in its internal score; web app toggle "Favour room for crossing words
   and avoid one-square gaps" (on by default; exports record `gen` per layout; `bench/analyze_export.py` compares start rates on/off).
   GPW=60/RMW=77 (the analysis ratio at full strength) stopped the generator from placing all 27 families in 25 s; 30/38 is reliable.
   - 4-min A/B (2 workers, 21×21, 74%): old 21 layouts / 3 starts (best 11), new 10 / 1 (best 12); mean v3 −1.99 → −0.26, gap1 19.9 → 15.4.
     Too small to conclude; the new setting also produced fewer snapshots in the same time.
   - **Within one generator run, v3 does not predict which snapshot fills better** (user data: mean within-family Spearman 0.03; the
     family's best layout is in its top v3 half 49% of the time). So snapshot picking stays "spread over the run" (`pickByScore` off).
   - **Probe noise** (8 layouts × 3 re-probes, native): getting a start is fully repeatable; the cost is noisy (e.g. 8 → 14/26/25,
     8 → 10/10/27). Judge scores mainly on start rate (AUC); compare costs as best-of-several.
   - Machine changed during the pause: old `-march=native` binaries in `/home/claude/cw/ac` crash with "Illegal instruction";
     rebuild from `web/src` (exact_pat2, pateval rebuilt; others not yet).

26. **Second user export (2026-12-22 15:06; `bench/fit_v3/user_run_20261222-1506.json`).** The user's theme is now **22 families**
   (export `familiesText`): STOCKINGSTUFFERS, BLUE*, GOLD* and BLUEFERNS families dropped; word forms on (+); new alternates such as
   SCENEBOOK, EXITGAME, ESCAPEGAME, TRAINPUZZLE, WOODCARVE… (user-approved in the app). Run: 21×21, 74% fill (114 blacks), 50+, 16 workers,
   40 min, older app version (score = v2, no `gen` field). 1,739 layouts, 741 with a start, 485 rejected by the word check.
   - **Out-of-sample check of v3** (never fit on this data): Spearman 0.26, AUC 0.65, top-10% start rate 0.58 vs 0.43 overall; v2 here
     0.27 / 0.64 / 0.57. gap1 alone: −0.27 / AUC 0.65 (the strongest single signal again). Within-family v3 Spearman 0.15.
   - Layout #1434 (S0E) reached **0 dead / 0 failing** (328 white, 74.4%) via the full attempt, and 9 later anneal restarts found 0/0 variants.
     `acsolve` **proves it unsatisfiable at 50+** (4 seeds, 8–30 s) and at 45+; at 40+ it fills in 27 s with 52 of 115 fill words below 50
     (`examples/user_21x21_74pct_*`). Second time a 0/0 pattern proved unfillable at 50+.
   - Method events: probe 741/741 (first pattern), full attempt 4/16 improvements, **anneal restarts from existing patterns 0/150
     (300 s each), flip 0/16**. Suggests fill-stage time is better spent on fresh word-feasible starts and more layouts than on long
     restarts from the current best.

27. **Shorter restart recommendations (2026-12-22).** Both user exports (20 s layout restarts): the first snapshot of a layout restart gets a
   starting pattern 50% of the time, the second 39–43%, middle ones 27–33%, the last 16–18%. Time to the first complete layout (22-family theme,
   native): 0.1–0.8 s on 23×23; on 21×21 with GPW/RMW on, median ~3 s but 3 of 10 seeds took 24 s+ or never finished in 45 s.
   Web app Auto: layout restarts 15 s (≤23×23) / 20 s (larger), was 30/40/60; fill restarts 60 s, was 120/90 (300 s restarts improved 0 of 150).
   Drop-downs now offer 10/15/20/30/40/60 s for layouts and 30–300 s for fill; a saved value no longer offered falls back to Auto.

28. **First full fill + big web app update (2026-12-22).**
   - **Filled grid at 50+**: layout #1434 from the user's export (22-family theme, 21×21, 74%): its clean pattern is unfillable at 50+, but
     patac6 with the new clean-pattern fill check (1 s solve per clean state, penalty for unfillable ones) found a fillable neighbour in 60 s
     native: 327 white (74.1%), every letter crossed, all fill 50+ (`examples/user_21x21_74pct_FILLED_50plus.txt`). The web build of the
     new fill stage also filled it, in 178 s with 2 workers (passing over 34 unfillable clean patterns).
   - Web app changes (see `web/README.md`): acsolve in the browser for a real fill check of clean patterns, fallback fill at 45+/40+,
     fill stage with fresh starts and repairs (window, flip, theme-word swap), streaming layout restarts, family time allocation (UCB) in
     refine, A/B toggle, presets, progress chart, notifications/sound, grid problem highlights + slot details, hand editing, clue editor,
     .puz/ipuz/printable/answer-key exports. 0/0 early stop now means a complete fill.
   - The canonical patac6 is `web/src/patac6.c` (native `src/ac/patac6.c` is older: no fill memo, slack or UNSATP).

29. **Third user export (2026-12-22 17:14; `bench/fit_v3/user_run_20261222-1714.json`).** 21×21, 74%, **min score 55** (an earlier
   session that day used 60), 16 workers on an 8-core machine (`cores` 8): oversubscribed, so every timed job got about half a core.
   - **Bug found and fixed:** changing the grid size and pressing Run saved the *old* session with the *new* form settings; loading it
     later built a 19×19 engine around 21×21 layouts. The 54 s fill run that followed accounts for nearly all of the 1,467 "fresh starts"
     (only 16 produced patterns); natively, exact_pat2 finds a start on the top layouts in about 0.2 s for 10 of 10 seeds. Fix: the app
     keeps `sessSettings` (the settings the session's engine was made with) and saves those when the form differs; loading takes the grid
     size from the session's layouts and fill/score from its key; `engine.loadJSON` skips layouts of another size. Test: `web/test/browser6.py`.
   - Results (contaminated by the bug for the fill-stage counts): 394 layouts, 145 with a start (37%); best 0 dead / 6 failing at 55+; no clean pattern.
     Generator setting on vs off (mixed with refine): start rate 0.35 vs 0.40, best 6 vs 8: inconclusive. Improvements: full 3/16, swap 1/1,
     fresh 1/16, anneal 1/16, flip 0/4.

30. **A/B export (2026-12-22 18:14; `bench/fit_v3/user_run_20261222-1814.json`).** 16 cores, 16 workers. Several sessions in one log;
   the exported session is 21×21, **74%, 50+** (the export header said 78%/55+ because it read the form; fixed: the export now records the
   session's own settings). Generator setting (GPW/RMW) A/B, layout search, all sessions in the log: old 136 starts from 898 layouts,
   new 100 from 543. The new setting has a slightly higher start rate per layout (18% vs 15%; this session 0.32 vs 0.27, not significant)
   but makes ~40% fewer layouts in the same time (some restarts fail to place every family), so **old gives ~36% more starting patterns
   per minute**, and the best results came from old (layout search 4 vs 5 failing; refine 1 vs 3; best overall 0 dead / 1 failing, #519, old).
   78% fill is much harder (6–7% start rate vs 24–32% at 74%). Fill stage: full 6/16 improvements, fresh 2/90, anneal 0/65, flip 0/26,
   swap 1/7 (`analyze_export.py` now compares a swap with the layout it came from). No clean pattern.

31. **Regions + joint black/letter window repair (2026-12-22, research ideas #1/#2; `web/src/jointrep.c`, aclib gained `wild` cells,
   `sdrop` slots and `sheat` per-slot wipeout counts).**
   - Regions (open cells linked by slots, theme letters fixed): #1434's clean pattern splits into 4 (56/109/11/8 cells; region 0 is the
     unfillable one, found in seconds), but #519 and most near misses are one region (slots run through theme letters).
   - Joint window repair (fill outside a window with window cells "wild", then search black squares + letters inside): step A needed
     conflict-driven window growth (`sheat`) to succeed; step B is correct (with the true solution's outside letters it repairs a moved black
     square in 106 layouts) but with any computed outside fill it found nothing on #519, #1434 or the perturbed fill (thousands of black
     layouts per round, ring of 1–3 open letters): these grids' fills are globally coupled, so fixing the outside kills the window. Kept as
     `JOINT=1` (experimental), not wired into the app.
   - Useful part: `jointrep` default mode = diagnose: REGIONS, REGIONFAIL, and HOT slots (most wipeouts in a fill attempt) for a clean pattern.
     lnsrepair windows around #1434's hot slots gave ~29 clean alternative patterns per minute, but nearly every 2 s fill attempt **timed out**
     (not proven either way): the bottleneck on tight grids is fill-check speed, which motivates the propagation speedups (#3).
   - **Pushed further (user asked):** aclib now has per-slot word tables (`Slot.kind/nb/nwd/bt`, `init_dom`; whole-word slots behave
     exactly as before: same node counts on the 1434 fill), and jointrep's step A replaces edge-crossing slots by **length-bounded
     prefix/suffix slots** (affix tables built on demand). Step A then succeeds without growing the window, but step B still finds nothing:
     with the true solution's black squares in the window, runs still fail (e.g. row 10 needs VOICED but the outside fill gave `V??LAD`),
     because the parts of a line on both sides of the window belong to one word unless the window splits it. Encoding that exactly is
     the full joint problem (window black squares x all letters), which lnsrepair already does (exhaustive window layouts + full fill at
     clean leaves). Conclusion: on these grids the fill cannot be fixed outside first; progress depends on fill-check speed (#3) and on
     where windows go (hot slots). Debug env in jointrep: `ORACLE`/`ORACLEB` (feed a known solution), `DBG`.

32. **Hot-slot repair in the app + fill engine speedups (#3) (2026-12-22).**
   - App: a clean pattern proven unfillable now runs `jointrep` (diagnose: regions + hot slots, ~1 s); `engine.repair` then centres its
     lnsrepair window on a hot slot (target "any clean pattern", 3 s fill per clean leaf, 30 s), so repairs can act on clean-but-unfillable
     patterns (event source `hot`; stats `diagRuns`, `hotRepairs`); log names the failing region and slots. Test: `web/test/hotrepair.js`.
   - aclib speedups (all in `web/src/aclib.h`; `src/ac/aclib_web.h` is a copy): letter-mask cache per slot/position with a version stamp,
     residual supports, upper-bound letter masks (domains only shrink until undo), chunk lists of each (length, position, letter) so rare
     letters scan few chunks, early-out in restrict_ when nothing changes (plain OR path when the cache is cold), word counting over nonzero
     chunks with early break in the cell choice. Same node counts as before (pure speedups): full propagation 5–6 → 2.7 ms; #1434 clean
     pattern unsat proof 4.5/6.1/22.7 s → 0.6/1.0/2.7 s; empty 21×21 140-word fill 2.1/0.2/5.9 → 0.5/0.05/1.9 s.
   - **TOPK=30 cell window (Orca-style, default):** only the 30 undetermined cells with the longest crossings are scored. On themed clean
     patterns unsat proofs become instant (2–4 nodes; patterns that timed out at 20 s now 0.00 s); empty 21×21 similar to all-cells; TOPK=15
     was much worse on open grids (27–46 s). patac6 from #1434's clean pattern, 60 s, 4 seeds: clean states now get answers (43–368 unsat,
     ≤8 timeouts vs 1–2 answers and 35–58 timeouts before), 7.8k–156k iterations (vs 1–3k), 2 of 4 seeds filled at 50+.
     Browser: the clean-pattern proof takes ~1 s (was 12–40 s); fill stage filled #1434 in 67 s and 127 s with 2 workers.

33. **Weak-word budget (#4) (2026-12-22).** Inputs next to the quality score: "Weaker entries allowed [3] scoring at least [40]"
   (FIELDS `weakmax`, `weakfloor`; 0 turns it off; not part of the session key).
   - Word list: weak words (floor ≤ score < min score) travel in a separate pool file `xwb.txt`, one per line with a trailing `*`; the
     worker appends it to `d.txt` only for jobs with `budget` (engine.run sets it, plus env `WEAKMAX`, for every job with `dictExtra`;
     `noBudget` for the 45+/40+ fallback fills). The layout generator never sees it.
   - aclib: `load_dict` reads `word*` as weak (skipped when WEAKMAX=0, so behaviour is exactly as before: identical node counts),
     `strongb[L]` bitsets; after each propagation fixpoint `budget_step`: slots with only weak words left ("forced weak") > WEAKMAX fails,
     = WEAKMAX restricts every other slot to strong words; value order weights weak words 0.05 so strong words come first;
     `budget_excess()` (forced weak − WEAKMAX) is added to the failing-slot count in patac6, pateval and lnsrepair.
   - Engine: `verifySolution` accepts up to weakMax entries scored ≥ floor; `solution.weak` lists them (log, underlined on the grid,
     marked in the clue list). Tests: synthetic case (KODIAK and CATACOMB of the #1434 fill marked weak): native fails at budget 0/1,
     fills at 2/3; `web/test/budget.js` (WK=0: no fill; WK=2: fills and reports both weak entries).
   - On the real near misses: #1434's clean pattern needs more than 3 weak entries (proven); #519 needs more than 6 (root propagation);
     patac6 from #519 with budget 3 reached ~1,900 budget-clean states in 60 s (none fillable) vs none at budget 0.

34. **UI tidy-up (2026-12-22, user request).** Collapsible panels (disclosure buttons, `data-panel`, open/closed state in localStorage
   `xwgen-panels`): each stage's description and options fold under "Settings" with a one-line summary; Progress, Theme families, Grid and
   words, Best layouts, Finished puzzle open by default; Run on your own layout, Sessions, Log closed. Removed: the generator setting
   (GPW/RMW, now always 0) and its A/B toggle; the dead-squares early-stop input (stop is "failing slots ≤ N", dead fixed at 0); the full
   fill attempt's layout count (now one per worker); the 45+/40+ fallback toggle (fallback off, replaced by the weaker-entries budget).
   axe-core: no violations in either theme.

35. **Dark mode toggle + best grid per stage (2026-12-22).** Header button "Dark mode: on/off" sets `<html data-theme>` (saved in localStorage
   `xwgen-theme`, applied before first paint; follows the system until chosen; axe clean when toggled). Each stage's status line now ends with
   "Best grid in this stage: layout #N, D dead squares, F failing slots" (from `engine.events` between the stage's start and end times;
   "completely filled" if the solution came in that stage; notes when that clean pattern cannot be filled or is still being checked).

36. **Long fill words + theme-word moves (2026-12-22, user request).**
   - Data (exports 1506 + 1814): a forced long fill slot is a layout property. E.g. #532: WHITTLE and SCENEBOOK down column 2 force column 3
     white rows 2–18 (every letter needs a 3+ across), so a 17-letter down slot can never be broken. Nonogram-style line solving
     (`linesFeasible` / `forcedLongest` in engine.js, 2 ms per layout; sound: 0 violations on 706 real dead-free patterns) gives the shortest
     possible "longest fill run". Layouts forcing ≤12: start rate ~0.70, 50 of 54 near misses (cost ≤5); 13–15: 0.47–0.59, 1; 16+: 0.21, 3;
     ~35% of generated layouts have no valid black squares at all (now rejected in ms instead of 2–4 s of exact4/exact_struct).
     Patterns (layouts forced ≤12): longest fill ≤12 → 6.6% reach cost ≤5, 13–15 → 4.3%, 16+ → 1.4%. The only full fill's longest entry is 11.
   - App input "Longest fill word (letters)", default 12 (0 = off; `engine.longMax`): `forcedCheck` rejects layouts at evaluation
     (reasons in rejected; stats `forcedLong`, `forcedImpossible`), swap candidates must pass `linesFeasible`, `overLong` layouts
     from older sessions rank last and are skipped by the stages. aclib `LONGMAX` env (every job): `long_excess()` (slots longer than the
     limit with an open cell, not already wiped) is added to the failing count in patac6 / pateval / lnsrepair; pateval prints `LONG r c d L`
     (wipes entry with 5th field 1; grid slot details say "too long to fill"); exact_pat2 starts never use such runs.
   - **Theme-word relocation** (`relocateCandidates` / `relocateRepair`, fill-stage repair kind 'relocate', toggle "moving theme words into
     open slots"): keep the black squares, move one theme word (or a family alternate/form) into an open slot it fits exactly; checks
     incidental runs (real words and whole slots), coverage, edge rule; one pateval per candidate (12 per call); the best is kept if better,
     or a tie / near miss (≤ +2) gets a 20 s patac6 run and is kept only if it then beats the original. 7–19 candidates on the top near misses.
     A/B on the 6 best layouts of export 1814 (20 s each): relocate 1 improvement (2 → 1), plain anneal 1 (on a different layout).
     Browser: a move took the #1434 session from 1 failing to a clean pattern (then proven unfillable). Tests: `web/test/relocate.js`, `browser7.py`.
   - Fix: `loadJSON` drops patterns without text and keeps the export's `best` pattern (exports store only that one).

37. **Search-speed round (2026-12-22, user request: items 1–4 of the research list).**
   - Finding: the line check (entry 36) already removed the biggest waste: in export 1506, 607 layouts (35%) passed exact4, timed
     out in exact_struct (2.5 s) and then failed their 2 s probe; all are line-impossible (~10% of that run's worker time).
   - (1) **Line check inside the generator** (`layout.c`: `linesok`, penalty `LFW` when all families are placed, BEST only if it passes):
     8 runs × 20 s, 22-family theme: 153 usable snapshots vs 111 of 219, but only 29 of 60 sampled got a start in 2 s vs 44 of 60
     → same or fewer starts per minute. **Off** (`LFW` default 0; the JS check rejects those layouts in ms anyway).
     Longer rerun (user asked; seeds 11–18 × S0E/S5E × 20 s, every snapshot checked with the new exact_pat2, 2 s): off 515 snapshots,
     188 usable, 114 with a start (61%); on 280 usable (all), 180 with a start (64%). Per run: on had more starts in 10 of 16 (mean 11.3
     vs 7.1, paired t ≈ 1.7, not significant); first start earlier in 9 (off) vs 7 (on), median 3.3 s vs 2.6 s. The earlier quality
     drop did not replicate (small sample, old exact_pat2); the app-relevant measure (time to the first start) is a tie. Data: /tmp/lg (not kept).
     Short fill attempt (app probe: start + 8 s patac6, LONGMAX 12) on 26 sampled starts per setting: off median cost 10, mean 16.6,
     best 4, 13 of 26 at ≤10; on median 8, mean 13.3, best 2, 17 of 26 at ≤10. Leans toward on (small sample, probe cost is noisy).
     **Now on in the app** (user decision): layoutStage passes `LFW: 400` (LONGMAX comes from engine.run). App test (60 s): 10 evaluated,
     none rejected for no valid blacks / long fill (6 by the word-aware check), 4 of 4 kept got a start.
   - (2) **exact_struct dropped** from evaluate/import (L.struct = 'lines'): over both exports it rejected 26 layouts, all caught by
     the line check, and it never rejected one the line check passes; after the line check it was 'feasible' ~98% of the time.
   - (3) **Word-aware line check** (`src/lineprop.h`, in exact4 and exact_pat2; env `NOLINES` off, `LINEONLY` stop after it): nonogram
     line solving over runs that some word fits (okA/okD tables, LONGMAX applied in exact4 too), forced white/black cells, forced-black
     count vs budget; prints `INFEASIBLE (lines)` (engine reason "impossible (word-aware line check)", stat `lineWords`). On the
     exports (layouts passing the 12-letter line check): rejects 353 of 380 layouts that never got a start, ~0.1 s each native; 12
     layouts with a start are rejected, but all pass without LONGMAX and their patterns had 13–19 letter fill words (consistent).
     Forced cells also speed exact_pat2: 60 of 60 starts either way, mean 120 ms vs 167 ms. App test (90 s, 2 workers): 37 evaluated,
     30 rejected in ms (20 no valid blacks, 6 long fill, 4 word lines), 5 of 7 kept layouts got a start (`web/test/layoutchecks.js`).
   - (4) **Early rejection in patac6** (env `EARLY`, default 1): the acceptance threshold u is drawn before the evaluation; propagation
     stops once the non-long wiped slots exceed floor((cur − T·ln u + slack₀)/WP) − long slots (slack₀ = slack before propagation, an
     upper bound; long slots count once whether wiped or not: a first version subtracted them twice and wrongly rejected moves, found
     with an EARLY=2 debug run). 6 layouts × 2 seeds × 20 s: 8–43% more iterations, failing slots equal in 10 pairs, better in 2
     (4 → 3, 8 → 7), never worse. Prints `EVALS n early-skip a early-abort b` to stderr.

38. **Extra black squares in the last stage (2026-12-22, user request).** Fill stage setting "Extra black squares allowed" (`fill-xb`,
   default 2, 0 = hard limit; `engine.fillExtra`). During `fillStage` (wrapper around `fillStage0`) `engine.slack` = that number: the tools
   get `engine.tb` (= TB + slack) instead of TB, pattern checks use `engine.mw` (= minWhite − slack); `verifySolution` always accepts
   minWhite − fillExtra (a fill check may finish after the stage). patac6 env `TBSOFT` (the strict TB; set by `anneal` while slack > 0)
   adds `XBW` (default 4, < WP 15) per black above it, so patterns within the target win ties; the early-rejection bound stays valid.
   Logs and `solution.extraBlacks` / `solution.white` say how many extra black squares a pattern or fill uses. Browser test: log line
   "up to 2 extra black squares allowed (at least 325 white instead of 327)", axe clean.

39. **Supplementary word lists (2026-12-22, user request).** `web/tools/merge_wordlists.py BASE OUT [--kugelman F] [--nediger F]
   [--broda F] [--stwl F]`: Grawlix's default rescoring rules (github.com/jkugelman/grawlix `site/src/core/constants.js`, common scale
   60 good / 50 average / 40 okay / 30 not good / 20 junk / 10 offensive) applied to each list; base (Crossword Nexus) words keep their
   score, new words take the best rescored score. Sources on GitHub: jkugelman/wordlist (Kugelman list, MIT; mirrored Broda list, no
   formal license), bewilderingly/nediger-list (MIT). Spread the Word(list) (CC BY-NC-SA 4.0) is no longer mirrored there; the user would
   have to attach it. Result: base 251,147 entries at 50+, +112,655 new (Nediger 91,710, Kugelman 20,558, Broda 387) → 363,802; mostly
   long phrases (9+ letters), only ~3,200 new 3–6 letter words and those are largely obscure (SQL, GPU, TBQH, a typo YUCATN).
   - Failing-slot counts are **not monotone in the word list** (ac_deadcount skips dead slots, so a slot that gains words can make its
     neighbours fail): with the merged list 81 of 102 near misses showed more failing slots; not a valid comparison.
   - Real test: 15 closest near misses (exports 1506/1814), patac6 20 s, same seed, old vs merged: no fill either way. Merged reached
     clean (unsat) states on #1377 where old reached none; #1434's clean pattern stays unsat (proven); fill checks are slower with the
     bigger list (timeouts 16 vs 7 on #1434). Not adopted in the app yet (asked the user).
   - **Spread the Word(list) added** (user attached it; 304,410 entries; file not committed, CC BY-NC-SA 4.0): on its own it adds only
     11,188 words at 50+ beyond the base (469 of 3–6 letters). All four supplements: 367,091 at 50+ (`/tmp/lg/xw_all.txt` in the session).
     Same near-miss test with the four-list merge: **#1434 filled in 20 s** (seed 77; old list: no fill with that seed), using 7 new-list
     entries: TDOT, KEMING, DECE (Nediger), YPSI, APSCORE, AED (STWL), PNP (Kugelman), several obscure. Other 14 near misses: no fill
     (#1377 reached 23 clean but unfillable states). `examples/user_21x21_74pct_FILLED_mergedlist.txt`. Now in the app behind a switch (entry 40).

40. **"Use extra word lists" switch (2026-12-22, user request; on by default).** `web/js/wordlist_extra.js` (generated from the four-list
   merge: 129,067 entries not in the Crossword Nexus list, scores 30+, same `#score` format; header states the sources' terms; the file is
   CC BY-NC-SA 4.0 because it derives from Spread the Word(list)); attribution also in `web/README.md` and the app's word-list line.
   app.js: `WORDS_BASE` (main or the user's own file) + `WORDS_EXTRA`; `applyWordLists()` builds `WORDS` (main-list scores win) when the
   `xwextra` box (FIELDS) is ticked, clears `lsCache`, updates `#wlinfo`; called after loading, on toggle, after `applySettings` (guarded by
   `window.xwWordsReady`, since settings are restored before the lists load) and at each run, which also refreshes `engine.wordSet`,
   `engine.layscore` and `engine.wordScore`. 50+ words: 251k → 367k (30+: 435k → 564k). Run log states the word count and whether the extra
   lists are on. Test: `web/test/browser8.py` (info line both ways, run log, reload, axe clean).

41. **Long user run (export 2026-12-22 22:28, `bench/fit_v3/user_run_20261222-2228.json`).** 21×21, **80% fill (88 blacks), min score 55**,
   16 workers, 204 min, an **old app version** (no line checks, long-fill limit, weak budget, extra blacks or extra lists; exact_struct
   still on). 11,173 layouts, 2,193 with a start (20%), best 2 failing, no fill; 2,958 rejected by exact4, 42 by exact_struct.
   - **40% of its layouts (4,520) have no valid black squares** (JS line check) yet were probed (start rate 0): the current app drops them in ms.
   - Forced longest fill: ≤10 → start 36%, best 2, all 17 near misses (cost ≤5); 11–12 → 29%, best 12; 13–15 → 32%, best 10; 16+ → 23%.
     (At 74%: ≤10 and 11–12 both gave near misses.)
   - Feature check on layouts with valid blacks (AUC for a start / Spearman with cost among starts), held across all three 21×21 runs
     (2228, 1506, 1814): v3 0.56/0.05, 0.66/0.07, 0.62/0.13; **cross_mean 0.63/0.26, 0.63/0.23, 0.66/0.35**; cross_mean − 0.3·forced
     longest (z-scored per run) 0.64/0.31, 0.67/0.29, 0.72/0.37 (best everywhere). A fitted multi-feature model was no better than
     cross_mean alone on held-out runs. Within one generator run (family) cross_mean still barely ranks siblings (0.02–0.16).
     Pooled scale (layouts with valid blacks): cross_mean mean 2.7256 sd 0.2030; forced longest mean 11.06 sd 3.30. Adopted as v4 (entry 42).
   - Methods: anneal 6/357, flip 1/126, fresh 3/418, full 1/16, swap 0/19.

42. **Layout score v4 in the app (2026-12-22, user request).** `LayScore.features` now sets `f.forcedLong` (forcedLongest, reused by
   `forcedCheck`) and `f.score` = v4 (see Scores); `f.score_v3` kept. Check through the app's own code: AUC for a start 0.73 (v3 0.62) on
   export 1814, 0.68 (0.66) on 1506. Range on 1814: −2.8 … +1.8, median 0.36. Table help text updated. Sessions recompute scores on load.

43. **Code-review fixes (2026-12-22, user asked to fix all six findings).**
   - **Saved features:** sessions store each layout's `feat` + `featKey` (word list | min score | v4); `Engine.scoreLayout(L, saved)`
     reuses them when the key matches, else recomputes but reuses the saved forced-longest value (word-independent). Reloading the
     11,173-layout export: 34 s → 1 s; with another word list 12 s (no line solving). The app loads with `loadJSON(j, {defer: true})`
     (mismatched layouts keep their saved score, `featKey='stale'`) and then runs `engine.rescore()` in the background (yields every
     250 layouts; one rescore at a time). Test: `web/test/rescore.js` (SMALL=1 for the 703-layout export).
   - **Rebuildable extra list:** `python3 build_data.py --extra [--stwl FILE] [--sources DIR] [--base FILE]` clones jkugelman/wordlist,
     bewilderingly/nediger-list (and the Crossword Nexus list) into `../wordlists/`, runs `tools/merge_wordlists.py` and writes
     `js/wordlist_extra.js`; without `--stwl` it warns and builds from the other three (user decision). The rebuild drops 275 junk
     entries the one-off build had (Crossword Nexus entries with digits stripped: DMOVIE, AUDIA, THERDDOCTOR); now 128,792 entries.
   - **Relocation retries:** `relocTried` keys use `hashStr(pattern)` (FNV-1a) instead of the pattern length (constant per grid).
   - **Score scale per word list (user decision: own scale):** `LAY_SCALE` main 2.7256/0.2030, extra 2.7413/0.2107 (cross_mean over
     the same 8,255 layouts with valid blacks from runs 1506/1814/2228, each at its own min score; the main values reproduce exactly).
     `LayScore(words, {scale, key})`; the app picks the scale from the switch. Switching rescores every layout (log line); the switch
     and the word-list file input are disabled during a run (changing lists mid-run would hand later jobs another dictionary).
   - **Soft black target in flip and window repair:** patac6 FLIP mode adds `XBW` per free black above `TBSOFT` (EVALF); lnsrepair reads
     env `TBSOFT`, `XBW`, `BESTXB` (extra blacks of the pattern to beat) and ranks results by failing·15 + extra·XBW. Native check: flip
     on one layout ended at 111 blacks without the target vs 108 with it (same 7 failing); a window repair found 7 failing with 109 vs 110.
     The engine passes them when last-stage slack is on (hot-slot repairs accept any clean pattern within the budget).
   - **patac6 early rejection:** the acceptance draw is used only if drawn for this move (`drawn` flag), not left over from an earlier one.
   - App test hook `window.__xw` (engine, saveSession, loadSession, DB) for browser tests; `web/test/browser9.py` checks the switch lock,
     rescoring, reload reuse and axe (no violations).

44. **Theme update + user run 2313 (2026-12-22 23:13; `bench/fit_v3/user_run_20261222-2313.json`).** Theme section, `groups.txt` and the
   app's default families now hold the user's 22-family list. Run: 21×21, **80% (88 blacks) + 2 extra, 55+, weak budget 3 at 35+,
   longest fill 10**, extra lists on, 16 workers, 31 min. 1,188 layouts, 618 with a start, **22,615 clean patterns proven unfillable**,
   8 layouts' best patterns clean (0/0; #253, 611, 839, 1184–1189). Their "clean" relies on the weak budget (L253/L839 have slots with no
   55+ word). acsolve: **all 8 unsat even with 12 weak words down to 40**; the user's pasted 611-family grid has no fill even at 35+
   (dead square r16 c4: `?T??M?` down needs S, `?R???T??` across can't give one). patac6 + fill checks, 120 s each from these patterns:
   78%/55+ (L611) best 5 failing; 80%+2 at 50+ best 2 (L611), 3 (L839), 5 (L253); no fill. Conclusion: at 80% the clean check is far too
   weak a signal (fills fail by a wide margin); the only full fills so far were at 74%.

45. **User grids 2026-12-23 + weak budget only in the last two stages.**
   - Two hand-edited 21×21 grids (89 blacks, 79.8%, every letter crossed, all 22 families): no fill at 55+ (fail at root, both lists),
     50+, 45+ (proven), 40+ proven/timeout. Propagation wipes 25 → 20 slots at 55+ after the user's edits (8 at 50+); failures spread
     over the grid (row-19 `?X?` only fits AXE). patac6 120 s × 2 from the first grid: 80%+2 → 7/8 failing, 78% → 5/8 failing.
   - User: the weak-word budget made layouts look better than they were. Now `engine.budgetOn` (default true) is switched off by
     `strictStage()` around `layoutStage` and `eliteStage` (wrappers of `layoutStage0` / `eliteStage0`); `run()` adds WEAKMAX/budget only
     when it is on, so the full fill attempt, the black-square search and fill checks outside the layout stages keep it. Jobs keep the
     setting they started with. Help text and run log say so. Tests: `web/test/budgetstages.js` (unit), `WK=3 node web/test/layoutchecks.js`
     (real 45 s stage: 18 dictionary jobs, 0 with the budget), `WK=2 node web/test/budget.js` (fill check still uses it).

46. **Overnight user run (export 2026-12-23 08:43, `bench/fit_v3/user_run_20261223-0843.json`) + two fixes.** 21×21, **80% + 2 extra, 55+,
   weak budget 3 at 35+**, longest fill 10, extra lists, 16 workers, **9.3 h** (layout 180 min, refine 60, fill 320), app version before
   entry 45. 13,002 layouts, 6,998 with a start, 102k snapshots, **1.6 M clean-but-unfillable states**, 27 layouts with a clean best,
   all from 4 families (relocate 17, refine 9, swap 1). No fill.
   - **The budget made "clean" meaningless:** checked strictly at 55+ (no weak words) those 27 have 19–25 failing slots; none passes
     propagation at 50+ either; almost all are unsat even at 40+ or with 10 weak words ≥ 40. Cause: budget propagation keeps weak words in
     every slot and only fails when > WEAKMAX slots have nothing but weak words. Top 400 layouts by budget cost: strict cost ≥ 19 for all.
   - Strict 55+ patac6 (45 s, from 3 of the run's best layouts, best failing slots): 80% 8/9/10, **78% 2/3/6**, 76% 2/4/5, 74% 1/4/6 → the
     big lever is 80 → 78% (not adopted: user chose the two code changes below; default stays the user's setting).
   - Methods (fill stage): anneal from existing patterns 23/1,721 improvements, fresh 137/2,261, hot-slot repair 90/1,085, relocate 2/30
     and swap 1/3 (vs parent), flip 0/5; the fill stage spent 5 h on 4 families.
   - **Fix 1, honest budget scoring** (`aclib.h strict_excess(dead)`): after the budget-mode propagation, rerun propagation with strong words
     only (trail level, undone) and count slots wiped only there; failing += max(0, that − WEAKMAX) (replaces `budget_excess`) in patac6,
     pateval, lnsrepair. No budget → identical results. Clean grids from the run: 0 → 17–24 failing (strict counts 19–25). `budget.js`:
     WK=2 still fills the 2-weak test grid, WK=1 doesn't.
   - **Fix 2, fill stage spread over families** (`fillStage0`): candidates are one layout per family (ranked order); a family whose best cost
     hasn't improved for `staleMin` (10) minutes is set aside (log line, stat `famSetAside`); when all are set aside they all come back.
     Shares fresh 0.5 / repair 0.4 / anneal 0.1 (was 0.4/0.3/0.3). Test: `web/test/fillfamilies.js` (stubbed jobs: all 5 families get work);
     `STAGE=3 node web/test/fillcheck.js` still fills #1434.

47. **Longest fill word is a hard limit in the black-square search (2026-12-23, user report).** A user grid from layout search (78%,
   limit 10) had fill runs of 14 and 20 letters although the layout's forced longest run is 9: `long_excess` only added +1 failing slot per
   long run, so patac6 traded long runs for other failing slots. Now patac6 `longruns()` (runs > LONGMAX with a non-theme square) is a
   move constraint: a move may not raise the count (main loop and flip mode); a start that already has some (pasted grid, old session) keeps
   them until a move removes one (log "start has N fill run(s) longer than…"). lnsrepair's run table (`okR`) now also excludes runs with an open
   square over LONGMAX (it only had MAXFILL 12). exact_pat2 already never used them. Check (native, the user's layout, 78%, 55+, 45 s):
   from the user's grid 2 long runs stay 2 (budget full; removing them needs several coordinated moves); from 2 fresh exact_pat2 starts
   0 long runs at the end. `hotrepair.js` and `STAGE=3 fillcheck.js` pass (still fills #1434).

48. **Research round + idea 1, estimated fill count (2026-12-23).** Web research (Orca, Dr.Fill, Botea & Bulitko's optimization
   crosswords, constraint-solving literature) → 8 ideas, ranked in the user's planning doc "Crossword generator improvement plan"
   (claude.ai artifact https://claude.ai/artifact/7kWtsufxbpWUPoFthgjVBi; status column per idea). Idea 1 tested:
   - `web/src/bpest.h` (`bp_estimate(iters,&e1,&its)`): after arc consistency, log2 estimated fills by belief propagation between
     crossing slots (letter messages per cell, damped 0.5, Bethe estimate log Z = Σ_s log Z_s − Σ_cells log Z_c; exact on a tree) and the
     independent first-moment estimate e1. `web/src/fillest.c` = CLI (`fillest GRID DICT [iters] [solve_secs]`, prints `EST … e0 e1 bp`
     and optionally the solve `RESULT`). ~66 ms per 21×21 grid with 30 rounds natively (8 rounds: 41 ms, AUC 0.83; 3: 23 ms, 0.82).
   - patac6 gained experiment env: `CLEANDUMP=file` (append every new clean state + its fill result), `NOSTOP` (keep going after a fill),
     `BPW`/`BPREF` (penalty BPW·min(15,(BPREF−est)/10) on clean states). Defaults off → behaviour unchanged; wasm not rebuilt.
   - Prediction (clean grids, labels from the solver): #1434 at 50+ (882 grids from patac6, 105 fill / 777 unsat): bp AUC 0.95, e1 0.93,
     product of domain sizes 0.82; fill median 2^75 vs unsat 2^32. #700 (export 1814) at 45+ (834: 600/234): bp 0.87, e1 0.82, e0 0.51.
     Failing-slot count is 0 for all (AUC 0.5). Across exports' best grids the separation is confounded with fill % (74% vs 80%).
   - **Steering by it did not help:** patac6 on #1434 50+, 60 s × 6 seeds: BPW=0 filled 4/6; BPW=1 BPREF=100 2/6; BPW=1 BPREF=60 2/6.
     Not adopted in the search score. Next uses to try: longer solves for high-estimate timeouts (timeouts' median 2^66, close to fills),
     rank families in the fill stage by their clean grids' estimates. Data: /tmp/est (not kept).

49. **Estimated fill count in the app, for the user's own A/B test (2026-12-23).** User wants a longer test of idea 1 on their 16 cores.
   - Last-stage setting "Estimated fill count" (`fill-bp`, FIELDS): Off (default) / Steer by it / A/B test. `engine.bpMode`, `bpRef` (60);
     `anneal()` in the last stage (`inFill`, flip mode excluded) passes `BPW=1 BPREF=60` when the run's arm is 1; A/B alternates arms per
     patac6 run (`abCount`). Each run → `engine.abRuns` {t, layout, family, source, arm, secs, solved, clean:[solved,unsat,timeout]}
     (session + export), stats `abRuns`, `abFills0/1`. In A/B mode a fill does not stop the run (`foundSolution` skips `stopFlag`; run start
     no longer stops on an existing solution), so long runs collect many trials; the first fill is kept as the result.
   - patac6.wasm now includes `bpest.h` (BPW default 0 → unchanged); `CLEANDUMP` is native-only (`#ifndef __wasi__`): append mode needs
     `fd_fdstat_set_flags`, which the app's WASI runtime lacks (LinkError, every run ended at once until excluded).
   - `bench/analyze_export.py` prints an A/B section: runs, run-minutes, fills per run and per run-hour per arm, two-proportion z, families
     with fills. Test: `BPMODE=ab STAGE=2 node web/test/fillcheck.js` (writes /tmp/fillcheck_export.json): 3 runs, arm 0 filled at 54 s, the
     stage went on. browser9 + a load check: no page errors, axe clean.

50. **Idea 2: recombining black-square patterns (2026-12-23).** Offline driver `bench/recomb/recomb.py LAYDIR TB LONGMAX ARM SEED BUDGET OUT`
   (native tools in /tmp/r2/bin; env S/S2/RS/K/BAND/OPS): pool of a layout's patterns; crossover = row cut, column cut, or B's squares in a box
   around one of A's failing slots; a band (2 squares each side of the seam, or a 1-square ring round the box) is reopened and re-solved by
   lnsrepair (bestwipe 1000 = take any valid child, ≤10 s), then patac6 for the rest of 30 s. Parents: tournament of 2 from the top 6, the other
   from the top 10 differing in ≥12 squares. Arms at equal time (5 min, 1 seed, 30 s units): fresh (exact_pat2 + patac6), recomb (3 fresh,
   then crossovers), restart (3 fresh, then patac6 from a top-6 pool pattern). Results (`bench/recomb/results/`):
   #1434 74%/50+: fills in 0/10 fresh, 2/8 restart, **7/12 crossover runs**; overnight layouts at 78%/55+ strict (best failing slots
   fresh / recomb / restart): #11084 7/7/6, #11131 8/7/7, #12303 4/3/3. (#12183 gets no start at 78%.) One seed: suggestive only.
   - In the app (user chose to build it now so their runs measure it): last-stage setting "Recombine patterns" (`fill-rc`: Off default / On /
     A/B test). `engine.rcMode`, `recombine(L, secs, meta)`, `recombineJob` (A/B: arm 1 crossover, arm 0 plain patac6 run from a top-6 pattern,
     same 30 s), `uniquePatterns`; fillStage0 gives it 25% of runs (other shares scaled by 0.75) on layouts of the top topK·3 families with ≥2
     distinct patterns. `rcRuns` {t, layout, family, arm, op, secs, solved, cost, prev} in session + export; stats recombRuns, recombNoChild.
     `anneal()` takes a `meta` out-param (solved). `abTesting()` = either A/B on → a fill does not stop the run.
   - **Fixed a regression from entry 49:** the stop-after-fill edit had commented out `this.onSolved(...)` and `this.update()` in
     foundSolution (one line with `//`), so the "Crossword filled!" alert/sound did not fire (09:57–11:03 versions).
   - `bench/analyze_export.py` prints a recombination A/B section (fills per run / run-hour, improvements, by cut, z, families).
     Test: `RCMODE=ab STAGE=3 node web/test/fillcheck.js`.

51. **User A/B runs of the fill-count estimate (exports 2026-12-23 10:30 and 11:12, `bench/fit_v3/user_run_20261223-1030.json`, `-1112.json`).**
   16 workers; app version before recombination (no rcRuns). 10:30: 21×21, **78%, 55+**, +3 extra blacks, 26 min (last stage ~10 min):
   148 runs (74 per arm), **no run reached a clean grid**, so steering never acted (it only scores clean grids): the arms are identical
   by construction; best 1 failing (#483). 11:12: **76%, 50+**, 14 min (last stage ~4.5 min): 78 runs, 10 reached clean grids
   (off 501 unsat + 78 timeouts, steering 89 + 77; steering visits fewer clean grids), 0 fills in either arm; three layouts got clean
   but unfillable patterns (#260, #266, #276). No evidence either way; a useful test needs settings where fills happen (74%/50+) and a
   long last stage (≥ 60 min).

52. **Second full fill, found by the user's app (export 2026-12-23 11:26, `bench/fit_v3/user_run_20261223-1126.json`).** 21×21, **74%, 50+,
   weak budget 3 at 40+, longest fill 11**, +3 extra blacks allowed, extra lists on, 16 workers, 12 min, estimate A/B on (recombination
   not loaded: old page). Layout #128 (S5E family), filled at 11.4 min by a fresh start (+17 s patac6) in the steering arm (arm 1: 1 fill
   of 17 runs; arm 0: 0 of 18 — not evidence). 328 white (74.4%), 0 extra blacks, every letter crossed, 117 fill + 22 theme entries,
   longest fill 11. Fill scores: 3 weak entries at 40 (ENM, FIBA, NACIO), 37 at 50, rest 54–90; 10 entries from the extra lists (ASKIA,
   DIYS, ENM, ENTREMET, IMNEW, LENAE, PASEK, RASAM, TULSI, YONC). `examples/user_21x21_74pct_L128_FILLED_3weak.txt`.
   Strict 50+ (no weak words): this pattern has 4 failing slots (acsolve fail_root); patac6 90 s × 2 from it (TB 117, TBSOFT 114) reached
   0 dead / 1 failing at 330 white, no clean state (`examples/user_21x21_74pct_L128_strict50_wipe1.txt`).

53. **Idea 3 feasibility: core first, then extend (2026-12-23).** `web/src/corefill.c` (native only, not in the app): fills just a window of a
   black-square pattern (cells outside wild, slots with no cell in the window dropped; args grid dict r0 c0 r1 c1 secs seed).
   `bench/core/core.py` (results in `bench/core/results/`): arm core = corefill a random window among the 8 theme-densest 9×9 windows on the
   start pattern's black squares (≤4 s), fix its inner 7×7 letters (15–23 fill letters) as extra fixed letters, then patac6 for the rest of
   30 s; arm plain = patac6 30 s from the same start. 4 min each, 1 seed: #1434 (74%/50+, from its clean unfillable pattern) fills core 2 /
   plain 3 (of 8 runs each); #128 strict 50+ (from the 1-failing pattern) best 1 / 1, no fills; #12303 at 78%/55+: **every dense window fails
   propagation on the start pattern** (2,226 fail_root), so a core with fixed black squares is impossible there. So fixing a filled core does
   not kill the extension (unlike entry 31's outside-first repair), but gives no gain at 74%, and at 78% the core must search black squares
   too (the full idea 3 build: patac6 limited to a window with outside slots dropped, a core fill check, then extension).

54. **Idea 4: theme alternates inside the fill (2026-12-23).** `web/src/aclib.h` env `THEMEALT=file` (no env = unchanged; wasm not rebuilt):
   lines `O r c` (theme square whose letter the fill may change) and `S r c d w1 w2 …` (slot at r,c dir d may only take these words);
   setup_grid opens the O squares and `ta_apply()` restricts those slots' domains, so acsolve / pateval / patac6 / lnsrepair all see it.
   `bench/themealt/mkalt.py LAYDIR` builds the file: every theme entry with a same-length word from its own family (forms on, via
   `fam.js` + the app's `wordForms`) becomes variable (coverage kept: each slot stays in its family); squares shared with a fixed theme
   entry stay fixed; `dalt.txt` = d.txt + all family words. 7–10 of 22 entries are variable on the near misses (WAFER/COOKY, SHELF/CUBBY,
   BOOKNOOK/WOODNOOK, EXIT/GAME/GAMY, TELESCOPE/FARSCOPES, HALARA/ATTIRE/OUTFIT, DANDELION/CHOCOLATE…).
   Results (`bench/themealt/`, patac6 6 × 30 s from one start, plain vs alternates): #128's fill pattern at strict 50+ 4 → 2 failing
   (pateval only); #1434 74%/50+ fills 6/6 plain vs 4/6 alt; #128 strict best 1 vs 1 (no fills); #12303 78%/55+ 4 vs 4; #11084 median
   9 vs 7, best 6 vs 5. Small gain on one 78% layout, none elsewhere. (A first run read the dead-square column as failing slots; rerun fixed.)

55. **Theme alternates in the app, for the user's A/B test (2026-12-23, user decision after entry 54).** All wasm tools rebuilt with the
   THEMEALT hook. Last-stage setting "Theme alternates in the fill" (`fill-ta`: Off default / On / A/B test; `engine.taMode`).
   `engine.themeAlt(L)` (cached on L as non-enumerable `_ta`): entries (≥3 letters) with a same-length word in their own family
   (engine.groups, forms included) → THEMEALT text, `open` squares (not shared with a fixed entry), `slots`, `words`. `anneal()` in the
   last stage (flip excluded): arm 1 adds `ta.txt` + env THEMEALT and appends the alternates to the job's extra dictionary; arm 0 runs as
   before; A/B alternates per run (`taCount`). Records `taRuns` {t, layout, family, source, arm, secs, solved, cost (scored WITHOUT
   alternates), prev} (session + export); stats taRuns, taFills0/1. `verifySolution(L, sol, ta)` accepts changed squares only inside `open`
   and only family words in each variable slot; `foundSolution` stores `solution.themeChanges` [{from,to}] and logs them. fill checks of
   registered clean patterns (checkFill) and window/flip repairs do not use alternates. `abTesting()` includes taMode 'ab'.
   `bench/analyze_export.py` prints a theme-alternates A/B section. Test: `TAMODE=ab STAGE=3 node web/test/fillcheck.js`: arm 1 filled #1434
   at 14 s with BOOKNOOK → WOODNOOK (verified), arm 0 also filled; plain `STAGE=2 fillcheck.js`, `WK=2 budget.js`, browser9 (axe clean) pass.

56. **User A/B export 13:21 (`bench/fit_v3/user_run_20261223-1321.json`) + fill checks after the first fill.** 21×21, **74%, 50+**, weak budget
   3, longest fill 11, +3 extra blacks, extra lists, 16 workers, 105 min, estimate A/B and recombination A/B on (theme alternates not yet
   loaded). First fill at 14.9 min (layout #484, 331 white, no weak entries). **Estimate steering: 5 fills in 182 runs off vs 5 in 181 on
   (z = 0.0)** → steering does nothing (steering visits fewer clean grids: 6.0 vs 13.3 per run). **Recombination: 0 fills in 58 runs vs 3 in
   59 plain runs from the best patterns (z = −1.7)**, median result cost 1 vs 0 → leaning worse, not confirmed.
   - **Bug (user report):** after the first fill, registered clean patterns were never fill-checked (`registerPattern` gated checkFill on
     `!this.solution`): 109 clean patterns after the fill, 0 checks. Fixed: checks continue while an A/B test runs (`abTesting()`); later fills
     are kept in `engine.moreSolutions` [{layout, grid, t, weak}] (distinct, ≤200; session + export; log line "Another complete fill…"), the
     first stays the solution. `analyze_export.py` counts them. Test: `BPMODE=ab STAGE=3 fillcheck.js`: 6 fills in 3 min, 3 clean-pattern checks.

57. **A/B tests made independent (2026-12-23, user question).** Arms were assigned by separate alternating counters (`abCount`, `taCount`
   per patac6 run, `rcCount` per recombination job). Not synced, but deterministic alternation over concurrent, mixed job types gave uneven
   strata: export 13:21, steering off/on within recombination runs 36/18, within relocate runs 3/11, within plain anneals 17/26 (overall
   balanced 182/181). All 3 fills of the recombination control came with steering off. Now each test flips its own coin per run
   (`Math.random() < 0.5`), and every record carries the other tests' arms (abRuns: ta, rc; taRuns: bp, rc; rcRuns: bp, ta; via `meta`).
   `bench/analyze_export.py` prints an "A/B balance" table (runs/fills per arm pair; older exports: recombination arm from the run source).
   Test: all three A/B on, `STAGE=2 fillcheck.js`: records carry every arm.

58. **Paired factorial experiments (2026-12-23, user asked for the most efficient multivariate testing).** Research basis: full factorial
   designs estimate every factor (and interactions) from the same runs (Fisher); common random numbers / paired seeds cut variance when
   outcomes correlate (efficiency ~1/(1−ρ); McNemar uses discordant pairs only); equal 50/50 allocation maximises power (bandits trade
   power for reward); sensitive proxy metrics for a rare north-star outcome; always-valid sequential p-values (Johari, Pekelis & Walsh,
   mixture SPRT) allow continuous monitoring.
   - Engine: `anneal()` in the last stage (not flip) with any setting in A/B mode becomes a **block**: all 2^m combinations of the varied
     settings (`expFactors(L)`: bp; ta if the layout has alternates) run at once from the same start pattern with the same patac6 seed
     (`anneal1` = one run; `meta.arms/seed/block/exp`). Recombination A/B (`recombineJob`): block of two runs with one seed, crossover of
     parent A (`pickParent`) vs a plain run from parent A; bp/ta get one coin per block (not compared inside rc blocks). Failed crossovers
     (no child) are recorded as trials (`noChild`). fillStage0 counts a block's parallel runs against the worker count (`expBlockSize`,
     pending is a Map of job → runs). Each run → `engine.trials` {t, block, exp, layout, family, kind, f:{bp,ta,rc}, secs, solved, clean,
     cost, prev} (session + export; old abRuns/taRuns/rcRuns no longer written). `expSummary()`: per setting, pairs inside blocks that differ
     only in that setting; outcomes fill / reached a clean grid / lower final cost; b/c discordant counts, P(on better) (Beta posterior),
     always-valid p (max Beta(1,1)-mixture likelihood ratio over time). Logged every 10 min and at the end of the stage; export has
     `experiments`. Help text `#abhelp` explains it; option label now "A/B test".
   - `bench/analyze_export.py`: "paired experiments" section (same statistics + exact McNemar mid-p, mean cost difference, factorial cells).
   - Tests: all three A/B on, `STAGE=3 fillcheck.js`: 3 blocks of 4, 12 trials, log lines; `RCMODE=ab STAGE=2`: 2 rc blocks; plain
     `STAGE=2` still fills; browser9 axe clean.

59. **Presets rebalanced (2026-12-23, user request).** Evidence from the exports with events (1506–1321): the global best mostly comes
   from layout-search probes in the first 5–10 min (e.g. 1321: cost 3 at 0.7 min, 2 at 2.4, 1 at 11.9), later layout time adds near misses
   only slowly; refine turns the best families into many near misses within ~1 min (1321: 11 of 34 cost ≤ 1 layouts, and the filling
   layout #484); every fill came from the full attempt / black-square search (1126 at 11.4 min, 1321 at 14.9 min; 1321 then filled 10 times
   in 20 min at a steady rate). New minutes (layout / refine / black-square search): quick 1.5/0.5/3 (was 2/1/2), balanced 6/4/20
   (8/6/15), long 15/10/95 (30/20/70), overnight 45/30/405 (90/60/330). Preset help text says most time goes to the last stage.

60. **User run 14:55 (`bench/fit_v3/user_run_20261223-1455.json`) + two fixes.** 21×21, **75%, 50+**, weak budget 3 at 30+, longest fill 11,
   +3 extra blacks, extra lists, 16 workers, 51 min (layout 5, refine 3, black-square search 43), all three A/B tests on. Fills at 27.2 and
   31.4 min (layout #452) and 50.8 (#434); fill checks kept running after the first (67 checks, 2,360 clean states proven unfillable).
   - **Set-aside bug 1:** a family at cost 0 can't improve its cost, so the family that filled (S0E-562171) was set aside ~10 min later
     and got no work until all families came back (46 min). Now a new fill in a family counts as progress.
   - **Set-aside bug 2:** every usable family's clock started at the stage start, so families that never got a run were "set aside"
     (369 set-asides). Now the clock starts when the family first gets work (`touch`).
   - **Alternates trials were scored unfairly:** the theme-alternates arm's final cost was scored without alternates (34 vs 128 "lower
     cost" for off). Trials with alternates are now scored with them open (`evalPattern(L, pat, ta)`, trial field `costTA`). Fills tie 1–1;
     recombination 0 vs 1 fills, 7 vs 12 clean, 8 vs 24 lower cost (leaning worse again); steering 1 vs 1.
   - Tests: `web/test/fillfamilies.js` (a filling family stays; only worked families are set aside), `TAMODE=ab STAGE=3 fillcheck.js`, browser9.

61. **Filled layouts first in "Best layouts" (2026-12-23, user question).** `ranked()` sorted by the layout's best pattern cost, and a
   filled layout's best pattern is often a different one (a clean one that didn't fill, or #434's 1-failing pattern), so filled layouts
   tied with clean-unfillable ones (or ranked below them) and were ordered by layout score. Now `engine.fillsOf(id)` (first fill + later
   fills) and `ranked()` puts filled layouts first (earliest fill first); the table says "Completely filled (N different fills)"; selecting
   a filled layout shows its first fill (viewCells, Copy grid). Later fills are still only in the export. Checked by loading export 14:55
   in the browser (#452, #434 on top; grid shows 328 letters), browser9 axe clean.

62. **Fills ranked by quality, one row each (2026-12-23, user request).** `engine.fillQuality(fill)` (cached per word list): average
   word-list score of the fill entries (theme entries by position or theme word left out), white %, min score, and ranking score =
   (average fill-word score + white %) / 2 (1 point of average score = 1 point of white % ≈ 4.4 squares on 21×21; user may want another
   weighting). `rankedFills()` lists every fill best first; `ranked()` puts filled layouts first by their best fill. The Best layouts table
   shows one row per fill (`data-fill` = index in `fillsOf`, "fill k of n", the three numbers), then layouts without a fill; app state
   `selFill {id, k}`; `fillFor(L)` = the picked fill, else the layout's best-ranked fill (grid view, Copy grid); default view = top fill.
   Export 14:55: #452 fill 1 avg 69.1, 75.1% → 72.1; #434 68.3, 74.4% → 71.4; #452 fill 2 67.0, 75.1% → 71.0. The Finished puzzle panel
   still shows the first fill found. browser9 axe clean.

63. **Fill ranking uses the 10 weakest words (2026-12-23, user request).** `fillQuality` ranking score = (average word-list score of the
   10 weakest fill entries + white %) / 2 (`q.worst10`; `q.avg` of all entries kept). Export 14:55: #434 46.0, 74.4% → 60.2; #452 fill 2
   45.0, 75.1% → 60.0; #452 fill 1 44.0, 75.1% → 59.5 (order changed from entry 62). Table text and help updated; axe clean.

64. **Finished puzzle follows the selected fill (2026-12-23, user request).** app.js `puzzleFill()`: the fill shown in the grid (picked fill
   row, or a filled layout's best-ranked fill), else the top-ranked fill; `finishedGrid()` (clues, .puz/.ipuz/printable/answer key) and
   "Copy filled crossword" use it; `#puzzleinfo` names the layout and "fill k of n". Fill letters now win over layout letters in the puzzle
   grid and the grid view (a fill with a theme alternate shows the alternate). Browser check on export 14:55: rows 1–3 switch the answers,
   a non-filled row keeps the top fill; axe clean.

65. **Code-review fixes (2026-12-23, user asked to fix all six findings).**
   - **Family rotation (regression from entry 60):** untouched families never went stale, so the last stage walked down the ranking and
     never returned to the best families (200-family simulation: ranks 38–51 late in the stage, no resets). Now only the top
     `win` = max(10, 5·topK) families take part; when all of them are set aside they all come back (log "every layout family in the top N…").
     Simulation: late work stays in the top 6, top family worked again, 9 resets. `fillfamilies.js` case 3.
   - **Repeated entries: finding was wrong.** aclib `propagate` already has uniqueness propagation (a singleton word is removed from every
     other same-length slot), so fills cannot repeat an entry (native check: a 3×3 grid whose only fill repeats words fails at the root;
     a distinct word square fills). Added only a last check in `verifySolution` (no repeated runs).
   - **Fill lookups cached:** `_fillIndex()` (layout → fills, keyed by first fill + number of later fills + layout count) and a cached
     `rankedFills()` (also keyed by word list). 13,000 layouts / 200 fills: rankedFills 17 → 0 ms, ranked 32 → 13 ms (the base sort).
   - **A/B trials:** a patac6 run that was stopped/cancelled (code −3) or killed by its timeout records no trial (its pair drops); a
     recombination with no child counts only if lnsrepair was not stopped (its normal time-limit kill still counts).
   - **Blocks only for `anneal` and `fresh` runs** (the ones fillStage0 weights by `expBlockSize`); relocation and recombination-On runs are single.
   - **Edge cases:** aclib `ta_open_squares()` opens a theme square only if every alternates slot covering it is a whole run (black square
     or edge at both ends); native test: a 2-letter alternates slot inside a 3-letter run keeps its letters (no fill), the whole-run version
     fills. Fills store `ws` (entry → score when found; `entryScores`) and `fillQuality` falls back to it when the current list lacks a word.
   - All wasm tools rebuilt. Tests: fillfamilies (3 cases), `WK=2 budget.js`, `hotrepair.js`, `TAMODE=ab STAGE=3 fillcheck.js` (fills,
     experiment log), browser9 + puzzle-panel check (axe clean).

66. **User run 16:15 (`bench/fit_v3/user_run_20261223-1615.json`) + a lost-fill fix.** 21×21, **72%, 50+**, weak budget 3 at 30+, longest
   fill 11, +3 extra blacks, extra lists, 16 workers, 49 min (layout 5, refine 3, black-square search 40, top families 20 → rotation window
   100), all three A/B tests on, app version of entry 65. **15 fills**: first at 10.4 min (#207, 2 min into the last stage), 10 of 15 on #207's
   family (S0E-680357, kept working because fills count as progress); all use the full 3 weak entries. Best ranking score 60.2 (#207 fill 1:
   worst-10 avg 48.1, 72.3% white); #256 46.1 at 74.1% → 60.1.
   - Paired experiments: **recombination 0 vs 5 fills, clean 1 vs 8 (always-valid p 0.035), lower cost 8 vs 27 (p 0.01)** → worse, consistent
     with runs 13:21 and 14:55 (its control, plain runs from the best patterns, made the fills); theme alternates fills 3 vs 2, clean 8 vs 6,
     cost 86 vs 79 (no clear effect); steering fills 4 vs 1, cost 1 vs 3 (too few).
   - **Bug: a fill was lost from the table.** Layout #269 (a theme-word move that tied its parent at cost 0) got a fill from the clean-pattern
     check while its short run was going, then `relocateRepair` dropped it (not better than the parent), so the fill pointed at a missing
     layout. Now `foundSolution` puts the layout back if it is missing, and relocation keeps a moved layout that has a fill or a running
     fill check. Also `fillQuality` initialises its cache when no word scores are set (crashed in a unit check).

67. **Recombination removed (2026-12-23, user decision).** After three user runs (13:21, 14:55, 16:15) all pointing against it, the
   "Recombine patterns" setting, `recombine` / `recombineJob` / `pickParent` / `uniquePatterns` and the fill-stage branch are gone (shares
   back to fresh 0.5 / repair 0.4 / anneal 0.1); `rcRuns` and the `rc` name in `expSummary` stay so old sessions/exports load. Estimate
   steering and theme alternates stay as A/B settings. Planning doc: idea 2 status Dropped, with the numbers.
   - Next-idea evidence: inside patac6, **~45% of clean grids are never decided** (fill check times out): 1,903 of 4,266 (run 14:55) and
     2,133 of 4,595 (run 16:15); the app's 60 s checks of registered clean patterns timed out 24 of 64 and 30 of 50 times.

68. **Do undecided fill checks hide fills? No (2026-12-23, user asked to measure).** `bench/undecided/` (prep.js builds the run's
   dictionary: main + extra lists, 50+ strong and 30–49 weak with `*`, plus layout folders from export 16:15; run1.sh = native patac6
   60 s per layout with WEAKMAX 3, LONGMAX 11, TB 126 / TBSOFT 123, 1 s clean checks, NOSTOP + CLEANDUMP; solve.sh = fillest solve + bp
   estimate). 8 layouts (one per family: #22, 37, 71, 169, 186, 207, 257, 23): clean checks 60 solved (all #207), 207 unsat, **381 timeout**.
   49 sampled timeouts (7 per layout) solved for 30 s: **1 filled** (#207), 11 unsat, 37 still undecided. The most promising undecided grid
   of 6 layouts (highest estimate) for 5 min each: **0 of 6 decided**. Estimates don't separate here (bp median 216 timeouts vs 205 unsat;
   everything is ~2^200 at 72% with the weak budget). Conclusion: timeouts are hard grids, not hidden fills; longer or estimate-ordered
   retries (idea 1 follow-up) are not worth building, and nogood learning (idea 7) would mostly turn timeouts into unsat proofs.

69. **Idea 5: fill engine speedups (2026-12-23, user chose 5 then 8).** Profile (gprof, hard grid from export 16:15 at 72%/50+, weak budget
   3, 367k-word list): `letmask` ~60% of solve time (each absent letter scanned its whole chunk list per position). Changes in `aclib.h`:
   - **Small-domain enumeration** (`ENUMMAX_DEF` 300, env `ENUMMAX`, 0 = off): a whole-word slot with ≤300 words computes the letter masks
     of all its positions in one pass over its words (`letmask_enum`) and caches them; word counts per position/letter likewise
     (`wcount_fill`, cache `wcv`/`wcc`).
   - **Compact word lists** (Orca): `cwlist(s)` = the domain's word indices, kept as a superset until the next undo (`cwinval` in
     `undo_to` / `init_dom`), refreshed by filtering the old list instead of scanning every chunk.
   - `forced_weak` cached per slot version (`fwv`/`fwc`); version counters `sver`/`gver`/`lmv` widened to 64 bits (a 32-bit counter
     could wrap within an hour of patac6, giving stale cache hits).
   - Tried and dropped (slower): a small-domain path in `restrict_` (bitset OR over letters stays faster), with or without compact lists.
   - **Exact:** identical node counts on all 30 decided grids of `bench/speed/set.txt` (5 solved + 25 unsat from the 16:15 layouts), on
     `tests/fixtures` (ingrid15 seeds 1–3, empty21 seeds 1–3) and identical pateval output on 24 pattern/env cases.
   - **Speed (native):** decided grids 5.05 s → 1.56 s total (~3.2×); hard grids 2.7× more nodes in 5 s (19,978 → 54,630 over 4 grids);
     fixtures 1.5–2.4×. Clean grids decided within the 1 s in-search check: 40 vs 31 of 126 (fills 7 = 7: the extra decisions are proofs).
     App tests pass (`STAGE=3 fillcheck.js` filled #1434 at 4 s, budget, hotrepair, fillfamilies, browser9 axe clean). Wasm rebuilt.

70. **Idea 8: smarter repair choice (2026-12-23).**
   - **Related-slots window** (`engine.repair(L, radius, secs, shape)`, shape `'related'`): reopens the target slot, every run crossing it
     and a one-square margin (Shaw's related neighbourhoods) instead of a square of radius 4; events source `related`. A/B on 4 near misses
     of export 16:15 (72%, main + extra lists 50+, no weak budget; `bench/speed/winab.js`, 3 runs per layout and shape from the same start):
     square 7 of 12 improved, mean 7.3 s per repair; related 8 of 12, mean 2.6 s (~3× more improvements per second).
   - **Method choice by measured success** (`chooseKind` / `noteKind` / `logKinds`, `engine.kindStats` {kind: n, wins, secs} saved in
     sessions and exports): fresh starts keep half the jobs; the other half go to the "deeper work" kind (anneal from the best patterns,
     window, related, flip, swap, relocate, whichever are on and possible) with the highest Thompson sample of Beta(1+wins, 1+fails)
     divided by mean seconds per job (prior 20 s), 10% spread evenly. Success = a fill in the layout's family, a lower best cost for the
     layout, or (layout already clean) a new clean pattern. Logged every 10 min and at the end of the stage ("deeper work by method").
     `repairShare` is no longer used. Tests: fillfamilies, `STAGE=3 fillcheck.js` (fills; log line), `SHAPE=related hotrepair.js` (clean
     patterns from hot-slot repairs), browser9 axe clean.

71. **Improve a finished fill (2026-12-23, user chose it).** `engine.polishFill(fill, opts)`: black squares and theme letters stay; for the
   weakest fill entries (bottom 10 + ties) it reopens the entry (window 0), + the runs crossing it (1), + the next ring (2, 3) and refills with
   acsolve, which got env `SLOTMIN=file` (lines `r c d n`: that slot may only take the first n words of its length table; the dictionary is
   sorted best score first, `_polishDict`). The target must reach T (min score, the 10th-weakest score, or its score + 1); every other
   reopened run keeps ≥ min(its score, T). Kept only if better (10-weakest average up; ties: fewer weaker entries, then the sorted score
   list), never with more weaker entries. First a whole-grid refill with at most K weaker entries scored F+ (WEAKMAX) for the (K, F) pairs
   whose guaranteed 10-weakest average beats the current one. Fills that used a theme alternate keep it (verify with themeAlt).
   - Finding: in every 16:15 fill the 10 weakest are the 3 weaker entries + seven 50s (30–48 entries score exactly 50), so only the weaker
     entries matter, and the black squares mostly force them (4 of 5 patterns have a slot with no word scored 41+).
   - 14 fills of export 16:15, 120 s each, 2 wasm workers (`bench/polish/polish.js`, results in `bench/polish/results/`): 10-weakest average
     up on 8 (+0.6 to +2.0; best fill's ranking score 60.22 → 60.97, #256 46.1 → 47.8 with the weakest word 30 → 35); the whole-grid step
     helped once (#169 45.5 → 47.5).
   - App: last-stage setting "Improve each complete fill" (`st-polish`, on by default; `engine.polishOn`, `queuePolish` runs one fill at a time
     after each new fill, 120 s, priority 2, updates the fill in place with `orig` kept; `polishPending()` is awaited before a run ends unless
     the user pressed Stop). Table row says "(weakest words improved)". Test: `web/test/polish.js`; `STAGE=2 fillcheck.js`, browser9 (axe clean).

72. **User run 18:35 (`bench/fit_v3/user_run_20261223-1835.json`).** 21×21, **72%, 50+**, weak budget 3 at 30+, longest fill 11, +3 extra blacks,
   extra lists, 16 workers, 33 min (layout 12, refine 5, black-square search 15), estimate and theme-alternates A/B on, app version of entry 70
   (no fill improvement yet). **5 fills**: the first at 12.5 min in the refine stage (#402's first probe), then #530, #443, #571 ×2 in the last
   stage. #402's fill has **no weaker entries** (all fill 50+; 10-weakest average 50.0, ranking 61.4, the best so far).
   - Method choice (entry 70) on real data: related 11 of 20 jobs succeeded (22 s each), flip 10/24 (17 s), swap 3/8, relocate 2/3 (71 s),
     window 0/2, anneal 1/1. Events: related 5/5 improvements, flip 4/9.
   - Paired experiments: estimate steering fills 0 vs 1, lower cost 0 vs 3 (no effect in four runs); theme alternates fills 1 vs 0, clean 12
     vs 6, lower cost 41 vs 30 (P(on better) 0.90, always-valid p 0.13: leaning on, not significant).
   - Fill improvement offline (120 s each): only #443 improved (47.5 → 48.0); the others are locked by their black squares.
   - **Test-script bug fixed:** `bench/polish/polish.js` and `web/test/polish.js` built families without word forms (themeSet lacked HEDGEHOGS,
     STITCHER…, so later fills failed verification and form words counted as fill). Now forms are expanded like the app. The app was not
     affected. 16:15 rerun with forms (60 s each): 7 of 14 improved, same sizes as entry 71 (#169 46.0 → 48.0).

73. **Estimated fill count removed (2026-12-23, user decision).** Steering by it showed no effect in four user A/B runs (13:21 5 vs 5 fills,
   14:55 1 vs 1, 16:15 4 vs 1 with cost 1 vs 3, 18:35 0 vs 1). The "Estimated fill count" setting (`fill-bp`, `#bphelp`) is gone from the page,
   FIELDS and the summary; `anneal1` never sets BPW; `expFactors` no longer adds `bp`; `abTesting()` = theme alternates A/B only. Kept for
   old sessions/exports: `bpMode`/`abRuns` fields and the `bp` name in `expSummary`. patac6 still has the `BPW`/`BPREF` env (default 0, unused).
   Planning doc: idea 1 Dropped. Tests: `TAMODE=ab STAGE=2 fillcheck.js` (fills, experiment log), browser9 (axe clean).

74. **Which theme words block 78%/55+? (2026-12-23, user chose the analysis.)** `bench/themeblame/blame.js OUT MIN K EXPORTS…` re-evaluates
   the best pattern of the K lowest-cost layouts of each export with native pateval (WIPES=1) strictly at MIN+ (main + extra lists, no weak
   budget) and attributes each failing slot to the theme entries whose letters it contains; `report.js` summarises (`results/report55.txt`).
   873 layouts from the five 55+ runs (0843, 2313, 2228 at 80%; 1030 at 78%; 1714 at 74%), 15,226 failing slots (mean 17.4 per layout;
   best strict counts: 1030 min 6, 2228 min 2, 0843 min 14).
   - **No single blocker:** 0 failing slots lack a 55+ word for their theme letters alone (failures come from crossings interacting);
     every family touches a failing slot in 50–76% of layouts; per theme letter the families differ only ~1.3× (1.40–1.72), letters
     0.87 (X) to 1.12 (U). Longest entries touch most (TRAINPUZZLE(S), NEEDLEWORK/NEEDLEPOINT, GREENHOUSE, NEEDLEPUNCH, STICKERBOOK ~2+
     per layout vs EXIT, FELT ~0.6); per letter the worst are NEEDLEWORK 2.14, TRAINPUZZLES 2.07, HEDGEHOGS 2.06, NEEDLEPOINT 1.94,
     GREENHOUSE 1.88 and the best TELESCOPE 1.29, DANDELION 1.43, TRACTOR 1.43, ADHESIVES 1.42 (relative; multi-counted).
   - The generator already picks the short alternates (WOODTRAIN 712 of 873, SCENEBOOK 792, EMBROIDER 765, TUFTING 757, WHITTLE 709).
   - Theme squares: 139–157 per layout (~146 = 33% of the grid, ~42% of the white squares at 78%); within a run they barely relate to
     failing slots (Spearman 0.01–0.27, narrow range). Conclusion: the limit is the total theme load, not particular words.

75. **Under-rated words scored 50 (2026-12-23, user question).** `bench/promote/promo.py`: Crossword Nexus words at exactly 50 (82,045 of
   3–15 letters) checked against Spread the Word(list) (≥55 = its top tier), Kugelman (≥60), Nediger (99), ENABLE and `wordfreq` (zipf).
   Rule "two of the other lists rate it top tier, or one does and zipf ≥ 2.5": 10,550 words (3: 132, 4: 187, 5: 397, 6: 933, 7: 3,129,
   8+: 5,772); samples look like ordinary good words (GOAT, AIRY, HUES, ABLY, IDLY, CANVAS, DOABLE, DUGOUT, FUNGI, SOFTLY, RAMEN) with
   some partial phrases (ATEIT, EVERSO, DIDUP). Frequency alone mostly finds names/abbreviations (BMI, LLC, NAACP); STWL alone mostly
   crosswordese (EWER, OOHS). `blame.js` got env `PROMO=file` (extra words counted as MIN+), but failing-slot counts are not monotone in
   the word list (entry 39), so its numbers (1030 mean 12.9 → 16.7, 0843 32.0 → 28.5) do not measure the effect; a real run does.

76. **Under-rated 50s count as 55, always on (2026-12-23, user decision: no switch, a disclaimer instead).** `promo.py LIST` writes the
   10,550-word list (entry 75 rule); `build_data.py --promoted LIST` → `js/wordlist_promoted.js` (gzip+base64, CC BY-NC-SA header).
   app.js `applyWordLists()`: WORDS is now always a copy; with the built-in main list (`builtinBase`, false after loading a word-list file)
   every promoted word scored exactly 50 is set to `PROMOTED_SCORE` 55; the key gets `|p10550`, so layout features rescore; `#wlinfo`
   says how many words count as 55 and why, and that a few are partial phrases. README documents it. browser8 + browser9 pass (axe clean).
   - Niche lists (user question): the known free niche lists are few: The Juggernaut Word List (South Asian diaspora, Sid Sivakumar,
     all scored 70) and the Expanded Crossword Name Database (names, minority/female representation, ~2,400 entries); the big lists have
     no topic tags. Topic tagging is possible with Open English WordNet (`git clone github.com/globalwordnet/english-wordnet`, CC BY 4.0:
     lexicographer files such as noun.food/plant/animal/artifact/body, ~6,700 topic-domain links like music or sport), single words mostly.

77. **Idea 6: singleton arc consistency before every fill attempt (2026-12-23).** `web/src/sac.h` `sac_run(secs, maxlet, …)`: for each
   undetermined square (fewest letters first, only squares with ≤ maxlet letters) and each possible letter: assume it, propagate, undo; a
   letter that wipes out a slot is removed for good and propagated; repeat to a fixpoint. Sound (0 = proven unfillable). aclib `solve()` now
   runs it first (env `SAC`, default 1; `SACSECS` cap 0.5 s and at most half the budget; `SACMAX` 20), so every tool that fills (acsolve,
   patac6 clean checks, lnsrepair leaves, jointrep, fill improvement) uses it. `SAC=0` = old behaviour (entry 69's node-count checks).
   `web/src/sacest.c` = test CLI. Data: `bench/sac/` (the 648 clean grids of entry 68, 72%/50+, weak budget 3, run 16:15's dictionary).
   - Clean grids: solvable 60/60 pass (sound); solver-proven unsat 206/207 caught; **1 s timeouts 336/381 (88%) proven unfillable**;
     median 27 ms, p90 181 ms (maxlet 20; full SAC same catches, p90 227 ms; maxlet 12: 255/381; maxlet 6: 234/381). Open grids: maxlet 20
     skips them (2 ms); full SAC hit the 0.5 s cap on empty21 for nothing.
   - patac6 60 s per layout, same seed, SAC off/on (8 layouts of run 16:15): iterations 10–70× higher on 6 of 8 (e.g. 1,408 → 115,008;
     3,392 → 243,520); timeouts nearly gone; **#207 (the filling family) 43 → 350 fillable clean states**; others no fills either way.
     Fixtures unchanged (ingrid15 0.14/0.03 s, empty21 0.69/0.96 s with SAC on). All wasm rebuilt; app tests pass (fillcheck, budget,
     hotrepair, polish, fillfamilies).

78. **Idea 3 full build: core with its own black squares, then extend (2026-12-23) → dropped.** aclib env `CORE="r0,c0,r1,c1"`: slots
   without a window square are dropped (unlinked, `sdrop`, never fail setup), squares outside are wild; patac6 in core mode moves only free
   squares inside the window (`frc`) and ignores dropped slots in `ac_deadcount`; `long_excess` skips dropped slots. Without CORE nothing
   changes (wasm NOT rebuilt for this; src and wasm differ only in this env-gated code). Driver `bench/core/core2.py` (results in
   `bench/core/results2/`): arm core = window among the 6 (of all WS×WS) with the most failing-slot squares of the start, patac6 CORE for
   CS s, then (if a fillable core) its inner letters fixed and the whole grid searched for the rest of S s; arm plain = patac6 S s.
   - 78%/55+ strict (L12303, L11084; TB 100 / TBSOFT 97, LONGMAX 10, 4 min each, S 30 / CS 12 / WS 9): **0 cores solved**; best 4 vs 4 and
     7 vs 7; WS 11 / CS 25 / S 45: 0 cores, best 4 vs 4. The failing windows cannot be made fillable by moving their own black squares.
   - 74%/50+ (L1434, TB 114): cores solve every time (21/21) but **0 fills vs plain 35 fills in 36 runs** (fixing core letters hurts; 13 of
     21 core runs also ended without a valid extension). Plain patac6 now fills #1434 in 35 of 36 30-s runs (entry 50 with the old engine:
     0/10 fresh, 2/8 restarts): the SAC speedup (entry 77) at work.
   - **Code removed (2026-12-23, user decision):** CORE mode taken out of aclib.h / patac6.c (and src/ac/aclib_web.h), `web/src/corefill.c`
     (entry 53) and `bench/core/` deleted; all recoverable from commit c378943. The app never used it; the rebuilt wasm is byte-identical
     to the hosted one, so the hosted app was not updated.

79. **User run 20:23 (`bench/fit_v3/user_run_20261223-2023.json`).** 21×21, **74%, 55+**, weak budget 3 at 40+, longest fill 11, +3 extra
   blacks, extra lists, 16 workers, 63 min (layout 12, refine 5, black-square search 45), theme alternates A/B, polish on. The page was
   loaded at 19:13, **before** the promoted 50→55 words (19:33) and SAC (19:56) were in the hosted app (no `p10550` in any feature key),
   so this run tests neither. 550 layouts (1,497 more rejected in ms by the word-aware line check), 536 with a start; **no fill**; best
   1 failing slot (#511 S5E-593789, #532 S5E-594626), reached at 23 min (fresh start); nothing better in the last 40 min.
   - Theme alternates: 335 pairs, 0 fills either way, clean 2 vs 0, lower cost 150 vs 133 (P 0.84, p 0.75). Over four runs it always
     leans on (16:15 fills 3–2, 18:35 clean 12–6) but is never significant.
   - Deeper work: relocate 8 of 44 jobs, anneal 3/10, flip 5/136, swap 2/47, related 2/45, window 1/27. 47 family set-asides.
   - Native check (`/tmp/r23`, not kept): #511/#532 best patterns, patac6 90 s × 2 seeds, old engine (SAC=0, no promoted words) vs
     current: with promoted words #511's pattern passes propagation (0 failing; 3 failing strict without weak words), but 314 nearby clean
     grids were proven unfillable, 136 checks timed out; #532 stays at 1 (5 dead squares strict). No fills either way.

80. **Overnight run (export 2026-12-24 08:51, `bench/fit_v3/user_run_20261224-0851.json`) + a solver soundness bug.** 21×21, **78%, 55+**,
   weak budget 3 at 40+, longest fill 11, +3 extra blacks, extra lists, theme alternates On, 16 workers, 471 min (layout 120, refine 30,
   black-square search 320); page loaded after SAC and the promoted words. 5,332 layouts (2,954 more rejected by the word-aware line check),
   4,312 with a start. **First clean patterns at 78%/55+**: 16 layouts from 3 families (S0E-307437 ×8, S0E-307812 ×6, S5E-310145 ×2), the
   first at 160 min (#5305, a theme-word swap), most from relocations; 297 clean states came from hot-slot repairs. All "proven unfillable"
   (3,746 clean states). No fill. Methods: hot 108/331 improvements, flip 13/3,094, fresh 22/4,359, relocate 6/101, swap 3/22, anneal 0/75.
   - **Bug (pre-existing since the Luby restarts):** `solve()` set `level=lv+1+rs` after each restart, reusing level numbers from the
     previous restart's search. `save()` skips a slot whose `stamp` equals the current level and `undo_to` never resets stamps, so after a
     restart some domain changes were not saved, never undone, and the search could wrongly end "unsat". Every unsat proof that needed
     more than the first restart (300 nodes) was suspect; SAC proofs (monotonic levels) and fills were not affected (domains only shrink,
     so a found fill is valid). Fix: `level++` (never reuse). Evidence: #5305's clean pattern with dict 50+/weak 30–49 ≤6 was "unsat" in 0.7 s
     although a fill with dict 50+/weak 40–49 ≤3 exists (a subset); with the fix it times out instead. Entry 68's one SAC-uncaught "unsat"
     grid (L207 unsat_31) fills in 0.13 s with the fix. All wasm rebuilt, hosted app updated; tests/run_tests.sh, fillcheck, budget, hotrepair pass.
   - **78% fill (not 55+):** #5305's clean pattern fills (found by the pre-fix solver, verified independently): 344 white (78.0%), every letter
     crossed, all fill 50+ except TBR 40, EYO 40, ICHI 49; 18 fill entries below 55, worst-10 average 47.9; 9 from the extra lists
     (`examples/user_21x21_78pct_L5305_FILLED_50plus_3weak.txt`). At 55+/weak 3 at 40+ (fixed solver, 60 s): #4977 unsat (SAC), #5339 unsat
     (8.6k nodes), #5305/#5366/#5369 timeout.

81. **Raising #5305's white % (2026-12-24, user request).** `bench/whiteplus/` (native; dict = 50+ strong + 40–49 weak, WEAKMAX 3, LONGMAX 11,
   promoted words, fixed solver). Greedy single removals (`scan1.py`: every non-cap black square whose removal keeps all runs ≥ 3 and fill
   runs ≤ 11, then acsolve 20 s): 97 → 96 (row 19 col 4, 0-based) → **95** (row 8 col 10), each filled in ~2 s. At 95: 27 valid removals,
   none filled (20 s; the 8 undecided got 60 s, seed 7: 1 unsat, 7 timeouts). patac6 from the 95 pattern (TB 95, TBSOFT 94, 2 × 150 s,
   NOSTOP, CLEANDUMP): clean states down to 90 blacks, but every one with ≤ 94 unsat or undecided in 2 s; the 49 undecided at 92–94 got
   20 s each: 12 unsat, 37 timeouts, no fill. Result: **346 white (78.5%)**, every letter crossed, longest fill 10, 3 weak (SWTENN, EYO, ESHA,
   all 40), 24 fill entries below 55, worst-10 average 47.0 (the 97-black fill: 18 and 47.9); `examples/user_21x21_78pct_L5305_FILLED_95black.txt`.

82. **#5305 95-black fill: user edits + polish (2026-12-24, user request).** User: row 20 SKORS → SNORT; allow LATEENT (last column, rows
   14–20) and count it as 55. `bench/polish_native/polish.py SOL THEME OUT SECS word:r:c:d…` (native version of engine.polishFill: forced
   words fixed, broken runs repaired first (floor 55 → 50 → 40, rings 0–2), then refill rings around the weakest fill runs with acsolve +
   `SLOTMIN` on a score-sorted dictionary; kept only if worst-10 rises, ties fewer < 50 / < 55; env LVLS, SECS0, SECS3; `mkscores.js` builds
   scores: main + extra + promoted, ≥ 40, LATEENT 55). The broken down run (col 17, rows 17–20) became ANNA (80). Improvements: ESHA 40 → OSHA 45,
   PEETE 50 → PEETA 55, ATTN 50 → ANTS 80; below 55: 24 → 17, worst-10 47.0 → 47.5. SWTENN 40 and EYO 40 cannot be raised with these black
   squares (rings up to 6 proven unsat in seconds; EYO is pinned by COOKY and GOTOTHEZOO). `examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt`.

83. **ATTN back + square shading (2026-12-24, user request).** The 95-black #5305 fill: ATTN → ANTS reverted (user doesn't want LOIS):
   ATTN / MET / LOIN again, 18 fill entries below 55, worst-10 47.5 (example file updated). Web app: "Shade squares" in the Finished puzzle
   panel (`#shadegrid`, texture radios `shtex` stripes / hexes / squiggles / solid / eraser, colour radios `shcol` blue / green / red /
   orange / purple / grey + custom colour input, "Clear all shading"; click or drag with pointer events, keyboard arrows + Space / Delete
   with a live-region description). Stored per layout as `shading['L<id>' | 'fb'] = {'r,c': [texture, colour]}`, saved in the session
   record. `js/puzzle.js`: `textureSVG` / `textureCSS` (SVG tiles over white, lines at 0.7 opacity; solid = colour at 35% alpha);
   `buildPrintable(…, shade)` draws them (print-color-adjust: exact); `buildIpuz(…, shade)` writes `style.color` for shaded cells; .puz
   has no shading. Test `web/test/browser10.py` (export 14:55: click, drag, keyboard, erase, save + reload, printable 5 textured
   squares, ipuz 5 styled cells, axe clean light + dark, no page errors).

84. **Paste a filled grid for clues and shading (2026-12-24, user request).** Finished puzzle panel (now always shown; its work area `#pz-work`
   is hidden until there is a grid): "Paste a filled grid" (`#pz-pastebox`, `parseFilledGrid`: rows of single-character squares,
   space-separated or packed, `#`/`.` = black, lines with longer tokens such as notes skipped, errors name the row and square) → `pasted`
   (rows of letters/'#'), saved in the session record; `finishedGrid()` returns it first (`kind: 'pasted'`), so clues, shading (key `P`) and
   all downloads use it; info line counts entries not in the word list and 2-letter entries; "Stop using the pasted grid" (shown only while
   one is in use) goes back to the generator's fill. Pasting with no engine yet creates one for the current session. `render()` now draws the
   puzzle panel even without an engine; `renderPuzzle(force)` redraws the clues even when focus is inside the panel. Test
   `web/test/browser11.py` (fresh profile: bad paste message, paste the #5305 example file, 140 clue rows, clue + shading survive a reload,
   answer key has them, stop button, axe clean light + dark); browser10 still passes.

85. **Two shading layers: solid background + texture on top (2026-12-24, user request).** A shaded square is now
   `{ b: background colour, t: texture, c: texture colour }` (`js/puzzle.js` `shadeNorm` also reads the old `[texture, colour]` form);
   painting "Solid background" sets `b` and keeps the texture, painting a texture sets `t`/`c` and keeps `b`, the eraser clears both.
   `shadeCSS(v)`: SVG texture tile layered over an **opaque** tint (`tintHex`, 35% colour on white; the earlier `#rrggbb59` alpha showed the
   grid's black gap colour through in the app). ipuz `style.color` = background colour, else texture colour. Description reads e.g.
   "stripes in blue on solid orange background". **Bug fixed:** clicking the shading grid when it was not focused scrolled the page on
   focus, so `elementFromPoint` painted a square ~7 rows away; pointerdown now reads the square from the event target first and focuses
   with `preventScroll`. Test `web/test/browser12.py` (both orders keep both layers, eraser, printable tints + textures, ipuz colours, old
   format renders, axe clean); browser10 and browser11 still pass.

86. **Shading colours meet contrast and stay distinguishable (2026-12-24, user request).** User asked for each preset colour to meet WCAG
   with black text and "between each other colour". WCAG contrast is luminance only: with every colour ≥ 4.5:1 against black, at most 2
   colours can be 3:1 apart, so the user chose (survey) to keep 6 and make them perceptually distinct instead. `bench/palette/` (`pal.py`:
   WCAG contrast, CIEDE2000, Machado 2009 colour-blindness simulation; `search.py`: simulated annealing over OKLCH within named hue ranges,
   chroma ≥ 0.11, plus the tint share; `check.py` → `check_output.txt`; `sample_sheet.png`). New presets: Blue #47bfff, Green #a1d58e,
   Red #e3332d, Orange #f59901, Purple #8e5691, Grey #9d9d9d; solid tint share 0.72 (was 0.35). Black text: worst 4.61 (lines over another
   tint), tints 6.8–14.5. Closest pair (CIEDE2000, solid and texture): normal vision 20.0, deuteranopia 15.1, protanopia 15.3, tritanopia
   15.3 (old palette: Blue/Purple 1.8 under protanopia). `js/puzzle.js`: `TINT_A`, `LINE_A`, `tintHex` and `lineHex` lighten a custom
   colour until black text keeps 4.5:1 (presets unchanged by this), `OLD_PRESETS` maps shading saved with the old presets to the new ones.
   Test `web/test/palette.js` (reads SHADE_COLOURS from app.js); browser10/11/12 pass with the new values, axe clean.

87. **Editable preset colours + shading undo (2026-12-24, user request).** Each preset's swatch is an `<input type=color class=swin>`;
   changing it (`setPreset`) replaces that preset (stored in localStorage `xwgen-shade-presets`, so per browser, not per session), recolours
   every square in this session painted with the old colour (background or texture), and the preset is then labelled "Colour N" (default
   name only while it has its default value); "Reset colours" restores the defaults (same recolouring). Radio values are now `p0`…`p5` /
   `custom` (`SHADE_COLOURS` renamed `SHADE_DEFAULTS`). Custom colours keep the contrast guard of entry 86 (lightened for black text).
   Undo (`#shade-undo`, "Undo (N)", Ctrl/Cmd+Z in the shading grid): one step per pointer stroke, keyboard paint/erase, clear-all, preset
   change or reset; each step stores the whole shading + presets (`shadeSnap`), up to 200; cleared when another session loads or a new one
   starts. Clear-all says "Undo brings it back". Test `web/test/browser13.py` (preset change recolours + "Colour 1", undo restores both,
   drag = one step, Ctrl+Z, clear all + undo, presets survive reload, reset, axe clean); browser10/12 updated for the new radio values, pass.

88. **Palette for Blue/Red/Orange, top-third texture, clue suggestions (2026-12-24, user request).**
   - Preset labels stay Blue, Green, … after a colour change (no "Colour N").
   - New presets (`bench/palette/search2.py`: maximise the smallest WCAG contrast among the Blue / Red / Orange solids, with black text
     ≥ 4.5:1 on every form and every pair CIEDE2000 ≥ 12 for normal vision and the three colour-blindness types): Blue #689ef6, Green
     #a4fecf, Red #c3504c, Orange #fdc470, Purple #a3679f, Grey #959897; solids use the colour itself (`TINT_A` 1.0). B/R/O contrast
     1.70 / 1.71 / 2.91 (the practical ceiling with black text at 4.5:1 is ~1.75; 3:1 between all three is impossible); black text worst
     4.57; closest solids ΔE 23.0 normal, ≥ 15.5 colour-blind (`check2_output.txt`). Both older palettes map to these (`OLD_PRESETS`,
     also applied to presets saved in localStorage).
   - Texture "Top third": the top third of the square filled with the texture colour, over any solid background (`shadeCSS`
     linear-gradient; printable page and grid; ipuz keeps the colour).
   - Clue suggestions: `bench/clues/load.py` (Open English WordNet YAML → wn.pkl) + `gen.py` (up to 4 per answer: synonyms and shortened
     definitions alternating over senses, broader term as a fallback; inflected answers only get inflected forms in the word list; a
     suggestion never contains the answer; answers scored 40+ in main + extra lists) → 98,709 answers; `build_data.py --clues` →
     `js/clues_wn.js` (2.7 MB, loaded on first use, CC BY 4.0 attribution in the file, README and help text). Clue boxes with suggestions
     are ARIA 1.2 comboboxes (shared listbox `#clue-pop`; Down / Alt+Down / ▾ button opens, arrows + Enter or click pick, Escape closes,
     typing keeps your own clue). "Fill empty clues with suggestions" fills only empty clues with the first suggestion; "Undo suggested
     clues" clears only those still unchanged. #5305 grid: 81 of 140 answers have suggestions (theme words such as BOOKNOOK, GEMART,
     SCENEBOOK and names/abbreviations have none). Test `web/test/browser14.py` (keyboard, mouse, Escape, fill/undo, preset name,
     top third in grid + printable, axe clean with the list open and in both themes); browser10–13 and palette.js pass.

89. **More clue sources (2026-12-24, user request; user allowed kaikki.org and Hugging Face).**
   - `bench/clues/gen_kk.py`: full English Wiktionary (kaikki.org wiktextract JSONL, 3.4 GB) → up to 4 per answer, including names,
     abbreviations and phrases; form-of senses become crossword-style clues ("Initialism of X" → "X: Abbr.", "comparative of snide" →
     "More snide", past/participle forms → the lemma's verb gloss inflected with Wiktionary's own form table, "dated spelling of cookie" →
     "Cookie, old-style"); obsolete/archaic/rare/nonstandard/dialectal/misspelling senses and bare surname glosses skipped. 185,022 answers.
     `merge.py` takes turns between WordNet (`gen.py`, now all answers 30+) and Wiktionary → `open.tsv`, 228,527 answers → `js/clues_wn.js`
     (CC BY-SA 4.0, 7.9 MB). (`mhollingshead/open-dictionary` on GitHub, a Wiktionary subset, was the first try: 66% coverage.)
   - `bench/clues/gen_pub.py`: Berkeley CrosswordQA `train.csv` (6.4 M published clue/answer pairs, NYT and others, licence unknown):
     per answer the most repeated clues first (cryptics rarely repeat), then the shortest; variants merged by letters/digits/blanks, the
     commonest punctuated spelling kept; final periods dropped except after abbreviations seen mid-clue; cross-references, enumerations and
     clues containing the answer skipped. 263,790 answers → `js/clues_pub.js` (10.3 MB), **hosted app only** (`.gitignore`; user agreed to
     keep published clues out of the public repo). App: both files load lazily; a box shows up to 4: published 1–2, dictionary 1–2, then
     the rest, duplicates dropped; without clues_pub.js the info line says "dictionary suggestions only".
   - Coverage of the 836 entries in the 6 filled example grids: WordNet 59%, dictionary (WordNet + Wiktionary) 86%, published 89%, either
     94%; #5305 grid 130 of 140 (left: theme compounds and a few names). Some single published clues are cryptic-style (HOMESOIL) or for
     another split of the letters (NORA "... ___ lender be"); help text asks to check them. Wikidata skipped (user: too big).
   - browser14 passes (130 comboboxes, axe clean); without clues_pub.js 117 of 140, no errors.

90. **Separate texture colours + typing letters in the shading grid (2026-12-24, user request).**
   - Two colour sets: background presets (light, black text ≥ 4.5:1; unchanged) and texture presets (dark, ≥ 3:1 against white and every
     background preset): Blue #07019d, Green #0f3225, Red #350405, Orange #3c2703, Purple #2a0334, Grey #1a1b20 (`bench/palette/search3.py`:
     OKLCH annealing, maximise the smallest CIEDE2000 between them for normal vision + 3 colour-blindness types; min ΔE 18.8 normal,
     8.6 colour-blind; they are necessarily near-black because Red #c3504c, the darkest background, needs luminance ≤ 0.026 for 3:1;
     sample sheet `bench/palette/texture_sample.png`). The colour bar (legend "Texture colour" / "Background colour") follows the
     texture choice (Solid background → backgrounds, a texture → textures, eraser keeps the last). Both sets editable and saved in
     localStorage (`xwgen-shade-presets`, `xwgen-texture-presets`); an edited or custom colour is fitted to its set (`tintHex` lightens
     a background for black text, `js/puzzle.js darkHex` darkens a texture colour toward black until it has 3:1 against `BG_SET` = the
     current background presets + white); changing a background preset refits the texture presets. Texture lines are drawn at full
     opacity in `darkHex(colour)`; top third uses it too. Old shading: texture colours that were light presets move to the texture
     preset of the same name (`migrateShading`), others are darkened when drawn. Letters and numbers on textured squares get a white
     halo (`.tx` text-shadow, grid and printable page).
   - Typing letters: with the shading grid focused, A–Z replaces the square's letter and moves on (across, or down after Up/Down);
     radio "Clicking a square: Shades it / Selects it for typing"; Backspace steps back in typing mode. Stored per grid in `letters`
     ({'L<id>'|'fb'|'P': {'r,c': 'X'}}, session record), applied by `finishedGrid` (`withLetters`), so clues, downloads and the clue list
     use them; typing the fill's own letter back removes the edit; edited squares are underlined; the message names the across/down
     entries through the square and whether they are in the word list; Undo covers letters too. Pasting a new grid clears letters.P.
   - Tests: `web/test/palette.js` (new checks), `browser15.py` (set switching, fitting, saved/restored presets, typing, reload, answer key,
     undo, axe clean); browser10/12/13/14 pass.

91. **Texture colours at 2:1, darkening in OKLCH, colours saved with the session (2026-12-24, user report + request).**
   - User: texture colours "don't save" and are too dark. Locally they did save, but darkening by scaling RGB toward black sent different
     picks to the same or nearly the same near-black colour (#3366ff and #2040a0 both → #142863, so the second change was a no-op and the
     swatch snapped back), and a page where localStorage is not kept would lose them. Changes:
   - Contrast target 2:1 (`TX_CONTRAST` in `js/puzzle.js`) against white and every background preset. New texture defaults
     (`bench/palette/search4.py`: as search3 plus a push toward the lightest allowed, luminance ≥ 0.048): Blue #283f91, Green #024c2f,
     Red #791b27, Orange #673d01, Purple #73126a, Grey #424141 (contrast 2.04–2.29; min ΔE 21.8 normal, 7.6 colour-blind); the 3:1 set maps
     to these (`OLD_TEX`, presets and squares). Sample `bench/palette/texture_sample.png`.
   - `darkHex` now lowers OKLCH lightness keeping hue and as much chroma as the gamut allows (`toOklch` / `fromOklch`), so a pick stays
     recognisable (#3366ff → #0f2fc9, #ff0000 → #940402, #80ff80 → #01540a). A change that comes out the same as before says so.
   - Both colour sets are also stored in the session record (`presets: {bg, tx}`, IndexedDB) and restored when a session loads
     (`restorePresets`); a colour change saves the session. Test `web/test/browser16.py` (colours come back after wiping localStorage);
     palette.js, browser13/14/15 pass.

92. **Lighter, more saturated texture colours; picks kept exactly; colour-saving fix (2026-12-24, user requests).**
   - User chose (survey, sheet `bench/palette/texture_options.png`) 1.25:1 against white and every background preset, and that their own
     texture picks are used exactly as picked. New defaults (`bench/palette/candidates.js 1.25`: per hue the lightest, most saturated OKLCH
     colour on the darker side of the backgrounds that keeps 1.25:1): Blue #2c4efe, Green #0b7701, Red #ce020e, Orange #ad4600, Purple
     #9803ef, Grey #666666 (contrast 1.25–1.27). Both earlier default sets map to these (`OLD_TEX`). Texture colours are drawn as stored
     (no `darkHex` when rendering; `fitColour('tx')` is the identity; a background change no longer refits textures); backgrounds are still
     lightened for black text. Light background colours used as textures are moved to the texture set only for sessions saved before the
     two sets (`migrateShading(!rec.presets)`), so a light texture colour picked on purpose stays.
   - **Saving bug fixed:** a session holds the colours too (entry 91), and loading it always restored them, so a session saved before a
     change (e.g. the page reloaded within the 1.5 s save delay, or a large session still writing) brought the old colours back over the
     newer ones in localStorage. Now `presetsAt` (time of the last change, localStorage `xwgen-presets-at`, session `presets.at`) decides:
     a session's colours are used only if newer. The Custom colour of each set is now remembered too (`xwgen-custom-colours`).
   - Tests: palette.js (1.25:1), browser13 (pick kept as picked), browser15, browser16 (session restore), immediate-reload check; browser10/12/14
     pass, axe clean.

93. **Printable puzzle and answer key on one A4 page (2026-12-24, user request).** `js/puzzle.js buildPrintable` now makes a single A4
   sheet (`@page size A4, 10 mm margins` → 190 × 277 mm `.page`): title line, grid top left, clues as `.it` items (Across, then Down; the
   answer key adds each answer in bold) placed by an inline script into absolutely positioned columns: beside the grid, then 4 columns
   below it. The script measures the real table size (collapsed 0.3 mm borders: cell = (G − 0.3·(W+1))/W), fills columns item by item
   (a heading never ends a column) and takes the first layout that fits: 125 mm grid with clues at 9/8.5/8 pt, then 115/105/95 mm grids
   at 9–7.5 pt, then 95 mm at 7–6 pt (`#page[data-fit]` = "grid,pt" or "overflow"). On screen the page shows as a sheet on grey.
   #5305 grid with published-clue suggestions: 125 mm grid at 8 pt; answer key 115 mm at 7.5 pt. Test `web/test/printpage.py` (Chrome PDF
   with CSS page size: short / ~75-character / answer key / empty clues → 1 page, 210 × 297 mm, no overflow); browser10/11/12/14/15 pass.

94. **Clue suggestion order (2026-12-24, user request): published, then Wiktionary, then WordNet.** `bench/clues/merge.py --priority`
   (all of the first source, then the next, duplicates dropped, 4 per answer) builds `open.tsv` = Wiktionary (`kk.tsv`) before WordNet
   (`wn.tsv`); `js/clues_wn.js` rebuilt (228,527 answers). app.js `clueSuggestions`: every published clue first, then the open file's
   (was 2 published / 2 dictionary taking turns). Help text and README updated; browser14 passes, axe clean.

95. **Runs keep looking for more fills once a session has one (2026-12-24, user report).** A run started when the session already had a
   complete fill stopped at once (app run start set `stopFlag = !!engine.solution` unless an A/B test was on), and clean patterns were
   not fill-checked after the first fill. Now the app sets `engine.moreFills` (session already filled) and `fillsAtStart`
   (`engine.fillCount()` = first fill + later fills) and never pre-sets `stopFlag`; `registerPattern` fill-checks clean patterns when
   `moreFills`; `hasClean(0,0)` (the "complete fill" early stop and the refine-stage skip) counts only fills found in this run; new fills go
   to `moreSolutions` (listed in Best layouts, log line, `onMoreFill` alert in such runs); the run-end log/alert says how many new fills.
   Only the first fill of a session still ends its run. Test: `MORE=2 STAGE=2 node web/test/fillcheck.js` (#1434: first run fills and stops;
   the second run on the same engine found 10 more fills in 2 min); browser9 passes.

96. **Release audit, fixes phase 1: safe sessions (2026-12-25, user request; audit C1, C2, M6).** Plan doc "Crossword generator: fixes and
   UI redesign plan" (claude.ai artifact https://claude.ai/artifact/RS1bpT8CsWcDjcVLuykniQ) lists all 22 findings with tests and status.
   - `web/js/sanitize.js` `cleanRecord`: a saved or pasted session keeps only well-formed shading (known textures, `#rrggbb`), letters
     (A–Z), pasted grids (A–Z/#), clues, presets and summary numbers. `Engine.loadJSON` checks everything first and applies at the end
     (a bad field throws and leaves the engine as it was): rows `[A-Za-z.]`, unique positive ids, patterns of the right shape,
     null-prototype `famStats`/`kindStats`, only finite numbers into `stats`, `blockSeq` by reduce (no argument-spread limit).
   - Output escaping: ids, cells, answers and style attributes in app.js; answer key letters/answers in puzzle.js.
   - Import stores a session only after it loaded (on failure the previous session, settings and puzzle state are restored);
     startup names a session that fails to load and starts a new one. `notify()` = message next to a control or a corner notice.
   - C2: a run that resets the session (settings changed) first saves and forks it when it holds any work (`hasWork`: layouts, fill,
     pasted grid, clues, shading, letters), not only layouts.
   - Tests: `web/test/unit/` (node --test), `web/test/session_safety.py` (failed before the fix, pass after).

97. **Fixes phase 2: search correctness (2026-12-25; M1–M5, M10).**
   - lnsrepair: a black-budget failure now puts every level that set a black square into the conflict set (`cs_blacks`); before, the
     search jumped back past choices that used fewer blacks and could print EXHAUSTED when a pattern existed (6×6 case 913). Test hooks
     `LNS_ANYLEAF` (any connected pattern is a leaf) and `LNS_NOBJ` (backjumping off) for a differential test (400 windows agree).
   - aclib: squares opened for theme alternates (`ta_opened`) never make a slot over-long (the TRAINPUZZLES/LONGMAX 11 case gave a
     permanent failing slot in the alternates arm); THEMEALT lines bounds-checked; the word list grows by realloc (it stopped at
     600,000 words and dropped the theme words, appended last, which read as "proven unfillable"); >262,144 words of one length,
     grids over 25×25 or not square print `RESULT error …`; layout.c refuses >64 families, drops words longer than N, any dictionary size.
   - Engine: a fill check with no RESULT line (stopped, cancelled, killed, crashed) is `aborted` and forgotten (was saved as
     'unknown' forever); `RESULT error`/`ERROR` lines are logged once (`noteToolError`) and never read as unsat; fill checks use
     tag 'fill-check' (stage cancels don't kill them); early stop at N≥1 counts only patterns of this run (`beginRun`, `runId`,
     patterns carry `run`; loaded ones don't); `trackJob` catches per job (stats `jobErrors`), catch on fill-check/diagnose/polish chains.
   - Tests: `tests/c/c_tests.py` (ASan/UBSan builds of web/src), `web/test/unit/engine_runs.test.js`; earlystop.js now asserts.

98. **Fixes phase 3: tests, CI, notices, archive (2026-12-25; M11, M15, m5).**
   - Native tests build `web/src/acsolve.c`; `src/ac/aclib.h` forwards to `web/src/aclib.h` (the old copy had the entry-80 restart bug);
     dead `aclib_web.h`, `runsearch_nocbj.c` removed. Node integration tests assert (`web/test/check.js`); fixtures in `web/test/fixtures/`.
   - `web/test/run_all.sh quick|full`; GitHub Actions `.github/workflows/tests.yml` runs the quick suite on every push (about 10 min).
   - `build_data.py`: gzip mtime=0 (byte-identical rebuilds), `--test-wordlist` (wordlist30.txt from js/wordlist.js), `--fonts`.
   - `THIRD_PARTY_NOTICES.md` (MIT texts, CC terms per file, fonts); `.gitignore` covers *.dict, wordlists/*/, bench/clues data.
     No LICENSE for the project's own code yet (the user's decision).
   - User decision: theme and exports stay public in `archive/` (`archive/theme/groups.txt`, `theme_words.txt`,
     `archive/exports/user_run_*.json`); tests and scripts point there.

99. **Fixes phase 4: UI side (2026-12-25; M7–M9, M12–M14, m1–m4).**
   - `run()`: one run at a time (`isBusy`), number settings checked first (the field's drawer opens with the message), cleanup in
     `finally`; sessions can't be switched while a run starts or runs.
   - IndexedDB v2: `meta` store for the session list (no full reads); `onabort` + 20 s timeout reject; a failed save shows a notice;
     saves skipped when nothing changed (`engine.rev` + puzzle state signature); run saves spaced by max(15 s, 40 × last save time).
   - Focus stays on the same Results row across renders; the session list isn't rebuilt under focus; the ticking status isn't a live
     region; one `#announce` live region for run/stage/fill events; log aria-live off; cell details live only for keyboard moves.
   - Blocked clipboard and family edits show messages; one-step Undo for removing/replacing families; non-square pasted grids shade and
     type correctly; `addPattern` stores a pattern once; acsolve fills normalised; Pool replaces a crashed worker (job code −1);
     `missingFamilies()` (matching) in the UI; unused `exact_struct` removed. Test: `web/test/ui_fixes.py`, unit pool/families tests.

100. **UI redesign: five screens, dark precision tool (2026-12-25, user choices).** Dark-first, Mintlify-like docs layout, Newsreader /
   Public Sans / JetBrains Mono (self-hosted, `css/fonts.css` data URLs so file:// works), maroon accent #800000 (dark mode accent text
   #e8a0a0), errors bright red (#d40000 light, #ff5c52 dark); tokens in `web/css/app.css`, contrast checked (plan doc table).
   - Sidebar + screens Theme / Generate / Results / Puzzle / Sessions (hash routes; last screen remembered); header with session,
     save state and run status in words; Activity drawer = log; "On this page" rail ≥ 1280 px; phones: menu drawer, sticky main action,
     stacked tables with labels (`labelCells`), grids scroll sideways with ≥ 24 px squares.
   - Generate: presets, settings rows (Grid, Words, Speed and alerts, Start from) and stage rows with on/off switch, summary and status
     in words (`data-state` idle/running/done/skipped/off); "Change" opens a `<dialog>` drawer; Cancel/Escape restores the values
     (`openDialog` snapshot). Results: table + grid side by side, "Open in Puzzle". Puzzle: Download menu, title, clues, shading, then
     "Import a filled grid". All element ids kept, so engine/business logic is unchanged.
   - Tests: `web/test/redesign.py` (5 screens × 390/1440 × light/dark: no sideways scroll, main action visible, axe clean; keyboard:
     skip link, drawers, phone menu, Download menu, rows; reduced motion), `features.py` (replaces browser*.py), quick suite all green.

## Where to pick up (suggested next steps)

0. Latest priorities (2026-12-21): find word-feasible starts for more layouts (longer `exact_pat2` runs, restarts, or the
   layout generator rejecting layouts without one), then patac6 runs of a few minutes on those, plus a local exact
   repair of the remaining wiped-out slots (LNS window with `runsearch_lns` around them).

1. Keep the search inside structurally valid patterns: make patac5 reject moves that break structure (or repair locally
   with `runsearch_lns`), so it only trades dead squares and propagation failures, starting from `exact_pat` patterns.
   Generate several diverse `exact_pat` patterns per layout (different seeds).
2. Give the fill stage a graded propagation signal (number of slots wiped out) once a pattern is structurally valid.
3. Run the layout drivers longer on the real theme (both S0F and S5F) to get more passing layouts; pick by score.
4. If still blocked, discuss with the user: allow a few uncrossed letters, lower the fill target, or reduce theme density
   (shorter high-scoring alternates, or fewer groups).
