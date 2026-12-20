import sys
N=21
for name in sys.argv[1:]:
    g=[l.split() for l in open(name+'g.txt').read().strip().split('\n')]
    E=[l.split() for l in open(name+'_theme.txt') if l.strip()]
    cap=set()
    for w,r,c,d in E:
        r,c,d=int(r),int(c),int(d); L=len(w); dr,dc=d,1-d
        for rr,cc in ((r-dr,c-dc),(r+dr*L,c+dc*L)):
            if 0<=rr<N and 0<=cc<N: cap.add((rr,cc))
    # direction coverage: which cells are covered by a theme run in dir d
    cov={}
    for w,r,c,d in E:
        r,c,d=int(r),int(c),int(d)
        for i in range(len(w)): cov.setdefault((r+d*i,c+(1-d)*i),set()).add(d)
    bad=[]
    for (r,c),ds in cov.items():
        for d in (0,1):
            if d in ds: continue
            # need run in direction d of length>=3 through (r,c): neighbors along d
            dr,dc=(0,1) if d==0 else (1,0)
            # max extent without hitting cap/edge
            a=0
            rr,cc=r-dr,c-dc
            while 0<=rr<N and 0<=cc<N and (rr,cc) not in cap: a+=1; rr-=dr; cc-=dc
            b=0; rr,cc=r+dr,c+dc
            while 0<=rr<N and 0<=cc<N and (rr,cc) not in cap: b+=1; rr+=dr; cc+=dc
            if a+b+1<3: bad.append((r,c,'AD'[d]))
    print(name,len(bad),bad[:8])
