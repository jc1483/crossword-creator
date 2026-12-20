import sys
lines=open(sys.argv[1]).read().strip().split('\n')
g=[l.split() for l in lines]; N=len(g)
runs=[]
for r in range(N):
    s=''.join(ch if ch!='.' else ' ' for ch in g[r]); runs+=[w for w in s.split() if len(w)>1]
for c in range(N):
    s=''.join(g[r][c] if g[r][c]!='.' else ' ' for r in range(N)); runs+=[w for w in s.split() if len(w)>1]
print(sorted(runs),len(runs))
cells={(r,c) for r in range(N) for c in range(N) if g[r][c]!='.'}
st=[next(iter(cells))];seen=set(st)
while st:
  r,c=st.pop()
  for a,b in((r+1,c),(r-1,c),(r,c+1),(r,c-1)):
    if (a,b) in cells and (a,b) not in seen: seen.add((a,b));st.append((a,b))
print('connected',len(seen)==len(cells))
