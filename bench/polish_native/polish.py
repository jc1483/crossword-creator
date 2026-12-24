#!/usr/bin/env python3
"""Native fill polish (like engine.polishFill): keep black squares + fixed squares, refill around the weakest fill words.
usage: polish.py SOL.txt THEME.txt OUT.txt BUDGET_SECS [fixed overrides: word:r:c:d ...]
A change is kept only if the 10 weakest fill words' average rises (ties: fewer below 50, fewer below 55, better sorted list)."""
import sys, json, subprocess, os, time, random
N = 21
W = json.load(open('/tmp/pol/scores.json'))
sol, tfile, out, budget = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
force = [a.split(':') for a in sys.argv[5:]]
lines = open(sol).read().split('\n')
g = [l.split() for l in lines if len(l.split()) == N]
g = [[x.lower() if x != '.' else '#' for x in r] for r in g[:N]]
theme = set()
for l in open(tfile):
    w, r, c, d = l.split(); r, c, d = int(r), int(c), int(d)
    for i in range(len(w)): theme.add((r + i * d, c + i * (1 - d)))
fixed = set(theme)
for w, r, c, d in force:
    r, c, d = int(r), int(c), int(d)
    for i, ch in enumerate(w.lower()):
        rr, cc = r + i * d, c + i * (1 - d); g[rr][cc] = ch; fixed.add((rr, cc))

def runs():
    out = []
    for d in (0, 1):
        for a in range(N):
            b = 0
            while b < N:
                rc = lambda x: (a, x) if d == 0 else (x, a)
                if g[rc(b)[0]][rc(b)[1]] == '#': b += 1; continue
                s = b
                while b < N and g[rc(b)[0]][rc(b)[1]] != '#': b += 1
                out.append((rc(s)[0], rc(s)[1], d, [rc(x) for x in range(s, b)]))
    return out
R = runs()
cellruns = {}
for i, (_, _, _, cells) in enumerate(R):
    for x in cells: cellruns.setdefault(x, []).append(i)
isTheme = [all(x in theme for x in cells) for (_, _, _, cells) in R]
word = lambda i: ''.join(g[r][c] for r, c in R[i][3])
themewords = set(word(i) for i in range(len(R)) if isTheme[i])

def score(i):
    return W.get(word(i), -1)
def quality():
    sc = sorted(score(i) for i in range(len(R)) if not isTheme[i])
    return (sum(sc[:10]) / 10, -sum(s < 50 for s in sc), -sum(s < 55 for s in sc), sc)
def better(a, b):
    return a[:3] > b[:3] or (a[:3] == b[:3] and a[3] > b[3])

# dictionary: theme words first (fixed runs only), then words >= 40 best first; per length the scores in that order
words = sorted(W.items(), key=lambda kv: (-kv[1], kv[0]))
bylen = {}
for w, s in words: bylen.setdefault(len(w), []).append(s)
with open('/tmp/pol/d.txt', 'w') as f:
    for w in sorted(themewords): f.write(w + '\n')
    for w, s in words:
        if w not in themewords: f.write(w + '\n')
def nAtLeast(L, T):   # words of length L scored >= T, plus theme words of that length listed first
    import bisect
    sc = bylen.get(L, [])
    lo, hi = 0, len(sc)
    while lo < hi:
        m = (lo + hi) // 2
        if sc[m] >= T: lo = m + 1
        else: hi = m
    return lo + sum(len(w) == L for w in themewords)

def attempt(openruns, thr, secs, seed):
    """open the non-fixed squares of openruns; thr: run index -> min score for runs with an open square."""
    opened = set(x for i in openruns for x in R[i][3] if x not in fixed)
    touched = set(j for x in opened for j in cellruns[x])
    with open('/tmp/pol/g.txt', 'w') as f:
        for r in range(N): f.write(' '.join('#' if g[r][c] == '#' else ('.' if (r, c) in opened else g[r][c]) for c in range(N)) + '\n')
    with open('/tmp/pol/sm.txt', 'w') as f:
        for j in touched:
            r, c, d, cells = R[j]; T = thr.get(j, min(max(score(j), 40), 999))
            f.write(f'{r} {c} {d} {nAtLeast(len(cells), T)}\n')
    o = subprocess.run(['/tmp/pol/acsolve', '/tmp/pol/g.txt', '/tmp/pol/d.txt', str(secs), str(seed)], capture_output=True, text=True,
                       env={'SLOTMIN': '/tmp/pol/sm.txt', 'LONGMAX': '11'}).stdout.split('\n')
    if 'solved' not in o[0]: return None
    rows = [l.split() for l in o[1:] if len(l.split()) == N][:N]
    return [[('#' if x in '.#' else x.lower()) for x in r] for r in rows]

def ring(seed_runs, lvl):
    S = set(seed_runs)
    for _ in range(lvl):
        S |= set(j for i in list(S) for x in R[i][3] for j in cellruns[x])
    return S

t0 = time.time(); log = lambda *a: print(f'[{time.time()-t0:5.0f}s]', *a, flush=True)
# 1. repair runs that are not words (after the forced changes)
bad = [i for i in range(len(R)) if not isTheme[i] and score(i) < 0]
log('runs to repair:', [(R[i][:3], word(i)) for i in bad])
if bad:
    ok = False
    for floor in (55, 50, 40):
        for lvl in (0, 1, 2):
            S = ring(bad, lvl)
            thr = {}
            opened = set(x for i in S for x in R[i][3] if x not in fixed)
            for x in opened:
                for j in cellruns[x]: thr[j] = floor if score(j) < 0 else min(score(j), floor)
            res = attempt(S, thr, 10, 1)
            if res:
                g[:] = res; ok = True; log(f'repaired at floor {floor}, ring {lvl}'); break
        if ok: break
    if not ok: log('repair failed'); sys.exit(1)
q = quality(); log('start: worst-10 avg', q[0], 'below 50:', -q[1], 'below 55:', -q[2])
# 2. polish loop
levels = sorted(set(W.values()))
LVLS = [int(x) for x in os.environ.get("LVLS","0,1,2,3").split(",")]
SECS = lambda l: float(os.environ.get("SECS0","4")) if l < 3 else float(os.environ.get("SECS3","8"))
seed = 1
while time.time() - t0 < budget:
    fillruns = [i for i in range(len(R)) if not isTheme[i] and any(x not in fixed for x in R[i][3])]
    fillruns.sort(key=lambda i: score(i))
    allsc = sorted(score(i) for i in range(len(R)) if not isTheme[i])
    v10 = allsc[9]
    targets = [i for i in fillruns if score(i) <= v10]
    improved = False
    for i in targets:
        s = score(i)
        nxt = min([v for v in levels if v > s], default=None)
        Ts = sorted(set(t for t in (55, 50, v10 if v10 > s else None, nxt) if t and t > s), reverse=True)
        for T in Ts:
            for lvl in LVLS:
                if time.time() - t0 > budget: break
                S = ring([i], lvl)
                thr = {i: T}
                old = [row[:] for row in g]
                seed += 1
                res = attempt(S, thr, SECS(lvl), seed)
                if not res: continue
                g[:] = res
                qn = quality()
                if better(qn, q):
                    log(f'{word(i) if False else ""}raised {"".join(old[r][c] for r,c in R[i][3]).upper()} ({s}) to {word(i).upper()} ({score(i)}), ring {lvl}: worst-10 {q[0]} -> {qn[0]}, below 50 {-q[1]} -> {-qn[1]}, below 55 {-q[2]} -> {-qn[2]}')
                    q = qn; improved = True; break
                g[:] = old
            if improved: break
        if improved: break
    if not improved: log('no further improvement'); break
with open(out, 'w') as f:
    for r in range(N): f.write(' '.join('.' if x == '#' else x.upper() for x in g[r]) + '\n')
q = quality(); log('final: worst-10 avg', q[0], 'below 50:', -q[1], 'below 55:', -q[2], 'weakest 15:', q[3][:15])
