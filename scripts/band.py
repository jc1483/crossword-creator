import random, sys, time, re
N=21
def runs_ok(g,placed):
    pos={(w,r,c,d) for w,r,c,d in placed}
    for d in (0,1):
        for a in range(N):
            s=''.join((g[a][i] if d==0 else g[i][a]) or ' ' for i in range(N))
            for m in re.finditer(r'[a-z]{2,}',s):
                r,c=(a,m.start()) if d==0 else (m.start(),a)
                if (m.group(),r,c,d) not in pos: return False
    return True
def try_place(g,w,d,line,s):
    L=len(w); cells=[]
    for i in range(L):
        r,c=(line,s+i) if d==0 else (s+i,line)
        if g[r][c] and g[r][c]!=w[i]: return None
        cells.append((r,c))
    # end cells empty
    for k in (s-1,s+L):
        if 0<=k<N:
            r,c=(line,k) if d==0 else (k,line)
            if g[r][c]: return None
    return cells
def band_layout(words,rows,cols,rng,long_mid=False,edge=1,maxtries=2000,cross_w=1.0):
    order=sorted(words,key=lambda w:(-len(w),rng.random()))
    g=[[None]*N for _ in range(N)]; placed=[]
    for w in order:
        L=len(w); opts=[]
        for d,lines in ((0,rows),(1,cols)):
            for line in lines:
                lo,hi=(edge,N-1-edge) if L>5 else (0,N-1)
                for s in range(lo,hi-L+2):
                    cells=try_place(g,w,d,line,s)
                    if cells is None: continue
                    x=sum(1 for r,c in cells if g[r][c])
                    if x==L: continue
                    pen=cross_w*x
                    if long_mid and L>=10: pen+=abs(line-N//2)*0.5
                    opts.append((pen+rng.random()*0.8,d,line,s,cells))
        if not opts: return None
        opts.sort()
        for pen,d,line,s,cells in opts[:6]:
            old=[g[r][c] for r,c in cells]
            for (r,c),ch in zip(cells,w): g[r][c]=ch
            placed.append((w,)+((line,s,0) if d==0 else (s,line,1)))
            if runs_ok(g,placed): break
            placed.pop()
            for (r,c),ch in zip(cells,old): g[r][c]=ch
        else: return None
    return g
TEMPLATES={'s4_off2':([2,6,10,14,18],[2,6,10,14,18]),'s4_off1':([1,5,9,13,17],[3,7,11,15,19]),
           's5_off3':([3,8,13,18],[3,8,13,18]),'s4_rows_s5_cols':([2,6,10,14,18],[3,8,13,18])}
if __name__=='__main__':
    sys.path.insert(0,'.'); import bench
    for seed in range(1,7):
        words=bench.make_theme(seed)
        for name,(R,C) in TEMPLATES.items():
            rng=random.Random(seed); t=time.time(); ok=0; tries=0
            while time.time()-t<3:
                tries+=1
                if band_layout(words,R,C,rng): ok+=1
            print(seed,name,'tries',tries,'complete',ok)
