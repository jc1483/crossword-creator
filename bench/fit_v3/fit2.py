import json, numpy as np, collections, random
D = json.load(open('data.json'))
worst = max(x['cost'] for x in D if x['cost'] < 999) + 10
y = np.array([-(x['cost'] if x['cost'] < 999 else worst) for x in D], float); st = np.array([x['cost'] < 999 for x in D])
fams = sorted(set(x['family'] for x in D)); fid = np.array([fams.index(x['family']) for x in D])
ALL = [k for k in D[0] if isinstance(D[0][k], (int, float)) and k not in ('cost', 'probe', 'full', 'best', 'id', 'score', 'score_v1')]
from scipy.stats import rankdata
def rk(v): return rankdata(v)
def sp(a, b): a = rk(a); b = rk(b); return np.corrcoef(a, b)[0, 1]
def auc(s, lab): r = rk(s); n1 = lab.sum(); n0 = len(lab) - n1; return (r[lab].sum() - n1 * (n1 - 1) / 2) / (n1 * n0)
def topk(pred, k=0.1):  # mean real cost (no start = worst) of the top 10% by prediction, vs overall
    idx = np.argsort(-pred)[:max(1, int(len(pred) * k))]; return -y[idx].mean()
def cv(feats, lam=10.0, folds=10, seed=0):
    X = np.array([[x[f] for f in feats] for x in D], float)
    rng = random.Random(seed); fo = {f: rng.randrange(folds) for f in range(len(fams))}; fold = np.array([fo[i] for i in fid])
    pred = np.zeros(len(D))
    for k in range(folds):
        tr = fold != k; te = ~tr
        mu = X[tr].mean(0); sd = X[tr].std(0) + 1e-9; Z = (X - mu) / sd
        A = Z[tr].T @ Z[tr] + lam * np.eye(len(feats)); w = np.linalg.solve(A, Z[tr].T @ (y[tr] - y[tr].mean()))
        pred[te] = Z[te] @ w
    return sp(pred, y), auc(pred, st), topk(pred)
print('baseline: overall mean cost %.1f; current score: spearman %.2f auc %.2f top10%% cost %.1f' % (-y.mean(), sp(np.array([x['score'] for x in D]), y), auc(np.array([x['score'] for x in D]), st), topk(np.array([x['score'] for x in D]))))
print('score_v1: spearman %.2f auc %.2f top10%% %.1f' % (sp(np.array([x['score_v1'] for x in D]), y), auc(np.array([x['score_v1'] for x in D]), st), topk(np.array([x['score_v1'] for x in D]))))
print('all features ridge: spearman %.2f auc %.2f top10%% %.1f' % cv(ALL))
# greedy forward selection on cross-validated spearman (averaged over 3 fold seeds)
sel = []; best = -1
for step in range(8):
    cands = []
    for f in ALL:
        if f in sel: continue
        s = np.mean([cv(sel + [f], seed=k)[0] for k in range(3)]); cands.append((s, f))
    s, f = max(cands)
    if s <= best + 0.003: break
    sel.append(f); best = s; print(f'  + {f:14s} cv spearman {s:.3f}')
print('selected', sel, 'cv (seed 7): spearman %.2f auc %.2f top10%% %.1f' % cv(sel, seed=7))
json.dump(sel, open('sel.json', 'w'))
