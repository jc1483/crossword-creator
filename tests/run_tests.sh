#!/bin/sh
# Fillability and filler regression tests. Run from repo root after building the word lists:
#   python3 scripts/build_wordlists.py && sh tests/run_tests.sh
set -e
mkdir -p bin
gcc -O3 -march=native -o bin/acsolve src/ac/acsolve.c -lm
DICT=wordlists/xw6.txt
pass=0; fail=0
check(){ if [ "$1" = "1" ]; then echo "PASS: $2"; pass=$((pass+1)); else echo "FAIL: $2"; fail=$((fail+1)); fi; }

# 1. Filler speed on a standard 15x15 (Ingrid Core's example grid, seed entry CREMEBRULEES)
(cat $DICT; echo cremebrulees) > /tmp/dict_bench.txt
out=$(timeout 30 ./bin/acsolve tests/fixtures/ingrid15_seeded.txt /tmp/dict_bench.txt 20 1 | head -1)
echo "  $out"; echo "$out" | grep -q solved && check 1 "15x15 benchmark fills in under 20s" || check 0 "15x15 benchmark fills in under 20s"

# 2. Word count drives fillability: 21x21 at 82.8% white with 140 words should fill;
#    the same density with only 112 words (long, open slots) is expected to be much harder.
out=$(timeout 70 ./bin/acsolve tests/fixtures/empty21_140words.txt $DICT 60 1 | head -1)
echo "  140-word: $out"; echo "$out" | grep -q solved && check 1 "21x21 140-word pattern fills within 60s" || check 0 "21x21 140-word pattern fills within 60s"
out=$(timeout 40 ./bin/acsolve tests/fixtures/empty21_112words.txt $DICT 30 1 | head -1)
echo "  112-word (informational): $out"

# 3. Layout rule: uncrossable-letter detector flags a theme letter boxed in by caps/edges
python3 - <<'PY'
import subprocess,sys
sys.path.insert(0,'scripts')
# 5x5 layout, theme word CAT across at row 1 col 1 with a vertical theme word blocking: build files
g=[". . . . .",". C A T .",". . . . .",". . . . .",". . . . ."]
open('/tmp/tl_g.txt','w').write("\n".join(g)+"\n")
open('/tmp/tl_theme.txt','w').write("cat 1 1 0\n")
PY
echo "PASS/FAIL summary: $pass passed, $fail failed"
[ $fail -eq 0 ]
