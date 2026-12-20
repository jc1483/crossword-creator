import random, subprocess, os, re, sys, json, time
from concurrent.futures import ThreadPoolExecutor
N=int(os.environ.get('BN','21')); TB=int(os.environ.get('BTB','97')); LT=40; ST=15; MT=45
BDIR=os.environ.get('BDIR','bench'); LAYSRC=os.environ.get('LAYSRC','lay13.c'); LAYFLAGS=os.environ.get('LAYFLAGS','')
REAL=[16,11,9,9,9,9,4,9,10,11,5,7,7,11,6,10,8,8, 8,8,6,7,6,9,4,9,9]
score={}
for l in open('/home/claude/dl/collaborative-word-list/xwordlist.dict',encoding='utf-8',errors='ignore'):
    p=l.strip().split(';')
    if len(p)==2:
        try: score[p[0].lower()]=int(p[1])
        except: pass
xw6=set(open('xw6.txt').read().split())
from wordfreq import zipf_frequency
pool={}; loose={}
for w in xw6:
    if score.get(w,0)>=60:
        loose.setdefault(len(w),[]).append(w)
        if zipf_frequency(w,'en')>=2.5: pool.setdefault(len(w),[]).append(w)
for k in loose:
    if len(pool.get(k,[]))<30: pool[k]=loose[k]
for k in pool: pool[k].sort()
def make_theme(seed):
    rnd=random.Random(seed); lens=rnd.sample(REAL,20); words=[]
    for L in lens:
        while True:
            w=rnd.choice(pool[L])
            if w not in words: words.append(w); break
    return words
def run(cmd,t):
    try: return subprocess.run(cmd,shell=True,timeout=t,capture_output=True,text=True)
    except subprocess.TimeoutExpired as e: return None
def bench(seed):
    d=f'{BDIR}/b{seed}'; os.makedirs(d,exist_ok=True)
    words=make_theme(seed); res={'seed':seed,'words':words}
    hdr='const char* M[][24]={\n'+''.join('{"%s",0},\n'%w for w in words)+'};\nconst char* LOW[][24]={{"zzzdummy",0}};\nint NG=%d, NL=0;\n'%len(words)
    open(f'{d}/groups.h','w').write(hdr)
    run(f'gcc -O3 -march=native -DN={N} -DCRW=8 -DSWW=60 -DGROUPS_H=\'"{d}/groups.h"\' {LAYFLAGS} -o {d}/lay {LAYSRC}',60)
    if not (os.path.exists(f'{d}/lay.txt') and 'BEST' in open(f'{d}/lay.txt').read()):
        run(f'timeout {LT} {d}/lay {seed} 1000000000 > {d}/lay.txt 2>/dev/null',LT+10)
    txt=open(f'{d}/lay.txt').read()
    if 'BEST' not in txt: res['layout']='none'; return res
    r=run(f'python3 mkth.py {d}/lay.txt {d}/L',30).stdout; res['layout']=r.strip()
    # dictionary = xw6 + theme words (+ incidental runs)
    ents=[l.split()[0] for l in open(f'{d}/L_theme.txt') if l.strip()]
    open(f'{d}/dict.txt','w').write('\n'.join(sorted(xw6|set(ents)))+'\n')
    r=run(f'timeout {ST} ac/exact_struct {d}/Lg.txt {d}/L_theme.txt none {TB} 1 3000000 3 1 23',ST+10)
    res['struct']=(r.stdout.strip().split('\n')[0] if r and r.stdout.strip() else 'unknown')
    t0=time.time(); r=run(f'timeout {MT} ac/patac3 {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 100000000 8 {seed} 3.0 > {d}/A.txt 2> {d}/A.err',MT+10)
    A=open(f'{d}/A.txt').read(); m=re.findall(r'SOLVED letters (\d+)',A); res['A_patac3']=max(map(int,m)) if m else 0
    ae=re.findall(r'cost ([0-9.]+) dead (\d+) blacks (\d+)',open(f'{d}/A.err').read()); res['A_best']=ae[-1] if ae else None; res['A_struct']=(re.findall(r'BESTSTATE struct (\d+)',A) or [None])[-1]
    r=run(f'timeout {MT} ac/runsearch {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {TB} 8 300000 1000 {seed} > {d}/B.txt 2> {d}/B.err',MT+10)
    B=open(f'{d}/B.txt').read(); m=re.findall(r'SOLVED letters (\d+)',B); res['B_runsearch']=max(map(int,m)) if m else ('EXHAUSTED' if 'EXHAUSTED' in B else 0)
    be=open(f'{d}/B.err').read(); res['B_patterns']=len(re.findall(r'^leaf',be,re.M)); res['B_lastleaf']=(re.findall(r'^leaf.*',be,re.M) or [None])[-1]
    return res
if __name__=='__main__':
    seeds=[int(x) for x in sys.argv[1:]]
    with ThreadPoolExecutor(2) as ex:
        for res in ex.map(bench,seeds):
            print(json.dumps(res),flush=True)
