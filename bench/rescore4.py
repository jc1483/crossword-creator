import json,re,subprocess,glob,collections
pat=re.compile(r'^([A-Z_.] ){20}[A-Z_.] ?$')
rows=[]
for f in sorted(glob.glob('bench3/b*_*/b4_*_patac[56]_[12].txt')):
    d=f.rsplit('/',1)[0]; tag=f.rsplit('/',1)[1][3:-4]; kind,method,seed=tag.split('_')
    txt=open(f).read().split('\n'); i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
    if not i: continue
    grid=[l for l in txt[i[-1]+1:] if pat.match(l)][:21]
    open(f[:-4]+'_best.txt','w').write('\n'.join(grid)+'\n')
    ev=subprocess.run(f'ac/pateval {d}/Lg.txt {d}/L_theme.txt {d}/dict.txt {f[:-4]}_best.txt',shell=True,capture_output=True,text=True).stdout.strip()
    m=re.match(r'struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)',ev)
    rows.append((d.split('/')[-1],kind,method,int(seed),'SOLVED' in ''.join(txt),tuple(map(int,m.groups())) if m else ev))
for r in rows: print(*r)
# summary per (start kind, method): mean violations, dead, wipeouts over runs where both methods ran
agg=collections.defaultdict(list)
for lay,kind,method,seed,sol,ev in rows:
    if isinstance(ev,tuple): agg[(kind,method)].append(ev)
print('\nSUMMARY (mean over runs): start, method -> structure violations, dead squares, slots wiped out (999 = a slot has no words at all), solved')
for k,v in sorted(agg.items()):
    n=len(v); print(k, 'runs',n,'viol %.1f'%(sum(x[0] for x in v)/n),'dead %.1f'%(sum(x[2] for x in v)/n),'wipeouts(median) %s'%sorted(x[3] for x in v)[n//2])
