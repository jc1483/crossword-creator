import sys,subprocess,re,random,time,os
GN=int(os.environ.get('GN','21')); CUR=f'/tmp/lns_cur_{os.getpid()}.txt'; STF=f'/tmp/lns_state_{os.getpid()}.txt'; TB=int(os.environ.get('TB','97'))
# usage: lnsdrive.py PREFIX START_PATTERN OUT budget_secs per_secs radius seed
P,start,out,budget,per,R,seed=sys.argv[1:8]; budget=float(budget); per=int(per); R=int(R); random.seed(int(seed))
L,T,D=P+'g.txt',P+'_theme.txt',P+'_dict.txt'
rowre=re.compile(r'^([A-Z_.#?] ){%d}[A-Z_.#?] ?$'%(GN-1))
G=[l.split() for l in open(start) if l.strip()][:GN]; G=[['#' if t=='.' else t for t in r] for r in G]
def ev(g):
    open(CUR,'w').write('\n'.join(' '.join(r) for r in g)+'\n')
    o=subprocess.run(f'ac/pateval {L} {T} {D} {CUR}',shell=True,capture_output=True,text=True,env={'WIPES':'1'}).stdout
    m=re.match(r'struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)',o)
    return tuple(map(int,m.groups())),[tuple(map(int,l.split()[1:])) for l in o.split('\n') if l.startswith('WIPE')]
sc,w=ev(G); print('start',sc,flush=True); t0=time.time(); it=0
while time.time()-t0<budget and sc[3]>0:
    it+=1; r0,c0,d,Ln=random.choice(w)
    r1,c1=(r0+Ln-1,c0) if d else (r0,c0+Ln-1)
    win={(a,b) for a in range(r0-R,r1+R+1) for b in range(c0-R,c1+R+1) if 0<=a<GN and 0<=b<GN}
    st=[[('?' if (a,b) in win and not G[a][b].isalpha() else G[a][b]) for b in range(GN)] for a in range(GN)]
    open(STF,'w').write('\n'.join(' '.join(r) for r in st)+'\n')
    o=subprocess.run(f'timeout {per} ac/lnsrepair {L} {T} {D} {TB} 20 300000 1000000 {it} {STF} {sc[3]}',shell=True,capture_output=True,text=True).stdout.split('\n')
    if any(l.startswith('SOLVED') for l in o):
        open(out+'_SOLVED.txt','w').write('\n'.join(o)); print('SOLVED!',flush=True); break
    idx=[k for k,l in enumerate(o) if l.startswith('IMPROVED')]
    msg='no improvement'
    if idx:
        g=[l.split() for l in o[idx[-1]+1:idx[-1]+1+GN]]
        s2,w2=ev(g)
        if s2[0]==0 and s2[1]==1 and s2[2]==0 and s2[3]<sc[3]:
            G,sc,w=g,s2,w2; open(out,'w').write('\n'.join(' '.join(r) for r in G)+'\n'); msg='ACCEPT'
        else: msg=f'rejected {s2}'
    print(f'{time.time()-t0:.0f}s it {it} slot {(r0,c0,d,Ln)} window {len(win)} -> {msg}; now {sc}',flush=True)
print('final',sc)
