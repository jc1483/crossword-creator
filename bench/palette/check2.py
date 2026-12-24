from pal import *
import itertools
cols={'Blue':'#689ef6','Green':'#a4fecf','Red':'#c3504c','Orange':'#fdc470','Purple':'#a3679f','Grey':'#959897'}
A=1.0
h2r=lambda h: np.array([int(h[i:i+2],16) for i in (1,3,5)],float)
def tint_safe(rgb,a):
    for k in [a-0.02*i for i in range(60)]:
        t=tint(rgb,k)
        if cr(B,t)>=4.5: return t
    return W
def line_safe(rgb):
    for k in [0.02*i for i in range(51)]:
        l=np.round(rgb+(255-rgb)*k)
        if cr(B,over(l,W))>=4.5: return l
    return W
rgb={n:h2r(h) for n,h in cols.items()}; t={n:tint_safe(rgb[n],A) for n in cols}; l={n:line_safe(rgb[n]) for n in cols}
print('solid colour and black text (needs 4.5):')
for n in cols: print(f"  {n:7} {cols[n]} solid {hexc(t[n])} {cr(B,t[n]):5.2f} | lines {hexc(l[n])} on white {cr(B,over(l[n],W)):5.2f} | lines over any solid min {min(cr(B,over(l[n],t[m])) for m in cols):5.2f}")
print('WCAG contrast between Blue / Red / Orange solids:')
for x,y in itertools.combinations(['Blue','Red','Orange'],2): print(f"  {x}/{y}: {cr(t[x],t[y]):.2f}")
print('closest pairs (CIEDE2000):')
for k in ['normal','deuteranopia','protanopia','tritanopia']:
    for kind,src in (('solid',t),('texture',{n:over(l[n],W) for n in cols})):
        d=sorted((de2000(sim(src[x],k),sim(src[y],k)),x,y) for x,y in itertools.combinations(cols,2))
        print(f"  {k:12} {kind:7} min {d[0][0]:5.1f} ({d[0][1]}/{d[0][2]})")
old={'#47bfff':'#a1d58e'}
