#!/usr/bin/env python3
# core2.py LAYDIR TB LONGMAX ARM SEED BUDGET OUT START   (idea 3 full build: core with its own black squares, then extend)
#  ARM plain: repeat patac6 S s from START (new seed each time)
#  ARM core : repeat: pick a WSxWS window among the WTOP with the most failing-slot squares of START; patac6 in core mode (env CORE: only
#             the window's squares move, only slots touching it count, squares outside are wild) for up to CS s. If it finds a fillable
#             core, its letters (minus a TRIM ring) become fixed letters and the whole grid is searched from that pattern for the rest
#             of the S s; if not, the whole-grid search continues from the core search's best pattern. Fills count as fills.
# env: S (30), CS (12), WS (9), TRIM (1), WTOP (6), TBSOFT, BIN (/tmp/r2/bin), P6 (patac6new)
import sys, os, subprocess, random, time, json, tempfile, shutil
LD, TB, LM, ARM, SEED, BUDGET, OUT, START = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], int(sys.argv[5]), float(sys.argv[6]), sys.argv[7], sys.argv[8]
BIN = os.environ.get('BIN', '/tmp/r2/bin'); P6 = os.path.join(BIN, os.environ.get('P6', 'patac6new'))
S = float(os.environ.get('S', 30)); CS = float(os.environ.get('CS', 12)); WS = int(os.environ.get('WS', 9))
TRIM = int(os.environ.get('TRIM', 1)); WTOP = int(os.environ.get('WTOP', 6)); TBSOFT = os.environ.get('TBSOFT')
rng = random.Random(SEED * 7919 + 5)
wd = tempfile.mkdtemp(prefix='core2_')
for f in ('t.txt', 'd.txt'): os.symlink(os.path.join(LD, f), os.path.join(wd, f))
G = [l.split() for l in open(os.path.join(LD, 'g.txt'))]; N = len(G)
P = [l.split() for l in open(START) if l.strip()]
P = [['#' if t in '#.' else (t if t.isalpha() else '_') for t in r] for r in P]
env = dict(os.environ, LONGMAX=LM)
if TBSOFT: env['TBSOFT'] = TBSOFT
t0 = time.time(); log = []; nseed = [SEED * 1000]
def nxt(): nseed[0] += 1; return nseed[0]
def run(args, secs, extra=None):
    try: return subprocess.run(args, cwd=wd, env=dict(env, **(extra or {})), capture_output=True, text=True, timeout=secs).stdout
    except subprocess.TimeoutExpired as x: return (x.stdout.decode() if isinstance(x.stdout, bytes) else (x.stdout or ''))
def wr(name, rows): open(os.path.join(wd, name), 'w').write('\n'.join(' '.join(r) for r in rows) + '\n')
def grab(out, key):
    ls = out.split('\n'); k = max([i for i, l in enumerate(ls) if l.startswith(key)], default=-1)
    if k < 0: return None
    rows = [l.split() for l in ls[k + 1:k + 1 + N]]
    return rows if len(rows) == N and all(len(r) == N for r in rows) else None
def evalp(p, wipes=False):   # on the ORIGINAL layout: black squares only (fill letters dropped)
    wr('g.txt', G); wr('p.txt', [['#' if p[r][c] in '#.' else (G[r][c] if G[r][c] != '.' else '_') for c in range(N)] for r in range(N)])
    o = run([BIN + '/pateval', 'g.txt', 't.txt', 'd.txt', 'p.txt'], 30, {'WIPES': '1'} if wipes else None)
    w = o.split()
    try: res = (int(w[w.index('dead') + 1]), int(w[w.index('wipeouts') + 1]), int(w[w.index('white') + 1]))
    except Exception: res = (99, 99, 0)
    if wipes: return res, [list(map(int, l.split()[1:5])) for l in o.split('\n') if l.startswith('WIPE')]
    return res
(_, _, _), wipes = evalp(P, True)
fail = set()
for r, c, d, L in wipes:
    for i in range(L): fail.add((r + d * i, c + (1 - d) * i))
wins = []
for r0 in range(N - WS + 1):
    for c0 in range(N - WS + 1):
        wins.append((sum((r, c) in fail for r in range(r0, r0 + WS) for c in range(c0, c0 + WS)), rng.random(), r0, c0))
wins.sort(reverse=True)
def note(kind, p, solved, extra=None):
    d, w, wh = evalp(p) if p else (99, 99, 0)
    log.append(dict(t=round(time.time() - t0, 1), kind=kind, dead=d, wipe=w, white=wh, cost=w + 5 * d, solved=solved, **(extra or {})))
def anneal(grows, start, secs, extra=None):
    wr('g.txt', grows); wr('s.txt', start)
    o = run([P6, 'g.txt', 't.txt', 'd.txt', str(TB), '1000000000', '1', str(nxt()), '3.0', 's.txt'], secs + 30, dict({'WALL': str(secs)}, **(extra or {})))
    return o, grab(o, 'BESTSTATE'), int('SOLVED' in o)
def plain():
    _, b, sv = anneal(G, P, S); note('plain', b, sv)
def core():
    ts = time.time(); _, _, r0, c0 = rng.choice(wins[:WTOP]); r1, c1 = r0 + WS - 1, c0 + WS - 1
    o, b, sv = anneal(G, P, CS, {'CORE': f'{r0},{c0},{r1},{c1}'})
    start = b or P; g2 = G; nfix = 0
    if sv:
        sol = grab(o, 'SOLVED')
        if sol:
            g2 = [r[:] for r in G]
            for r in range(r0 + TRIM, r1 - TRIM + 1):
                for c in range(c0 + TRIM, c1 - TRIM + 1):
                    if sol[r][c].isalpha() and G[r][c] == '.' and start[r][c] != '#': g2[r][c] = sol[r][c].upper(); nfix += 1
            start = [[('#' if start[r][c] in '#.' else (g2[r][c] if g2[r][c] != '.' else '_')) for c in range(N)] for r in range(N)]
    _, b2, sv2 = anneal(g2, start, max(5, S - (time.time() - ts)))
    note('core', b2, sv2, dict(win=[r0, c0], coreSolved=sv, fixed=nfix))
while time.time() - t0 < BUDGET:
    plain() if ARM == 'plain' else core()
    json.dump(dict(arm=ARM, seed=SEED, best=min((x['cost'] for x in log if 'cost' in x), default=99), fills=sum(x.get('solved', 0) for x in log),
                   coresSolved=sum(x.get('coreSolved', 0) for x in log), log=log), open(OUT, 'w'))
shutil.rmtree(wd, ignore_errors=True)
j = json.load(open(OUT)); print(ARM, SEED, 'best', j['best'], 'fills', j['fills'], 'cores solved', j['coresSolved'], 'runs', len(log), 'costs', sorted(x['cost'] for x in log))
