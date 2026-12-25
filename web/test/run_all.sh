#!/bin/sh
# Runs the test suites. Usage: sh web/test/run_all.sh [quick|full]
#   quick (default): unit tests, C tests (ASan/UBSan), native fill test, fast engine tests, session browser test
#   full: also the slow wasm-driven engine tests and every browser test
# Needs: node 22+, python3, gcc; browser tests: pip install playwright, Chrome (env CHROME, default /usr/bin/google-chrome),
# axe-core (npm install axe-core in the repo root, or env AXE). The word list for tests: python3 web/build_data.py --test-wordlist
set -e
cd "$(dirname "$0")/../.."
MODE=${1:-quick}
[ -f web/wordlist30.txt ] || python3 web/build_data.py --test-wordlist
step(){ echo; echo "=== $*"; }
step unit tests;           node --test web/test/unit/*.test.js
step C tools;              python3 tests/c/c_tests.py
step palette;              node web/test/palette.js
step budget stages;        node web/test/budgetstages.js
step fill families;        node web/test/fillfamilies.js
if [ -f wordlists/xw6.txt ]; then step native fill;  sh tests/run_tests.sh; else echo "(skipped native fill test: run python3 scripts/build_wordlists.py)"; fi
if [ -x "${CHROME:-/usr/bin/google-chrome}" ]; then
  step session safety;     python3 web/test/session_safety.py
  step UI fixes;           python3 web/test/ui_fixes.py
  step features;           python3 web/test/features.py
  step redesign checks;    python3 web/test/redesign.py
  step printable page;     python3 web/test/printpage.py
else echo "(skipped browser tests: no Chrome)"; fi
if [ "$MODE" = full ]; then
  step early stop;         node web/test/earlystop.js
  step fill check;         STAGE=2 node web/test/fillcheck.js
  step weak budget;        WK=2 node web/test/budget.js
  step hot-slot repair;    node web/test/hotrepair.js
  step rescore;            SMALL=1 node web/test/rescore.js
fi
echo; echo "ALL PASSED ($MODE)"
