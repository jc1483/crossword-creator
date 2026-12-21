import json
def extra(p):
    g=[l.split() for l in open(p+'g.txt').read().strip().split('\n')]; N=len(g)
    fx=[[ch not in '._' for ch in row] for row in g]
    E=[l.split() for l in open(p+'_theme.txt') if l.strip()]
    letters=sum(map(sum,fx))
    lens=[len(w) for w,*_ in E]
    # cells covered by 2 theme words (theme crossings)
    cov={}
    for w,r,c,d in E:
        r,c,d=int(r),int(c),int(d)
        for i in range(len(w)): k=(r+d*i,c+(1-d)*i); cov[k]=cov.get(k,0)+1
    xings=sum(1 for v in cov.values() if v>1)
    def L(r,c): return 0<=r<N and 0<=c<N and fx[r][c]
    need=0; edge_need=0; row_need=[0]*N; col_need=[0]*N
    for r in range(N):
        for c in range(N):
            if not fx[r][c]: continue
            for dr,dc in ((0,1),(1,0)):
                if L(r-dr,c-dc) or L(r+dr,c+dc): continue
                need+=1
                if dr==1: col_need[c]+=1
                else: row_need[r]+=1
                # needs crossing perpendicular, near an edge in that direction
                if (dr==1 and (r<=1 or r>=N-2)) or (dc==1 and (c<=1 or c>=N-2)): edge_need+=1
    # adjacent needs: two theme letters in adjacent lines both needing crossings in the same direction -> stacked runs
    stack=0
    for r in range(N):
        for c in range(N):
            if fx[r][c] and not L(r-1,c) and not L(r+1,c):
                for cc in (c+1,):
                    if L(r,cc) and not L(r-1,cc) and not L(r+1,cc): pass
    # theme letters per 3x3 block max (local congestion)
    cong=max(sum(fx[a][b] for a in range(i,i+5) for b in range(j,j+5)) for i in range(N-4) for j in range(N-4))
    # empty area: largest all-free square (open regions are hard to pattern)
    best=0
    dp=[[0]*N for _ in range(N)]
    for r in range(N):
        for c in range(N):
            if not fx[r][c]:
                dp[r][c]=1+(min(dp[r-1][c],dp[r][c-1],dp[r-1][c-1]) if r and c else 0); best=max(best,dp[r][c])
    return dict(letters=letters,nwords=len(E),meanlen=sum(lens)/len(lens),long9=sum(l>=9 for l in lens),xings=xings,
                need=need,need_frac=need/letters,edge_need=edge_need,maxline_need=max(row_need+col_need),cong5=cong,openbox=best)
r=json.load(open('lsdata.json'))
for x in r: x.update(extra(x['path']))
json.dump(r,open('lsdata2.json','w'))
