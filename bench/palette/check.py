from pal import *
import itertools
cols={'Blue':'#47bfff','Green':'#a1d58e','Red':'#e3332d','Orange':'#f59901','Purple':'#8e5691','Grey':'#9d9d9d'}
A=0.72
h2r=lambda h: np.array([int(h[i:i+2],16) for i in (1,3,5)],float)
rgb={n:h2r(h) for n,h in cols.items()}
print('black text contrast (needs 4.5):')
for n in cols:
    t=tint(rgb[n],A); l=over(rgb[n],W)
    print(f"  {n:7} {cols[n]} solid tint {hexc(t)} {cr(B,t):5.2f} | texture lines {cr(B,l):5.2f} | lines over each tint min {min(cr(B,over(rgb[n],tint(rgb[m],A))) for m in cols):5.2f}")
print('closest pairs (CIEDE2000):')
for k in ['normal','deuteranopia','protanopia','tritanopia']:
    for kind in ('solid','texture'):
        src={n:(tint(rgb[n],A) if kind=='solid' else over(rgb[n],W)) for n in cols}
        d=sorted((de2000(sim(src[x],k),sim(src[y],k)),x,y) for x,y in itertools.combinations(cols,2))
        print(f"  {k:12} {kind:7} min {d[0][0]:5.1f} ({d[0][1]}/{d[0][2]})  median {d[len(d)//2][0]:5.1f}")
