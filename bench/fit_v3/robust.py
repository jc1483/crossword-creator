import json, numpy as np, random, itertools
from scipy.stats import rankdata
def sp(a, b): return np.corrcoef(rankdata(a), rankdata(b))[0, 1]
def auc(s, lab): r = rankdata(s); n1 = lab.sum(); n0 = len(lab) - n1; return (r[lab].sum() - n1 * (n1 - 1) / 2) / (n1 * n0)
D = json.load(open('data.json')); old = json.load(open('old.json'))
worst = max(x['cost'] for x in D if x['cost'] < 999) + 10
y1 = np.array([-(x['cost'] if x['cost'] < 999 else worst) for x in D]); s1 = np.array([x['cost'] < 999 for x in D])
ow = max(x['wipe'] + 5 * x['dead'] for x in old if x['start']) + 10
y2 = np.array([-(x['wipe'] + 5 * x['dead']) if x['start'] else -ow for x in old]); s2 = np.array([bool(x['start']) for x in old])
get1 = lambda f: np.array([x[f] for x in D], float)
get2 = lambda f: np.array([x['n_' + f] if 'n_' + f in x else x[f if f != 'score_v1' else 'oldscore'] for x in old], float)
cand = ['sandwich', 'gap1', 'room_p10', 'room_mean', 'weak_letters', 'cross_mean', 'cross_p10', 'caps']
def fit(X, y, lam):
    mu = X.mean(0); sd = X.std(0) + 1e-9; Z = (X - mu) / sd
    w = np.linalg.solve(Z.T @ Z + lam * np.eye(X.shape[1]), Z.T @ ((y - y.mean()) / y.std()))
    return w / sd, mu
def evalset(feats, lam=20):
    X1 = np.stack([get1(f) for f in feats], 1); X2 = np.stack([get2(f) for f in feats], 1)
    # leave-family-out within the new data (10 folds)
    fams = sorted(set(x['family'] for x in D)); rng = random.Random(3); fo = {f: rng.randrange(10) for f in fams}; fold = np.array([fo[x['family']] for x in D])
    p = np.zeros(len(D))
    for k in range(10):
        tr = fold != k; w, mu = fit(X1[tr], y1[tr], lam); p[~tr] = X1[~tr] @ w
    wn, _ = fit(X1, y1, lam); wo, _ = fit(X2, y2, lam)
    return (sp(p, y1), auc(p, s1), sp(X2 @ wn, y2), auc(X2 @ wn, s2), sp(X1 @ wo, y1), auc(X1 @ wo, s1))
res = []
for k in range(2, 6):
    for fs in itertools.combinations(cand, k):
        r = evalset(list(fs)); res.append((min(r[0], r[2], r[4]), r, fs))
res.sort(key=lambda t: -t[0])
print('worst-case spearman | new LOFO sp/auc | new->old sp/auc | old->new sp/auc | features')
for m, r, fs in res[:8]: print(f'{m:.2f} | {r[0]:.2f}/{r[1]:.2f} | {r[2]:.2f}/{r[3]:.2f} | {r[4]:.2f}/{r[5]:.2f} | {fs}')
for name, f in (('current score (v2)', None), ('score_v1', 'score_v1')):
    if f: print(name, 'new %.2f/%.2f old %.2f/%.2f' % (sp(get1(f), y1), auc(get1(f), s1), sp(get2(f), y2), auc(get2(f), s2)))
v2n = get1('score'); v2o = np.array([x['oldscore'] - 0.94 * x['edge_need'] - 2.08 * x['sandwich'] for x in old])
print('current score (v2) new %.2f/%.2f old (in-sample) %.2f/%.2f' % (sp(v2n, y1), auc(v2n, s1), sp(v2o, y2), auc(v2o, s2)))
