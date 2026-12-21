import json,sys
allp=[]
for f in sys.argv[1:]:
    S=f.split('_')[1].split('.')[0]; r_=f.split('_')[0][4:]
    for l in open(f):
        r=json.loads(l); ev=[e for e in r['evaluated'] if len(e)==6]; pr=[e for e in ev if e[5] is not None]
        print(f,'evaluated',len(ev),'probed',len(pr),'with start',sum(e[5]<999 for e in pr))
        for e in pr: allp.append((e[5],e[2],f'/tmp/lg_lbench_{S}_0r{r_}_{e[0]}_{e[1]}'))
for x in sorted(allp)[:6]: print('  ',x)
