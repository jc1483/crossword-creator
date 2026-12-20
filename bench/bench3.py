import random, subprocess, os, re, sys, json, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'.')
import bench, layscore
layscore.load('xw6.txt')
N=21; TB=97; LT=35; ST=8; MT=15; K=2
xw6=set(open('xw6.txt').read().split())
def tr(cmd,t):
    t0=time.time()
    try: subprocess.run(cmd,shell=True,timeout=t)
    except subprocess.TimeoutExpired: pass
    return round(time.time()-t0,1)
def verdict(txt):
    if 'SOLVED' in txt: return 'SOLVED'
    if 'EXHAUSTED' in txt or 'INFEASIBLE' in txt: return 'PROVED_IMPOSSIBLE'
    return 'undecided'
def layout_job(args):
    seed,k=args; d=f'bench3/b{seed}_{k}'; os.makedirs(d,exist_ok=True)
    words=bench.make_theme(seed)
    hdr='const char* M[][24]={\n'+''.join('{"%s",0},\n'%w for w in words)+'};\nconst char* LOW[][24]={{"zzzdummy",0}};\nint NG=%d, NL=0;\n'%len(words)
    open(f'{d}/groups.h','w').write(hdr)
    subprocess.run(f'gcc -O3 -march=native -DN={N} -DCRW=8 -DSWW=60 -DXMIN=0 -DXW=0 -DCONNREQ=0 -DGROUPS_H=\'"{d}/groups.h"\' -o {d}/lay lay14.c',shell=True)
    if os.path.exists(f'{d}/lay.txt') and 'BEST' not in open(f'{d}/lay.txt').read(): return {'seed':seed,'k':k,'layout':'none'}
    if not (os.path.exists(f'{d}/lay.txt') and 'BEST' in open(f'{d}/lay.txt').read()):
        tr(f'timeout {LT} {d}/lay {seed*10+k} 1000000000 > {d}/lay.txt 2>/dev/null',LT+5)
    r={'seed':seed,'k':k}
    if 'BEST' not in open(f'{d}/lay.txt').read(): r['layout']='none'; return r
    subprocess.run(f'python3 mkth.py {d}/lay.txt {d}/L > /dev/null',shell=True)
    ents=[l.split()[0] for l in open(f'{d}/L_theme.txt') if l.strip()]
    open(f'{d}/dict.txt','w').write('\n'.join(sorted(xw6|set(ents)))+'\n')
    r['layscore']=layscore.features(f'{d}/Lg.txt',f'{d}/L_theme.txt')['score']
    out=subprocess.run(f'timeout {ST} ac/exact_struct {d}/Lg.txt {d}/L_theme.txt none {TB} 1 3000000 3 1 23',shell=True,capture_output=True,text=True).stdout
    r['struct']=verdict(out) if out.strip() else 'undecided'
    if 'FEASIBLE' in out and 'IN' not in out: r['struct']='FEASIBLE'
    # methods
    M={'M0_rowmajor_chrono':f'ac/exact4 {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 5 300000 100000 {seed} 23',
       'M1_constraint_chrono':f'ac/runsearch_nocbj {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 5 100000000 1 {seed}',
       'M2_constraint_backjump':f'ac/runsearch {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 5 100000000 1 {seed}',
       'A_anneal':f'ac/patac4 {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 100000000 5 {seed} 3.0'}
    for name,cmd in M.items():
        t=tr(f'timeout {MT} {cmd} > {d}/{name}.out 2> {d}/{name}.err',MT+5)
        txt=open(f'{d}/{name}.out').read()
        v=verdict(txt)
        if name=='A_anneal':
            e=re.findall(r'cost ([0-9.]+) dead (\d+)',open(f'{d}/{name}.err').read()); r[name]=('SOLVED' if v=='SOLVED' else 'best_cost '+(e[-1][0] if e else '?'))
        else: r[name]=f'{v} ({t}s)'
    return r
if __name__=='__main__':
    seeds=[int(x) for x in sys.argv[1:]]
    jobs=[(s,k) for s in seeds for k in range(K)]
    with ThreadPoolExecutor(2) as ex:
        for r in ex.map(layout_job,jobs): print(json.dumps(r),flush=True)
