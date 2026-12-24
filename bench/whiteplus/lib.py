import subprocess, re
N=21
def load(f): return [l.split() for l in open(f) if l.strip()]
def caps(tf):
    s=set()
    for l in open(tf):
        w,r,c,d=l.split(); r,c,d=int(r),int(c),int(d); L=len(w); dr,dc=d,1-d
        for (a,b) in ((r-dr,c-dc),(r+dr*L,c+dc*L)):
            if 0<=a<N and 0<=b<N: s.add((a,b))
    return s
def runs(g):
    out=[]
    for d in (0,1):
        for a in range(N):
            b=0
            while b<N:
                r,c=(a,b) if d==0 else (b,a)
                if g[r][c]=='#': b+=1; continue
                s=b
                while b<N and g[(a,b)[0] if d==0 else b][(a,b)[1] if d==0 else a]!='#': b+=1
                cells=[(a,x) if d==0 else (x,a) for x in range(s,b)]
                out.append(cells)
    return out
def valid(g,longmax=11):
    for cells in runs(g):
        if len(cells)<3: return False
        if len(cells)>longmax and any(g[r][c]=='.' for r,c in cells): return False
    return True
def write(g,f): open(f,'w').write('\n'.join(' '.join(r) for r in g)+'\n')
def solve(f,secs,seed=1,dict_='d.txt'):
    o=subprocess.run(['/tmp/r23/acsolve2',f,dict_,str(secs),str(seed)],capture_output=True,text=True,env={'WEAKMAX':'3','LONGMAX':'11'}).stdout
    return o
