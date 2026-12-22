import json, random, math, collections, itertools
D = json.load(open('data.json'))
def rank(v):
    o = sorted(range(len(v)), key=lambda i: v[i]); r = [0] * len(v); i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and v[o[j + 1]] == v[o[i]]: j += 1
        for k in range(i, j + 1): r[o[k]] = (i + j) / 2
        i = j + 1
    return r
def sp(a, b):
    ra, rb = rank(a), rank(b); n = len(a); ma = sum(ra) / n; mb = sum(rb) / n
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb)); da = sum((x - ma) ** 2 for x in ra) ** .5; db = sum((y - mb) ** 2 for y in rb) ** .5
    return num / (da * db) if da and db else 0
def auc(x, y):
    pos = sorted(a for a, b in zip(x, y) if b); neg = sorted(a for a, b in zip(x, y) if not b)
    # rank-based AUC
    r = rank(list(pos) + list(neg)); return (sum(r[:len(pos)]) - len(pos) * (len(pos) - 1) / 2) / (len(pos) * len(neg))
worst = max(x['cost'] for x in D if x['cost'] < 999) + 10
for x in D: x['u'] = -(x['cost'] if x['cost'] < 999 else worst); x['start'] = x['cost'] < 999
costs = sorted(x['cost'] for x in D if x['cost'] < 999)
print('outcome: no start', sum(not x['start'] for x in D), '| with start: min', costs[0], 'median', costs[len(costs) // 2], 'max', costs[-1])
print('cost histogram (with start):', sorted(collections.Counter(min(c, 40) // 5 * 5 for c in costs).items()))
both = [(x['probe'], x['best']) for x in D if x['probe'] is not None and x['probe'] < 999 and x['best'] is not None]
print('probe vs best (where both):', len(both), 'spearman %.2f' % sp([a for a, b in both], [b for a, b in both]) if len(both) > 3 else '')
feats = [k for k in D[0] if isinstance(D[0][k], (int, float)) and k not in ('cost', 'u', 'probe', 'full', 'best', 'id', 'start')]
u = [x['u'] for x in D]; st = [x['start'] for x in D]; S = [i for i, x in enumerate(D) if x['start']]
res = []
for f in feats:
    v = [x[f] for x in D]
    res.append((sp(v, u), f, auc(v, st), sp([v[i] for i in S], [u[i] for i in S])))
res.sort(key=lambda t: -abs(t[0]))
print('\nfeature          spearman(u)  AUC(start)  spearman|start')
for a, f, b, c in res: print(f'{f:16s} {a:+.2f}        {b:.2f}        {c:+.2f}')
