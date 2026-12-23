#!/usr/bin/env python3
# core.py LAYDIR TB LONGMAX ARM SEED BUDGET OUT START  (idea 3 feasibility: does fixing a filled dense core and extending work?)
#  ARM plain: repeat patac6 S s from START (new seed each time)
#  ARM core : repeat: window among the WTOP densest WxW windows; corefill it on START's black squares (<= CS s); keep the
#             window's letters minus a TRIM ring as fixed letters; patac6 S-CS s from START on that layout. Fills count as fills.
import sys, os, subprocess, random, time, json, tempfile, shutil
LD, TB, LM, ARM, SEED, BUDGET, OUT, START = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], int(sys.argv[5]), float(sys.argv[6]), sys.argv[7], sys.argv[8]
BIN = '/tmp/r2/bin'; S = float(os.environ.get('S', 30)); CS = float(os.environ.get('CS', 4)); WS = int(os.environ.get('WS', 9))
TRIM = int(os.environ.get('TRIM', 1)); WTOP = int(os.environ.get('WTOP', 8)); TBSOFT = os.environ.get('TBSOFT')
rng = random.Random(SEED * 7919 + 5)
wd = tempfile.mkdtemp(prefix='core_')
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
def evalp(p):   # on the ORIGINAL layout: black squares only (fill letters dropped)
    wr('g.txt', G); wr('p.txt', [['#' if p[r][c] in '#.' else (G[r][c] if G[r][c] != '.' else '_') for c in range(N)] for r in range(N)])
    o = run([BIN + '/pateval', 'g.txt', 't.txt', 'd.txt', 'p.txt'], 30).split()
    try: return int(o[o.index('dead') + 1]), int(o[o.index('wipeouts') + 1]), int(o[o.index('white') + 1])
    except Exception: return 99, 99, 0
wins = []
for r0 in range(N - WS + 1):
    for c0 in range(N - WS + 1):
        wins.append((sum(G[r][c] != '.' for r in range(r0, r0 + WS) for c in range(c0, c0 + WS)), r0, c0))
wins.sort(reverse=True)
def note(kind, p, solved, extra=None):
    d, w, wh = evalp(p) if p else (99, 99, 0)
    log.append(dict(t=round(time.time() - t0, 1), kind=kind, dead=d, wipe=w, white=wh, cost=w + 5 * d, solved=solved, **(extra or {})))
def anneal(grows, start, secs):
    wr('g.txt', grows); wr('s.txt', start)
    o = run([BIN + '/patac6', 'g.txt', 't.txt', 'd.txt', str(TB), '1000000000', '1', str(nxt()), '3.0', 's.txt'], secs + 30, {'WALL': str(secs)})
    b = grab(o, 'BESTSTATE'); return b, int('SOLVED' in o)
def plain():
    b, sv = anneal(G, P, S); note('plain', b, sv)
def core():
    tried = 0
    while tried < 6:
        tried += 1
        _, r0, c0 = rng.choice(wins[:WTOP]); r1, c1 = r0 + WS - 1, c0 + WS - 1
        sol = [['#' if P[r][c] == '#' else (G[r][c].lower() if G[r][c] != '.' else '.') for c in range(N)] for r in range(N)]
        open(os.path.join(wd, 'a.txt'), 'w').write('\n'.join(' '.join(r) for r in sol) + '\n')
        o = run([BIN + '/corefill', 'a.txt', 'd.txt', str(r0), str(c0), str(r1), str(c1), str(CS), str(nxt() % 100000)], CS + 5)
        res = (o.split('\n')[0].split() + ['?', '?'])[1]
        cf = grab(o, 'RESULT')
        if res != 'solved' or not cf:
            log.append(dict(t=round(time.time() - t0, 1), kind='core-fail', res=res, win=[r0, c0])); continue
        g2 = [r[:] for r in G]; nfix = 0
        for r in range(r0 + TRIM, r1 - TRIM + 1):
            for c in range(c0 + TRIM, c1 - TRIM + 1):
                if cf[r][c].isalpha() and G[r][c] == '.': g2[r][c] = cf[r][c].upper(); nfix += 1
        start = [[('#' if P[r][c] == '#' else (g2[r][c] if g2[r][c] != '.' else '_')) for c in range(N)] for r in range(N)]
        b, sv = anneal(g2, start, max(10, S - (time.time() - tstart)))
        note('core', b, sv, dict(win=[r0, c0], fixed=nfix)); return
    note('core-giveup', None, 0)
while time.time() - t0 < BUDGET:
    tstart = time.time()
    plain() if ARM == 'plain' else core()
    json.dump(dict(arm=ARM, seed=SEED, best=min((x['cost'] for x in log if 'cost' in x), default=99), fills=sum(x.get('solved', 0) for x in log), log=log), open(OUT, 'w'))
shutil.rmtree(wd, ignore_errors=True)
j = json.load(open(OUT)); print(ARM, SEED, 'best', j['best'], 'fills', j['fills'], 'runs', len(log))
