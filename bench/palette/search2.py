# Retune: maximise the smallest WCAG contrast between the solid backgrounds of Blue, Red and Orange, keeping black text >= 4.5
# everywhere (solid, lines on white, lines over any solid) and every pair clearly different (CIEDE2000 >= 12, normal + 3 CVD types).
import random, math, sys, itertools
from pal import *
random.seed(int(sys.argv[1]))
R={'Blue':(235,268),'Green':(130,160),'Red':(18,35),'Orange':(48,75),'Purple':(295,330),'Grey':(0,360)}
KEY=['Blue','Red','Orange']
def tint_safe(rgb,a):
    for k in [a-0.02*i for i in range(60)]:
        if k<0: break
        t=tint(rgb,k)
        if cr(B,t)>=4.5: return t
    return W
def line_safe(rgb):
    for k in [0.02*i for i in range(51)]:
        l=np.round(rgb+(255-rgb)*k)
        if cr(B,over(l,W))>=4.5: return l
    return W
def ev(P,a):
    cols={n:oklch2rgb(*P[n]) for n in P}
    if any(c is None for c in cols.values()): return None
    t={n:tint_safe(cols[n],a) for n in cols}; l={n:line_safe(cols[n]) for n in cols}
    minblack=min([cr(B,t[n]) for n in cols]+[cr(B,over(l[n],t[m])) for n in cols for m in cols])
    key=min(cr(t[x],t[y]) for x,y in itertools.combinations(KEY,2))
    de=1e9
    for k in ['normal','deuteranopia','protanopia','tritanopia']:
        for x,y in itertools.combinations(cols,2):
            de=min(de,de2000(sim(t[x],k),sim(t[y],k)),de2000(sim(l[x],k),sim(l[y],k)))
    return key,de,minblack,cols,t
def score(P,a):
    r=ev(P,a)
    if r is None: return -9,None
    key,de,mb,_,_=r
    s=key + 0.02*min(de,20) - 5*max(0,12-de) - 10*max(0,4.5-mb)
    return s,r
def rnd(n):
    while True:
        h=random.uniform(*R[n]); L=random.uniform(0.45,0.92); C=random.uniform(0,0.01) if n=='Grey' else random.uniform(0.11,0.28)
        if oklch2rgb(L,C,h) is not None: return (L,C,h)
best=None
for it in range(400):
    P={n:rnd(n) for n in R}; a=random.uniform(0.5,1.0); s,r=score(P,a)
    if best is None or s>best[0]: best=(s,P,a,r)
s,P,a,r=best; T=0.3
for it in range(int(sys.argv[2]) if len(sys.argv)>2 else 3000):
    Q=dict(P); n=random.choice(list(R)); L,C,h=Q[n]
    L=min(0.95,max(0.4,L+random.gauss(0,0.03))); C=min(0.01 if n=='Grey' else 0.32,max(0 if n=='Grey' else 0.11,C+random.gauss(0,0.015))); h=min(R[n][1],max(R[n][0],h+random.gauss(0,3)))
    if oklch2rgb(L,C,h) is None: continue
    Q[n]=(L,C,h); b=min(1.0,max(0.4,a+random.gauss(0,0.03))) if random.random()<0.2 else a
    s2,r2=score(Q,b)
    if s2>=s or random.random()<math.exp((s2-s)/T): P,a,s,r=Q,b,s2,r2
    if s>best[0]: best=(s,P,a,r)
    T*=0.999
s,P,a,r=best; key,de,mb,cols,t=r
print(f"score {s:.3f} key-min {key:.2f} dE-min {de:.1f} black-min {mb:.2f} a {a:.2f}", {n:hexc(cols[n]) for n in cols}, {n:hexc(t[n]) for n in t}, flush=True)
