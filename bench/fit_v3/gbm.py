import json, numpy as np, random
from scipy.stats import rankdata
from sklearn.ensemble import HistGradientBoostingRegressor
D = json.load(open('data.json'))
worst = max(x['cost'] for x in D if x['cost'] < 999) + 10
y = np.array([-(x['cost'] if x['cost'] < 999 else worst) for x in D], float); st = np.array([x['cost'] < 999 for x in D])
fams = sorted(set(x['family'] for x in D)); fid = np.array([fams.index(x['family']) for x in D])
ALL = [k for k in D[0] if isinstance(D[0][k], (int, float)) and k not in ('cost', 'probe', 'full', 'best', 'id', 'score', 'score_v1')]
X = np.array([[x[f] for f in ALL] for x in D], float)
def sp(a, b): return np.corrcoef(rankdata(a), rankdata(b))[0, 1]
def auc(s, lab): r = rankdata(s); n1 = lab.sum(); n0 = len(lab) - n1; return (r[lab].sum() - n1 * (n1 - 1) / 2) / (n1 * n0)
def topk(pred, k=0.1): idx = np.argsort(-pred)[:int(len(pred) * k)]; return -y[idx].mean()
for seed in (0, 7):
    rng = random.Random(seed); fo = {f: rng.randrange(10) for f in range(len(fams))}; fold = np.array([fo[i] for i in fid]); pred = np.zeros(len(D))
    for k in range(10):
        tr = fold != k
        m = HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=200, min_samples_leaf=30).fit(X[tr], y[tr]); pred[~tr] = m.predict(X[~tr])
    print('GBM seed', seed, 'spearman %.2f auc %.2f top10%% %.1f' % (sp(pred, y), auc(pred, st), topk(pred)))
# how much does the family explain? (upper bound idea: average outcome of the rest of the same family)
fam_pred = np.zeros(len(D))
for i in range(len(D)):
    same = (fid == fid[i]); same[i] = False
    fam_pred[i] = y[same].mean() if same.any() else y.mean()
print('family-mean (leave-one-out) predictor: spearman %.2f auc %.2f' % (sp(fam_pred, y), auc(fam_pred, st)))
