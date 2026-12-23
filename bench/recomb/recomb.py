#!/usr/bin/env python3
# recomb.py LAYDIR TB LONGMAX ARM SEED BUDGET OUT
#  ARM fresh : repeat (exact_pat2 start + patac6 S secs)
#  ARM recomb: K fresh runs (same seeds as fresh), then repeat: pick two pool patterns, cross them
#              (row/col cut or block transplant), re-solve the seam with lnsrepair, then patac6 S2 secs
import sys, os, subprocess, random, time, json, tempfile, shutil
LD, TB, LM, ARM, SEED, BUDGET, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], int(sys.argv[5]), float(sys.argv[6]), sys.argv[7]
BIN = '/tmp/r2/bin'; S = float(os.environ.get('S', 30)); S2 = float(os.environ.get('S2', 20)); RS = float(os.environ.get('RS', 10)); K = int(os.environ.get('K', 3))
W = int(os.environ.get('BAND', 2)); OPS = os.environ.get('OPS', 'row,col,block').split(',')
rng = random.Random(SEED * 7919 + 13)
wd = tempfile.mkdtemp(prefix='rc_')
for f in ('g.txt', 't.txt', 'd.txt'): os.symlink(os.path.join(LD, f), os.path.join(wd, f))
G = [l.split() for l in open(os.path.join(LD, 'g.txt'))]; N = len(G)
env = dict(os.environ, LONGMAX=LM)
t0 = time.time(); log = []; pool = []; fills = 0; nseed = [SEED * 1000]

def nxt(): nseed[0] += 1; return nseed[0]
def run(args, secs, extra=None):
    e = dict(env, **(extra or {}))
    try: return subprocess.run(args, cwd=wd, env=e, capture_output=True, text=True, timeout=secs).stdout
    except subprocess.TimeoutExpired as x: return (x.stdout or b'').decode() if isinstance(x.stdout, bytes) else (x.stdout or '')
def grab(out, key):   # last N lines after the last line starting with key
    ls = out.split('\n'); k = max([i for i, l in enumerate(ls) if l.startswith(key)], default=-1)
    if k < 0: return None
    rows = [l.split() for l in ls[k + 1:k + 1 + N]]
    return rows if len(rows) == N and all(len(r) == N for r in rows) else None
def norm(rows): return [['#' if t in '#.' else (t if t.isalpha() else '_') for t in r] for r in rows]
def evalp(p):
    open(os.path.join(wd, 'p.txt'), 'w').write('\n'.join(' '.join(r) for r in p) + '\n')
    o = run([BIN + '/pateval', 'g.txt', 't.txt', 'd.txt', 'p.txt'], 30).split()
    try: return int(o[o.index('dead') + 1]), int(o[o.index('wipeouts') + 1]), int(o[o.index('white') + 1])
    except Exception: return 99, 99, 0
def wipes(p):
    open(os.path.join(wd, 'p.txt'), 'w').write('\n'.join(' '.join(r) for r in p) + '\n')
    o = run([BIN + '/pateval', 'g.txt', 't.txt', 'd.txt', 'p.txt'], 30, {'WIPES': '1'})
    return [tuple(map(int, l.split()[1:5])) for l in o.split('\n') if l.startswith('WIPE ') or l.startswith('LONG ')]
def note(kind, p, solved, extra=None):
    global fills
    d, w, wh = evalp(p) if p else (99, 99, 0)
    fills += solved
    rec = dict(t=round(time.time() - t0, 1), kind=kind, dead=d, wipe=w, white=wh, cost=w + 5 * d, solved=solved, **(extra or {}))
    log.append(rec)
    if p and all(p != q[3] for q in pool): pool.append((rec['cost'], -wh, len(log), p))
    return rec
def anneal(start, secs):
    open(os.path.join(wd, 's.txt'), 'w').write('\n'.join(' '.join(r) for r in start) + '\n')
    o = run([BIN + '/patac6', 'g.txt', 't.txt', 'd.txt', str(TB), '1000000000', '1', str(nxt()), '3.0', 's.txt'], secs + 30, {'WALL': str(secs)})
    b = grab(o, 'BESTSTATE'); return (norm(b) if b else None), int('SOLVED' in o)
def fresh():
    o = run([BIN + '/exact_pat2', 'g.txt', 't.txt', 'd.txt', str(TB), '1', '300000', '100000', str(nxt() % 1000 + 1), '23'], 3)
    st = grab(o, 'PATTERN')
    if not st: return note('fresh-nostart', None, 0)
    p, sv = anneal(norm(st), S); return note('fresh', p, sv)
def cross():
    ranked = sorted(pool, key=lambda x: x[:3])
    top = ranked[:6]
    if len(top) < 2: return fresh()
    a = min(rng.sample(top, 2), key=lambda x: x[:3])
    diff = lambda x: sum(x[3][r][c] != a[3][r][c] for r in range(N) for c in range(N))
    cand = [x for x in ranked[:10] if x is not a and diff(x) >= 12] or [x for x in top if x is not a]
    b = rng.choice(cand)
    A, B = a[3], b[3]; op = rng.choice(OPS)
    child = [r[:] for r in A]; openc = set()
    if op in ('row', 'col'):
        k = rng.randint(5, N - 6)
        for r in range(N):
            for c in range(N):
                x = r if op == 'row' else c
                if x >= k: child[r][c] = B[r][c]
                if k - W <= x < k + W: openc.add((r, c))
    else:   # block: B's squares in a box around one of A's failing slots
        ws = wipes(A)
        if ws: r0, c0, d, L = rng.choice(ws); r1, c1 = (r0 + L - 1, c0) if d else (r0, c0 + L - 1)
        else: r0 = c0 = rng.randint(3, N - 8); r1 = c1 = r0 + 4
        m = rng.randint(2, 4); R0, R1, C0, C1 = max(0, r0 - m), min(N - 1, r1 + m), max(0, c0 - m), min(N - 1, c1 + m)
        for r in range(N):
            for c in range(N):
                if R0 <= r <= R1 and C0 <= c <= C1: child[r][c] = B[r][c]
                inside = R0 <= r <= R1 and C0 <= c <= C1
                near = (R0 - 1 <= r <= R1 + 1 and C0 - 1 <= c <= C1 + 1) and not (R0 + 1 <= r <= R1 - 1 and C0 + 1 <= c <= C1 - 1)
                if near: openc.add((r, c))
    same = sum(A[r][c] == B[r][c] for r in range(N) for c in range(N))
    st = [[('?' if (r, c) in openc and not G[r][c].isalpha() else child[r][c]) for c in range(N)] for r in range(N)]
    open(os.path.join(wd, 's.txt'), 'w').write('\n'.join(' '.join(r) for r in st) + '\n')
    o = run([BIN + '/lnsrepair', 'g.txt', 't.txt', 'd.txt', str(TB), '3', '300000', '1000000', str(nxt() % 100000), 's.txt', '1000'], RS)
    ch = grab(o, 'IMPROVED'); sv = int('SOLVED' in o)
    ex = dict(op=op, pa=a[0], pb=b[0], same=same)
    if not ch: return note('cross-norepair', None, sv, ex)
    ch = norm(ch); d0, w0, _ = evalp(ch); ex.update(child=w0 + 5 * d0)
    p, sv2 = anneal(ch, S2); return note('cross', p, sv + sv2, ex)

def restart():
    ranked = sorted(pool, key=lambda x: x[:3]); top = ranked[:6]
    if not top: return fresh()
    a = min(rng.sample(top, min(2, len(top))), key=lambda x: x[:3])
    p, sv = anneal(a[3], S); return note('restart', p, sv, dict(pa=a[0]))

i = 0
while time.time() - t0 < BUDGET:
    if ARM == 'fresh' or i < K: fresh()
    elif ARM == 'restart': restart()
    else: cross()
    i += 1
    best = min((x['cost'] for x in log), default=99)
    json.dump(dict(arm=ARM, seed=SEED, best=best, fills=fills, log=log), open(OUT, 'w'))
shutil.rmtree(wd, ignore_errors=True)
print(ARM, SEED, 'best', best, 'fills', fills, 'runs', len(log))
