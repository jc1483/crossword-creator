import sys,os
from lib import *
from concurrent.futures import ThreadPoolExecutor
g=load(sys.argv[1]); secs=float(sys.argv[2]); cp=caps('t.txt')
cand=[(r,c) for r in range(N) for c in range(N) if g[r][c]=='#' and (r,c) not in cp]
ok=[]
for r,c in cand:
    h=[row[:] for row in g]; h[r][c]='.'
    if valid(h): ok.append((r,c))
print('blacks',sum(x=='#' for row in g for x in row),'candidates',len(cand),'structurally valid removals',len(ok),flush=True)
def job(rc):
    r,c=rc; h=[row[:] for row in g]; h[r][c]='.'; f=f'c_{r}_{c}.txt'; write(h,f)
    o=solve(f,secs); res=o.split('\n')[0]; 
    if 'solved' in res: open(f'sol_{r}_{c}.txt','w').write(o)
    os.remove(f); return rc,res
with ThreadPoolExecutor(2) as ex:
    for rc,res in ex.map(job,ok): print(rc,res,flush=True)
