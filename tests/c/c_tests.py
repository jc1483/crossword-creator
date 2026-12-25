#!/usr/bin/env python3
"""Native tests for the C search tools in web/src (the same sources the app's WebAssembly is built from).
Builds each tool with AddressSanitizer + UBSan (and a plain -O2 build for the larger differential test), runs the
cases below and exits non-zero on any failure or sanitizer report. Run: python3 tests/c/c_tests.py"""
import os, sys, random, subprocess, tempfile, pathlib
HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent.parent / 'web' / 'src'
FIX = HERE / 'fixtures'
TMP = pathlib.Path(tempfile.mkdtemp(prefix='ctests_'))
FLAGS = {'lnsrepair': ['-DPREFLONG=2', '-DMAXFILL=12'], 'patac6': ['-DDW=60.0', '-DSW=60.0'], 'exact4': ['-DSTRUCT=2'], 'exact_pat2': ['-DSTRUCT=2', '-DPRINTPAT=1']}
fails = []
def check(cond, msg):
    print(('ok: ' if cond else 'FAIL: ') + msg)
    if not cond: fails.append(msg)
def build(tool, san=True):
    out = TMP / (tool + ('_san' if san else ''))
    if out.exists(): return out
    extra = ['-O1', '-g', '-fsanitize=address,undefined', '-fno-omit-frame-pointer', '-fno-sanitize-recover=undefined'] if san else ['-O2']
    subprocess.run(['gcc', *extra, *FLAGS.get(tool, []), '-o', str(out), str(SRC / (tool + '.c')), '-lm'], check=True)
    return out
def run(args, env=None, cwd=TMP, timeout=120):
    e = dict(os.environ, ASAN_OPTIONS='detect_leaks=0', **(env or {}))
    p = subprocess.run([str(a) for a in args], env=e, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.stdout, p.stderr, p.returncode
def clean(err): return 'ERROR: AddressSanitizer' not in err and 'runtime error' not in err
def write(name, text): p = TMP / name; p.write_text(text); return p
def rand_words(n, L, seed):
    rng = random.Random(seed); seen = set()
    while len(seen) < n: seen.add(''.join(rng.choice('abcdefghijklmnopqrstuvwxyz') for _ in range(L if isinstance(L, int) else rng.choice(L))))
    return sorted(seen)

# M3: window repair must not say "no pattern exists" when one does (backjumping past black-budget failures)
lns = build('lnsrepair', san=False)
def lns_found(n, st, tb, nobj):
    env = {'LNS_ANYLEAF': '1'}
    if nobj: env['LNS_NOBJ'] = '1'
    o, e, rc = run([lns, FIX / f'lay{n}.txt', FIX / 'th0.txt', FIX / 'da.txt', tb, 1, 3000000, 1, 1, st], env=env, timeout=20)
    return 'FOUND' if 'FOUND' in o else 'EXH' if 'EXHAUSTED' in o else 'OTHER:' + o.strip()[:40]
check(lns_found(6, FIX / 'lns913.txt', 2, False) == 'FOUND', 'lnsrepair finds the 2-black pattern of case 913 (it exists)')
diff = 0
for it in range(400):
    rng = random.Random(it); n = rng.choice([6, 7, 8])
    s = [['?' if rng.random() < 0.6 else ('#' if rng.random() < 0.25 else '_') for c in range(n)] for r in range(n)]
    st = write('st.txt', '\n'.join(' '.join(r) for r in s) + '\n'); tb = rng.randint(2, n * n // 4)
    a, b = lns_found(n, st, tb, False), lns_found(n, st, tb, True)
    if a != b: diff += 1
check(diff == 0, f'lnsrepair with and without backjumping agree on 400 random windows ({diff} disagree)')

# M4: a theme entry opened for alternates is a theme slot, not an over-long fill slot
pe = build('pateval')
o, e, _ = run([pe, FIX / 'tl.txt', FIX / 'tt.txt', FIX / 'tdict.txt', FIX / 'tp.txt'], env={'LONGMAX': '11'})
base = o.strip().splitlines()[-1] if o.strip() else o
o2, e2, _ = run([pe, FIX / 'tl.txt', FIX / 'tt.txt', FIX / 'tdict.txt', FIX / 'tp.txt'], env={'LONGMAX': '11', 'THEMEALT': str(FIX / 'ta.txt'), 'WIPES': '1'})
check('wipeouts 0' in o and 'wipeouts 0' in o2 and 'LONG ' not in o2 and clean(e2), f'12-letter theme entry with alternates is not a failing long slot ({o2.strip()[:80]!r})')

# M10: limits are checked, a big word list is not cut short
acs = build('acsolve')
g6 = write('g6.txt', 't h e m e s\n' + '\n'.join(['# # # # # #'] * 5) + '\n')
words = rand_words(607576, [3, 4, 5, 6], 1)
big = write('big.txt', '\n'.join(w for w in words if w != 'themes') + '\nthemes\n')
o, e, rc = run([acs, g6, big, 5, 1], timeout=300)
check('RESULT solved' in o and clean(e), f'a 607,577-word list keeps its last word (THEMES) ({o.strip()[:60]!r})')
six = write('six.txt', '\n'.join(rand_words(270000, 6, 2)) + '\nthemes\n')
o, e, rc = run([acs, g6, six, 5, 1], timeout=300)
check(clean(e) and ('RESULT solved' in o or 'RESULT error' in o), f'270,000 six-letter words: no memory error, a clear result ({o.strip()[:70]!r})')
wide = write('wide.txt', ' '.join('a' * 30) + '\n')
o, e, rc = run([acs, wide, big, 1, 1], timeout=300)
check(clean(e) and 'RESULT error' in o, f'a grid row wider than 25 squares is refused ({o.strip()[:60]!r})')
o, e, _ = run([pe, write('g26.txt', '\n'.join([' '.join('.' * 26)] * 26)), FIX / 'tt.txt', FIX / 'tdict.txt', FIX / 'tp.txt'])
check(clean(e) and 'RESULT error' in o, f'pateval refuses a 26×26 grid file ({o.strip()[:60]!r})')
o, e, _ = run([pe, FIX / 'tl.txt', FIX / 'tt.txt', FIX / 'tdict.txt', FIX / 'tp.txt'], env={'THEMEALT': str(write('tabad.txt', 'O 40 3\nS 40 3 0 abc def\nS 2 2 7 abc\n'))})
check(clean(e), 'THEMEALT lines with squares off the grid are ignored safely')
lay = build('layout')
gfile = write('g70.txt', ''.join(f'must w{chr(97 + i // 26)}{chr(97 + i % 26)}x\n' for i in range(70)))
dic = write('ld.txt', '\n'.join(rand_words(2000, [3, 4, 5], 3)) + '\n')
o, e, rc = run([lay, 1, 1000], env={'DICT': str(dic), 'GROUPSFILE': str(gfile), 'N': '21', 'WALL': '2'}, timeout=60)
check(clean(e) and 'ERROR' in o, f'70 families are refused with a message ({o.strip()[:60]!r})')
glong = write('glong.txt', 'must abcdefghijklmnopqrstuvwxyzabcd\nmust ten\n')
o, e, rc = run([lay, 1, 2000], env={'DICT': str(dic), 'GROUPSFILE': str(glong), 'N': '13', 'WALL': '2'}, timeout=60)
check(clean(e), 'a family word longer than the grid causes no out-of-range write')
if fails: print(f'{len(fails)} check(s) failed'); sys.exit(1)
print('PASS')
