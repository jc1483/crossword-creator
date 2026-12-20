import sys,re,string
N=19
dictw=set(open('xw5.txt').read().split())
th={(w,int(r),int(c),int(d)) for w,r,c,d in (l.split() for l in open('E2_theme.txt') if l.strip())}
g=[l.split() for l in open(sys.argv[1]).read().strip().split('\n')][-N:]
def valid(g):
  seen=set()
  for d in (0,1):
    for a in range(N):
      s=''.join((g[a][i] if d==0 else g[i][a]) if (g[a][i] if d==0 else g[i][a])!='.' else ' ' for i in range(N))
      for m in re.finditer(r'[A-Z]+',s):
        w=m.group().lower()
        if len(w)<2: continue
        r,c=(a,m.start()) if d==0 else (m.start(),a)
        if (w,r,c,d) in th: continue
        if w not in dictw or w in seen: return False
        seen.add(w)
  return True
caps=set()
for w,r,c,d in th:
  dr,dc=d,1-d;L=len(w)
  for rr,cc in ((r-dr,c-dc),(r+dr*L,c+dc*L)):
    if 0<=rr<N and 0<=cc<N: caps.add((rr,cc))
res=[]
for r in range(N):
  for c in range(N):
    if g[r][c]!='.' or (r,c) in caps: continue
    for ch in string.ascii_uppercase:
      g[r][c]=ch
      if valid(g): res.append((r,c,ch))
    g[r][c]='.'
print(res)
