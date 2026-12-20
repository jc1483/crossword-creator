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

Fill words come from the [Crossword Nexus collaborative word list](https://github.com/Crossword-Nexus/collaborative-word-list) (MIT). It isn't bundled; `scripts/build_wordlists.py` downloads it.
