import json,sys,re
sys.argv=['x']; import layscore
layscore.load('xw6.txt')
rows=[]
for l in open('rank_all.txt'):
    t=l.split(); sc=float(t[0]); p=t[1]
    if t[2]=='nostart': start=0; dead=wipe=None
    else: start=1; dead=int(t[7]); wipe=int(t[9])
    fam=re.search(r'lbench_(\w+?)_0(r\d)?_',p); fam=fam.group(1)+(fam.group(2) or '')
    f=layscore.features(p+'g.txt',p+'_theme.txt')
    rows.append(dict(path=p,fam=fam,oldscore=sc,start=start,dead=dead,wipe=wipe,**f))
json.dump(rows,open('lsdata.json','w'))
print(len(rows))
