# crossword-creator

Tools for building a freeform crossword around a fixed list of theme words, then filling the rest of the grid with real crossword entries.

## Pipeline

1. **Theme layout** (`src/ls6.c` + `src/cw_common.h`): local search that places every theme group (each group has a preferred word plus approved alternates) on an N×N grid. Standard crossword rule: words only touch where they cross. Edit the `M` (must-have) and `LOW` (nice-to-have) arrays in `cw_common.h` to change the theme.
2. **Fill** (`src/pf3.c`): simulated annealing over the black-square pattern around the fixed theme. Each candidate pattern is scored by a bitset-based crossword solver (MRV slot selection + forward checking). When a pattern fills completely it removes one black square and keeps going until it hits the target fill percentage.
3. **Check** (`scripts/final_check.py`): independent validator. Every across and down run must be a theme entry or a word-list entry, with no duplicates, no isolated letters, and one connected grid.

`src/lay.c` is an alternative layout search that lets words sit side by side when the letter pairs they form are dictionary words.

## Build & run

```sh
python3 scripts/build_wordlists.py            # downloads the Crossword Nexus list, writes wordlists/xw4.txt and xw5.txt
gcc -O3 -march=native -DN=19 -o bin/layout src/ls6.c
gcc -O3 -march=native -DN=19 -DBR=6 -DDICTF='"wordlists/xw5.txt"' -DTARGET=29 -o bin/fill src/pf3.c -lm

./bin/layout SEED ITERS > layout.txt                     # prints improving layouts; last 19 lines = best grid
python3 scripts/mkth.py layout.txt L                     # writes Lg.txt (grid) and L_theme.txt (entries)
./bin/fill SEED START_BLACKS ITERS NODE_LIMIT Lg.txt L_theme.txt TEMP [resume_grid.txt]
```

`TARGET` is the number of extra black squares (beyond the ones forced at theme word ends) at which to stop.

## Status

- 19×19, all 27 theme groups: valid fill at 78.7% using the 50+ list, and 81.99% (296/361) using the 40+ list. See `examples/`.
- `experiments/` holds earlier approaches (greedy placement, word-by-word fill, cell-by-cell backtracking, letter-level annealing, pattern-first CSP). They're kept for reference; `src/` is the working pipeline.

## Word list credit

Fill words come from the [Crossword Nexus collaborative word list](https://github.com/Crossword-Nexus/collaborative-word-list) (MIT). It isn't bundled here; `scripts/build_wordlists.py` downloads it.
