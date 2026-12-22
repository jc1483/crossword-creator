import json, numpy as np, random
from scipy.stats import rankdata
exec(open('robust.py').read().split("cand = [")[0])
F = ['sandwich', 'gap1', 'room_p10', 'room_mean', 'cross_p10']
X1 = np.stack([get1(f) for f in F], 1); X2 = np.stack([get2(f) for f in F], 1)
# pooled fit: z-score targets within each dataset, weight datasets equally, ridge on features standardized over the pool
X = np.vstack([X1, X2]); Y = np.concatenate([(y1 - y1.mean()) / y1.std(), (y2 - y2.mean()) / y2.std()])
W = np.concatenate([np.full(len(y1), 0.5 / len(y1)), np.full(len(y2), 0.5 / len(y2))]) * len(Y)
mu = np.average(X, 0, W); sd = np.sqrt(np.average((X - mu) ** 2, 0, W)); Z = (X - mu) / sd
w = np.linalg.solve(Z.T @ (Z * W[:, None]) + 20 * np.eye(len(F)), Z.T @ (W * Y))
raw = w / sd; print('standardized weights', dict(zip(F, np.round(w, 3))))
# express as score_v3 = 10 * (sum raw*x) - offset so typical layouts sit near 0, higher = better
off = (raw * mu).sum()
print('score_v3 = 10*(' + ' + '.join(f'{r:+.5f}*{f}' for r, f in zip(raw, F)) + f' - {off:.5f})')
p1 = X1 @ raw; p2 = X2 @ raw
def topk(p, y, k=0.1): idx = np.argsort(-p)[:max(1, int(len(p) * k))]; return -y[idx].mean()
print('new data:  v3 sp %.2f auc %.2f top10%% cost %.1f | current v2 sp %.2f auc %.2f top10%% %.1f | overall mean %.1f' % (sp(p1, y1), auc(p1, s1), topk(p1, y1), sp(get1('score'), y1), auc(get1('score'), s1), topk(get1('score'), y1), -y1.mean()))
v2o = np.array([x['oldscore'] - 0.94 * x['edge_need'] - 2.08 * x['sandwich'] for x in old])
print('old data:  v3 sp %.2f auc %.2f top10%% cost %.1f | v2 (fit on this data) sp %.2f auc %.2f top10%% %.1f | overall mean %.1f' % (sp(p2, y2), auc(p2, s2), topk(p2, y2), sp(v2o, y2), auc(v2o, s2), topk(v2o, y2), -y2.mean()))
json.dump({'F': F, 'raw': list(map(float, raw)), 'off': float(off)}, open('v3.json', 'w'))
