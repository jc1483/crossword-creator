# Layout generator driver with the impossibility filter built in:
# runs the generator with periodic restarts, checks layout snapshots with the 0.2s word-aware filter
# + structure check + fillability score, and keeps the best layout that is not provably impossible.
import subprocess, re, sys, os, json, time
sys.path.insert(0,'.')
import lharness
GROUPS=None
def snapshots(txt,N):
    lines=txt.split('\n'); idx=[i for i,l in enumerate(lines) if l.startswith('BEST')]; out=[]
    pat=re.compile(r'^([A-Z.] ){%d}[A-Z.] ?$'%(N-1))
    for i in idx:
        grid=[l.split() for l in lines[i+1:i+1+N+60] if pat.match(l)][:N]
        if len(grid)==N: out.append([[None if ch=='.' else ch.lower() for ch in row] for row in grid])
    return out
def run(binary,words,tag,budget=120,run_s=int(os.environ.get('RUN_S','40')),max_eval=5,N=int(os.environ.get('GN','21')),seed0=1):
    t0=time.time(); best=None; log=[]; k=0
    while time.time()-t0<budget-5:
        k+=1; rs=min(run_s,budget-(time.time()-t0))
        out=subprocess.run(f'timeout {int(rs)} {binary} {seed0*100+k+int(os.environ.get('SEEDOFF','0'))} 1000000000',shell=True,capture_output=True,text=True).stdout
        snaps=snapshots(out,N)
        if not snaps: log.append((k,'no layout')); continue
        pick=sorted(set([len(snaps)-1]+list(range(0,len(snaps),max(1,len(snaps)//max_eval)))))[-max_eval:]
        for j in pick:
            r=lharness.evaluate(snaps[j],f'/tmp/lg_{tag}_{k}_{j}',set(words))
            if r['bad_runs']: continue
            if GROUPS:
                present={e.split()[0] for e in open(f'/tmp/lg_{tag}_{k}_{j}_theme.txt') if e.strip()}
                if not all(any(w in present for w in g) for g in GROUPS): continue
            elif r['placed']<len(words): continue
            pc=None
            if os.environ.get('PROBE') and r['m0']=='pass' and r['struct']!='impossible' and (best is None or r['score']>=best[0]-float(os.environ.get('PROBE_MARGIN','3'))):
                po=subprocess.run(f'./probe.sh /tmp/lg_{tag}_{k}_{j}',shell=True,capture_output=True,text=True).stdout.split()
                pc=int(po[8])+5*int(po[6]) if len(po)>8 and po[1]=='struct' else 999   # fill-probe cost (lower is better; 999 = no start)
            log.append((k,j,r['score'],r['m0'],r['struct'],pc))
            key=(-(pc if pc is not None else 1000),r['score'])
            if r['m0']=='pass' and r['struct']!='impossible' and (best is None or key>best[3]):
                best=(r['score'],k,j,key); os.system(f'cp /tmp/lg_{tag}_{k}_{j}g.txt {tag}_bestg.txt; cp /tmp/lg_{tag}_{k}_{j}_theme.txt {tag}_best_theme.txt')
    return best,log
if __name__=='__main__':
    import bench
    from concurrent.futures import ThreadPoolExecutor
    strat=sys.argv[1]; seeds=[int(x) for x in sys.argv[2:]]; os.makedirs('lbench',exist_ok=True)
    def job(seed):
        real = seed==0
        if real:
            groups=[l.split()[1:] for l in open('ac/groups27.txt') if l.strip()]
            words=[w for g in groups for w in g]
        else: words=bench.make_theme(seed)
        d=f'lbench/{strat}_{seed}'; os.makedirs(d,exist_ok=True)
        hdr='const char* M[][24]={\n'+''.join('{"%s",0},\n'%w for w in words)+'};\nconst char* LOW[][24]={{"zzzdummy",0}};\nint NG=%d, NL=0;\n'%len(words)
        open(f'{d}/groups.h','w').write(open('groups_real.h').read() if real else hdr)
        global GROUPS; GROUPS=groups if real else None
        flags=(lambda d: d.get(strat,'lay17.c -DXSW=20 -lm'))({'S0F':'lay14.c','S5F':'lay15.c -DXSW=20 -lm','S6F':'lay16.c -DXSW=20 -lm','S7a':'lay17.c -DXSW=20 -lm','S0E':'lay14e.c -DEDW=30','S8a':'lay17e.c -DXSW=20 -DEDW=30 -lm','S8b':'lay17e.c -DXSW=20 -DEDW=30 -lm','S5E':'lay15e.c -DXSW=20 -DEDW=30 -lm','S7b':'lay17.c -DXSW=20 -lm'})
        if strat=='S6F':
            import band2, random
            T=[([1,4,7,10,13,16,19],[2,6,10,14,18]),([2,6,10,14,18],[1,4,7,10,13,16,19]),([1,4,7,10,13,16,19],[1,4,7,10,13,16,19])]
            bestp=[]
            for R,C in T:
                for t in range(3):
                    p=band2.best_partial(words,R,C,random.Random(seed*10+t))
                    if len(p)>len(bestp): bestp=p
            K=int(os.environ.get('SEEDK','10')); bestp=sorted(bestp,key=lambda t:-len(t[0]))[:K]
            open(f'{d}/seed.txt','w').write('\n'.join(f'{w} {r} {c} {dd}' for w,r,c,dd in bestp)+'\n')

        src=flags.split()[0]; extra=' '.join(flags.split()[1:])
        subprocess.run(f'gcc -O3 -march=native -DN={os.environ.get('GN','21')} -DCRW=8 -DSWW=60 -DXMIN=0 -DXW=0 -DCONNREQ=0 -DGROUPS_H=\'"{d}/groups.h"\' -o {d}/lay {src} {extra}',shell=True)
        binary=f'env SEEDFILE={d}/seed.txt {d}/lay' if strat=='S6F' else (f'env NOFIX=1 SEEDFILE='+os.environ['ELITE_'+strat]+f' {d}/lay' if strat[:2] in ('S7','S8') else f'{d}/lay')
        best,log=run(binary,words,d.replace('/','_')+os.environ.get('TAGSUF',''),budget=int(os.environ.get('BUDGET','120')),seed0=seed)
        return {'strategy':strat,'seed':seed,'best':best,'evaluated':log}
    with ThreadPoolExecutor(2) as ex:
        for r in ex.map(job,seeds): print(json.dumps(r),flush=True)
