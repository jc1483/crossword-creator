# Layout-strategy harness: every candidate layout gets (a) the 0.2s word-aware impossibility check (exact4),
# (b) the structural check, (c) the layout fillability score.
import subprocess, os, re, sys, json, time
sys.path.insert(0,'.')
import layscore
layscore.load('xw6.txt')
XW6=set(open('xw6.txt').read().split())
TB=int(os.environ.get('TB','97'))
def runs_of(g):
    N=len(g); out=[]
    for d in (0,1):
        for a in range(N):
            s=''.join((g[a][i] if d==0 else g[i][a]) or ' ' for i in range(N))
            for m in re.finditer(r'[a-z]{2,}',s):
                r,c=(a,m.start()) if d==0 else (m.start(),a); out.append((m.group(),r,c,d))
    return out
def write_layout(g,path):
    N=len(g)
    open(path+'g.txt','w').write('\n'.join(' '.join((ch.upper() if ch else '.') for ch in row) for row in g)+'\n')
    ents=runs_of(g)
    open(path+'_theme.txt','w').write('\n'.join(f'{w} {r} {c} {d}' for w,r,c,d in ents)+'\n')
    open(path+'_dict.txt','w').write('\n'.join(sorted(XW6|{e[0] for e in ents}))+'\n')
    return ents
def evaluate(g,path,themewords):
    ents=write_layout(g,path)
    words={e[0] for e in ents}
    bad=[w for w in words if w not in themewords and w not in XW6]   # incidental runs must be real words
    res={'placed':sum(1 for w in themewords if w in words),'bad_runs':len(bad)}
    f=layscore.features(path+'g.txt',path+'_theme.txt'); res['score']=f['score']; res['feat']=f
    t0=time.time()
    o=subprocess.run(f'timeout 1 ac/exact4 {path}g.txt {path}_theme.txt {path}_dict.txt {TB} 5 300000 100000 1 23',shell=True,capture_output=True,text=True).stdout
    res['m0']='impossible' if 'INFEASIBLE' in o else 'pass'
    o=subprocess.run(f'timeout 2 ac/exact_struct {path}g.txt {path}_theme.txt none {TB} 1 3000000 3 1 23',shell=True,capture_output=True,text=True).stdout
    res['struct']='impossible' if 'INFEASIBLE' in o else ('feasible' if 'FEASIBLE' in o else 'unknown')
    res['eval_s']=round(time.time()-t0,2)
    return res
def load_grid(path):
    rows=[l.split() for l in open(path).read().strip().split('\n')]
    return [[None if ch in '._' else ch.lower() for ch in row] for row in rows]
