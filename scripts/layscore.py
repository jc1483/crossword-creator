import sys, math, collections
MAXFILL=9
_idx=None
def load(dictfile):
    global _idx
    byL=collections.defaultdict(list)
    for w in open(dictfile).read().split():
        if 3<=len(w)<=MAXFILL: byL[len(w)].append(w)
    idx={}
    for L,ws in byL.items():
        full=(1<<len(ws))-1; pos=[collections.defaultdict(int) for _ in range(L)]
        for k,w in enumerate(ws):
            b=1<<k
            for i,ch in enumerate(w): pos[i][ch]|=b
        idx[L]=(full,pos)
    _idx=idx
def count(pat):
    full,pos=_idx[len(pat)]; m=full
    for i,ch in enumerate(pat):
        if ch!='?': m&=pos[i].get(ch,0)
        if not m: return 0
    return m.bit_count()
def features(gridfile,themefile):
    g=[l.split() for l in open(gridfile).read().strip().split('\n')]; N=len(g)
    fx=[[None if ch in '._' else ch.lower() for ch in row] for row in g]
    E=[l.split() for l in open(themefile) if l.strip()]
    cap=set()
    for w,r,c,d in E:
        r,c,d=int(r),int(c),int(d);L=len(w)
        for rr,cc in ((r-d,c-(1-d)),(r+d*L,c+(1-d)*L)):
            if 0<=rr<N and 0<=cc<N: cap.add((rr,cc))
    def letter(r,c): return fx[r][c] if 0<=r<N and 0<=c<N else None
    supports=[]; room=[]
    for r in range(N):
        for c in range(N):
            if not fx[r][c]: continue
            for d in (0,1):
                dr,dc=(0,1) if d==0 else (1,0)
                if letter(r-dr,c-dc) or letter(r+dr,c+dc): continue   # already in a letter run this way
                # line cells and extent limited by caps/edges
                lo=0
                while True:
                    rr,cc=r-dr*(lo+1),c-dc*(lo+1)
                    if not(0<=rr<N and 0<=cc<N) or (rr,cc) in cap: break
                    lo+=1
                hi=0
                while True:
                    rr,cc=r+dr*(hi+1),c+dc*(hi+1)
                    if not(0<=rr<N and 0<=cc<N) or (rr,cc) in cap: break
                    hi+=1
                room.append(lo+hi+1)
                tot=0
                for s in range(-lo,1):
                    for e in range(0,hi+1):
                        L=e-s+1
                        if L<3 or L>MAXFILL: continue
                        # cells just outside must not be fixed letters (run would extend)
                        if letter(r+dr*(s-1),c+dc*(s-1)) or letter(r+dr*(e+1),c+dc*(e+1)): continue
                        pat=''.join(letter(r+dr*i,c+dc*i) or '?' for i in range(s,e+1))
                        tot+=count(pat)
                supports.append(math.log10(1+tot))
    letters=sum(1 for r in range(N) for c in range(N) if fx[r][c])
    sandw=sum(1 for r in range(N) for c in range(N) if not fx[r][c] and (r,c) not in cap and
              ((0<r<N-1 and fx[r-1][c] and fx[r+1][c]) or (0<c<N-1 and fx[r][c-1] and fx[r][c+1])))
    near=0
    for r in range(N):
        for c in range(N):
            if not fx[r][c]: continue
            for dr,dc in ((0,1),(1,0)):
                if letter(r-dr,c-dc) or letter(r+dr,c+dc): continue
                for k in (2,3):
                    if letter(r-dr*k,c-dc*k): near+=1
                    if letter(r+dr*k,c+dc*k): near+=1
    # v2: theme letters that still need a crossing word and sit within 2 squares of the edge in that direction
    edge_need=0
    for r in range(N):
        for c in range(N):
            if not fx[r][c]: continue
            for dr,dc in ((0,1),(1,0)):
                if letter(r-dr,c-dc) or letter(r+dr,c+dc): continue
                if (dr==1 and (r<=1 or r>=N-2)) or (dc==1 and (c<=1 or c>=N-2)): edge_need+=1
    supports.sort()
    f=dict(N=N,density=round(letters/(N*N),3),caps=len(cap),sandwich=sandw,crowd=near,
           cross_min=round(supports[0],2) if supports else 0, cross_p10=round(supports[len(supports)//10],2) if supports else 0,
           cross_mean=round(sum(supports)/len(supports),2) if supports else 0, weak_letters=sum(1 for s in supports if s<2.0))
    # combined score (higher = more fillable)
    f['edge_need']=edge_need
    f['score_v1']=round(f['cross_mean']+0.5*f['cross_p10']-0.15*f['weak_letters']-0.02*f['sandwich']-0.005*f['crowd']-3.0*max(0,f['density']-0.30),3)
    # v2 (2026-12-21): refit on 77 real-theme layouts against actual fill attempts (leave-one-family-out validated):
    # Spearman with fill outcome 0.11 -> 0.43, AUC for getting a word-feasible start 0.54 -> 0.70
    f['score_v2']=round(f['score_v1']-0.94*edge_need-2.08*sandw,3)
    # v3 (2026-12-22): refit on 1,160 layouts from a web-app run (21x21, 74% fill) plus the earlier 77 (78% fill), using only
    # features that predict the same way in both. Higher is better; typical range about -5 to +2. See bench/fit_v3/.
    gap1=0
    for d in (0,1):
        for a in range(N):
            prev=-9
            for b in range(N):
                if (fx[a][b] if d==0 else fx[b][a]):
                    if b-prev==2: gap1+=1
                    prev=b
    f['gap1']=gap1; f['room_mean']=round(sum(room)/len(room),3) if room else 0
    f['score']=round(0.4054*f['room_mean']-0.3174*gap1-1.1347,3)
    return f
if __name__=='__main__':
    load(sys.argv[1])
    for base in sys.argv[2:]:
        print(base, features(base+'g.txt',base+'_theme.txt'))
