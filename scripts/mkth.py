import sys,re
f=sys.argv[1]; out=sys.argv[2]
lines=open(f).read().strip().split('\n'); 
N=len(lines[-1].split()); g=[l.split() for l in lines[-N:]]
ents=[]
for d in (0,1):
  for a in range(N):
    s=''.join((g[a][i] if d==0 else g[i][a]) if (g[a][i] if d==0 else g[i][a])!='.' else ' ' for i in range(N))
    for m in re.finditer(r'[A-Z]{2,}',s):
      r,c=(a,m.start()) if d==0 else (m.start(),a); ents.append((m.group().lower(),r,c,d))
caps=set()
for w,r,c,d in ents:
  dr,dc=d,1-d;L=len(w)
  for rr,cc in ((r-dr,c-dc),(r+dr*L,c+dc*L)):
    if 0<=rr<N and 0<=cc<N: caps.add((rr,cc))
open(out+'g.txt','w').write("\n".join(" ".join(r) for r in g)+"\n")
open(out+'_theme.txt','w').write("\n".join(f"{w} {r} {c} {d}" for w,r,c,d in ents)+"\n")
L=sum(ch!='.' for r in g for ch in r); print(out,"entries",len(ents),"letters",L,"caps",len(caps),"budget for 82%:",N*N-len(caps)-int(-(-0.82*N*N//1)))
