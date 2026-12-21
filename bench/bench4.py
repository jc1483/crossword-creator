# Apples-to-apples black-square/fill benchmark: same layouts, same start pattern, same seeds, same time,
# final best patterns scored by one shared evaluator (ac/pateval).
import subprocess, os, sys, json, re
from concurrent.futures import ThreadPoolExecutor
T=int(os.environ.get('BT','30')); SEEDS=[1,2]
def startpat(d,kind):
    f=f'{d}/start_{kind}.txt'
    if os.path.exists(f): return f if os.path.getsize(f)>0 else None
    prog={'struct':f'ac/exact_pat {d}/Lg.txt {d}/L_theme.txt none 97 1 3000000 3 1 23','runs':f'ac/exact_pat2 {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt 97 1 300000 100000 1 23'}[kind]
    out=subprocess.run(f'timeout 10 {prog}',shell=True,capture_output=True,text=True).stdout.split('\n')
    if not out or out[0] not in ('FEASIBLE','PATTERN'): open(f,'w').close(); return None
    open(f,'w').write('\n'.join(out[1:22])+'\n'); return f
def run(job):
    d,kind,method,seed=job; sp=startpat(d,kind)
    if not sp: return None
    o=f'{d}/b4_{kind}_{method}_{seed}'
    subprocess.run(f'timeout {T} ac/{method} {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt 97 100000000 5 {seed} 3.0 {sp} > {o}.txt 2> {o}.err',shell=True)
    txt=open(f'{o}.txt').read().split('\n'); solved='SOLVED' in ''.join(txt)
    i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
    if not i: return {'layout':d,'start':kind,'method':method,'seed':seed,'eval':'no best state'}
    open(f'{o}_best.txt','w').write('\n'.join(txt[i[-1]+1:i[-1]+22])+'\n')
    ev=subprocess.run(f'ac/pateval {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {o}_best.txt',shell=True,capture_output=True,text=True).stdout.strip()
    return {'layout':d,'start':kind,'method':method,'seed':seed,'solved':solved,'eval':ev}
if __name__=='__main__':
    layouts=sys.argv[1].split(','); kinds=sys.argv[2].split(',')
    for d in layouts:
        for k in kinds: startpat(d,k)
    jobs=[(d,k,m,s) for d in layouts for k in kinds for m in ('patac5','patac6') for s in SEEDS]
    with ThreadPoolExecutor(2) as ex:
        for r in ex.map(run,jobs):
            if r: print(json.dumps(r),flush=True)
