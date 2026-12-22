import json, numpy as np, itertools
from scipy.stats import rankdata
exec(open('robust.py').read().split("cand = [")[0])
expect = {'gap1': -1, 'sandwich': -1, 'room_p10': 1, 'room_mean': 1, 'weak_letters': -1, 'cross_mean': 1, 'cross_p10': 1, 'caps': -1}
def pooled(F, lam=20):
    X1 = np.stack([get1(f) for f in F], 1); X2 = np.stack([get2(f) for f in F], 1)
    X = np.vstack([X1, X2]); Y = np.concatenate([(y1 - y1.mean()) / y1.std(), (y2 - y2.mean()) / y2.std()])
    W = np.concatenate([np.full(len(y1), 0.5 / len(y1)), np.full(len(y2), 0.5 / len(y2))]) * len(Y)
    mu = np.average(X, 0, W); sd = np.sqrt(np.average((X - mu) ** 2, 0, W)); Z = (X - mu) / sd
    w = np.linalg.solve(Z.T @ (Z * W[:, None]) + lam * np.eye(len(F)), Z.T @ (W * Y)); raw = w / sd
    return raw, mu, X1 @ raw, X2 @ raw, w
def topk(p, y, k=0.1): idx = np.argsort(-p)[:max(1, int(len(p) * k))]; return -y[idx].mean()
rows = []
for k in range(1, 5):
    for F in itertools.combinations(list(expect), k):
        if 'sandwich' in F and 'gap1' in F: continue
        raw, mu, p1, p2, w = pooled(list(F))
        if any(np.sign(r) != expect[f] for r, f in zip(raw, F)): continue
        rows.append((min(sp(p1, y1), sp(p2, y2)), sp(p1, y1), auc(p1, s1), topk(p1, y1), sp(p2, y2), auc(p2, s2), F, dict(zip(F, np.round(w, 2)))))
rows.sort(key=lambda t: -t[0])
print('min sp | new sp/auc/top10 | old sp/auc | features (standardized weights)')
for r in rows[:10]: print(f'{r[0]:.2f} | {r[1]:.2f}/{r[2]:.2f}/{r[3]:.1f} | {r[4]:.2f}/{r[5]:.2f} | {r[7]}')
