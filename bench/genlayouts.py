import subprocess, os, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'.')
import bench
N=21
def job(a):
    seed,k=a; d=f'bench3/b{seed}_{k}'; os.makedirs(d,exist_ok=True)
    if os.path.exists(f'{d}/lay.txt') and 'BEST' in open(f'{d}/lay.txt').read(): return f'{d} cached'
    words=bench.make_theme(seed)
    open(f'{d}/groups.h','w').write('const char* M[][24]={\n'+''.join('{"%s",0},\n'%w for w in words)+'};\nconst char* LOW[][24]={{"zzzdummy",0}};\nint NG=%d, NL=0;\n'%len(words))
    subprocess.run(f'gcc -O3 -march=native -DN={N} -DCRW=8 -DSWW=60 -DXMIN=0 -DXW=0 -DCONNREQ=0 -DGROUPS_H=\'"{d}/groups.h"\' -o {d}/lay lay14.c',shell=True)
    subprocess.run(f'timeout 90 {d}/lay {seed*10+k} 1000000000 > {d}/lay.txt 2>/dev/null',shell=True)
    return f"{d} {'ok' if 'BEST' in open(f'{d}/lay.txt').read() else 'none'}"
jobs=[(s,k) for s in range(1,7) for k in range(2)]
with ThreadPoolExecutor(2) as ex:
    for r in ex.map(job,jobs): print(r,flush=True)
