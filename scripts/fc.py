import sys,re
N=int(sys.argv[4]) if len(sys.argv)>4 else 21
dictw=set(open(sys.argv[2] if len(sys.argv)>2 else 'xw4.txt').read().split())
score={}
for l in open('wordlists/collaborative-word-list/xwordlist.dict',encoding='utf-8',errors='ignore'):
    p=l.strip().split(';')
    if len(p)==2:
        try: score[p[0].lower()]=int(p[1])
        except: pass
th={(w,int(r),int(c),int(d)) for w,r,c,d in (l.split() for l in open(sys.argv[3]) if l.strip())}
lines=[l for l in open(sys.argv[1]).read().split('\n') if l.strip()]
g=[l.split() for l in lines[-N:]]
ok=True; fill=[]; seen=set(); themefound=[]
for d in (0,1):
  for a in range(N):
    s=''.join((g[a][i] if d==0 else g[i][a]) if (g[a][i] if d==0 else g[i][a])!='.' else ' ' for i in range(N))
    for m in re.finditer(r'[A-Z]+',s):
      w=m.group().lower()
      if len(w)<2: continue
      r,c=(a,m.start()) if d==0 else (m.start(),a)
      if (w,r,c,d) in th: themefound.append(w); continue
      if w not in dictw: print("BAD",w); ok=False
      if w in seen: print("DUP",w); ok=False
      seen.add(w); fill.append(w)
# isolated / unchecked cells
iso=0
for r in range(N):
  for c in range(N):
    if g[r][c]=='.': continue
    h=(c>0 and g[r][c-1]!='.') or (c<N-1 and g[r][c+1]!='.')
    v=(r>0 and g[r-1][c]!='.') or (r<N-1 and g[r+1][c]!='.')
    if not h and not v: iso+=1
cells=[(r,c) for r in range(N) for c in range(N) if g[r][c]!='.']
st=[cells[0]];seenc={cells[0]}
while st:
  r,c=st.pop()
  for a,b in((r+1,c),(r-1,c),(r,c+1),(r,c-1)):
    if 0<=a<N and 0<=b<N and g[a][b]!='.' and (a,b) not in seenc: seenc.add((a,b));st.append((a,b))
unc=sum(1 for r in range(N) for c in range(N) if g[r][c]!='.' and (not((c>0 and g[r][c-1]!='.') or (c<N-1 and g[r][c+1]!='.')) or not((r>0 and g[r-1][c]!='.') or (r<N-1 and g[r+1][c]!='.'))))
print("unchecked",unc)
print("valid",ok,"theme",len(themefound),"/",len(th),"fill",len(fill),"isolated",iso,"connected",len(seenc)==len(cells),"letters",len(cells),f"{100*len(cells)/N/N:.1f}%")
sc=[score.get(w,50) for w in fill]; print("avg fill score",sum(sc)/len(sc),"low(<55):",sorted([w for w in fill if score.get(w,50)<55]))
print("fill:"," ".join(sorted(fill,key=lambda w:(len(w),w))))
