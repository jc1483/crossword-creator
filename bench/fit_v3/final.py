import json, numpy as np
from scipy.stats import rankdata
D = json.load(open('data.json')); sel = ['cross_mean', 'long9', 'meanlen', 'cong5', 'density']
worst = max(x['cost'] for x in D if x['cost'] < 999) + 10
y = np.array([-(x['cost'] if x['cost'] < 999 else worst) for x in D], float)
X = np.array([[x[f] for f in sel] for x in D], float); mu = X.mean(0); sd = X.std(0)
Z = (X - mu) / sd; w = np.linalg.solve(Z.T @ Z + 10 * np.eye(len(sel)), Z.T @ (y - y.mean()))
raw = w / sd; b0 = -(raw * mu).sum()
print('standardized weights:', dict(zip(sel, np.round(w, 2))))
print('raw-unit weights:', dict(zip(sel, np.round(raw, 4))), 'offset', round(b0, 3))
# scale so one unit ~ one failing slot of predicted cost
print('formula: score_v3 =', ' + '.join(f'{r:.4f}*{f}' for r, f in zip(raw, sel)), f'+ {b0:.3f}  (units: predicted -cost)')
json.dump({'sel': sel, 'raw': list(raw), 'b0': b0}, open('model.json', 'w'))
# transfer test on the earlier, independent dataset (77 layouts, 21x21 at 78% fill, 2026-12-21)
old = json.load(open('/home/claude/cw/lsdata2.json'))
ow = max(x['wipe'] + 5 * x['dead'] for x in old if x['start']) + 10
oy = np.array([-(x['wipe'] + 5 * x['dead']) if x['start'] else -ow for x in old]); ost = np.array([bool(x['start']) for x in old])
def sp(a, b): return np.corrcoef(rankdata(a), rankdata(b))[0, 1]
def auc(s, lab): r = rankdata(s); n1 = lab.sum(); n0 = len(lab) - n1; return (r[lab].sum() - n1 * (n1 - 1) / 2) / (n1 * n0)
op = np.array([sum(r * x[f] for r, f in zip(raw, sel)) for x in old])
print('old dataset: new model spearman %.2f auc %.2f | v2 score spearman %.2f auc %.2f | v1 spearman %.2f auc %.2f' % (
    sp(op, oy), auc(op, ost), sp([x['oldscore'] - 0.94 * x['edge_need'] - 2.08 * x['sandwich'] for x in old], oy), auc(np.array([x['oldscore'] - 0.94 * x['edge_need'] - 2.08 * x['sandwich'] for x in old]), ost),
    sp([x['oldscore'] for x in old], oy), auc(np.array([x['oldscore'] for x in old]), ost)))
