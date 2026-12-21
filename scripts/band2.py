import random, sys, time
sys.path.insert(0,'.')
import band
N=band.N
def opts_for(g,w,rows,cols,edge=1):
    L=len(w); out=[]
    for d,lines in ((0,rows),(1,cols)):
        for line in lines:
            lo,hi=(edge,N-1-edge) if L>5 else (0,N-1)
            for s in range(lo,hi-L+2):
                cells=band.try_place(g,w,d,line,s)
                if cells is None: continue
                x=sum(1 for r,c in cells if g[r][c])
                if x==L: continue
                out.append((x,d,line,s,cells))
    return out
def solve(words,rows,cols,rng,nodelimit=20000):
    g=[[None]*N for _ in range(N)]; placed=[]; nodes=[0]; best=[0]
    remaining=list(words)
    def rec():
        nodes[0]+=1
        if nodes[0]>nodelimit: return False
        if not remaining: return True
        if len(placed)>best[0]: best[0]=len(placed)
        # MRV: word with fewest options
        bw=None; bo=None
        for w in remaining:
            o=opts_for(g,w,rows,cols)
            if not o: return False
            if bo is None or len(o)<len(bo): bw,bo=w,o
        rng.shuffle(bo); bo.sort(key=lambda t:t[0])
        remaining.remove(bw)
        for x,d,line,s,cells in bo[:8]:
            old=[g[r][c] for r,c in cells]
            for (r,c),ch in zip(cells,bw): g[r][c]=ch
            placed.append((bw,)+((line,s,0) if d==0 else (s,line,1)))
            if band.runs_ok(g,placed) and rec(): return True
            placed.pop()
            for (r,c),ch in zip(cells,old): g[r][c]=ch
        remaining.append(bw)
        return False
    ok=rec()
    return (g if ok else None), best[0], nodes[0]
if __name__=='__main__':
    import bench
    T={'s4_off2':([2,6,10,14,18],[2,6,10,14,18]),'s3_off1':([1,4,7,10,13,16,19],[1,4,7,10,13,16,19]),'s3_rows_s4_cols':([1,4,7,10,13,16,19],[2,6,10,14,18])}
    for seed in (1,2,4,5):
        words=bench.make_theme(seed)
        for name,(R,C) in T.items():
            t=time.time(); g,best,nodes=solve(words,R,C,random.Random(seed),nodelimit=3000)
            print(seed,name,'complete' if g else 'no','max placed',best,'nodes',nodes,f'{time.time()-t:.1f}s')
def uncrossable(g,placed):
    N_=len(g); cap=set()
    for w,r,c,d in placed:
        L=len(w)
        for rr,cc in ((r-d,c-(1-d)),(r+d*L,c+(1-d)*L)):
            if 0<=rr<N_ and 0<=cc<N_: cap.add((rr,cc))
    def L_(r,c): return g[r][c] if 0<=r<N_ and 0<=c<N_ else None
    for w,r,c,d in placed:
        for i in range(len(w)):
            rr,cc=r+d*i,c+(1-d)*i
            pd=1-d; dr,dc=(pd,1-pd)
            if L_(rr-dr,cc-dc) or L_(rr+dr,cc+dc): continue
            a=0; x,y=rr-dr,cc-dc
            while 0<=x<N_ and 0<=y<N_ and (x,y) not in cap: a+=1; x-=dr; y-=dc
            b=0; x,y=rr+dr,cc+dc
            while 0<=x<N_ and 0<=y<N_ and (x,y) not in cap: b+=1; x+=dr; y+=dc
            if a+b+1<3: return True
    return False
def best_partial(words,rows,cols,rng,nodelimit=3000):
    """Backtracking band placement; returns the deepest partial placement found (list of (w,r,c,d))."""
    g=[[None]*N for _ in range(N)]; placed=[]; nodes=[0]; best=[[]]
    remaining=list(words)
    def rec():
        nodes[0]+=1
        if nodes[0]>nodelimit: return False
        if len(placed)>len(best[0]): best[0]=list(placed)
        if not remaining: return True
        bw=None; bo=None
        for w in remaining:
            o=opts_for(g,w,rows,cols)
            if not o: continue
            if bo is None or len(o)<len(bo): bw,bo=w,o
        if bw is None: return False
        rng.shuffle(bo); bo.sort(key=lambda t:t[0])
        remaining.remove(bw)
        for x,d,line,s,cells in bo[:6]:
            old=[g[r][c] for r,c in cells]
            for (r,c),ch in zip(cells,bw): g[r][c]=ch
            placed.append((bw,)+((line,s,0) if d==0 else (s,line,1)))
            if band.runs_ok(g,placed) and not uncrossable(g,placed) and rec(): return True
            placed.pop()
            for (r,c),ch in zip(cells,old): g[r][c]=ch
        remaining.append(bw)
        return False
    rec(); return best[0]
