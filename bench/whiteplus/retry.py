import sys,os
from lib import *
from concurrent.futures import ThreadPoolExecutor
g=load(sys.argv[1]); secs=float(sys.argv[2]); seed=int(sys.argv[3]); cells=[tuple(map(int,x.split(','))) for x in sys.argv[4:]]
def job(rc):
    r,c=rc; h=[row[:] for row in g]; h[r][c]='.'; f=f'c_{r}_{c}.txt'; write(h,f)
    o=solve(f,secs,seed); res=o.split('\n')[0]
    if 'solved' in res: open(f'sol_{r}_{c}.txt','w').write(o)
    os.remove(f); return rc,res
with ThreadPoolExecutor(2) as ex:
    for rc,res in ex.map(job,cells): print(rc,res,flush=True)
