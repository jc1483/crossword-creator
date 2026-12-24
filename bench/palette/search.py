import random, math, sys
from pal import *
random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 1)
R={'Blue':(235,262),'Green':(135,160),'Red':(20,34),'Orange':(50,72),'Purple':(298,328),'Grey':(0,360)}
def rand_col(n):
    while True:
        h=random.uniform(*R[n]); L=random.uniform(0.45,0.82); C=random.uniform(0,0.01) if n=='Grey' else random.uniform(0.11,0.26)
        rgb=oklch2rgb(L,C,h)
        if rgb is not None: return (L,C,h)
def score(P,a):
    cols={n:tuple(oklch2rgb(*P[n])) for n in P}
    if any(c is None for c in cols.values()): return -1,None
    minc,w=evaluate(cols,a)
    if minc<4.6: return -1+minc/10,w
    return w[0],w
best=None
for it in range(300):
    P={n:rand_col(n) for n in R}; a=random.uniform(0.3,0.7)
    s,w=score(P,a)
    if best is None or s>best[0]: best=(s,P,a,w)
s,P,a,w=best
T=1.0
for it in range(4000):
    Q=dict(P); n=random.choice(list(R)); L,C,h=Q[n]
    L=min(0.82,max(0.45,L+random.gauss(0,0.03))); C=min(0.01 if n=='Grey' else 0.3,max(0 if n=='Grey' else 0.11,C+random.gauss(0,0.015)))
    lo,hi=R[n]; h=min(hi,max(lo,h+random.gauss(0,3)))
    if oklch2rgb(L,C,h) is None: continue
    Q[n]=(L,C,h); b=min(0.75,max(0.25,a+random.gauss(0,0.02))) if random.random()<0.2 else a
    s2,w2=score(Q,b)
    if s2>=s or random.random()<math.exp((s2-s)/T):
        P,a,s,w=Q,b,s2,w2
        if s>best[0]: best=(s,P,a,w)
    T*=0.998
s,P,a,w=best
cols={n:tuple(oklch2rgb(*P[n])) for n in P}
print(round(s,2), round(a,3), w, {n:hexc(cols[n]) for n in cols}, round(evaluate(cols,a)[0],2))
