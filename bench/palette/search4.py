# Texture colours: six dark colours (Blue, Green, Red, Orange, Purple, Grey), each with WCAG contrast >= 2:1 against white and every
# solid background preset; maximise the smallest CIEDE2000 difference between them (normal vision + deuteranopia, protanopia, tritanopia).
import random, math, sys, itertools
from pal import *
random.seed(int(sys.argv[1]))
h2r=lambda h: np.array([int(h[i:i+2],16) for i in (1,3,5)],float)
BG=[h2r(h) for h in ['#689ef6','#a4fecf','#c3504c','#fdc470','#a3679f','#959897','#ffffff']]
R={'Blue':(235,275),'Green':(125,165),'Red':(15,35),'Orange':(40,75),'Purple':(295,335),'Grey':(0,360)}
def ev(P):
    cols={n:oklch2rgb(*P[n]) for n in P}
    if any(c is None for c in cols.values()): return None
    mc=min(cr(c,b) for c in cols.values() for b in BG)
    de=min(de2000(sim(cols[x],k),sim(cols[y],k)) for k in ['normal','deuteranopia','protanopia','tritanopia'] for x,y in itertools.combinations(cols,2))
    den=min(de2000(cols[x],cols[y]) for x,y in itertools.combinations(cols,2))
    return mc,de,den,cols
def score(P):
    r=ev(P)
    if r is None: return -99,None
    mc,de,den,_=r
    _,_,_,cols=r
    light=sum(max(0,0.048-lum(c)) for c in cols.values())
    return de+0.3*den-50*max(0,2.03-mc)-400*light,r
def rnd(n):
    while True:
        h=random.uniform(*R[n]); L=random.uniform(0.25,0.6); C=random.uniform(0,0.01) if n=='Grey' else random.uniform(0.04,0.2)
        if oklch2rgb(L,C,h) is not None: return (L,C,h)
best=None
for it in range(600):
    P={n:rnd(n) for n in R}; s,r=score(P)
    if best is None or s>best[0]: best=(s,P,r)
s,P,r=best; T=1.0
for it in range(int(sys.argv[2])):
    Q=dict(P); n=random.choice(list(R)); L,C,h=Q[n]
    L=min(0.75,max(0.05,L+random.gauss(0,0.02))); C=min(0.01 if n=='Grey' else 0.3,max(0 if n=='Grey' else 0.03,C+random.gauss(0,0.012))); h=min(R[n][1],max(R[n][0],h+random.gauss(0,3)))
    if oklch2rgb(L,C,h) is None: continue
    Q[n]=(L,C,h); s2,r2=score(Q)
    if s2>=s or random.random()<math.exp((s2-s)/T): P,s,r=Q,s2,r2
    if s>best[0]: best=(s,P,r)
    T*=0.999
s,P,r=best; mc,de,den,cols=r
print(f"lums {[round(lum(c),3) for c in cols.values()]} seed {sys.argv[1]} score {s:.2f} min-contrast {mc:.2f} dE-min(all) {de:.1f} dE-min(normal) {den:.1f}", {n:hexc(cols[n]) for n in cols}, flush=True)
