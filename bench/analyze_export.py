"""Analyse web-app result exports (crossword-results-*.json) to refine the layout score.
usage: python3 bench/analyze_export.py FILE.json [FILE2.json ...]
For every layout that passed the checks it takes the scoring features and the real fill outcome
(no starting pattern = worst; else failing slots + 5 x dead squares of the best pattern found), then reports
how well each feature and the current score predict that outcome, and which repair methods produced improvements."""
import json, sys, collections

def rank(v):
    o = sorted(range(len(v)), key=lambda i: v[i]); r = [0] * len(v); i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and v[o[j + 1]] == v[o[i]]: j += 1
        for k in range(i, j + 1): r[o[k]] = (i + j) / 2
        i = j + 1
    return r
def spearman(a, b):
    if len(a) < 3: return float('nan')
    ra, rb = rank(a), rank(b); n = len(a); ma = sum(ra) / n; mb = sum(rb) / n
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb)); da = sum((x - ma) ** 2 for x in ra) ** .5; db = sum((y - mb) ** 2 for y in rb) ** .5
    return num / (da * db) if da and db else float('nan')
def auc(x, y):
    pos = [a for a, b in zip(x, y) if b]; neg = [a for a, b in zip(x, y) if not b]
    if not pos or not neg: return float('nan')
    return sum((p > q) + 0.5 * (p == q) for p in pos for q in neg) / (len(pos) * len(neg))

rows, events, rejected = [], [], collections.Counter()
abruns = []; rcruns = []; taruns = []
gen = collections.defaultdict(list); lays = {}
for fi, f in enumerate(sys.argv[1:]):
    d = json.load(open(f)); r = d['results']
    print(f"{f}: {r['N']}x{r['N']}, {len(r['layouts'])} layouts, {len(r['rejected'])} rejected, {len(r['events'])} events, min score {d['config']['minScore']} (session: {r['minWhite']} white min), {d.get('cores')} cores")
    for x in r['rejected']: rejected[x['reason'].split(':')[0]] += 1
    events += [dict(e, _f=fi, layout=(fi, e['layout'])) for e in r['events']]
    abruns += [dict(x, family=(fi, x.get('family'))) for x in (r.get('abRuns') or [])]
    rcruns += [dict(x, family=(fi, x.get('family'))) for x in (r.get('rcRuns') or [])]
    taruns += [dict(x, family=(fi, x.get('family'))) for x in (r.get('taRuns') or [])]
    lays.update({(fi, L['id']): L for L in r['layouts']})
    for L in r['layouts']:
        if not L.get('features') or L.get('src') == 'pasted': continue
        costs = [c['cost'] for c in (L.get('probe'), L.get('full')) if c]
        if L.get('best') and L['best']['wipe'] < 999: costs.append(L['best']['wipe'] + 5 * L['best']['dead'])
        if not costs: continue
        cost = min(costs); start = cost < 999
        rows.append(dict(L['features'], score=L['score'], cost=cost, start=start, family=L['family']))
        g = L.get('gen'); gen['on (gaps/room weighted)' if g and (g.get('GPW') or g.get('RMW')) else ('off' if g else 'unknown (older export)')].append((start, cost))
print(f"\nrejected before scoring: {dict(rejected)}")
print(f"layouts with a fill outcome: {len(rows)} ({sum(r['start'] for r in rows)} got a starting pattern)")
if rows:
    worst = max([r['cost'] for r in rows if r['start']] or [0]) + 10
    u = [-(r['cost'] if r['start'] else worst) for r in rows]
    feats = ['score', 'score_v1', 'edge_need', 'sandwich', 'density', 'crowd', 'cross_mean', 'cross_p10', 'weak_letters']
    print('\nfeature        Spearman vs outcome   AUC for getting a start   Spearman when a start exists   (higher = predicts better fill)')
    S = [i for i, r in enumerate(rows) if r['start']]
    for f in feats:
        x = [r.get(f, 0) for r in rows]
        print(f"{f:14s} {spearman(x, u):+.2f}                 {auc(x, [r['start'] for r in rows]):.2f}                      {spearman([x[i] for i in S], [u[i] for i in S]):+.2f}")
if gen:
    print('\nlayout generator setting (the reliable signal is the start rate; probe costs are noisy, about +-10 on re-probes):')
    for k, v in sorted(gen.items()):
        st = [c for s_, c in v if s_]; st.sort()
        print(f"  {k:26s} {len(v):5d} layouts, start rate {len(st) / len(v):.2f}, best {st[0] if st else '-'}, median {st[len(st) // 2] if st else '-'}")
if events:
    print('\nimprovements by method (source: improvements / patterns evaluated):')
    by = collections.defaultdict(lambda: [0, 0])
    # a theme-word swap makes a new layout, so its first pattern is compared with the parent layout's best at that time
    best_at = collections.defaultdict(list)                   # layout -> [(t, cost)] of its patterns
    for e in events: best_at[e['layout']].append((e['t'], e['wipe'] + 5 * e['dead']))
    def parent_best(pid, t): cs = [c for tt, c in best_at.get(pid, []) if tt <= t]; return min(cs) if cs else None
    for e in events:
        imp = bool(e.get('improved'))
        if e['source'] in ('swap', 'relocate') and e.get('prev') is None:
            par = (lays.get(e['layout']) or {}).get('parent'); pb = parent_best((e['_f'], par), e['t']) if par else None
            imp = pb is not None and e['wipe'] + 5 * e['dead'] < pb
        by[e['source']][1] += 1; by[e['source']][0] += imp
    for k, (i, n) in sorted(by.items()): print(f"  {k:8s} {i} / {n}" + ('   (probe: the first pattern of each layout, always counted)' if k == 'probe' else ' (compared with the layout it came from)' if k in ('swap', 'relocate') else ''))

# balance between A/B tests that ran together: each run records its own arm plus the other tests' arms (exports after 2026-12-23 14:00;
# older exports: the recombination arm is read from the run's source). A test is only clean if its arms are balanced within the others.
def _xtab(runs, own, other, label_own, label_other):
    c = collections.Counter(); f = collections.Counter()
    for x in runs:
        o = x.get(other)
        if o is None and other == 'rc': o = {'recombine': 1, 'rc-control': 0}.get(x.get('source'))
        if o is None: continue
        c[(x[own], o)] += 1; f[(x[own], o)] += x['solved']
    if c:
        print(f"  balance {label_own} x {label_other} (runs / fills): " + ', '.join(f"{label_own} {a} & {label_other} {b}: {c[(a, b)]}/{f[(a, b)]}" for a in (0, 1) for b in (0, 1)))
if abruns or taruns:
    print('\nA/B balance between tests that ran in the same session:')
    if abruns: _xtab(abruns, 'arm', 'rc', 'steer', 'recomb'); _xtab(abruns, 'arm', 'ta', 'steer', 'alts')
    if taruns: _xtab(taruns, 'arm', 'rc', 'alts', 'recomb'); _xtab(taruns, 'arm', 'bp', 'alts', 'steer')
# ---- paired factorial experiments (exports after 2026-12-23 15:00): trials in blocks that share a start pattern and seed.
# For each setting: pairs inside a block that differ only in that setting. Outcomes: fill, reached a clean grid, lower final cost.
# b = pairs where on did better, c = off better (ties dropped). Always-valid p: Beta(1,1)-mixture sequential test (max over time);
# mid-p: exact McNemar mid-p; P(on better) = P(share > 1/2 | Beta(b+1, c+1)).
import math
def _lg(x): return math.lgamma(x)
def _logmix(b, c): return _lg(b + 1) + _lg(c + 1) - _lg(b + c + 2) + (b + c) * math.log(2)
def _pbetter(b, c):
    n = b + c + 1; return min(1.0, sum(math.exp(_lg(n + 1) - _lg(k + 1) - _lg(n - k + 1) - n * math.log(2)) for k in range(b + 1)))
def _midp(b, c):
    n = b + c
    if n == 0: return 1.0
    k = min(b, c); pmf = lambda i: math.exp(_lg(n + 1) - _lg(i + 1) - _lg(n - i + 1) - n * math.log(2))
    return min(1.0, 2 * (sum(pmf(i) for i in range(k)) + 0.5 * pmf(k)))
trials = [dict(x, _f=fi) for fi, f in enumerate(sys.argv[1:]) for x in (json.load(open(f))['results'].get('trials') or [])]
if trials:
    names = {'bp': 'estimate steering', 'ta': 'theme alternates', 'rc': 'recombination'}
    blocks = collections.defaultdict(list)
    for x in trials: blocks[(x['_f'], x['block'])].append(x)
    print(f"\npaired experiments: {len(trials)} trials in {len(blocks)} blocks, {sum(x['solved'] for x in trials)} fills, "
          f"{sum(x['secs'] for x in trials) / 60:.0f} run-minutes")
    reached = lambda x: bool(x['solved'] or (x.get('clean') and sum(x['clean']) > 0))
    cost = lambda x: 1e9 if x.get('cost') is None else x['cost']
    for F in ('bp', 'ta', 'rc'):
        pairs = []
        for runs in blocks.values():
            if F not in runs[0]['exp']: continue
            others = [e for e in runs[0]['exp'] if e != F]; g = collections.defaultdict(lambda: [None, None])
            for x in runs: g[tuple(x['f'].get(o) for o in others)][1 if x['f'].get(F) else 0] = x
            pairs += [v for v in g.values() if v[0] and v[1]]
        if not pairs: continue
        pairs.sort(key=lambda p: max(p[0]['t'], p[1]['t']))
        print(f"  {names[F]}: {len(pairs)} pairs ({len({(p[0]['_f'], p[0]['block']) for p in pairs})} blocks)")
        for label, fn in (('fill', lambda on, off: on['solved'] - off['solved']),
                          ('reached a clean grid', lambda on, off: reached(on) - reached(off)),
                          ('lower final cost', lambda on, off: (cost(off) > cost(on)) - (cost(off) < cost(on)))):
            b = c = 0; mx = 0.0
            for off, on in pairs:
                v = fn(on, off)
                if v > 0: b += 1
                elif v < 0: c += 1
                else: continue
                mx = max(mx, _logmix(b, c))
            print(f"    {label:22s} on better {b:4d}, off better {c:4d}; P(on better) {_pbetter(b, c):.2f}; mid-p {_midp(b, c):.3f}; always-valid p {min(1, math.exp(-mx)):.3f}")
        d = [cost(off) - cost(on) for off, on in pairs if off.get('cost') is not None and on.get('cost') is not None]
        if d: print(f"    mean cost difference (off - on, both with a result): {sum(d) / len(d):+.2f} over {len(d)} pairs")
    # factorial cells: fill rate and mean cost per combination of the settings varied in search blocks
    cells = collections.defaultdict(lambda: [0, 0, 0.0, 0])
    for x in trials:
        if not x['exp'] or x['exp'] == ['rc']: continue
        k = tuple((e, x['f'].get(e)) for e in sorted(x['exp'])); cl = cells[k]; cl[0] += 1; cl[1] += x['solved']
        if x.get('cost') is not None: cl[2] += x['cost']; cl[3] += 1
    if cells:
        print('  factorial cells (runs / fills / mean cost):')
        for k, v in sorted(cells.items()): print(f"    {', '.join(f'{names[e]} {'on' if a else 'off'}' for e, a in k)}: {v[0]} / {v[1]} / {v[2] / max(1, v[3]):.2f}")
ms = [(fi, x) for fi, f in enumerate(sys.argv[1:]) for x in (json.load(open(f))['results'].get('moreSolutions') or [])]
if ms: print(f"\nmore complete fills after the first (A/B runs keep going): {len(ms)}, on layouts {sorted({x['layout'] for _, x in ms})}")
if taruns:
    # A/B test of theme alternates in the fill (app setting "Theme alternates in the fill: A/B test"): each last-stage black-square
    # run alternates arm 0 (off) / 1 (on). cost = the run's result scored WITHOUT alternates (so arm 1 can look worse than it is).
    import math
    print('\ntheme alternates A/B test (arm 0 = off, arm 1 = alternates allowed):')
    for arm in (0, 1):
        v = [x for x in taruns if x['arm'] == arm]; mins = sum(x['secs'] for x in v) / 60; f = sum(x['solved'] for x in v)
        print(f"  arm {arm}: {len(v)} runs, {mins:.0f} run-minutes, {f} fills ({f / len(v) if v else 0:.3f} per run, {60 * f / mins if mins else 0:.2f} per run-hour)")
    a = [x for x in taruns if x['arm'] == 0]; b = [x for x in taruns if x['arm'] == 1]
    fa, fb = sum(x['solved'] for x in a), sum(x['solved'] for x in b)
    if a and b:
        p = (fa + fb) / (len(a) + len(b)); se = math.sqrt(p * (1 - p) * (1 / len(a) + 1 / len(b))) if 0 < p < 1 else 0
        z = ((fb / len(b)) - (fa / len(a))) / se if se else 0
        print(f"  fill rate per run: off {fa}/{len(a)}, on {fb}/{len(b)}; difference z = {z:+.2f} (|z| > 2 is a real difference at about 95%)")
        fam = collections.defaultdict(lambda: [0, 0, 0, 0])
        for x in taruns: k = fam[x['family']]; k[2 * x['arm']] += 1; k[2 * x['arm'] + 1] += x['solved']
        shown = [(k, v) for k, v in fam.items() if v[0] and v[2] and (v[1] or v[3])]
        if shown:
            print('  families with a fill (runs off / fills, runs on / fills):')
            for k, v in sorted(shown, key=lambda kv: -(kv[1][1] + kv[1][3]))[:15]: print(f"    {k[1]}: {v[0]}/{v[1]}, {v[2]}/{v[3]}")
if rcruns:
    # A/B test of recombination (app setting "Recombine patterns: A/B test"): arm 1 = crossover + seam repair + search,
    # arm 0 = plain search of the same length from one of the layout's best patterns. Records: solved, cost before (prev) and after.
    import math
    print('\nrecombination A/B test (arm 0 = plain run from a best pattern, arm 1 = recombination):')
    for arm in (0, 1):
        v = [x for x in rcruns if x['arm'] == arm]; mins = sum(x['secs'] for x in v) / 60; f = sum(x['solved'] for x in v)
        imp = sum(1 for x in v if x['cost'] is not None and x['prev'] is not None and x['cost'] < x['prev'])
        nores = sum(1 for x in v if x['cost'] is None)
        print(f"  arm {arm}: {len(v)} runs, {mins:.0f} run-minutes, {f} fills ({f / len(v) if v else 0:.3f} per run, {60 * f / mins if mins else 0:.2f} per run-hour), "
              f"{imp} improved the layout's best, {nores} without a result")
        if arm: print('    by cut: ' + ', '.join(f"{op} {sum(1 for x in v if x.get('op') == op)} runs / {sum(x['solved'] for x in v if x.get('op') == op)} fills" for op in ('row', 'col', 'block')))
    a = [x for x in rcruns if x['arm'] == 0]; b = [x for x in rcruns if x['arm'] == 1]
    fa, fb = sum(x['solved'] for x in a), sum(x['solved'] for x in b)
    if a and b:
        p = (fa + fb) / (len(a) + len(b)); se = math.sqrt(p * (1 - p) * (1 / len(a) + 1 / len(b))) if 0 < p < 1 else 0
        z = ((fb / len(b)) - (fa / len(a))) / se if se else 0
        print(f"  fill rate per run: plain {fa}/{len(a)}, recombine {fb}/{len(b)}; difference z = {z:+.2f} (|z| > 2 is a real difference at about 95%)")
        ca = [x['cost'] for x in a if x['cost'] is not None]; cb = [x['cost'] for x in b if x['cost'] is not None]
        if ca and cb: print(f"  result cost (failing slots + 5 x dead): plain median {sorted(ca)[len(ca) // 2]}, recombine median {sorted(cb)[len(cb) // 2]}")
        fam = collections.defaultdict(lambda: [0, 0, 0, 0])
        for x in rcruns: k = fam[x['family']]; k[2 * x['arm']] += 1; k[2 * x['arm'] + 1] += x['solved']
        shown = [(k, v) for k, v in fam.items() if v[0] and v[2] and (v[1] or v[3])]
        if shown:
            print('  families with a fill (runs plain / fills, runs recombine / fills):')
            for k, v in sorted(shown, key=lambda kv: -(kv[1][1] + kv[1][3]))[:15]: print(f"    {k[1]}: {v[0]}/{v[1]}, {v[2]}/{v[3]}")
if abruns:
    # A/B test of steering the black-square search by the estimated fill count (app setting "Estimated fill count: A/B test"):
    # each patac6 run in the last stage alternates arm 0 (off) / 1 (on) and records whether it found a fill.
    import math
    print('\nestimated fill count A/B test (last-stage search runs; arm 0 = off, arm 1 = steering):')
    for arm in (0, 1):
        v = [x for x in abruns if x['arm'] == arm]; mins = sum(x['secs'] for x in v) / 60; f = sum(x['solved'] for x in v)
        cl = [x['clean'] for x in v if x.get('clean')]
        print(f"  arm {arm}: {len(v)} runs, {mins:.0f} run-minutes, {f} fills ({f / len(v) if v else 0:.3f} per run, {60 * f / mins if mins else 0:.2f} per run-hour); "
              f"clean-grid checks per run {sum(c[0] + c[1] + c[2] for c in cl) / max(1, len(cl)):.1f}")
    a = [x for x in abruns if x['arm'] == 0]; b = [x for x in abruns if x['arm'] == 1]
    fa, fb = sum(x['solved'] for x in a), sum(x['solved'] for x in b)
    if a and b:
        p = (fa + fb) / (len(a) + len(b)); se = math.sqrt(p * (1 - p) * (1 / len(a) + 1 / len(b))) if 0 < p < 1 else 0
        z = ((fb / len(b)) - (fa / len(a))) / se if se else 0
        print(f"  fill rate per run: off {fa}/{len(a)}, on {fb}/{len(b)}; difference z = {z:+.2f} (|z| > 2 is a real difference at about 95%)")
        # within families: only families where both arms ran and at least one fill happened
        fam = collections.defaultdict(lambda: [0, 0, 0, 0])
        for x in abruns: k = fam[x['family']]; k[2 * x['arm']] += 1; k[2 * x['arm'] + 1] += x['solved']
        shown = [(k, v) for k, v in fam.items() if v[0] and v[2] and (v[1] or v[3])]
        if shown:
            print('  families with a fill (runs off / fills off, runs on / fills on):')
            for k, v in sorted(shown, key=lambda kv: -(kv[1][1] + kv[1][3]))[:15]: print(f"    {k[1]}: {v[0]}/{v[1]}, {v[2]}/{v[3]}")
