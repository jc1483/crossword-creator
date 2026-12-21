# Theme-swap repair: near the wiped-out slots, try replacing a theme word with one of its approved alternates
# (same direction, nearby position), re-solve the black squares locally with lnsrepair, keep the swap only if the
# global number of wiped-out slots drops (and no dead squares appear).
# usage: themeswap.py LAYOUT_PREFIX PATTERN OUTPREFIX budget_secs [per_secs] [radius] [max_cands_per_round]
import sys, os, re, subprocess, time, random
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, '.')
import lharness
P0, PAT0, OUT, BUDGET = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
PER = int(sys.argv[5]) if len(sys.argv) > 5 else 15
R = int(sys.argv[6]) if len(sys.argv) > 6 else 3
MAXC = int(sys.argv[7]) if len(sys.argv) > 7 else 12
N = int(os.environ.get('GN', '21')); TB = int(os.environ.get('TB', '97')); MINW = -(-78 * N * N // 100)
GROUPS = [l.split()[1:] for l in open('ac/groups27.txt') if l.strip()]
XW6 = lharness.XW6
rowre = re.compile(r'^([A-Z_.#?] ){%d}[A-Z_.#?] ?$' % (N - 1))

def cells(w, r, c, d): return [(r + d * i, c + (1 - d) * i) for i in range(len(w))]

def theme_entries(prefix):
    ents = [l.split() for l in open(prefix + '_theme.txt') if l.strip()]
    gw = {w for g in GROUPS for w in g}
    return [(w, int(r), int(c), int(d)) for w, r, c, d in ents if w in gw]

def cover_ok(words):
    # every group needs its own distinct placed word (bipartite matching; matters for TUFTING)
    words = list(words); match = {}
    def aug(gi, seen):
        for wi, w in enumerate(words):
            if w in GROUPS[gi] and wi not in seen:
                seen.add(wi)
                if wi not in match or aug(match[wi], seen): match[wi] = gi; return True
        return False
    return all(aug(gi, set()) for gi in range(len(GROUPS)))

def build(ents):
    g = [[None] * N for _ in range(N)]
    for w, r, c, d in ents:
        for i, (a, b) in enumerate(cells(w, r, c, d)):
            if not (0 <= a < N and 0 <= b < N): return None
            if g[a][b] and g[a][b] != w[i]: return None
            g[a][b] = w[i]
    return g

def valid(g, ents):
    words = {e[0] for e in ents}
    runs = lharness.runs_of(g)
    for w, r, c, d in runs:
        if w not in words and w not in XW6: return False      # incidental runs must be real words (no 2-letter runs)
    return cover_ok([w for w, *_ in runs if w in words])

def edge_ok(w, r, c, d):
    if len(w) <= 5: return True
    cs = cells(w, r, c, d)
    return all(0 < a < N - 1 and 0 < b < N - 1 for a, b in cs)

def pateval(prefix, pat):
    o = subprocess.run(f'ac/pateval {prefix}g.txt {prefix}_theme.txt {prefix}_dict.txt {pat}', shell=True,
                       capture_output=True, text=True, env={'WIPES': '1'}).stdout
    m = re.match(r'struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)', o)
    if not m: return None, []
    return tuple(map(int, m.groups())), [tuple(map(int, l.split()[1:])) for l in o.split('\n') if l.startswith('WIPE')]

def slot_cells(r, c, d, L): return cells('x' * L, r, c, d)

def candidates(ents, wipes, used_words):
    wcells = {x for s in wipes for x in slot_cells(*s)}
    near = lambda cs: any(abs(a - x) + abs(b - y) <= 3 for a, b in cs for x, y in wcells)
    out = []
    for k, (w, r, c, d) in enumerate(ents):
        if not near(cells(w, r, c, d)): continue
        grp = [g for g in GROUPS if w in g]
        alts = {a for g in grp for a in g if a != w and a not in used_words}
        for a in alts:
            for nd in (d, 1 - d):            # same direction, or turned 90 degrees around its start
              for dl in range(-3, 4):        # parallel line offset
                for off in range(-5, 6):     # shift along the line
                    if nd == d: nr, nc = (r + dl, c + off) if d == 0 else (r + off, c + dl)
                    else: nr, nc = (r + off, c + dl) if nd == 1 else (r + dl, c + off)
                    d_ = d; d = nd
                    d = d_
                    if not edge_ok(a, nr, nc, nd): continue
                    new = ents[:k] + [(a, nr, nc, nd)] + ents[k + 1:]
                    g = build(new)
                    if g is None or not valid(g, new): continue
                    changed = set(cells(w, r, c, d)) | set(cells(a, nr, nc, nd))
                    # prefer: shorter alternates (lower density), small moves
                    out.append(((len(a) - len(w), abs(dl) + abs(off) + 2 * (nd != d)), w, a, (nr, nc, nd), new, g, changed))
    out.sort(key=lambda t: t[0])
    # keep variety: at most 3 placements per (word, alt)
    seen = {}; res = []
    for t in out:
        k = (t[1], t[2]); seen[k] = seen.get(k, 0) + 1
        if seen[k] <= 3: res.append(t)
    return res

def try_cand(args):
    idx, cand, pat, cur = args
    _, w, a, pos, new, g, changed = cand
    pre = f'/tmp/ts_{os.getpid()}_{idx}'
    lharness.write_layout(g, pre)
    o = subprocess.run(f'timeout 1 ac/exact4 {pre}g.txt {pre}_theme.txt {pre}_dict.txt {TB} 5 300000 100000 1 23',
                       shell=True, capture_output=True, text=True).stdout
    if 'INFEASIBLE' in o: return None, f'{w}->{a} {pos}: provably impossible'
    P = [l.split() for l in open(pat) if l.strip()][:N]
    win = {(x, y) for (p, q) in changed for x in range(p - R, p + R + 1) for y in range(q - R, q + R + 1) if 0 <= x < N and 0 <= y < N}
    st = []
    for x in range(N):
        row = []
        for y in range(N):
            if g[x][y]: row.append(g[x][y].upper())
            elif (x, y) in win: row.append('?')
            else: row.append('#' if P[x][y] in '.#' else '_')
        st.append(row)
    open(pre + '_state.txt', 'w').write('\n'.join(' '.join(r) for r in st) + '\n')
    o = subprocess.run(f'timeout {PER} ac/lnsrepair {pre}g.txt {pre}_theme.txt {pre}_dict.txt {TB} 20 300000 1000000 {idx} {pre}_state.txt 1000',
                       shell=True, capture_output=True, text=True).stdout.split('\n')
    if any(l.startswith('SOLVED') for l in o):
        open(pre + '_SOLVED.txt', 'w').write('\n'.join(o)); return (0, pre, pre + '_SOLVED.txt'), f'{w}->{a} {pos}: SOLVED'
    ix = [k for k, l in enumerate(o) if l.startswith('IMPROVED')]
    if not ix: return None, f'{w}->{a} {pos}: no pattern in window'
    open(pre + '_pat.txt', 'w').write('\n'.join(o[ix[-1] + 1:ix[-1] + 1 + N]) + '\n')
    sc, _ = pateval(pre, pre + '_pat.txt')
    if not sc: return None, f'{w}->{a} {pos}: eval failed'
    msg = f'{w}->{a} {pos}: dead {sc[2]} wipeouts {sc[3]} white {sc[4]}'
    rep = float(os.environ.get('SWAP_REPAIR', '0'))   # optional: local repair (lnsdrive) after a near-miss swap
    if rep and sc[0] == 0 and sc[2] == 0 and sc[3] <= cur + 3:
        subprocess.run(f'timeout {int(rep) + 30} python3 lnsdrive.py {pre} {pre}_pat.txt {pre}_rep.txt {rep} 20 4 {idx}', shell=True, capture_output=True)
        if os.path.exists(pre + '_rep.txt'):
            sc2, _ = pateval(pre, pre + '_rep.txt')
            if sc2 and sc2[3] < sc[3]:
                os.system(f'cp {pre}_rep.txt {pre}_pat.txt'); sc = sc2; msg += f' -> after repair {sc[3]}'
    if sc[0] == 0 and sc[1] == 1 and sc[2] == 0 and sc[4] >= MINW and sc[3] < cur: return (sc[3], pre, pre + '_pat.txt'), msg
    return None, msg

cur_pre, cur_pat = P0, PAT0
sc, wipes = pateval(cur_pre, cur_pat)
print('start', sc, flush=True)
t0 = time.time(); rnd = 0; tried = set()
while time.time() - t0 < BUDGET and sc[3] > 0:
    rnd += 1
    ents = theme_entries(cur_pre)
    cands = [c for c in candidates(ents, wipes, {e[0] for e in ents}) if (c[1], c[2], c[3]) not in tried][:MAXC]
    if not cands: print('no untried candidates left'); break
    print(f'round {rnd}: {len(cands)} candidates near {len(wipes)} wiped-out slots', flush=True)
    best = None
    with ThreadPoolExecutor(2) as ex:
        for res, msg in ex.map(try_cand, [(rnd * 100 + i, c, cur_pat, sc[3]) for i, c in enumerate(cands)]):
            print('  ', msg, flush=True)
            if res and (best is None or res[0] < best[0]): best = res
    for c in cands: tried.add((c[1], c[2], c[3]))
    if best:
        cur_pre, cur_pat = best[1], best[2]
        if best[0] == 0 and cur_pat.endswith('SOLVED.txt'): print('SOLVED', cur_pat); break
        sc, wipes = pateval(cur_pre, cur_pat)
        os.system(f'cp {cur_pre}g.txt {OUT}g.txt; cp {cur_pre}_theme.txt {OUT}_theme.txt; cp {cur_pre}_dict.txt {OUT}_dict.txt; cp {cur_pat} {OUT}_pat.txt')
        print(f'ACCEPT -> {sc}  ({time.time() - t0:.0f}s)', flush=True)
        tried = set()
    else:
        print(f'no improving swap this round ({time.time() - t0:.0f}s)', flush=True)
print('final', sc)
