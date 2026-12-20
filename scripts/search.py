import subprocess, re, os, sys, time, json
from concurrent.futures import ThreadPoolExecutor
N=21; log=open('bfs.log','a')
def say(*a):
    print(time.strftime('%H:%M:%S'),*a,file=log,flush=True)
def run(cmd,t):
    try: subprocess.run(cmd,shell=True,timeout=t)
    except subprocess.TimeoutExpired: pass
def layout(job):
    kind,seed=job; out=f'bl10_{kind}{seed}.txt'
    prog='./bin/layout'
    if not (os.path.exists(out) and os.path.getsize(out)>0 and 'MISSING' not in open(out).read()[-3000:]):
        run(f'timeout 120 {prog} {seed} 1000000000 > {out} 2>/dev/null',130)
    txt=open(out).read()
    blocks=[m.start() for m in re.finditer(r'(BEST|count 18)',txt)]
    if not blocks: return None
    last=txt[blocks[-1]:]
    if 'MISSING' in last: return None
    name=f'{kind}{seed}'
    r=subprocess.run(f'python3 mkth.py {out} {name}',shell=True,capture_output=True,text=True).stdout
    m=re.search(r'letters (\d+) caps (\d+)',r)
    return (name,int(m.group(1)),int(m.group(2)))
def best_solved(f):
    best=(0,None)
    if not os.path.exists(f): return best
    lines=open(f).read().split('\n')
    for i,l in enumerate(lines):
        m=re.search(r'SOLVED.*letters (\d+)',l)
        if m and int(m.group(1))>best[0]: best=(int(m.group(1)),'\n'.join(lines[i+1:i+1+N]))
    return best
def fill(job):
    name,letters,caps,seed,secs,startfile=job
    free=N*N-letters-caps
    B=int(free*0.15)
    out=f'bf_{name}_{seed}.txt'
    resume=f' {startfile}' if startfile else ''
    run(f'timeout {secs} ./bin/fill {seed} {B} 40000 1000 {name}g.txt {name}_theme.txt 2.0{resume} > {out} 2> {out}.err',secs+10)
    n,g=best_solved(out)
    if g:
        open(f'best_{name}.txt','w').write(g)
        return (name,n)
    bs=re.findall(r'best ([0-9.]+)',open(out+'.err').read())
    return (name,-float(bs[-1]) if bs else -9999)
pool=ThreadPoolExecutor(2)
jobs=[('w',s) for s in range(1201,1209)]
say('phase1: generating',len(jobs),'layouts')
lays=[x for x in pool.map(layout,jobs) if x]
say('layouts ok:',lays)
say("phase2: quick fill 300s each")
res=dict(pool.map(fill,[(n,l,c,1,240,None) for n,l,c in lays]))
say('phase2 results',sorted(res.items(),key=lambda x:-x[1]))
info={n:(l,c) for n,l,c in lays}
top=[n for n,v in sorted(res.items(),key=lambda x:-x[1])][:3]
for rnd in range(6):
    say(f'phase3 round {rnd}: deepen',top)
    jobs=[]
    for n in top:
        sf=f'best_{n}.txt' if os.path.exists(f'best_{n}.txt') else None
        jobs.append((n,info[n][0],info[n][1],100+rnd*7+len(jobs),540,sf))
    for n,v in pool.map(fill,jobs):
        if v>res.get(n,-1e9): res[n]=v
    say('standings',sorted(((n,res[n],f'{100*res[n]/N/N:.1f}%') for n in top),key=lambda x:-x[1]))
    top=sorted(top,key=lambda n:-res[n])[:2 if rnd<2 else 1] if rnd>=1 else top
say('done')
